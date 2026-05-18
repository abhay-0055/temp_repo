/**
 * IPC handlers for FR-18 — WhatsApp / Cloudflare Tunnel Credentials (Admin only).
 *
 * WA_CONFIG_GET    — returns masked display data (no plaintext secrets)
 * WA_CONFIG_SAVE   — encrypts sensitive fields and persists; restarts tunnel
 * WA_CONFIG_REVEAL — returns plaintext values for the reveal-eye UI
 * TUNNEL_STATUS    — returns current tunnel status and webhook URL
 */

import { ipcMain, IpcMainInvokeEvent } from 'electron';
import { IpcChannels } from '../../shared/ipc-channels';
import { getDb } from '../services/db';
import { requireRole } from '../services/auth';
import { logger } from '../services/logger';
import { encrypt, decrypt } from '../services/crypto-service';
import { restartTunnel, getTunnelStatus, getTunnelWebhookUrl } from '../services/tunnel-service';
import type { WhatsAppConfigDisplay, WhatsAppConfigSaveData, WhatsAppConfigReveal } from '../../shared/types';

const MODULE = 'WaConfig';

interface DbWaConfigRow {
  access_token_enc: string | null;
  phone_number_id: string | null;
  webhook_verify_token_enc: string | null;
  cf_tunnel_token_enc: string | null;
  cf_tunnel_hostname: string | null;
}

function getRow(): DbWaConfigRow {
  return getDb()
    .prepare(
      'SELECT access_token_enc, phone_number_id, webhook_verify_token_enc, cf_tunnel_token_enc, cf_tunnel_hostname FROM whatsapp_config WHERE id = 1',
    )
    .get() as DbWaConfigRow;
}

/**
 * Derives the webhook URL.
 * With Cloudflare named tunnels the public hostname is a fixed DNS record, so
 * the URL is stable regardless of whether the tunnel process is currently running.
 */
function deriveWebhookUrl(row: DbWaConfigRow): string {
  // Prefer the live URL if the tunnel is active (also derived from the hostname).
  const live = getTunnelWebhookUrl();
  if (live) return live;
  const hostname = row.cf_tunnel_hostname?.trim();
  if (!hostname) return '';
  return `https://${hostname}/webhook`;
}

// ---------------------------------------------------------------------------
// Handler registration
// ---------------------------------------------------------------------------

export function registerWhatsAppConfigHandlers(): void {
  // --- Get config (masked) ---
  ipcMain.handle(
    IpcChannels.WA_CONFIG_GET,
    (_event: IpcMainInvokeEvent, token: string): WhatsAppConfigDisplay => {
      requireRole(token, 'admin');
      const row = getRow();
      const accessTokenLength        = row.access_token_enc         ? decrypt(row.access_token_enc).length         : 0;
      const webhookVerifyTokenLength = row.webhook_verify_token_enc ? decrypt(row.webhook_verify_token_enc).length : 0;
      const cfTunnelTokenLength      = row.cf_tunnel_token_enc      ? decrypt(row.cf_tunnel_token_enc).length      : 0;
      return {
        accessTokenSet: !!row.access_token_enc,
        accessTokenLength,
        phoneNumberId: row.phone_number_id ?? '',
        webhookVerifyTokenSet: !!row.webhook_verify_token_enc,
        webhookVerifyTokenLength,
        cfTunnelTokenSet: !!row.cf_tunnel_token_enc,
        cfTunnelTokenLength,
        cfTunnelHostname: row.cf_tunnel_hostname ?? '',
        webhookUrl: deriveWebhookUrl(row),
        tunnelStatus: getTunnelStatus(),
      };
    },
  );

  // --- Save config + restart tunnel ---
  ipcMain.handle(
    IpcChannels.WA_CONFIG_SAVE,
    async (
      _event: IpcMainInvokeEvent,
      token: string,
      data: WhatsAppConfigSaveData,
    ): Promise<{ success: boolean; webhookUrl: string; error?: string }> => {
      try {
        const session = requireRole(token, 'admin');
        const userId = session.userId;

        const now = new Date().toISOString();
        const existing = getRow();

        // Encrypt sensitive fields only if a new value was provided (non-empty string).
        // Empty string = keep existing encrypted value.
        const accessTokenEnc =
          data.accessToken.trim()
            ? encrypt(data.accessToken.trim())
            : existing.access_token_enc;

        const webhookVerifyTokenEnc =
          data.webhookVerifyToken.trim()
            ? encrypt(data.webhookVerifyToken.trim())
            : existing.webhook_verify_token_enc;

        const cfTunnelTokenEnc =
          data.cfTunnelToken.trim()
            ? encrypt(data.cfTunnelToken.trim())
            : existing.cf_tunnel_token_enc;

        const phoneNumberId    = data.phoneNumberId.trim()    || existing.phone_number_id;
        const cfTunnelHostname = data.cfTunnelHostname.trim() || existing.cf_tunnel_hostname;

        getDb().prepare(`
          UPDATE whatsapp_config SET
            access_token_enc        = ?,
            phone_number_id         = ?,
            webhook_verify_token_enc = ?,
            cf_tunnel_token_enc     = ?,
            cf_tunnel_hostname      = ?,
            updated_at              = ?,
            updated_by              = ?
          WHERE id = 1
        `).run(
          accessTokenEnc,
          phoneNumberId,
          webhookVerifyTokenEnc,
          cfTunnelTokenEnc,
          cfTunnelHostname,
          now,
          userId,
        );

        logger.success(MODULE, 'WhatsApp/tunnel credentials updated — restarting tunnel');

        // Restart cloudflared with the new config (non-fatal: return error in response).
        try {
          await restartTunnel();
        } catch (tunnelErr) {
          logger.error(MODULE, 'Tunnel restart failed after credential save', {
            error: (tunnelErr as Error).message,
          });
          return {
            success: true,
            webhookUrl: deriveWebhookUrl(getRow()),
            error: `Credentials saved, but tunnel failed to start: ${(tunnelErr as Error).message}`,
          };
        }

        return {
          success: true,
          webhookUrl: deriveWebhookUrl(getRow()),
        };
      } catch (err) {
        logger.error(MODULE, 'Save WhatsApp config failed', { error: (err as Error).message });
        return { success: false, webhookUrl: '', error: (err as Error).message };
      }
    },
  );

  // --- Reveal plaintext credentials (admin only) ---
  ipcMain.handle(
    IpcChannels.WA_CONFIG_REVEAL,
    (_event: IpcMainInvokeEvent, token: string): WhatsAppConfigReveal => {
      requireRole(token, 'admin');
      const row = getRow();
      return {
        accessToken:        row.access_token_enc         ? decrypt(row.access_token_enc)         : '',
        webhookVerifyToken: row.webhook_verify_token_enc ? decrypt(row.webhook_verify_token_enc) : '',
        cfTunnelToken:      row.cf_tunnel_token_enc      ? decrypt(row.cf_tunnel_token_enc)      : '',
      };
    },
  );

  // --- Tunnel status (simple poll target) ---
  ipcMain.handle(
    IpcChannels.TUNNEL_STATUS,
    (_event: IpcMainInvokeEvent, token: string): { status: 'ACTIVE' | 'OFFLINE'; webhookUrl: string } => {
      requireRole(token, 'admin');
      return {
        status: getTunnelStatus(),
        webhookUrl: deriveWebhookUrl(getRow()),
      };
    },
  );
}
