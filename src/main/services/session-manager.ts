/**
 * Session Manager — core session orchestrator (FR-02, FR-03, FR-08, FR-09, FR-11)
 *
 * State machine: idle → awaiting_name → awaiting_movement → recording → processing → complete
 *
 * Wires together WhatsApp inbound messages, ADB camera, ESP32 robot arm,
 * FFmpeg video pipeline, Kiosk IPC, and the guest_sessions SQLite write.
 *
 * One active session at a time. Any message from a phone that is not the
 * current guest's phone, while a session is active, gets the busy reply.
 */

import * as fs from 'fs';
import * as path from 'path';
import { pathToFileURL } from 'url';
import { app } from 'electron';
import { getDb } from './db';
import { logger } from './logger';
import {
  sendTextMessage,
  sendVideoMessage,
  registerMessageHandler,
  registerDeliveryStatusHandler,
  type InboundMessage,
} from './whatsapp-service';
import { openCameraForRecording, startRecording, stopRecording, pullVideo, getLastRecordedRemotePath } from './adb-controller';
import { sendCommand } from './esp32-controller';
import { processVideo } from './ffmpeg-pipeline';
import { getKioskWindow } from '../windows';
import { IpcChannels } from '../../shared/ipc-channels';
import type {
  Event,
  KioskMovementItem,
  KioskMovementPreviewPayload,
  KioskCountdownStartPayload,
  KioskRecordingStartPayload,
  KioskVideoPreviewPayload,
} from '../../shared/types';

const MODULE = 'SessionManager';
const TRIGGER_WORD = 'hello_photobooth';

/**
 * Total kiosk countdown duration (ms): 3 s "Get Ready" + 3 s 3..2..1.. = 6 s.
 * We open the camera app CAMERA_OPEN_MS before this completes so it is ready
 * exactly when the countdown reaches 0.
 */
const COUNTDOWN_TOTAL_MS = 6_000;

/**
 * Time (ms) budget for openCameraForRecording() to complete.
 * Covers: force-stop (~700 ms) + am-start + 2 s stabilise wait.
 * The session manager sleeps (COUNTDOWN_TOTAL_MS − CAMERA_OPEN_MS) before
 * calling openCameraForRecording(), so this value determines when during the
 * kiosk countdown the camera starts opening.
 */
const CAMERA_OPEN_MS = 3_500;

/**
 * How long the kiosk Video Preview screen is shown before auto-resetting (ms).
 * Matches the "Auto reset in 8s" label in the wireframe.
 */
const VIDEO_DISPLAY_DURATION_MS = 8_000;

/**
 * How long to wait for a WhatsApp delivery confirmation webhook before
 * treating the delivery as failed (ms).
 */
const DELIVERY_WAIT_TIMEOUT_MS = 30_000;

// ---------------------------------------------------------------------------
// Session state
// ---------------------------------------------------------------------------

export type SessionState =
  | 'idle'
  | 'awaiting_name'
  | 'awaiting_movement'
  | 'recording'
  | 'processing'
  | 'complete';

interface SessionContext {
  state: SessionState;
  guestPhone: string;
  guestName: string;
  movement: { id: number; name: string; serialCommand: string } | null;
  eventId: number;
  rawVideoPath: string | null;
  processedVideoPath: string | null;
}

let session: SessionContext | null = null;

/** Pending delivery waiters keyed by WhatsApp message ID. */
const deliveryResolvers = new Map<string, (confirmed: boolean) => void>();

// ---------------------------------------------------------------------------
// DB helpers
// ---------------------------------------------------------------------------

interface DbActiveEventRow {
  id: number;
  name: string;
  slug: string;
  logo1_path: string | null; logo2_path: string | null; logo3_path: string | null;
  logo1_x: number | null; logo1_y: number | null; logo1_w: number | null; logo1_h: number | null;
  logo2_x: number | null; logo2_y: number | null; logo2_w: number | null; logo2_h: number | null;
  logo3_x: number | null; logo3_y: number | null; logo3_w: number | null; logo3_h: number | null;
  music_path: string | null;
  recording_duration_s: number;
  slow_motion_factor: number;
  repeat_guest_allowed: number;
  is_active: number;
  video_directory: string | null;
  created_at: string;
  updated_at: string;
  created_by: number | null;
}

function getActiveEvent(): Event | null {
  try {
    const row = getDb()
      .prepare('SELECT * FROM events WHERE is_active = 1 LIMIT 1')
      .get() as DbActiveEventRow | undefined;

    if (!row) return null;

    return {
      id: row.id,
      name: row.name,
      slug: row.slug,
      logo1Path: row.logo1_path,
      logo2Path: row.logo2_path,
      logo3Path: row.logo3_path,
      logo1X: row.logo1_x, logo1Y: row.logo1_y, logo1W: row.logo1_w, logo1H: row.logo1_h,
      logo2X: row.logo2_x, logo2Y: row.logo2_y, logo2W: row.logo2_w, logo2H: row.logo2_h,
      logo3X: row.logo3_x, logo3Y: row.logo3_y, logo3W: row.logo3_w, logo3H: row.logo3_h,
      musicPath: row.music_path,
      recordingDurationS: row.recording_duration_s,
      slowMotionFactor: row.slow_motion_factor,
      repeatGuestAllowed: row.repeat_guest_allowed === 1,
      isActive: row.is_active === 1,
      videoDirectory: row.video_directory,
      createdAt: row.created_at,
      updatedAt: row.updated_at,
      createdBy: row.created_by,
    };
  } catch (err) {
    logger.error(MODULE, 'Failed to load active event', { error: (err as Error).message });
    return null;
  }
}

interface DbMovementRow {
  id: number;
  name: string;
  serial_command: string;
  preview_asset_path: string | null;
  duration_s: number | null;
}

function getEventMovements(eventId: number): Array<{
  id: number;
  name: string;
  serialCommand: string;
  previewAssetPath: string | null;
  durationS: number | null;
}> {
  try {
    const rows = getDb()
      .prepare(`
        SELECT m.id, m.name, m.serial_command, m.preview_asset_path, m.duration_s
        FROM movements m
        JOIN event_movements em ON em.movement_id = m.id
        WHERE em.event_id = ?
        ORDER BY em.display_order ASC
      `)
      .all(eventId) as DbMovementRow[];

    return rows.map((r) => ({
      id: r.id,
      name: r.name,
      serialCommand: r.serial_command,
      previewAssetPath: r.preview_asset_path,
      durationS: r.duration_s,
    }));
  } catch (err) {
    logger.error(MODULE, 'Failed to load event movements', { error: (err as Error).message });
    return [];
  }
}

function writeGuestSessionRecord(params: {
  guestName: string;
  guestPhone: string;
  eventId: number;
  movementId: number;
  videoPath: string;
  whatsappMessageId: string;
}): void {
  const now = new Date().toISOString();
  getDb()
    .prepare(`
      INSERT INTO guest_sessions
        (guest_name, guest_phone, event_id, movement_id, timestamp,
         video_path, delivery_status, whatsapp_message_id, created_at, updated_at)
      VALUES (?, ?, ?, ?, ?, ?, 'success', ?, ?, ?)
    `)
    .run(
      params.guestName,
      params.guestPhone,
      params.eventId,
      params.movementId,
      now,
      params.videoPath,
      params.whatsappMessageId,
      now,
      now,
    );
}

// ---------------------------------------------------------------------------
// Misc helpers
// ---------------------------------------------------------------------------

function emitToKiosk(channel: string, payload?: unknown): void {
  const kiosk = getKioskWindow();
  if (kiosk && !kiosk.isDestroyed()) {
    kiosk.webContents.send(channel, payload);
  }
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function getVideoDir(event: Event): string {
  if (event.videoDirectory) return event.videoDirectory;
  // Fallback when event has no video_directory configured
  const fallback = path.join(app.getPath('userData'), 'videos');
  if (!fs.existsSync(fallback)) fs.mkdirSync(fallback, { recursive: true });
  return fallback;
}

// ---------------------------------------------------------------------------
// Delivery confirmation
// ---------------------------------------------------------------------------

/**
 * Called by the delivery status handler when Meta pushes a status webhook.
 * Resolves any pending waiters for the given message ID.
 */
function onDeliveryStatusUpdate(messageId: string, status: string): void {
  const resolve = deliveryResolvers.get(messageId);
  if (!resolve) return;

  if (status === 'delivered' || status === 'read') {
    deliveryResolvers.delete(messageId);
    resolve(true);
  } else if (status === 'failed') {
    deliveryResolvers.delete(messageId);
    resolve(false);
  }
  // 'sent' is intermediate — keep waiting
}

/**
 * Returns a Promise that resolves to true when Meta confirms delivery/read,
 * false on failure or after DELIVERY_WAIT_TIMEOUT_MS.
 */
function waitForDelivery(messageId: string): Promise<boolean> {
  return new Promise<boolean>((resolve) => {
    deliveryResolvers.set(messageId, resolve);
    setTimeout(() => {
      if (deliveryResolvers.has(messageId)) {
        deliveryResolvers.delete(messageId);
        logger.warn(MODULE, 'Delivery confirmation timed out', { messageId });
        resolve(false);
      }
    }, DELIVERY_WAIT_TIMEOUT_MS);
  });
}

// ---------------------------------------------------------------------------
// State machine handlers
// ---------------------------------------------------------------------------

async function handleTrigger(phone: string): Promise<void> {
  const event = getActiveEvent();
  if (!event) {
    logger.warn(MODULE, 'Trigger received but no active event', { phone });
    await sendTextMessage(phone, 'Sorry, the booth is not currently active. Please ask the operator for help.');
    return;
  }

  // Send the welcome message BEFORE creating the session. If WhatsApp is down
  // the guest never receives the prompt, so we should not lock the booth.
  const messageId = await sendTextMessage(phone, 'Welcome! What is your name?');
  if (!messageId) {
    logger.error(MODULE, 'Failed to send welcome message — session not started', { phone });
    return;
  }

  session = {
    state: 'awaiting_name',
    guestPhone: phone,
    guestName: '',
    movement: null,
    eventId: event.id,
    rawVideoPath: null,
    processedVideoPath: null,
  };

  logger.info(MODULE, 'Session started — awaiting name', { phone, eventId: event.id });
}

async function handleName(name: string): Promise<void> {
  if (!session) return;

  const trimmedName = name.trim();
  session.guestName = trimmedName;
  session.state = 'awaiting_movement';

  const movements = getEventMovements(session.eventId);
  if (movements.length === 0) {
    logger.error(MODULE, 'No movements configured for active event — aborting session');
    await sendTextMessage(session.guestPhone, 'Sorry, the booth is not set up correctly. Please ask the operator for help.');
    session = null;
    return;
  }

  const list = movements.map((m, i) => `${i + 1}. ${m.name}`).join('\n');
  await sendTextMessage(
    session.guestPhone,
    `Nice to meet you, ${trimmedName}! Choose your robot arm movement:\n${list}\nReply with the number.`,
  );
  logger.info(MODULE, 'Movement list sent', { guestName: trimmedName, count: movements.length });

  // FR-03: switch kiosk to Movement Preview screen simultaneously
  const kioskMovements: KioskMovementItem[] = movements.map((m) => ({
    id: m.id,
    name: m.name,
    durationS: m.durationS,
    previewAssetPath: m.previewAssetPath,
  }));
  const payload: KioskMovementPreviewPayload = { movements: kioskMovements };
  emitToKiosk(IpcChannels.KIOSK_MOVEMENT_PREVIEW, payload);
  logger.info(MODULE, 'Kiosk: movement preview triggered');
}

async function handleMovementSelection(input: string): Promise<void> {
  if (!session) return;

  try {
    const movements = getEventMovements(session.eventId);

    // Accept number (1-based) or exact movement name (case-insensitive)
    const idx = parseInt(input.trim(), 10) - 1;
    let chosen = Number.isInteger(idx) && idx >= 0 ? movements[idx] ?? null : null;
    if (!chosen) {
      const lower = input.trim().toLowerCase();
      chosen = movements.find((m) => m.name.toLowerCase() === lower) ?? null;
    }

    if (!chosen) {
      const list = movements.map((m, i) => `${i + 1}. ${m.name}`).join('\n');
      await sendTextMessage(
        session.guestPhone,
        `Please reply with a number from the list:\n${list}`,
      );
      return;
    }

    session.movement = { id: chosen.id, name: chosen.name, serialCommand: chosen.serialCommand };
    session.state = 'recording';
    logger.info(MODULE, 'Movement selected', { movement: chosen.name });

    await sendTextMessage(
      session.guestPhone,
      `Great choice! Get ready — stand in the spot. Recording starts in a few seconds! 🎬`,
    );

    // Kiosk: Get Ready / Countdown screen
    const countdownPayload: KioskCountdownStartPayload = { movementName: chosen.name };
    emitToKiosk(IpcChannels.KIOSK_COUNTDOWN_START, countdownPayload);

    // Open the camera app while the countdown is still running.
    // Sleep until CAMERA_OPEN_MS before countdown=0, then open the camera so it
    // is fully ready by the time the countdown reaches 0.
    await sleep(COUNTDOWN_TOTAL_MS - CAMERA_OPEN_MS);
    await openCameraForRecording(); // wakes screen + launches camera + 1.5 s stabilise

    // Countdown has now reached 0.  Start ESP32, show the recording indicator,
    // and press the shutter all in the same tick.
    await sendCommand(chosen.serialCommand);
    const event = getActiveEvent();
    const recordingDurationS = event?.recordingDurationS ?? 8;
    const recordingPayload: KioskRecordingStartPayload = { durationS: recordingDurationS };
    emitToKiosk(IpcChannels.KIOSK_RECORDING_START, recordingPayload);

    await startRecording(); // presses KEYCODE_CAMERA — camera app must already be open
    logger.info(MODULE, 'ADB recording started');

    // Hold for the recording duration
    await sleep(recordingDurationS * 1_000);

    // Stop ADB and return ESP32 arm to home
    await stopRecording();
    logger.info(MODULE, 'ADB recording stopped');
    await sendCommand(chosen.serialCommand); // stop command; ESP32 firmware uses same string for home
    logger.info(MODULE, 'ESP32 stop command sent');

    session.state = 'processing';
    logger.info(MODULE, 'State → processing');

    await runPostRecording(event);
  } catch (err) {
    logger.error(MODULE, 'Unexpected error in recording phase — force-resetting session', {
      error: (err as Error).message,
    });
    await safeResetSession('Sorry, something went wrong during your recording. Please ask the operator for help.');
  }
}

// ---------------------------------------------------------------------------
// Post-recording pipeline (FR-07, FR-08, FR-09)
// ---------------------------------------------------------------------------

async function runPostRecording(event: Event | null): Promise<void> {
  if (!session) return;

  try {
    if (!event) {
      event = getActiveEvent();
      if (!event) {
        logger.error(MODULE, 'Cannot process video — no active event');
        await resetSessionWithError('Recording failed — please ask the operator for help.');
        return;
      }
    }

    // Pull raw video from device
    const videoDir = getVideoDir(event);
    const safePhone = session.guestPhone.replace(/\D/g, '');
    const rawVideoPath = path.join(videoDir, `${Date.now()}_${safePhone}_raw.mp4`);
    session.rawVideoPath = rawVideoPath;

    const remoteVideoPath = getLastRecordedRemotePath();
    if (!remoteVideoPath) {
      logger.error(MODULE, 'No remote video path recorded — camera may not have saved a file');
      await resetSessionWithError('Camera did not save a video — please ask the operator for help.');
      return;
    }

    await pullVideo(remoteVideoPath, rawVideoPath);

    if (!fs.existsSync(rawVideoPath)) {
      logger.error(MODULE, 'Raw video not found after pull — session failed', { rawVideoPath });
      await resetSessionWithError('Video transfer failed — please ask the operator for help.');
      return;
    }

    // FR-07: FFmpeg pipeline — failure resets session but does not abort delivery attempt
    let processedVideoPath: string;
    try {
      processedVideoPath = await processVideo(rawVideoPath, event);
      session.processedVideoPath = processedVideoPath;
    } catch (err) {
      logger.error(MODULE, 'FFmpeg pipeline failed', { error: (err as Error).message });
      await resetSessionWithError('Video processing failed — please ask the operator for help.');
      return;
    }

    const { guestName, guestPhone, movement, eventId } = session;
    if (!movement) {
      logger.error(MODULE, 'No movement on session after processing — session failed');
      await resetSession();
      return;
    }

    // Convert to a file:// URL so the Electron renderer can load it as a media source.
    const videoFileUrl = pathToFileURL(processedVideoPath).href;

    // Kiosk: Video Preview screen — show video immediately with pending status
    const pendingKioskPayload: KioskVideoPreviewPayload = {
      videoPath: videoFileUrl,
      guestName,
      deliveryStatus: 'pending',
    };
    emitToKiosk(IpcChannels.KIOSK_VIDEO_PREVIEW, pendingKioskPayload);

    // FR-08: Send video via WhatsApp; kiosk already showing; file already on disk.
    logger.success(MODULE, 'Video saved to event directory', { processedVideoPath });
    const whatsappMessageId = await sendVideoMessage(guestPhone, processedVideoPath);

    if (!whatsappMessageId) {
      logger.error(MODULE, 'WhatsApp video send failed');
    }

    // Wait for delivery confirmation from Meta webhook
    let deliveryConfirmed = false;
    if (whatsappMessageId) {
      deliveryConfirmed = await waitForDelivery(whatsappMessageId);
    }

    // Emit delivery status to kiosk overlay immediately on result (FR-10)
    const finalKioskPayload: KioskVideoPreviewPayload = {
      videoPath: videoFileUrl,
      guestName,
      deliveryStatus: deliveryConfirmed ? 'success' : 'error',
      ...(!deliveryConfirmed && { errorMessage: 'WhatsApp delivery failed' }),
    };
    emitToKiosk(IpcChannels.KIOSK_VIDEO_PREVIEW, finalKioskPayload);

    // FR-09: write DB record only after confirmed delivery
    if (deliveryConfirmed && whatsappMessageId) {
      try {
        writeGuestSessionRecord({
          guestName,
          guestPhone,
          eventId,
          movementId: movement.id,
          videoPath: processedVideoPath,
          whatsappMessageId,
        });
        logger.success(MODULE, 'Guest session record written', { guestName, guestPhone });
      } catch (err) {
        logger.error(MODULE, 'Failed to write guest session record', { error: (err as Error).message });
      }
    } else {
      logger.error(MODULE, 'Delivery not confirmed — no DB record written', { guestName, guestPhone });
    }

    // Display period before resetting (kiosk auto-reset countdown is 8 s)
    await sleep(VIDEO_DISPLAY_DURATION_MS);
    await resetSession();
  } catch (err) {
    logger.error(MODULE, 'Unexpected error in post-recording pipeline — force-resetting session', {
      error: (err as Error).message,
    });
    await safeResetSession('Sorry, something went wrong processing your video. Please ask the operator for help.');
  }
}

// ---------------------------------------------------------------------------
// Session reset
// ---------------------------------------------------------------------------

async function resetSession(): Promise<void> {
  // Busy window ends here — kiosk returns to QR Home
  emitToKiosk(IpcChannels.KIOSK_SCREEN_CHANGE, { screen: 'qr-home' });
  session = null;
  logger.info(MODULE, 'Session reset — state → idle');
}

/**
 * Force-reset the session regardless of current state. Clears session first
 * so it is always freed even if the notification steps below throw. Sends an
 * optional WhatsApp message to the guest (best-effort, never throws).
 */
async function safeResetSession(guestMessage?: string): Promise<void> {
  const phone = session?.guestPhone;
  // Clear first — this must succeed even if everything else fails.
  session = null;
  try {
    emitToKiosk(IpcChannels.KIOSK_SCREEN_CHANGE, { screen: 'qr-home' });
  } catch { /* non-fatal */ }
  if (phone && guestMessage) {
    sendTextMessage(phone, guestMessage).catch(() => {});
  }
  logger.info(MODULE, 'Session force-reset — state → idle');
}

/**
 * Show the kiosk error screen for VIDEO_DISPLAY_DURATION_MS, notify the guest
 * via WhatsApp, then reset. kioskMessage is shown on the kiosk; guestMessage
 * is sent to the guest's phone (defaults to a generic apology).
 */
async function resetSessionWithError(
  kioskMessage: string,
  guestMessage = 'Sorry, there was a problem with your recording. Please ask the operator for assistance.',
): Promise<void> {
  const phone = session?.guestPhone;
  if (phone) {
    // Fire-and-forget — delivery failure must not block the kiosk reset.
    sendTextMessage(phone, guestMessage).catch(() => {});
  }
  const errorPayload: KioskVideoPreviewPayload = {
    videoPath: '',
    guestName: session?.guestName ?? '',
    deliveryStatus: 'error',
    errorMessage: kioskMessage,
  };
  emitToKiosk(IpcChannels.KIOSK_VIDEO_PREVIEW, errorPayload);
  await sleep(VIDEO_DISPLAY_DURATION_MS);
  await resetSession();
}

// ---------------------------------------------------------------------------
// Inbound message router
// ---------------------------------------------------------------------------

async function handleInboundMessage(message: InboundMessage): Promise<void> {
  const { from, text, type } = message;

  if (type !== 'text' || !text) return;

  const isTrigger = text.trim().toLowerCase() === TRIGGER_WORD;
  const currentState: SessionState = session?.state ?? 'idle';

  // FR-11: message from a different phone while a session is active → busy reply
  if (currentState !== 'idle' && session && from !== session.guestPhone) {
    logger.warn(MODULE, 'Line jumper rejected', { from, currentState });
    await sendTextMessage(from, 'Booth is busy, please try again shortly.');
    return;
  }

  if (isTrigger) {
    if (currentState !== 'idle') {
      // Same guest re-sending the trigger mid-session
      logger.warn(MODULE, 'Line jumper rejected (re-trigger from active guest)', { from });
      await sendTextMessage(from, 'Booth is busy, please try again shortly.');
      return;
    }
    await handleTrigger(from);
    return;
  }

  switch (currentState) {
    case 'awaiting_name':
      await handleName(text);
      break;
    case 'awaiting_movement':
      await handleMovementSelection(text);
      break;
    default:
      // recording / processing / complete — ignore messages from the active guest
      break;
  }
}

// ---------------------------------------------------------------------------
// Public API
// ---------------------------------------------------------------------------

export function initSessionManager(): void {
  registerMessageHandler((message) => {
    handleInboundMessage(message).catch((err) => {
      logger.error(MODULE, 'Unhandled error in message handler', {
        error: (err as Error).message,
      });
      // Last-resort safety net: if a session is still active after an uncaught
      // rejection, force-reset so the booth never stays permanently busy.
      if (session) {
        safeResetSession('Sorry, something went wrong. Please ask the operator for help.')
          .catch(() => { session = null; });
      }
    });
  });

  registerDeliveryStatusHandler(onDeliveryStatusUpdate);

  logger.info(MODULE, 'Session manager initialised');
}

/** Returns the current session state (exposed for dashboard / IPC use). */
export function getSessionState(): SessionState {
  return session?.state ?? 'idle';
}
