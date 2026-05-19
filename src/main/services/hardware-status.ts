/**
 * Hardware status polling service.
 * Polls ADB and ESP32 every 3 seconds; tunnel status is push-based via setTunnelStatus().
 * Broadcasts HW_STATUS_UPDATE to all renderer windows on each poll.
 * Logs a transition to Activity Log whenever a device disconnects.
 */
import { execFile } from 'child_process';
import { BrowserWindow } from 'electron';
import type { HardwareStatus, HardwareStatusUpdate } from '../../shared/types';
import { IpcChannels } from '../../shared/ipc-channels';
import { logger } from './logger';
import { pingEsp32 } from './esp32-controller';

const MODULE = 'Hardware';
const POLL_INTERVAL_MS = 3000;
const ADB_TIMEOUT_MS = 5000;
// ADB is polled less frequently than ESP32 to avoid triggering USB
// re-enumeration on Linux.  Every 5th cycle = ~15 s.
const ADB_POLL_EVERY_N = 5;

let pollTimer: ReturnType<typeof setInterval> | null = null;
let pollCount = 0;
let lastAdbStatus: HardwareStatus = 'disconnected';
let lastStatus: HardwareStatusUpdate = {
  adb: 'disconnected',
  esp32: 'disconnected',
  tunnel: 'disconnected',
};

// ---------------------------------------------------------------------------
// Individual checks
// ---------------------------------------------------------------------------

function checkAdb(): Promise<HardwareStatus> {
  return new Promise((resolve) => {
    execFile('adb', ['devices'], { timeout: ADB_TIMEOUT_MS }, (error, stdout) => {
      if (error) {
        resolve('disconnected');
        return;
      }
      // Output format: "List of devices attached\n<serial>\tdevice\n..."
      const deviceLines = stdout
        .split('\n')
        .slice(1) // skip header
        .filter((l) => l.trim() !== '');
      const connected = deviceLines.some((l) => l.endsWith('\tdevice'));
      resolve(connected ? 'connected' : 'disconnected');
    });
  });
}

async function checkEsp32(): Promise<HardwareStatus> {
  const reachable = await pingEsp32();
  return reachable ? 'connected' : 'disconnected';
}

/**
 * Called by tunnel-service whenever the Cloudflare tunnel connects or disconnects.
 * Updates lastStatus and immediately broadcasts to all windows.
 */
export function setTunnelStatus(status: HardwareStatus): void {
  lastStatus = { ...lastStatus, tunnel: status };
  broadcast(lastStatus);
}

// ---------------------------------------------------------------------------
// Broadcast + poll loop
// ---------------------------------------------------------------------------

function broadcast(update: HardwareStatusUpdate): void {
  BrowserWindow.getAllWindows().forEach((win) => {
    if (!win.isDestroyed()) {
      win.webContents.send(IpcChannels.HW_STATUS_UPDATE, update);
    }
  });
}

async function poll(): Promise<void> {
  try {
    pollCount++;
    const checkAdbThisCycle = pollCount % ADB_POLL_EVERY_N === 1;
    const [adb, esp32] = await Promise.all([
      checkAdbThisCycle ? checkAdb() : Promise.resolve(lastAdbStatus),
      checkEsp32(),
    ]);
    if (checkAdbThisCycle) lastAdbStatus = adb;
    const next: HardwareStatusUpdate = { adb, esp32, tunnel: lastStatus.tunnel };

    // Log each transition away from connected state (AC-16 / FR-20 requirement)
    if (lastStatus.adb === 'connected' && adb !== 'connected') {
      logger.error(MODULE, 'Android Camera (ADB) disconnected');
    }
    if (lastStatus.esp32 === 'connected' && esp32 !== 'connected') {
      logger.error(MODULE, 'ESP32 Robot Arm disconnected');
    }

    // Log each transition back to connected state
    if (lastStatus.adb !== 'connected' && adb === 'connected') {
      logger.success(MODULE, 'Android Camera (ADB) reconnected');
    }
    if (lastStatus.esp32 !== 'connected' && esp32 === 'connected') {
      logger.success(MODULE, 'ESP32 Robot Arm reconnected');
    }

    lastStatus = next;
    broadcast(next);
  } catch (err) {
    logger.error(MODULE, 'Hardware status poll failed', {
      error: err instanceof Error ? err.message : String(err),
    });
  }
}

export function startHardwarePolling(): void {
  void poll(); // run immediately so first broadcast happens before the first interval
  pollTimer = setInterval(() => { void poll(); }, POLL_INTERVAL_MS);
}

export function stopHardwarePolling(): void {
  if (pollTimer) {
    clearInterval(pollTimer);
    pollTimer = null;
  }
}

/** Returns the most recently polled hardware status (used to seed Dashboard on load). */
export function getLastHardwareStatus(): HardwareStatusUpdate {
  return { ...lastStatus };
}
