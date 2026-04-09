/**
 * FR-05 — ADB Camera Control
 *
 * Provides startRecording(), stopRecording(), pullVideo(), and
 * getLastRecordedRemotePath() to control an Android phone connected over USB.
 *
 * Recording strategy:
 *   Instead of `adb shell screenrecord` (which captures the entire screen,
 *   including camera app chrome — buttons, viewfinder overlays, etc.), we open
 *   the stock camera in VIDEO_CAPTURE mode and trigger it with KEYCODE_CAMERA.
 *   The camera saves a clean, UI-free MP4 to DCIM/Camera/. We locate it after
 *   stopping by finding the newest .mp4 created after a reference timestamp
 *   file we touch before recording begins.
 *
 * All operations are non-fatal: failures are logged and never crash the app.
 * ADB is invoked as a child_process (execFile) — no native bindings.
 */

import { execFile } from 'child_process';
import { logger } from './logger';
import { getDb } from './db';

const MODULE = 'ADB';
const ADB_CMD = 'adb';

/**
 * Temporary reference file touched on the device just before recording starts.
 * Used by stopRecording() to find any .mp4 newer than this file — i.e. the
 * video the camera just saved.
 */
const REF_FILE = '/sdcard/DCIM/.vb_ref';

const DEFAULT_DURATION_S = 8;
/** Timeout for short ADB shell commands (keyevent, touch, find, etc.). */
const SHELL_TIMEOUT_MS = 10_000;
/** Timeout for adb pull — generous to handle large files over USB. */
const PULL_TIMEOUT_MS = 60_000;

/**
 * Remote path of the video file saved by the camera in the most recent session.
 * Set by stopRecording(); read by getLastRecordedRemotePath().
 */
let lastRecordedRemotePath: string | null = null;

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

function getActiveEventDurationS(): number {
  try {
    const row = (getDb()
      .prepare('SELECT recording_duration_s FROM events WHERE is_active = 1 LIMIT 1')
      .get()) as { recording_duration_s: number } | undefined;
    return row?.recording_duration_s ?? DEFAULT_DURATION_S;
  } catch {
    return DEFAULT_DURATION_S;
  }
}

/** Wraps execFile in a Promise; resolves with stdout on success, rejects on non-zero exit. */
function adbExec(args: string[], timeoutMs: number): Promise<string> {
  return new Promise((resolve, reject) => {
    execFile(ADB_CMD, args, { timeout: timeoutMs }, (error, stdout, stderr) => {
      if (error) {
        reject(new Error(stderr.trim() || error.message));
        return;
      }
      resolve(stdout);
    });
  });
}

// ---------------------------------------------------------------------------
// Public API
// ---------------------------------------------------------------------------

/**
 * Returns the remote path of the video file recorded in the last session,
 * or null if stopRecording() has not yet located it.
 * The session manager calls this after stopRecording() to know what to pull.
 */
export function getLastRecordedRemotePath(): string | null {
  return lastRecordedRemotePath;
}

/**
 * Open the camera app and let it stabilise — call this BEFORE the countdown
 * reaches 0 so the camera is ready the moment recording should begin.
 *
 * Sequence:
 *   1. Wake the screen (KEYCODE_WAKEUP).
 *   2. Touch a reference timestamp file so stopRecording() can locate the new
 *      video afterwards.
 *   3. Launch the stock camera in VIDEO_CAPTURE mode via an Android intent.
 *   4. Wait 1.5 s for the camera UI to appear and auto-focus.
 *
 * The caller is responsible for timing this so that it completes exactly at
 * countdown=0 — typically by sleeping (COUNTDOWN_TOTAL_MS − 1500) before
 * calling this, then calling startRecording() immediately after.
 */
export async function openCameraForRecording(): Promise<void> {
  try {
    logger.info(MODULE, 'Opening camera app for recording');

    // Reset path from any previous session.
    lastRecordedRemotePath = null;

    // 1. Wake the screen.
    try {
      await adbExec(['shell', 'input', 'keyevent', '224'], SHELL_TIMEOUT_MS); // KEYCODE_WAKEUP
    } catch { /* non-fatal */ }

    // 2. Stamp a reference file so we can locate the new video afterwards.
    try {
      await adbExec(['shell', 'touch', REF_FILE], SHELL_TIMEOUT_MS);
    } catch { /* non-fatal — find fallback will use a broad time window */ }

    // 3. Open the camera app in video-capture mode.
    try {
      await adbExec(
        ['shell', 'am', 'start', '-a', 'android.media.action.VIDEO_CAPTURE'],
        SHELL_TIMEOUT_MS,
      );
    } catch { /* non-fatal */ }

    // 4. Wait for the camera UI to appear and auto-focus.
    await new Promise<void>((resolve) => setTimeout(resolve, 1500));

    logger.success(MODULE, 'Camera app ready');
  } catch (err) {
    logger.error(MODULE, 'Failed to open camera app', {
      error: err instanceof Error ? err.message : String(err),
    });
  }
}

/**
 * Start recording on the connected Android device.
 *
 * Sends KEYCODE_CAMERA (27) to the camera app, which must already be open and
 * in video-capture mode (see openCameraForRecording()).  Call this exactly when
 * the kiosk countdown reaches 0.
 *
 * AC-04: must start within 2 s of countdown completing.
 */
export async function startRecording(): Promise<void> {
  try {
    const durationS = getActiveEventDurationS();
    logger.info(MODULE, 'Starting camera recording', { durationS });

    // Press the shutter/record button.
    await adbExec(['shell', 'input', 'keyevent', '27'], SHELL_TIMEOUT_MS); // KEYCODE_CAMERA

    logger.success(MODULE, 'Camera recording started');
  } catch (err) {
    logger.error(MODULE, 'Failed to start camera recording', {
      error: err instanceof Error ? err.message : String(err),
    });
  }
}

/**
 * Stop the in-progress camera recording.
 *
 * Sequence:
 *   1. Send KEYCODE_CAMERA again — the camera app toggles recording off.
 *   2. Wait 3 s for the camera to finalise and write the MP4 moov atom.
 *   3. Search /sdcard/DCIM for any .mp4 newer than REF_FILE; store the path
 *      so the session manager can pull it.
 */
export async function stopRecording(): Promise<void> {
  try {
    // 1. Stop recording.
    try {
      await adbExec(['shell', 'input', 'keyevent', '27'], SHELL_TIMEOUT_MS); // KEYCODE_CAMERA
    } catch { /* non-fatal */ }

    // 2. Give the camera time to flush and close the file.
    await new Promise<void>((resolve) => setTimeout(resolve, 3000));

    // 3. Locate the saved video.
    try {
      const findOutput = await adbExec(
        ['shell', 'find', '/sdcard/DCIM', '-name', '*.mp4', '-newer', REF_FILE],
        SHELL_TIMEOUT_MS,
      );

      const paths = findOutput
        .trim()
        .split('\n')
        .map((p) => p.trim())
        .filter((p) => p.length > 0);

      if (paths.length > 0) {
        // If somehow more than one file appeared, take the last (alphabetically
        // latest timestamp, which camera apps embed in the filename).
        lastRecordedRemotePath = paths[paths.length - 1];
        logger.success(MODULE, 'Camera recording stopped', { remotePath: lastRecordedRemotePath });
      } else {
        logger.error(MODULE, 'No new video file found after recording — pull will fail');
      }
    } catch (findErr) {
      logger.error(MODULE, 'Could not locate recorded video on device', {
        error: findErr instanceof Error ? findErr.message : String(findErr),
      });
    }
  } catch (err) {
    logger.error(MODULE, 'Failed to stop camera recording', {
      error: err instanceof Error ? err.message : String(err),
    });
  }
}

/**
 * Pull the recorded video file from the device to a local path.
 *
 * @param remotePath - Path on the Android device (from getLastRecordedRemotePath()).
 * @param localPath  - Destination path inside the event's video directory.
 */
export async function pullVideo(remotePath: string, localPath: string): Promise<void> {
  try {
    logger.info(MODULE, 'Pulling video from device', { remotePath, localPath });
    await adbExec(['pull', remotePath, localPath], PULL_TIMEOUT_MS);
    logger.success(MODULE, 'Video pulled successfully', { localPath });
  } catch (err) {
    logger.error(MODULE, 'Failed to pull video from device', {
      error: err instanceof Error ? err.message : String(err),
      remotePath,
      localPath,
    });
  }
}
