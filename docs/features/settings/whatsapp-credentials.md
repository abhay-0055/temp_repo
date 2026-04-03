# FR-18 — WhatsApp Credentials

## Requirement
Admin manages WhatsApp Cloud API credentials and ngrok tunnel configuration.
Changes take effect immediately — the ngrok tunnel restarts on save.

## Inputs
| Field | Notes |
|---|---|
| WhatsApp Access Token | Bearer token for outbound API calls |
| Phone Number ID | Meta Phone Number ID |
| Webhook Verify Token | Used to validate Meta's GET verification request |
| ngrok Auth Token | For ngrok tunnel authentication |
| ngrok Static Domain | e.g., `videobooth-events.ngrok.io` |

## Outputs
- All sensitive fields stored encrypted (AES-256-GCM) in SQLite `whatsapp_config` table
- ngrok tunnel restarted with new config on save (~2 s downtime)
- Webhook URL auto-updated and shown read-only in the UI after tunnel restart

## Constraints
- **Admin only**
- All sensitive fields encrypted at rest — **never stored as plaintext**
- Encryption key stored in OS keychain (macOS Keychain / Windows Credential Manager / Linux Secret Service) via Electron `safeStorage`
- Decrypted in-memory only; never written to disk in plaintext
- Saving restarts the ngrok tunnel — in-flight WhatsApp messages may fail during the ~2 s restart window
- Webhook URL is **read-only** in the UI (auto-generated from ngrok domain; updates whenever ngrok reconnects)
- AC-15: Updating credentials causes ngrok tunnel to restart with the new configuration

## UI Details

### WhatsApp Cloud API section
- Access Token field (masked)
- Phone Number ID field
- Webhook Verify Token field (masked)
- **Webhook URL** — read-only display field with copy button; note: "Updates whenever ngrok reconnects."

### ngrok Tunnel section
- Auth Token field (masked)
- Static Domain field
- **Tunnel Status** badge: ACTIVE (green) / OFFLINE (red)

### Save button
**"Save & Reconnect"** — with warning note:
> Saving restarts the ngrok tunnel (~2 s downtime). Webhook URL will update; in-flight WhatsApp messages may fail.

### Security note (displayed in UI)
> 🔒 All credentials are encrypted with AES-256-GCM at rest. The encryption key is held in the OS keychain (Electron safeStorage) — never written to disk in plaintext.

## Wireframe Reference
- `@docs/wireframes/13-settings-whatsapp.svg` — WhatsApp Cloud API fields, read-only Webhook URL, ngrok fields, Tunnel Status badge, security note, "Save & Reconnect" button
