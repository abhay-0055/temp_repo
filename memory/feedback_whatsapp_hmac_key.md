---
name: WhatsApp HMAC signing key — pending fix in FR-18
description: webhook_verify_token is currently used as the X-Hub-Signature-256 HMAC key instead of the proper App Secret; fix when FR-18 adds app_secret_enc column
type: project
---

`validateWebhookSignature` in `src/main/services/whatsapp-service.ts` uses `webhookVerifyToken` as the HMAC-SHA256 signing key for `X-Hub-Signature-256` validation.

**Why:** The `whatsapp_config` DB table has no `app_secret_enc` column yet, so the actual Meta App Secret cannot be stored or retrieved. `webhook_verify_token` is used as a temporary stand-in.

**How to apply:** When implementing FR-18 (Settings → WhatsApp Credentials), add an `app_secret_enc` column to the `whatsapp_config` table and update `loadConfig()` + `validateWebhookSignature()` in `whatsapp-service.ts` to use the decrypted App Secret as the HMAC key instead.
