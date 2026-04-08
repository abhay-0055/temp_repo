/**
 * ngrok tunnel service.
 *
 * Manages a single outbound HTTP tunnel exposing the local webhook server
 * (port 3000) to the internet via a static ngrok domain.
 *
 * Credentials are read fresh from the DB on every start so that Settings
 * changes take effect immediately without an app restart.
 */

import * as ngrok from '@ngrok/ngrok';
import { BrowserWindow } from 'electron';
import { getDb } from './db';
import { logger } from './logger';
import { decrypt } from './crypto-service';
import { IpcChannels } from '../../shared/ipc-channels';
import { getLastHardwareStatus } from './hardware-status';
import type { HardwareStatusUpdate } from '../../shared/types';

const MODULE = 'NgrokService';

interface DbNgrokConfig {
  ngrok_auth_token_enc: string | null;
  ngrok_static_domain: string | null;
}

// Active listener reference (null when tunnel is not running)
let activeListener: ngrok.Listener | null = null;

// ---------------------------------------------------------------------------
// Internal helpers
// ---------------------------------------------------------------------------

function broadcastNgrokStatus(ngrokStatus: 'connected' | 'disconnected'): void {
  // Merge with the last polled status so we don't clobber the real ADB/ESP32 state.
  const update: HardwareStatusUpdate = {
    ...getLastHardwareStatus(),
    ngrok: ngrokStatus,
  };
  BrowserWindow.getAllWindows().forEach((win) => {
    if (!win.isDestroyed()) {
      win.webContents.send(IpcChannels.HW_STATUS_UPDATE, update);
    }
  });
}

// ---------------------------------------------------------------------------
// Public API
// ---------------------------------------------------------------------------

export function getNgrokWebhookUrl(): string | null {
  if (!activeListener) return null;
  const domain = activeListener.url();
  if (!domain) return null;
  return `${domain}/webhook`;
}

export function getNgrokStatus(): 'ACTIVE' | 'OFFLINE' {
  return activeListener !== null ? 'ACTIVE' : 'OFFLINE';
}

export async function startNgrok(): Promise<void> {
  const row = getDb()
    .prepare('SELECT ngrok_auth_token_enc, ngrok_static_domain FROM whatsapp_config WHERE id = 1')
    .get() as DbNgrokConfig | undefined;

  if (!row?.ngrok_auth_token_enc || !row?.ngrok_static_domain?.trim()) {
    logger.warn(MODULE, 'ngrok credentials not configured — tunnel not started');
    return;
  }

  const authToken = decrypt(row.ngrok_auth_token_enc);
  const domain = row.ngrok_static_domain.trim();

  try {
    const listener = await ngrok.forward({
      addr: 3000,
      authtoken: authToken,
      domain,
      onStatusChange: (status: string) => {
        if (status === 'closed') {
          activeListener = null;
          logger.error(MODULE, 'ngrok tunnel disconnected', { domain });
          broadcastNgrokStatus('disconnected');
        } else if (status === 'connected') {
          logger.success(MODULE, 'ngrok tunnel reconnected', { url: listener.url() });
          broadcastNgrokStatus('connected');
        }
      },
    });

    activeListener = listener;
    logger.success(MODULE, 'ngrok tunnel started', { url: listener.url() });
    broadcastNgrokStatus('connected');
  } catch (err) {
    activeListener = null;
    logger.error(MODULE, 'Failed to start ngrok tunnel', { error: (err as Error).message });
    broadcastNgrokStatus('disconnected');
    throw err;
  }
}

export async function stopNgrok(): Promise<void> {
  if (!activeListener) return;
  const url = activeListener.url();
  try {
    await activeListener.close();
    logger.info(MODULE, 'ngrok tunnel stopped', { url });
  } catch (err) {
    logger.error(MODULE, 'Error stopping ngrok tunnel', { error: (err as Error).message });
  } finally {
    activeListener = null;
    broadcastNgrokStatus('disconnected');
  }
}

/** Stops the existing tunnel (if any) and starts a fresh one with DB credentials. */
export async function restartNgrok(): Promise<void> {
  await stopNgrok();
  await startNgrok();
}
