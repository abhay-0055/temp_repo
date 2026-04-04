/**
 * Hardware status polling service.
 * Polls ADB, ESP32 serial port, and ngrok every 3 seconds.
 * Broadcasts HW_STATUS_UPDATE to all renderer windows on each poll.
 * Logs a transition to Activity Log whenever a device disconnects.
 */
import { execFile } from 'child_process';
import * as http from 'http';
import { BrowserWindow } from 'electron';
import { SerialPort } from 'serialport';
import type { HardwareStatus, HardwareStatusUpdate } from '../../shared/types';
import { IpcChannels } from '../../shared/ipc-channels';
import { logger } from './logger';
import { getConfiguredPortPath } from './esp32-controller';

const MODULE = 'Hardware';
const POLL_INTERVAL_MS = 3000;
const ADB_TIMEOUT_MS = 2500;
const NGROK_TIMEOUT_MS = 1500;

let pollTimer: ReturnType<typeof setInterval> | null = null;
let lastStatus: HardwareStatusUpdate = {
  adb: 'disconnected',
  esp32: 'disconnected',
  ngrok: 'disconnected',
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

function checkEsp32(): Promise<HardwareStatus> {
  return SerialPort.list()
    .then((ports) => {
      const configuredPath = getConfiguredPortPath();

      if (configuredPath) {
        // Check whether the specifically configured port is present.
        const found = ports.some((p) => p.path === configuredPath);
        return found ? ('connected' as HardwareStatus) : ('disconnected' as HardwareStatus);
      }

      // No port configured yet — fall back to detecting any USB serial adapter.
      // On Linux: /dev/ttyUSB* or /dev/ttyACM*; macOS: /dev/cu.usb*; Windows: COM*
      const usbSerial = ports.filter(
        (p) =>
          p.path.includes('ttyUSB') ||
          p.path.includes('ttyACM') ||
          /COM\d+/i.test(p.path) ||
          p.path.includes('cu.usb'),
      );
      return usbSerial.length > 0
        ? ('connected' as HardwareStatus)
        : ('disconnected' as HardwareStatus);
    })
    .catch(() => 'disconnected' as HardwareStatus);
}

function checkNgrok(): Promise<HardwareStatus> {
  return new Promise((resolve) => {
    const req = http.get(
      { hostname: '127.0.0.1', port: 4040, path: '/api/tunnels', timeout: NGROK_TIMEOUT_MS },
      (res) => {
        resolve(res.statusCode === 200 ? 'connected' : 'disconnected');
        res.resume(); // drain to free socket
      },
    );
    req.on('error', () => resolve('disconnected'));
    req.on('timeout', () => {
      req.destroy();
      resolve('disconnected');
    });
  });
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
    const [adb, esp32, ngrok] = await Promise.all([checkAdb(), checkEsp32(), checkNgrok()]);
    const next: HardwareStatusUpdate = { adb, esp32, ngrok };

    // Log each transition away from connected state (AC-16 / FR-20 requirement)
    if (lastStatus.adb === 'connected' && adb !== 'connected') {
      logger.error(MODULE, 'Android Camera (ADB) disconnected');
    }
    if (lastStatus.esp32 === 'connected' && esp32 !== 'connected') {
      logger.error(MODULE, 'ESP32 Robot Arm disconnected');
    }
    if (lastStatus.ngrok === 'connected' && ngrok !== 'connected') {
      logger.error(MODULE, 'ngrok / WhatsApp tunnel disconnected');
    }

    // Log each transition back to connected state
    if (lastStatus.adb !== 'connected' && adb === 'connected') {
      logger.success(MODULE, 'Android Camera (ADB) reconnected');
    }
    if (lastStatus.esp32 !== 'connected' && esp32 === 'connected') {
      logger.success(MODULE, 'ESP32 Robot Arm reconnected');
    }
    if (lastStatus.ngrok !== 'connected' && ngrok === 'connected') {
      logger.success(MODULE, 'ngrok / WhatsApp tunnel reconnected');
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
