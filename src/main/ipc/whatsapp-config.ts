/**
 * IPC handlers for FR-18 — WhatsApp / ngrok Credentials (Admin only).
 *
 * WA_CONFIG_GET  — returns masked display data (no plaintext secrets)
 * WA_CONFIG_SAVE — encrypts sensitive fields and persists; restarts ngrok tunnel
 * NGROK_STATUS   — returns current tunnel status string
 */

import { ipcMain, IpcMainInvokeEvent } from 'electron';
import { IpcChannels } from '../../shared/ipc-channels';
import { getDb } from '../services/db';
import { requireRole } from '../services/auth';
import { logger } from '../services/logger';
import { encrypt, decrypt } from '../services/crypto-service';
import { restartNgrok, getNgrokStatus, getNgrokWebhookUrl } from '../services/ngrok-service';
import type { WhatsAppConfigDisplay, WhatsAppConfigSaveData, WhatsAppConfigReveal } from '../../shared/types';

const MODULE = 'WaConfig';

interface DbWaConfigRow {
  access_token_enc: string | null;
  phone_number_id: string | null;
  webhook_verify_token_enc: string | null;
  ngrok_auth_token_enc: string | null;
  ngrok_static_domain: string | null;
}

function getRow(): DbWaConfigRow {
  return getDb()
    .prepare(
      'SELECT access_token_enc, phone_number_id, webhook_verify_token_enc, ngrok_auth_token_enc, ngrok_static_domain FROM whatsapp_config WHERE id = 1',
    )
    .get() as DbWaConfigRow;
}

/** Derives the webhook URL from the stored static domain (no tunnel required). */
function deriveWebhookUrl(row: DbWaConfigRow): string {
  const live = getNgrokWebhookUrl();
  if (live) return live;
  const domain = row.ngrok_static_domain?.trim();
  if (!domain) return '';
  const base = domain.startsWith('http') ? domain : `https://${domain}`;
  return `${base}/webhook`;
}

// ---------------------------------------------------------------------------
// Handler registration
// ---------------------------------------------------------------------------

export function registerWhatsAppConfigHandlers(): void {
  // --- Get config (masked, with lengths for accurate dot-masking) ---
  ipcMain.handle(
    IpcChannels.WA_CONFIG_GET,
    (_event: IpcMainInvokeEvent, token: string): WhatsAppConfigDisplay => {
      requireRole(token, 'admin');
      const row = getRow();
      const accessTokenLength        = row.access_token_enc         ? decrypt(row.access_token_enc).length         : 0;
      const webhookVerifyTokenLength = row.webhook_verify_token_enc ? decrypt(row.webhook_verify_token_enc).length : 0;
      const ngrokAuthTokenLength     = row.ngrok_auth_token_enc     ? decrypt(row.ngrok_auth_token_enc).length     : 0;
      return {
        accessTokenSet: !!row.access_token_enc,
        accessTokenLength,
        phoneNumberId: row.phone_number_id ?? '',
        webhookVerifyTokenSet: !!row.webhook_verify_token_enc,
        webhookVerifyTokenLength,
        ngrokAuthTokenSet: !!row.ngrok_auth_token_enc,
        ngrokAuthTokenLength,
        ngrokStaticDomain: row.ngrok_static_domain ?? '',
        webhookUrl: deriveWebhookUrl(row),
        tunnelStatus: getNgrokStatus(),
      };
    },
  );

  // --- Save config + restart ngrok ---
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

        const ngrokAuthTokenEnc =
          data.ngrokAuthToken.trim()
            ? encrypt(data.ngrokAuthToken.trim())
            : existing.ngrok_auth_token_enc;

        const phoneNumberId = data.phoneNumberId.trim() || existing.phone_number_id;
        const ngrokStaticDomain = data.ngrokStaticDomain.trim() || existing.ngrok_static_domain;

        getDb().prepare(`
          UPDATE whatsapp_config SET
            access_token_enc        = ?,
            phone_number_id         = ?,
            webhook_verify_token_enc = ?,
            ngrok_auth_token_enc    = ?,
            ngrok_static_domain     = ?,
            updated_at              = ?,
            updated_by              = ?
          WHERE id = 1
        `).run(
          accessTokenEnc,
          phoneNumberId,
          webhookVerifyTokenEnc,
          ngrokAuthTokenEnc,
          ngrokStaticDomain,
          now,
          userId,
        );

        logger.success(MODULE, 'WhatsApp/ngrok credentials updated — restarting tunnel');

        // Restart ngrok with the new config (non-fatal: return error in response)
        try {
          await restartNgrok();
        } catch (ngrokErr) {
          logger.error(MODULE, 'ngrok restart failed after credential save', {
            error: (ngrokErr as Error).message,
          });
          // Return success=true for the DB save but include the ngrok error
          return {
            success: true,
            webhookUrl: getNgrokWebhookUrl() ?? deriveWebhookUrl(getRow()),
            error: `Credentials saved, but ngrok failed to connect: ${(ngrokErr as Error).message}`,
          };
        }

        return {
          success: true,
          webhookUrl: getNgrokWebhookUrl() ?? deriveWebhookUrl(getRow()),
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
        ngrokAuthToken:     row.ngrok_auth_token_enc     ? decrypt(row.ngrok_auth_token_enc)     : '',
      };
    },
  );

  // --- Tunnel status (simple poll target) ---
  ipcMain.handle(
    IpcChannels.NGROK_STATUS,
    (_event: IpcMainInvokeEvent, token: string): { status: 'ACTIVE' | 'OFFLINE'; webhookUrl: string } => {
      requireRole(token, 'admin');
      return {
        status: getNgrokStatus(),
        webhookUrl: getNgrokWebhookUrl() ?? deriveWebhookUrl(getRow()),
      };
    },
  );
}
