# External Integrations

## Integration Points

| System | Direction | Purpose |
|---|---|---|
| WhatsApp Cloud API (Meta) | Bidirectional | Receive guest messages (webhook); send text and video replies |
| Cloudflare Tunnel (`cloudflared`) | Outbound (child process) | Expose local webhook server to the internet |
| Android Phone (ADB) | Bidirectional | Start/stop recording; pull video file |
| ESP32 Microcontroller (WiFi/HTTP) | Outbound | Send movement command strings |
| FFmpeg | Local subprocess | Process recorded video |

---

## 1. WhatsApp Cloud API (Meta)

**Auth:** Bearer token (`access_token`) in `Authorization` header on all outbound calls.

### Endpoints consumed

| Endpoint | Method | Purpose |
|---|---|---|
| `/messages` | POST | Send text message to guest |
| `/messages` | POST | Send video media message to guest |
| `/media` | POST | Upload video to Meta media server before sending |

### Endpoints provided (served locally, exposed via Cloudflare Tunnel)

| Endpoint | Method | Purpose |
|---|---|---|
| `/webhook` | GET | WhatsApp webhook verification handshake — respond with `hub.challenge` after verifying `hub.verify_token` |
| `/webhook` | POST | Receive incoming WhatsApp messages from Meta |

### Webhook security
- All inbound POST requests must be validated using the `X-Hub-Signature-256` HMAC-SHA256 header before processing.

### Constraints
- Media file size cap: FFmpeg pipeline must compress output to stay within Meta's current limit.
- Per-day messaging limits apply; session-initiated conversations (guest texts first) don't require template pre-approval.

---

## 2. Cloudflare Tunnel

- `cloudflared` managed as a **child process** from the Electron main process (system binary, not an npm package).
- Tunnel Token and Public Hostname stored encrypted in `whatsapp_config` table (`cf_tunnel_token_enc`, `cf_tunnel_hostname`).
- On credentials save in Settings → Cloudflare Tunnel restarts (~2 s downtime).
- Tunnel disconnection is non-fatal: logged as `error`, operator alerted on Dashboard, app continues.
- Webhook URL is fixed via Cloudflare's DNS CNAME — never changes on restart. Shown read-only in Settings → WhatsApp.

---

## 3. Android Camera (ADB)

- ADB CLI invoked as `child_process` from Node.js.
- Must be installed/bundled; ADB USB debugging must be enabled on the phone before the event.
- **Start recording:** `adb shell` command to begin camera recording.
- **Stop recording:** `adb shell` command to stop.
- **Pull file:** `adb pull <remote_path> <local_path>` to retrieve the video file to an app-managed directory.
- Recording duration configured per-event (default 8 s).
- ADB disconnection is **non-fatal** — logs an error to Activity Log, updates Hardware Status Indicator, session aborts gracefully. Does NOT crash the app.
- iOS not supported.

---

## 4. ESP32 Microcontroller (WiFi/HTTP)

- ESP32 hosts a lightweight HTTP server on a configurable port (default 80) on the local WiFi network.
- Host (IP/hostname) and port configurable in Settings → ESP32; stored in `esp32_config` table.
- Named ASCII command strings sent as HTTP GET parameters to `GET /trigger?cmd=<command>` (e.g., `SWEEP_SLOW`).
- Commands sent at recording start and stop. Health check via `GET /ping`.
- ESP32 failure is **non-fatal** — session continues without arm movement. Error logged, Hardware Status Indicator updated.
- Command string defined per movement in the `movements.serial_command` DB column.

---

## 5. FFmpeg Pipeline

- FFmpeg CLI invoked as `child_process` from Node.js.
- Must be installed/bundled.
- **Two-pass processing:**
  1. Normalise to 1080px height
  2. Apply slow-motion factor (`setpts` multiplier)
  3. Composite up to 3 PNG logo overlays at event-configured positions/sizes
  4. Mix background music MP3

- **Inputs:** raw video from ADB pull + event config (slow_motion_factor, logo paths/positions/sizes, music path)
- **Output:** processed, compressed video file ready for WhatsApp delivery
- All parameters configurable per event — no hardcoded values.
- Configurable timeout: on timeout, session marked failed in Activity Log; app continues accepting new sessions.

---

## 6. Electron IPC

Main process ↔ Renderer processes communicate via Electron IPC for:
- Session state updates (to both windows)
- Kiosk screen transitions
- Activity Log streaming (to Dashboard)
- Hardware status updates (to Dashboard)
- Open/close Kiosk Window commands

---

## Credentials Storage

| Service | Credentials | Storage |
|---|---|---|
| WhatsApp Cloud API | Access Token, Phone Number ID, Webhook Verify Token | AES-256-GCM encrypted in `whatsapp_config` table |
| Cloudflare Tunnel | Tunnel Token, Public Hostname | AES-256-GCM encrypted in `whatsapp_config` table |
| Android Phone | None (ADB USB debugging on device) | Configured on device directly |
| ESP32 | None | Host + HTTP port stored in `esp32_config` table |

Encryption key stored in OS keychain (macOS Keychain / Windows Credential Manager / Linux Secret Service). Never written to disk in plaintext.
