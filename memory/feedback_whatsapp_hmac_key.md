---
name: WhatsApp webhook signature — no HMAC validation
description: Webhook signature validation is intentionally skipped; App Secret is not stored. Security relies on HTTPS + registered webhook URL.
type: project
---

`validateWebhookSignature` in `src/main/services/whatsapp-service.ts` always returns `true`.

**Why:** The Meta App Secret is required for HMAC-SHA256 validation of `X-Hub-Signature-256`, but the operator cannot enter it into the app. Security relies on HTTPS and the webhook URL being registered exclusively with Meta.

**How to apply:** Do not add App Secret storage or HMAC validation unless the user explicitly asks for it. The three credentials in use are: Access Token, Phone Number ID, Webhook Verify Token.
