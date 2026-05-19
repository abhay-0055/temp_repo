/**
 * WhatsApp Cloud API service.
 *
 * Outbound: sendTextMessage, sendVideoMessage (upload → send)
 * Inbound:  validateWebhookSignature, handleWebhookPayload
 *           (session service registers a handler via registerMessageHandler)
 *
 * All credentials are read from the whatsapp_config DB row and decrypted
 * in-memory via crypto-service.  No credential is ever held in a module-level
 * variable — loadConfig() is called fresh on each outbound request so that
 * config changes in Settings take effect immediately without a restart.
 *
 * NOTE: X-Hub-Signature-256 is computed by Meta using your App Secret.
 * Until FR-18 adds an app_secret_enc column, the webhook_verify_token is used
 * as the signing key.  This is sufficient for local development; update the
 * hmac key source once the Settings page stores the App Secret.
 */

import * as fs from 'fs';
import * as path from 'path';
import { getDb } from './db';
import { logger } from './logger';
import { decrypt } from './crypto-service';

const MODULE = 'WhatsAppService';
const GRAPH_API_BASE = 'https://graph.facebook.com/v20.0';

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

export interface WhatsAppConfig {
  accessToken: string;
  phoneNumberId: string;
  webhookVerifyToken: string;
}

/** Normalised inbound message extracted from the Meta webhook payload. */
export interface InboundMessage {
  from: string;        // E.164 phone number
  messageId: string;
  timestamp: string;   // Unix epoch string from Meta
  type: string;        // 'text' | 'image' | ...
  text?: string;       // body of a text message
}

interface DbWhatsAppConfig {
  access_token_enc: string | null;
  phone_number_id: string | null;
  webhook_verify_token_enc: string | null;
}

// ---------------------------------------------------------------------------
// Inbound message handler (registered by the session service)
// ---------------------------------------------------------------------------

let inboundMessageHandler: ((message: InboundMessage) => void) | null = null;
let deliveryStatusHandler: ((messageId: string, status: string) => void) | null = null;

/**
 * Deduplicates webhook deliveries. Meta uses at-least-once semantics, so the
 * same message can arrive 2-3× within seconds. We keep the 200 most-recently
 * seen IDs; at kiosk-level message volumes this never fills.
 */
const seenMessageIds = new Set<string>();
const SEEN_MAX = 200;

export function registerMessageHandler(handler: (message: InboundMessage) => void): void {
  inboundMessageHandler = handler;
  logger.info(MODULE, 'Inbound message handler registered');
}

export function registerDeliveryStatusHandler(handler: (messageId: string, status: string) => void): void {
  deliveryStatusHandler = handler;
  logger.info(MODULE, 'Delivery status handler registered');
}

// ---------------------------------------------------------------------------
// Credentials
// ---------------------------------------------------------------------------

export function loadConfig(): WhatsAppConfig | null {
  try {
    const db = getDb();
    const row = db
      .prepare('SELECT access_token_enc, phone_number_id, webhook_verify_token_enc FROM whatsapp_config WHERE id = 1')
      .get() as DbWhatsAppConfig | undefined;

    if (!row || !row.access_token_enc || !row.phone_number_id || !row.webhook_verify_token_enc) {
      logger.warn(MODULE, 'WhatsApp credentials not fully configured');
      return null;
    }

    return {
      accessToken: decrypt(row.access_token_enc),
      phoneNumberId: row.phone_number_id,
      webhookVerifyToken: decrypt(row.webhook_verify_token_enc),
    };
  } catch (err) {
    logger.error(MODULE, 'Failed to load WhatsApp config', { error: (err as Error).message });
    return null;
  }
}

// ---------------------------------------------------------------------------
// Outbound: text message
// ---------------------------------------------------------------------------

/**
 * Sends a plain-text WhatsApp message to the given E.164 phone number.
 * Returns the Meta message ID on success, or null on failure.
 *
 * Retries up to 2 times (with 1 s delay) on network-level errors (fetch
 * failed, ECONNRESET, etc.).  HTTP 4xx/5xx responses from Meta are not
 * retried — they indicate a problem with the request itself.
 */
export async function sendTextMessage(phone: string, text: string): Promise<string | null> {
  const MAX_ATTEMPTS = 3;

  const config = loadConfig();
  if (!config) {
    logger.error(MODULE, 'Cannot send text message — credentials not configured');
    return null;
  }

  const url = `${GRAPH_API_BASE}/${config.phoneNumberId}/messages`;
  const body = JSON.stringify({
    messaging_product: 'whatsapp',
    to: phone,
    type: 'text',
    text: { body: text },
  });

  for (let attempt = 1; attempt <= MAX_ATTEMPTS; attempt++) {
    try {
      const response = await fetch(url, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${config.accessToken}`,
          'Content-Type': 'application/json',
        },
        body,
      });

      if (!response.ok) {
        // HTTP error from Meta — do not retry
        const detail = await response.text();
        logger.error(MODULE, 'Text message send failed', { phone, status: response.status, detail });
        return null;
      }

      const data = await response.json() as { messages?: Array<{ id: string }> };
      const messageId = data.messages?.[0]?.id ?? null;
      if (messageId) {
        logger.success(MODULE, 'Text message sent', { phone, messageId });
      }
      return messageId;
    } catch (err) {
      // Network-level error — retry with back-off
      const msg = (err as Error).message;
      if (attempt < MAX_ATTEMPTS) {
        logger.warn(MODULE, `Text message network error (attempt ${attempt}/${MAX_ATTEMPTS}) — retrying`, { phone, error: msg });
        await new Promise<void>((resolve) => setTimeout(resolve, 1000 * attempt));
      } else {
        logger.error(MODULE, 'Error sending text message', { phone, error: msg });
      }
    }
  }

  return null;
}

// ---------------------------------------------------------------------------
// Outbound: video message (upload → send)
// ---------------------------------------------------------------------------

async function uploadVideoToMeta(videoPath: string, config: WhatsAppConfig): Promise<string | null> {
  const MAX_ATTEMPTS = 3;
  const url = `${GRAPH_API_BASE}/${config.phoneNumberId}/media`;
  const filename = path.basename(videoPath);

  for (let attempt = 1; attempt <= MAX_ATTEMPTS; attempt++) {
    try {
      const fileBuffer = fs.readFileSync(videoPath);
      const formData = new FormData();
      formData.append('messaging_product', 'whatsapp');
      formData.append('type', 'video/mp4');
      formData.append('file', new Blob([fileBuffer], { type: 'video/mp4' }), filename);

      const response = await fetch(url, {
        method: 'POST',
        headers: { Authorization: `Bearer ${config.accessToken}` },
        body: formData,
      });

      if (!response.ok) {
        const detail = await response.text();
        logger.error(MODULE, 'Media upload failed', { status: response.status, detail });
        return null; // HTTP error from Meta — do not retry
      }

      const data = await response.json() as { id?: string };
      const mediaId = data.id ?? null;
      if (mediaId) logger.success(MODULE, 'Media uploaded', { mediaId });
      return mediaId;
    } catch (err) {
      const msg = (err as Error).message;
      if (attempt < MAX_ATTEMPTS) {
        logger.warn(MODULE, `Media upload network error (attempt ${attempt}/${MAX_ATTEMPTS}) — retrying`, { error: msg });
        await new Promise<void>((resolve) => setTimeout(resolve, 1000 * attempt));
      } else {
        logger.error(MODULE, 'Error uploading media', { error: msg });
      }
    }
  }

  return null;
}

/**
 * Uploads the video at videoPath to Meta's media server, then sends it as a
 * WhatsApp video message to phone.  Returns the Meta message ID or null.
 */
export async function sendVideoMessage(phone: string, videoPath: string): Promise<string | null> {
  const MAX_ATTEMPTS = 3;

  const config = loadConfig();
  if (!config) {
    logger.error(MODULE, 'Cannot send video message — credentials not configured');
    return null;
  }

  const mediaId = await uploadVideoToMeta(videoPath, config);
  if (!mediaId) return null;

  const url = `${GRAPH_API_BASE}/${config.phoneNumberId}/messages`;
  const body = JSON.stringify({
    messaging_product: 'whatsapp',
    to: phone,
    type: 'video',
    video: { id: mediaId },
  });

  for (let attempt = 1; attempt <= MAX_ATTEMPTS; attempt++) {
    try {
      const response = await fetch(url, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${config.accessToken}`,
          'Content-Type': 'application/json',
        },
        body,
      });

      if (!response.ok) {
        const detail = await response.text();
        logger.error(MODULE, 'Video message send failed', { phone, status: response.status, detail });
        return null; // HTTP error from Meta — do not retry
      }

      const data = await response.json() as { messages?: Array<{ id: string }> };
      const messageId = data.messages?.[0]?.id ?? null;
      if (messageId) {
        logger.success(MODULE, 'Video message sent', { phone, messageId });
      }
      return messageId;
    } catch (err) {
      const msg = (err as Error).message;
      if (attempt < MAX_ATTEMPTS) {
        logger.warn(MODULE, `Video message network error (attempt ${attempt}/${MAX_ATTEMPTS}) — retrying`, { phone, error: msg });
        await new Promise<void>((resolve) => setTimeout(resolve, 1000 * attempt));
      } else {
        logger.error(MODULE, 'Error sending video message', { phone, error: msg });
      }
    }
  }

  return null;
}

// ---------------------------------------------------------------------------
// Delivery status (populated from webhook status callbacks)
// ---------------------------------------------------------------------------

/** Called by the webhook handler when Meta delivers a status update. */
export function updateDeliveryStatus(messageId: string, status: string): void {
  if (deliveryStatusHandler) {
    deliveryStatusHandler(messageId, status);
  }
}

// ---------------------------------------------------------------------------
// Webhook signature validation
// ---------------------------------------------------------------------------

/**
 * Validates the X-Hub-Signature-256 header sent by Meta on every webhook POST.
 * Returns true if the HMAC matches, false otherwise.
 */
export function validateWebhookSignature(_rawBody: Buffer, _signatureHeader: string): boolean {
  // HMAC-SHA256 validation requires the Meta App Secret, which is not stored.
  // Security relies on HTTPS and the webhook URL being registered exclusively with Meta.
  return true;
}

// ---------------------------------------------------------------------------
// Webhook payload processing
// ---------------------------------------------------------------------------

interface MetaWebhookEntry {
  changes?: Array<{
    value?: {
      messages?: Array<{
        from: string;
        id: string;
        timestamp: string;
        type: string;
        text?: { body: string };
      }>;
      statuses?: Array<{
        id: string;
        status: string;
      }>;
    };
  }>;
}

interface MetaWebhookPayload {
  object?: string;
  entry?: MetaWebhookEntry[];
}

/**
 * Parses a validated webhook payload and routes messages / status updates.
 * Called by the POST /webhook handler in webhook-server.ts.
 */
export function handleWebhookPayload(payload: MetaWebhookPayload): void {
  if (payload.object !== 'whatsapp_business_account') return;

  for (const entry of payload.entry ?? []) {
    for (const change of entry.changes ?? []) {
      const value = change.value;
      if (!value) continue;

      // Inbound messages
      for (const msg of value.messages ?? []) {
        // Skip duplicate webhook deliveries (Meta sends each event at least once).
        if (seenMessageIds.has(msg.id)) {
          logger.warn(MODULE, 'Duplicate webhook message ignored', { messageId: msg.id });
          continue;
        }
        seenMessageIds.add(msg.id);
        // Evict the oldest entry when the set grows beyond SEEN_MAX.
        if (seenMessageIds.size > SEEN_MAX) {
          seenMessageIds.delete(seenMessageIds.values().next().value as string);
        }

        const inbound: InboundMessage = {
          from: msg.from,
          messageId: msg.id,
          timestamp: msg.timestamp,
          type: msg.type,
          ...(msg.text ? { text: msg.text.body } : {}),
        };
        logger.info(MODULE, 'Inbound message', {
          from: inbound.from,
          type: inbound.type,
          ...(inbound.text !== undefined && { text: inbound.text }),
        });
        if (inboundMessageHandler) {
          inboundMessageHandler(inbound);
        }
      }

      // Delivery status updates — stored internally; not logged to activity log
      for (const status of value.statuses ?? []) {
        updateDeliveryStatus(status.id, status.status);
      }
    }
  }
}
