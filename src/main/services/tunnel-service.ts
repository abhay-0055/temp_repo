/**
 * Cloudflare Tunnel service — replaces ngrok.
 *
 * Spawns the `cloudflared` system binary as a child process to expose the
 * local webhook server (port 3000) to the internet via a named Cloudflare
 * tunnel.
 *
 * Prerequisites:
 *   Install cloudflared: https://developers.cloudflare.com/cloudflare-one/connections/connect-networks/downloads/
 *   Create a named tunnel in Cloudflare Zero Trust dashboard and copy the
 *   tunnel token. Set a DNS CNAME for the public hostname pointing at the
 *   tunnel (done once in the Cloudflare dashboard).
 *
 * Credentials stored in DB:
 *   cf_tunnel_token_enc — the tunnel token (encrypted via safeStorage)
 *   cf_tunnel_hostname  — the public hostname, e.g. booth.example.com (plain text)
 *
 * Status propagation: stderr is parsed for cloudflared JSON log lines.
 * On connection: setTunnelStatus('connected') → HW_STATUS_UPDATE broadcast.
 * On exit/error: setTunnelStatus('disconnected') → HW_STATUS_UPDATE broadcast.
 */

import { spawn, ChildProcess } from 'child_process';
import { getDb } from './db';
import { logger } from './logger';
import { decrypt } from './crypto-service';
import { setTunnelStatus } from './hardware-status';

const MODULE = 'CloudflareTunnel';

interface DbCfConfig {
  cf_tunnel_token_enc: string | null;
  cf_tunnel_hostname: string | null;
}

let tunnelProcess: ChildProcess | null = null;
let isConnected = false;
let configuredHostname: string | null = null;

// ---------------------------------------------------------------------------
// Internal helpers
// ---------------------------------------------------------------------------

/**
 * Parse a single line of cloudflared output (JSON or plain text).
 * Sets isConnected and broadcasts when a successful connection is logged.
 */
function parseTunnelLog(line: string): void {
  try {
    const log = JSON.parse(line) as { level?: string; msg?: string };
    const msg = (log.msg ?? '').toLowerCase();

    if (
      msg.includes('registered tunnel connection') ||
      msg.includes('connection registered')
    ) {
      if (!isConnected) {
        isConnected = true;
        logger.success(MODULE, 'Cloudflare tunnel connected', { hostname: configuredHostname });
        setTunnelStatus('connected');
      }
    }

    if ((log.level === 'error' || log.level === 'fatal') && log.msg) {
      logger.error(MODULE, `cloudflared: ${log.msg}`);
    }
  } catch {
    // Not JSON — older cloudflared versions emit plain text
    const lower = line.toLowerCase();
    if (
      lower.includes('registered tunnel connection') ||
      lower.includes('connection registered')
    ) {
      if (!isConnected) {
        isConnected = true;
        logger.success(MODULE, 'Cloudflare tunnel connected', { hostname: configuredHostname });
        setTunnelStatus('connected');
      }
    }
  }
}

// ---------------------------------------------------------------------------
// Public API
// ---------------------------------------------------------------------------

/**
 * Returns the public webhook URL derived from the configured hostname.
 * With Cloudflare named tunnels the hostname is a fixed DNS record, so the
 * URL is stable regardless of whether the tunnel process is currently running.
 */
export function getTunnelWebhookUrl(): string | null {
  if (!configuredHostname) return null;
  return `https://${configuredHostname}/webhook`;
}

export function getTunnelStatus(): 'ACTIVE' | 'OFFLINE' {
  return isConnected ? 'ACTIVE' : 'OFFLINE';
}

/**
 * Spawn cloudflared and begin the tunnel.
 *
 * Reads credentials fresh from the DB so that Settings changes take effect
 * immediately without an app restart.
 *
 * Resolves once the process has spawned (connection is confirmed
 * asynchronously via stderr parsing).  Rejects if cloudflared is not on PATH
 * (ENOENT) so the caller can surface a clear error message.
 */
export function startTunnel(): Promise<void> {
  return new Promise<void>((resolve, reject) => {
    if (tunnelProcess) {
      resolve();
      return;
    }

    const row = getDb()
      .prepare('SELECT cf_tunnel_token_enc, cf_tunnel_hostname FROM whatsapp_config WHERE id = 1')
      .get() as DbCfConfig | undefined;

    if (!row?.cf_tunnel_token_enc) {
      logger.warn(MODULE, 'Cloudflare tunnel token not configured — tunnel not started');
      resolve();
      return;
    }

    const token = decrypt(row.cf_tunnel_token_enc);
    configuredHostname = row.cf_tunnel_hostname?.trim() || null;

    const proc = spawn(
      'cloudflared',
      ['tunnel', 'run', '--token', token],
      { stdio: ['ignore', 'ignore', 'pipe'] },
    );
    tunnelProcess = proc;

    let settled = false;
    const resolveOnce = (): void => {
      if (!settled) { settled = true; resolve(); }
    };
    const rejectOnce = (err: Error): void => {
      if (!settled) { settled = true; reject(err); }
    };

    proc.once('error', (err: NodeJS.ErrnoException) => {
      tunnelProcess = null;
      isConnected = false;
      setTunnelStatus('disconnected');
      if (err.code === 'ENOENT') {
        const msg =
          'cloudflared not found on PATH — install it from ' +
          'https://developers.cloudflare.com/cloudflare-one/connections/connect-networks/downloads/';
        logger.error(MODULE, msg);
        rejectOnce(new Error(msg));
      } else {
        logger.error(MODULE, 'cloudflared process error', { error: err.message });
        rejectOnce(err);
      }
    });

    proc.stderr?.on('data', (chunk: Buffer) => {
      // First data from stderr confirms the process is alive.
      resolveOnce();
      for (const line of chunk.toString().split('\n')) {
        const trimmed = line.trim();
        if (trimmed) parseTunnelLog(trimmed);
      }
    });

    proc.on('exit', (code, signal) => {
      // Only handle unexpected exits (not triggered by stopTunnel).
      if (tunnelProcess !== proc) return;
      tunnelProcess = null;
      const wasConnected = isConnected;
      isConnected = false;
      setTunnelStatus('disconnected');
      if (wasConnected) {
        logger.error(MODULE, 'Cloudflare tunnel disconnected unexpectedly', { code, signal });
      } else {
        logger.error(MODULE, 'cloudflared exited before tunnel connected', { code, signal });
      }
      resolveOnce();
    });

    // Resolve after a tick if no ENOENT error fired (process started successfully).
    setImmediate(resolveOnce);
  });
}

/**
 * Gracefully stop the cloudflared process (SIGTERM → 3 s → SIGKILL).
 * Sets tunnel status to disconnected immediately so the dashboard badge
 * updates without waiting for the process to exit.
 */
export async function stopTunnel(): Promise<void> {
  const proc = tunnelProcess;
  if (!proc) return;

  tunnelProcess = null;
  isConnected = false;
  setTunnelStatus('disconnected');
  logger.info(MODULE, 'Stopping Cloudflare tunnel');

  return new Promise<void>((resolve) => {
    const killTimer = setTimeout(() => {
      try { proc.kill('SIGKILL'); } catch { /* already dead */ }
      resolve();
    }, 3_000);

    proc.once('exit', () => {
      clearTimeout(killTimer);
      resolve();
    });

    try {
      proc.kill('SIGTERM');
    } catch {
      clearTimeout(killTimer);
      resolve();
    }
  });
}

/** Stops the existing tunnel (if any) and starts a fresh one with DB credentials. */
export async function restartTunnel(): Promise<void> {
  await stopTunnel();
  await startTunnel();
}
