/**
 * FR-06 — ESP32 Robot Arm Control
 *
 * Sends HTTP GET requests to the ESP32 microcontroller over WiFi.
 * The ESP32 hosts a lightweight HTTP server and controls a relay module
 * that triggers pre-programmed Doosan Robot arm movements.
 *
 * Protocol:
 *   GET http://<host>:<port>/ping             — health check
 *   GET http://<host>:<port>/trigger?cmd=<x>  — activate relay for movement <x>
 *
 * All failures are non-fatal: caught, logged, and never propagated to the
 * caller or session flow.
 */

import { logger } from './logger';
import { getDb } from './db';

const MODULE = 'ESP32';
const REQUEST_TIMEOUT_MS = 5_000;

interface Esp32Config {
  host: string;
  port: number;
}

function getEsp32Config(): Esp32Config | null {
  try {
    const row = getDb()
      .prepare('SELECT host, port FROM esp32_config WHERE id = 1')
      .get() as { host: string; port: number } | undefined;
    if (!row?.host) return null;
    return { host: row.host, port: row.port || 80 };
  } catch {
    return null;
  }
}

function buildUrl(config: Esp32Config, path: string): string {
  return `http://${config.host}:${config.port}${path}`;
}

async function httpGet(url: string): Promise<Response> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);
  try {
    return await fetch(url, { signal: controller.signal });
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Send a command to the ESP32 via HTTP.
 * The command string is URL-encoded and sent as the `cmd` query parameter.
 *
 * Non-fatal: all errors are caught and logged.
 * Called at recording start and recording stop with the movement's
 * `serial_command` value from the database.
 */
export async function sendCommand(command: string): Promise<void> {
  try {
    const config = getEsp32Config();
    if (!config) {
      logger.warn(MODULE, 'ESP32 not configured — command skipped');
      return;
    }

    const url = buildUrl(config, `/trigger?cmd=${encodeURIComponent(command)}`);
    const res = await httpGet(url);

    if (res.ok) {
      logger.success(MODULE, 'ESP32 command sent', { command });
    } else {
      logger.error(MODULE, 'ESP32 command rejected', { command, status: res.status });
    }
  } catch (err) {
    logger.error(MODULE, 'Failed to send ESP32 command', {
      command,
      error: err instanceof Error ? err.message : String(err),
    });
  }
}

/**
 * Ping the ESP32 to check reachability.
 * Used by the hardware status poller.
 */
export async function pingEsp32(): Promise<boolean> {
  const config = getEsp32Config();
  if (!config) return false;

  try {
    const res = await httpGet(buildUrl(config, '/ping'));
    return res.ok;
  } catch {
    return false;
  }
}

/**
 * Returns the configured ESP32 host, or null if not configured.
 * Used by hardware-status to determine whether to poll.
 */
export function getConfiguredHost(): string | null {
  return getEsp32Config()?.host ?? null;
}
