/**
 * FR-06 — ESP32 Robot Arm Control
 *
 * Sends named ASCII command strings to the ESP32 microcontroller over USB
 * Serial. Called twice per recording session: once at recording start, once
 * at recording stop.
 *
 * All failures are non-fatal: caught, logged to Activity Log, and never
 * propagated to the caller or session flow.
 *
 * Port path and baud rate are read from the `esp32_config` SQLite table,
 * configurable via Settings.
 */

import { SerialPort } from 'serialport';
import { logger } from './logger';
import { getDb } from './db';

const MODULE = 'ESP32';
const DEFAULT_BAUD_RATE = 115200;
/** Max ms to wait for a write to drain before giving up. */
const WRITE_TIMEOUT_MS = 5_000;

interface Esp32Config {
  portPath: string;
  baudRate: number;
}

/** Currently open port instance, kept alive between session commands. */
let activePort: SerialPort | null = null;
/** Config that was used to open `activePort`. */
let activeConfig: Esp32Config | null = null;

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

function getEsp32Config(): Esp32Config | null {
  try {
    const row = getDb()
      .prepare('SELECT port_path, baud_rate FROM esp32_config WHERE id = 1')
      .get() as { port_path: string; baud_rate: number } | undefined;
    if (!row?.port_path) return null;
    return { portPath: row.port_path, baudRate: row.baud_rate || DEFAULT_BAUD_RATE };
  } catch {
    return null;
  }
}

function configsMatch(a: Esp32Config, b: Esp32Config): boolean {
  return a.portPath === b.portPath && a.baudRate === b.baudRate;
}

function closeActivePort(): void {
  if (activePort) {
    if (activePort.isOpen) {
      activePort.close(() => { /* best-effort */ });
    }
    activePort = null;
    activeConfig = null;
  }
}

/**
 * Returns an open SerialPort for the currently configured path/baud.
 * Reuses the existing port if config hasn't changed and the port is still open.
 * Returns null (and logs) if not configured or unable to open.
 */
function getOrOpenPort(): Promise<SerialPort | null> {
  const config = getEsp32Config();

  if (!config) {
    logger.warn(MODULE, 'ESP32 serial port not configured — command skipped');
    return Promise.resolve(null);
  }

  // Reuse existing open port if config is unchanged.
  if (activePort && activeConfig && configsMatch(config, activeConfig) && activePort.isOpen) {
    return Promise.resolve(activePort);
  }

  // Config changed or port is closed — tear down the old one.
  closeActivePort();

  return new Promise<SerialPort | null>((resolve) => {
    const port = new SerialPort({ path: config.portPath, baudRate: config.baudRate, autoOpen: false });

    port.open((err) => {
      if (err) {
        logger.error(MODULE, 'Failed to open ESP32 serial port', {
          port: config.portPath,
          baudRate: config.baudRate,
          error: err.message,
        });
        resolve(null);
        return;
      }

      activePort = port;
      activeConfig = config;

      port.on('error', (portErr) => {
        logger.error(MODULE, 'ESP32 serial port error', { error: portErr.message });
        if (activePort === port) {
          activePort = null;
          activeConfig = null;
        }
      });

      port.on('close', () => {
        if (activePort === port) {
          activePort = null;
          activeConfig = null;
        }
      });

      resolve(port);
    });
  });
}

// ---------------------------------------------------------------------------
// Public API
// ---------------------------------------------------------------------------

/**
 * Send an ASCII command string verbatim to the ESP32.
 *
 * Non-fatal: all errors are caught and logged; the session is never interrupted.
 * Called at recording start and recording stop with the movement's
 * `serial_command` value from the database.
 */
export async function sendCommand(serialCommand: string): Promise<void> {
  try {
    const port = await getOrOpenPort();
    if (!port) return;

    await new Promise<void>((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error('Write timed out')), WRITE_TIMEOUT_MS);

      port.write(serialCommand, 'ascii', (writeErr) => {
        clearTimeout(timer);
        if (writeErr) {
          reject(writeErr);
        } else {
          resolve();
        }
      });
    });

    logger.success(MODULE, 'ESP32 command sent', { command: serialCommand });
  } catch (err) {
    logger.error(MODULE, 'Failed to send ESP32 command', {
      command: serialCommand,
      error: err instanceof Error ? err.message : String(err),
    });
  }
}

/**
 * Cleanly close the serial port.
 * Called on app quit to avoid leaving the port handle dangling.
 */
export function closeEsp32Port(): void {
  closeActivePort();
  logger.info(MODULE, 'ESP32 serial port closed');
}

/**
 * Returns the configured serial port path, used by the hardware status poller
 * to check whether the specific configured port is available.
 */
export function getConfiguredPortPath(): string | null {
  return getEsp32Config()?.portPath ?? null;
}
