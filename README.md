# VideoBooth

Robot arm-powered cinematic video booth kiosk app. Guests interact via WhatsApp; operators and admins manage the booth from a desktop UI.

> **Current state — Phase 15 complete + post-launch fixes + ESP32 settings UI:** All 15 phases and all feature requirements are implemented and running end-to-end. Post-launch fixes cover: Settings layout scroll, Movement preview streaming, kiosk recording timing, video preview `file://` URL, music loop-after-reset, delivery badge pending state, FFmpeg file-size overshoot, camera launch timing, kiosk page-flow bounce, FFmpeg output standardised to 1080×1920 (9:16), logo placement mismatch, and `sendTextMessage` transient-network retry. The `seed-admin` CLI supports `create` and `list` subcommands. A **Settings → ESP32** tab was added (port path + baud rate + port scanner) so the ESP32 serial config no longer requires direct SQLite access. See `progress.md` for the full log.

## Prerequisites

| Tool | Version | Notes |
|---|---|---|
| Node.js | 20 LTS or later | [nodejs.org](https://nodejs.org) |
| FFmpeg | Any recent | `sudo apt install ffmpeg` (Linux) or ffmpeg.org |
| ADB | Any recent | `sudo apt install adb` (Linux); enable USB Debugging on the Android phone |

> **Linux only:** `serialport` requires `libudev`. Install with:
> ```bash
> sudo apt install libudev-dev
> ```

---

## External service setup

The app requires a Meta (WhatsApp Cloud API) account and an ngrok account before the booth can receive or send WhatsApp messages. Set these up before the first run.

### 1. ngrok — static tunnel domain

1. Sign up at [ngrok.com](https://ngrok.com).
2. Copy your **Auth Token** from Dashboard → Authtokens.
3. Create a **Static Domain**: Dashboard → Domains → New Domain (free tier includes one). It will look like `something.ngrok-free.app`.
4. Note your full webhook URL: `https://<your-static-domain>/webhook` — you will need this in the next step.

### 2. Meta Developer Console (WhatsApp Cloud API)

1. Go to [developers.facebook.com](https://developers.facebook.com) → create an app → add the **WhatsApp** product.
2. From WhatsApp → API Setup, collect:
   - **Access Token** — temporary token for development; use a permanent System User token for production.
   - **Phone Number ID** — the Meta-assigned ID for the number guests will message.
3. Choose a **Webhook Verify Token** — any secret string you invent (e.g. `my-verify-secret`). You will enter this in both Meta's dashboard and in the app.
4. Under WhatsApp → Configuration → Webhook:
   - **Callback URL:** `https://<your-static-domain>/webhook`
   - **Verify Token:** the string from step 3
   - Subscribe to the **messages** field.

> The webhook verification handshake only succeeds when the app is running and the ngrok tunnel is active. Start the app first, then click "Verify" in Meta's dashboard.

### 3. Enter credentials in the app

Once the app is running, log in as Admin and go to **Settings → WhatsApp**:

| Field | Where to find it |
|---|---|
| WhatsApp Access Token | Meta → WhatsApp → API Setup |
| Phone Number ID | Meta → WhatsApp → API Setup |
| Webhook Verify Token | the string you chose above |
| ngrok Auth Token | ngrok Dashboard → Authtokens |
| ngrok Static Domain | ngrok Dashboard → Domains (without `https://`) |

Click **Save & Reconnect**. The Tunnel Status badge turns green and the read-only Webhook URL field auto-populates.

All sensitive fields are encrypted with AES-256-GCM at rest; the key is held in the OS keychain via Electron `safeStorage` — never written to disk in plaintext.

### 4. Hardware

| Device | Setup |
|---|---|
| Android phone (camera) | Enable USB Debugging in Developer Options; connect via USB. |
| ESP32 robot arm | Connect via USB Serial. Configure port path and baud rate in **Settings → ESP32** (use the Scan Ports button to auto-detect the device). |

> **Developing without hardware?** Everything works except ADB recording and ESP32 movement commands. The WhatsApp flow, webhook, kiosk screens, dashboard, all settings tabs, guest list, and video pipeline can all be exercised with only the Meta and ngrok credentials configured.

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
    index.ts              — app entry: creates OperatorWindow, starts hardware polling
    windows.ts            — BrowserWindow factories + references (avoids circular imports)
    preload.ts            — contextBridge: exposes window.videobooth.auth.* + dashboard.* + guestList.* + operators.* + assets.* + movements.* + events.* + waConfig.* + esp32Config.* + kiosk.*
    services/
      db.ts               — SQLite init, full 8-table schema (incl. assets, esp32_config)
      logger.ts           — structured logger (file rotation + IPC broadcast to all windows)
      hardware-status.ts  — ADB / ESP32 / ngrok polling every 3 s; broadcasts HW_STATUS_UPDATE
      adb-controller.ts   — FR-05: openCameraForRecording() (wake+launch+stabilise), startRecording() (shutter press), stopRecording(), pullVideo() via child_process
      esp32-controller.ts — FR-06: sendCommand() over USB Serial (serialport); port/baud from esp32_config table
      ffmpeg-pipeline.ts  — FR-07: processVideo() two-pass H.264 encode (normalise to 1080×1920 9:16, slow-mo, logos, music, 16 MB cap)
      crypto-service.ts   — Electron safeStorage encrypt/decrypt wrapper (base64 ↔ OS keychain)
      whatsapp-service.ts — FR-02: sendTextMessage(), sendVideoMessage(), getDeliveryStatus(), webhook payload handler
      webhook-server.ts   — Express on :3000, GET /webhook verification + POST /webhook HMAC-SHA256 validation
      session-manager.ts  — FR-02/03/08/09/11: full guest session state machine (idle→complete), ADB/ESP32/FFmpeg/WA orchestration
      ngrok-service.ts    — FR-18: startNgrok(), stopNgrok(), restartNgrok(), getNgrokStatus/WebhookUrl(); auto-starts on init; onStatusChange broadcasts HW_STATUS_UPDATE immediately on disconnect/reconnect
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
      whatsapp-config.ts  — wa-config:get/save (AES-256-GCM encrypt/decrypt via safeStorage), ngrok:status (admin only)
      esp32-config.ts     — esp32-config:get/save, esp32-config:scan-ports (admin only)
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
      whatsapp-config.ts  — whatsapp sub-tab renderer: credentials form, tunnel status badge, save & reconnect
      esp32-config.ts     — esp32 sub-tab renderer: port path + baud rate form, scan ports, live status badge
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
