# VideoBooth

Robot arm-powered cinematic video booth kiosk app. Guests interact via WhatsApp; operators and admins manage the booth from a desktop UI.

> **Current state — Phase 15 complete + post-launch fixes + ESP32 WiFi migration + ngrok → Cloudflare Tunnel migration:** All 15 phases and all feature requirements are implemented and running end-to-end. Post-launch fixes cover: Settings layout scroll, Movement preview streaming, kiosk recording timing, video preview `file://` URL, music loop-after-reset, delivery badge pending state, FFmpeg file-size overshoot, camera launch timing, kiosk page-flow bounce, FFmpeg output standardised to 1080×1920 (9:16), logo placement mismatch, and `sendTextMessage` transient-network retry. The `seed-admin` CLI supports `create` and `list` subcommands. The ESP32 integration was migrated from USB serial to **WiFi/HTTP**. The tunnel integration was migrated from **ngrok to Cloudflare Tunnel** — `cloudflared` is now managed as a system binary child process; see the setup section below. See `progress.md` for the full log.

## Prerequisites

| Tool | Version | Notes |
|---|---|---|
| Node.js | 20 LTS or later | [nodejs.org](https://nodejs.org) |
| FFmpeg | Any recent | `sudo apt install ffmpeg` (Linux) or ffmpeg.org |
| ADB | Any recent | `sudo apt install adb` (Linux); enable USB Debugging on the Android phone |
| cloudflared | Any recent | [Install guide](https://developers.cloudflare.com/cloudflare-one/connections/connect-networks/downloads/) — must be on `PATH` |

---

## External service setup

The app requires a Meta (WhatsApp Cloud API) account and a Cloudflare account before the booth can receive or send WhatsApp messages. Set these up before the first run.

### 1. Cloudflare Tunnel

1. Sign up at [cloudflare.com](https://cloudflare.com) and add your domain to Cloudflare (or use a Cloudflare-managed domain).
2. Go to **Zero Trust → Networks → Connectors → Add a tunnel**.
3. Choose **Cloudflared** as the connector type. Give the tunnel a name (e.g. `videobooth`).
4. On the **"Install and run a connector"** screen that follows, find the token embedded in either install command — it is the long `eyJ…` string after `--token` (e.g. `cloudflared tunnel run --token eyJ…`). Copy that full string. **Do not run the install commands** — the app manages `cloudflared` as a child process using only this token.
5. Under the tunnel's **Public Hostname** tab, add a hostname:
   - **Subdomain / Domain:** e.g. `booth.example.com`
   - **Service:** `http://localhost:3000`
6. Note your public webhook URL: `https://booth.example.com/webhook` — you will need this in the next step and in Meta's dashboard. This URL is **permanent**; it does not change when the tunnel restarts.

### 2. Meta Developer Console (WhatsApp Cloud API)

1. Go to [developers.facebook.com](https://developers.facebook.com) → create an app → add the **WhatsApp** product.
2. From WhatsApp → API Setup, collect:
   - **Access Token** — temporary token for development; use a permanent System User token for production.
   - **Phone Number ID** — the Meta-assigned ID for the number guests will message.
3. Choose a **Webhook Verify Token** — any secret string you invent (e.g. `my-verify-secret`). You will enter this in both Meta's dashboard and in the app.
4. Under WhatsApp → Configuration → Webhook:
   - **Callback URL:** `https://booth.example.com/webhook` (your Cloudflare public hostname + `/webhook`)
   - **Verify Token:** the string from step 3
   - Subscribe to the **messages** field.

> The webhook verification handshake only succeeds when the app is running and the Cloudflare tunnel is active. Start the app first, configure the credentials in the app (upcoming step), then click "Verify" in Meta's dashboard.

### 3. Enter credentials in the app

Once the app is running, log in as Admin and go to **Settings → WhatsApp**:

| Field | Where to find it |
|---|---|
| WhatsApp Access Token | Meta → WhatsApp → API Setup |
| Phone Number ID | Meta → WhatsApp → API Setup |
| Webhook Verify Token | the string you chose above |
| Tunnel Token | Cloudflare Zero Trust → Networks → Tunnels → your tunnel → Token |
| Public Hostname | the subdomain you configured, e.g. `booth.example.com` (no `https://`) |

Click **Save & Reconnect**. The Tunnel Status badge turns green and the read-only Webhook URL field populates. Because Cloudflare named tunnels use a fixed DNS record, this URL never changes — no Meta reconfiguration is needed when the tunnel restarts.

All sensitive fields are encrypted with AES-256-GCM at rest. Electron `safeStorage` (OS keychain) is used when available; on systems without GNOME Keyring / KWallet a random 32-byte key is generated once and stored in the `userData` directory (`~/.config/videobooth/.enc_key`, mode 0600).

### 4. Hardware

| Device | Setup |
|---|---|
| Android phone (camera) | Enable USB Debugging in Developer Options; connect via USB. |
| ESP32 + relay module | Connect ESP32 to the same local WiFi network as the kiosk computer. Flash the ESP32 firmware so it hosts an HTTP server that responds to `GET /ping` (health check) and `GET /trigger?cmd=<x>` (activates relay → triggers pre-programmed Doosan Robot arm movement). Enter the ESP32's IP address and HTTP port in **Settings → ESP32**, then click **Test Connection** to verify. |

> **Developing without hardware?** Everything works except ADB recording and ESP32 movement commands. The WhatsApp flow, webhook, kiosk screens, dashboard, all settings tabs, guest list, and video pipeline can all be exercised with only the Meta and Cloudflare credentials configured.

---

## Running the project

```bash
# Install dependencies
npm install

# Build TypeScript
npm run build

# Create the first Admin account (run once; requires the DB to exist)
npx electron dist/main/index.js   # launch once so the DB is created, then Ctrl-C
npm run seed-admin create

# Verify admin was created
npm run seed-admin list

# Launch
npx electron dist/main/index.js
```

The Operator window opens to a login screen. The SQLite database (`videobooth.db`) and log directory are created in Electron's `userData` path on first launch:

| Platform | Path |
|---|---|
| Linux | `~/.config/videobooth/` |
| macOS | `~/Library/Application Support/videobooth/` |
| Windows | `%APPDATA%\videobooth\` |

The webhook server starts on port 3000. For development with watch compilation:

```bash
npm run build -- --watch &
npx electron dist/main/index.js
```

## Project structure

```
src/
  main/
    index.ts              — app entry: creates OperatorWindow, starts hardware polling, starts Cloudflare tunnel
    windows.ts            — BrowserWindow factories + references (avoids circular imports)
    preload.ts            — contextBridge: exposes window.videobooth.auth.* + dashboard.* + guestList.* + operators.* + assets.* + movements.* + events.* + waConfig.* + esp32Config.* + kiosk.*
    services/
      db.ts               — SQLite init, full 8-table schema (incl. assets, esp32_config); migrations for ESP32 WiFi and CF tunnel columns
      logger.ts           — structured logger (file rotation + IPC broadcast to all windows)
      hardware-status.ts  — ADB / ESP32 / Cloudflare tunnel polling every 3 s; broadcasts HW_STATUS_UPDATE
      adb-controller.ts   — FR-05: openCameraForRecording() (wake+launch+stabilise), startRecording() (shutter press), stopRecording(), pullVideo() via child_process
      esp32-controller.ts — FR-06: sendCommand() via HTTP GET /trigger?cmd=<x> over WiFi; pingEsp32() for health check; host+port from esp32_config table
      ffmpeg-pipeline.ts  — FR-07: processVideo() two-pass H.264 encode (normalise to 1080×1920 9:16, slow-mo, logos, music, 16 MB cap)
      crypto-service.ts   — encrypt/decrypt: prefers Electron safeStorage (OS keychain); falls back to AES-256-GCM with a local key file when safeStorage is unavailable
      whatsapp-service.ts — FR-02: sendTextMessage(), sendVideoMessage(), getDeliveryStatus(), webhook payload handler
      webhook-server.ts   — Express on :3000, GET /webhook verification + POST /webhook HMAC-SHA256 validation
      session-manager.ts  — FR-02/03/08/09/11: full guest session state machine (idle→complete), ADB/ESP32/FFmpeg/WA orchestration
      tunnel-service.ts   — FR-18: spawns cloudflared as child process; startTunnel(), stopTunnel(), restartTunnel(), getTunnelStatus/WebhookUrl(); parses stderr for connection events; broadcasts HW_STATUS_UPDATE on connect/disconnect
      auth.ts             — bcrypt login, in-memory session store, requireSession/requireRole guards
    ipc/
      index.ts            — registers all IPC handlers
      auth.ts             — auth:login, auth:logout, auth:get-session
      dashboard.ts        — dashboard:get-data, kiosk:open, kiosk:close
      guest-list.ts       — guest-list:filter-data, guest-sessions:list/resend/delete/export-pdf (admin only)
      operators.ts        — operators:list/create/update/deactivate/delete (admin only)
      assets.ts           — asset:list/upload-logo/upload-music/remove (admin only); asset:// protocol handler
      movements.ts        — movements:list/create/update/delete + asset:upload-movement-preview (admin only)
      events.ts           — events:list, events:save-draft (upsert + dir creation), events:set-active (admin only)
      whatsapp-config.ts  — wa-config:get/save (AES-256-GCM encrypt/decrypt via safeStorage), tunnel:status (admin only)
      esp32-config.ts     — esp32-config:get/save/test (admin only); test pings ESP32 via HTTP
  renderer/
    operator/
      index.html          — login form + dashboard + guest list + settings (operators + assets + movements + events + whatsapp + esp32) UI
      login.ts            — renderer auth script (script-mode TS)
      dashboard.ts        — dashboard renderer: event details, hw status, activity log, kiosk btn, tab init
      guest-list.ts       — guest list renderer: tab switching, filter bar, paginated table, video modal, PDF export
      operators.ts        — operators sub-tab renderer: operators table, add/edit form panel
      assets.ts           — assets sub-tab renderer: logo card grid, music list, upload/remove actions
      movements.ts        — movements sub-tab renderer: movements table, add/edit form, preview upload/display
      events.ts           — events sub-tab renderer: events list, config form, canvas logo placement (drag/resize)
      whatsapp-config.ts  — whatsapp sub-tab renderer: CF tunnel token + hostname form, tunnel status badge, save & reconnect
      esp32-config.ts     — esp32 sub-tab renderer: host + HTTP port form, Test Connection button, live status badge
    kiosk/
      index.html          — full 5-screen kiosk UI (QR Home → Movement Preview → Get Ready → Countdown → Recording → Video Preview)
      kiosk.ts            — state machine: IPC listeners + dev overlay (backtick to toggle)
  shared/
    ipc-channels.ts       — all IPC channel name constants
    types.ts              — shared TypeScript interfaces
  scripts/
    seed-admin.ts         — CLI: `create` creates initial Admin account; `list` prints all admin display names
docs/                     — full spec, wireframes, build plan, progress tracker
```

## Build plan

See `docs/plan.md` for the phased implementation plan and `docs/progress.md` for current status.
