/**
 * FR-05 — ADB Camera Control
 *
 * Provides startRecording(), stopRecording(), and pullVideo() to control an
 * Android phone connected over USB. All operations are non-fatal: failures are
 * logged to the Activity Log and never throw or crash the app.
 *
 * ADB is invoked as a child_process (execFile / spawn) — no native bindings.
 * Recording duration is read from the active event config (default 8 s).
 */

import { execFile, spawn, ChildProcess } from 'child_process';
import { logger } from './logger';
import { getDb } from './db';

const MODULE = 'ADB';
const ADB_CMD = 'adb';

/** Path where screenrecord writes the file on the Android device. */
export const REMOTE_VIDEO_PATH = '/sdcard/DCIM/videobooth_recording.mp4';

const DEFAULT_DURATION_S = 8;
/** Timeout for short ADB shell commands (rm, pkill, etc.). */
const SHELL_TIMEOUT_MS = 10_000;
/** Timeout for adb pull — generous to handle large files over USB. */
const PULL_TIMEOUT_MS = 60_000;

/** Reference to the running screenrecord process, kept so we can signal it on stop. */
let recordingProcess: ChildProcess | null = null;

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

/** Wraps execFile in a Promise; resolves on success, rejects on non-zero exit. */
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
 * Start recording video on the connected Android device.
 * Uses `adb shell screenrecord` with a time-limit equal to the active event's
 * recording duration. The process reference is stored so stopRecording() can
 * signal it early if needed.
 *
 * AC-04: must start within 2 s of countdown completing — caller is responsible
 * for invoking this immediately after the countdown.
 */
export async function startRecording(): Promise<void> {
  try {
    if (recordingProcess) {
      logger.warn(MODULE, 'startRecording called while a recording is already in progress — ignoring');
      return;
    }

    const durationS = getActiveEventDurationS();
    logger.info(MODULE, 'Starting ADB recording', { durationS, remotePath: REMOTE_VIDEO_PATH });

    // Remove any leftover file from a previous session so the pull is unambiguous.
    try {
      await adbExec(['shell', 'rm', '-f', REMOTE_VIDEO_PATH], SHELL_TIMEOUT_MS);
    } catch {
      // Non-fatal: the file may not exist; screenrecord will overwrite anyway.
    }

    // screenrecord blocks until --time-limit expires or the process is killed.
    // We spawn (not execFile) so we can hold the process reference for stopRecording().
    recordingProcess = spawn(ADB_CMD, [
      'shell',
      'screenrecord',
      '--time-limit', String(durationS),
      REMOTE_VIDEO_PATH,
    ]);

    recordingProcess.on('error', (err) => {
      logger.error(MODULE, 'ADB recording process error', { error: err.message });
      recordingProcess = null;
    });

    recordingProcess.on('close', (code) => {
      if (code !== 0 && code !== null) {
        logger.error(MODULE, 'ADB recording process exited with non-zero code', { code });
      }
      recordingProcess = null;
    });

    logger.success(MODULE, 'ADB recording started');
  } catch (err) {
    recordingProcess = null;
    logger.error(MODULE, 'Failed to start ADB recording', {
      error: err instanceof Error ? err.message : String(err),
    });
  }
}

/**
 * Stop an in-progress recording.
 * Sends SIGINT to the screenrecord process (which causes it to flush and save
 * the file before exiting), then confirms via `adb shell pkill` in case the
 * local process reference is stale.
 */
export async function stopRecording(): Promise<void> {
  try {
    if (recordingProcess) {
      // SIGINT tells screenrecord to stop cleanly and save the file.
      recordingProcess.kill('SIGINT');
      recordingProcess = null;
    }

    // Belt-and-suspenders: kill via adb in case the process handle was lost
    // (e.g. after app restart). Errors here are ignored — the process may
    // already have exited naturally after the time-limit.
    try {
      await adbExec(['shell', 'pkill', '-SIGINT', '-f', 'screenrecord'], SHELL_TIMEOUT_MS);
    } catch {
      // screenrecord may not be running — that's fine.
    }

    // Brief pause to let screenrecord flush the MP4 atoms to the file.
    await new Promise<void>((resolve) => setTimeout(resolve, 500));

    logger.success(MODULE, 'ADB recording stopped');
  } catch (err) {
    logger.error(MODULE, 'Failed to stop ADB recording', {
      error: err instanceof Error ? err.message : String(err),
    });
  }
}

/**
 * Pull the recorded video file from the device to a local path.
 *
 * @param remotePath - Path on the Android device (typically REMOTE_VIDEO_PATH).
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
