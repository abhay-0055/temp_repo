# FR-18 — WhatsApp Credentials

## Requirement
Admin manages WhatsApp Cloud API credentials and Cloudflare Tunnel configuration.
Changes take effect immediately — the tunnel process restarts on save.

## Inputs
| Field | Notes |
|---|---|
| WhatsApp Access Token | Bearer token for outbound API calls |
| Phone Number ID | Meta Phone Number ID |
| Webhook Verify Token | Used to validate Meta's GET verification request |
| Cloudflare Tunnel Token | Single credential for the named tunnel (`cloudflared tunnel run --token <TOKEN>`) |
| Public Hostname | The stable CNAME hostname configured once in the Cloudflare dashboard (e.g. `videobooth.example.com`) |

## Outputs
- All sensitive fields stored encrypted (AES-256-GCM) in SQLite `whatsapp_config` table
- Cloudflare tunnel process restarted with new token on save
- Webhook URL shown read-only in the UI (`https://<hostname>/webhook`) — never changes between restarts

## DB Columns (`whatsapp_config` table)
| Column | Type | Notes |
|---|---|---|
| `access_token_enc` | TEXT | Encrypted bearer token |
| `phone_number_id` | TEXT | Plaintext |
| `webhook_verify_token_enc` | TEXT | Encrypted |
| `cf_tunnel_token_enc` | TEXT | Encrypted Cloudflare tunnel token |
| `cf_tunnel_hostname` | TEXT | Plaintext public hostname (e.g. `videobooth.example.com`) |

## Tunnel Architecture

`tunnel-service.ts` spawns `cloudflared tunnel run --token <TOKEN>` as a child process and detects connection by parsing JSON log lines from stderr for `"Registered tunnel connection"`. On shutdown (`app.on('will-quit')`), it sends SIGTERM → waits 3 s → SIGKILL to prevent zombie processes.

Key decisions:
- **System binary, not npm package** — consistent with how `adb` and `ffmpeg` are managed; no third-party npm wrapper. Users install `cloudflared` from Cloudflare's official download page.
- **Fixed webhook URL** — Cloudflare named tunnels use a DNS CNAME configured once in the Cloudflare dashboard. The public URL never changes when the tunnel restarts, so Meta's webhook registration never needs updating.
- **Single credential** — one tunnel token, versus ngrok's auth token + static domain pair.
- **ENOENT rejection** — `startTunnel()` rejects with a clear "cloudflared not on PATH" message when the binary is missing, surfaced as an inline error in the Settings UI.
- **`ngrok-service.ts` retained as a re-export shim** — imports from `tunnel-service.ts`; no `@ngrok/ngrok` dependency remains.

## Implementation Note — Webhook Signature Validation
`validateWebhookSignature` in `whatsapp-service.ts` currently always returns `true`. HMAC-SHA256 validation of the `X-Hub-Signature-256` header requires the Meta App Secret, which has no field in the UI and no `app_secret_enc` column in the DB. Security relies on HTTPS and the webhook URL being registered exclusively with Meta. **Do not add App Secret storage or HMAC validation unless explicitly requested.**

## Constraints
- **Admin only**
- All sensitive fields encrypted at rest — **never stored as plaintext**
- Encryption key stored in OS keychain (macOS Keychain / Windows Credential Manager / Linux Secret Service) via Electron `safeStorage`
- Decrypted in-memory only; never written to disk in plaintext
- Saving restarts the tunnel process — in-flight WhatsApp messages may fail during the brief restart window
- Tunnel restart is **non-fatal** — DB write always succeeds; tunnel error returned as a warning field in the save response
- Webhook URL is **read-only** in the UI (derived from stored hostname; always available even when tunnel is offline)
- AC-15: Updating credentials causes the Cloudflare tunnel to restart with the new token

## UI Details

### WhatsApp Cloud API section
- Access Token field (masked) with "Configured / Not set" badge
- Phone Number ID field
- Webhook Verify Token field (masked) with "Configured / Not set" badge
- **Webhook URL** — read-only display field with copy button

### Cloudflare Tunnel section
- Tunnel Token field (masked) with "Configured / Not set" badge
- Public Hostname field (plaintext, e.g. `videobooth.example.com`)
- **Tunnel Status** badge: ACTIVE (green) / OFFLINE (red) — updates live via `HW_STATUS_UPDATE`

### Save button
**"Save & Reconnect"** — with note:
> Saving restarts the Cloudflare tunnel. In-flight WhatsApp messages may fail during restart.

### Security note (displayed in UI)
> All credentials are encrypted with AES-256-GCM at rest. The encryption key is held in the OS keychain (Electron safeStorage) — never written to disk in plaintext.

## Wireframe Reference
- `@docs/wireframes/13-settings-whatsapp.svg` — WhatsApp Cloud API fields, read-only Webhook URL, tunnel fields, Tunnel Status badge, security note, "Save & Reconnect" button
