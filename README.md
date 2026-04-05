# VideoBooth

Robot arm-powered cinematic video booth kiosk app. Guests interact via WhatsApp; operators and admins manage the booth from a desktop UI.

> **Current state — Phase 9 (Session State Machine & Guest Flow):** The full guest session orchestrator is live. `session-manager.ts` drives the complete state machine (idle → awaiting_name → awaiting_movement → recording → processing → complete): trigger word detection, busy/line-jumper rejection, movement list dispatch, kiosk screen sequencing via IPC, ADB + ESP32 coordination, FFmpeg pipeline, parallel post-processing (WhatsApp delivery + kiosk video preview + event-dir save), event-driven delivery confirmation, and SQLite `guest_sessions` write on confirmed delivery only. Next: Phase 10 (Guest List).

## Prerequisites

| Tool | Version | Notes |
|---|---|---|
| Node.js | 20 LTS or later | [nodejs.org](https://nodejs.org) |

> **Linux only:** `serialport` requires `libudev`. Install with:
> ```bash
> sudo apt install libudev-dev
> ```

## Running the project

```bash
# Install dependencies
npm install

# Build TypeScript
npm run build

# Create the first Admin account (run once; requires the DB to exist)
npx electron dist/main/index.js   # launch once so the DB is created, then Ctrl-C
npm run seed-admin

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
    preload.ts            — contextBridge: exposes window.videobooth.auth.* + dashboard.* + kiosk.*
    services/
      db.ts               — SQLite init, full 7-table schema (incl. esp32_config)
      logger.ts           — structured logger (file rotation + IPC broadcast to all windows)
      hardware-status.ts  — ADB / ESP32 / ngrok polling every 3 s; broadcasts HW_STATUS_UPDATE
      adb-controller.ts   — FR-05: startRecording(), stopRecording(), pullVideo() via child_process
      esp32-controller.ts — FR-06: sendCommand() over USB Serial (serialport); port/baud from esp32_config table
      ffmpeg-pipeline.ts  — FR-07: processVideo() two-pass H.264 encode (normalise, slow-mo, logos, music, size cap)
      crypto-service.ts   — Electron safeStorage encrypt/decrypt wrapper (base64 ↔ OS keychain)
      whatsapp-service.ts — FR-02: sendTextMessage(), sendVideoMessage(), getDeliveryStatus(), webhook payload handler
      webhook-server.ts   — Express on :3000, GET /webhook verification + POST /webhook HMAC-SHA256 validation
      session-manager.ts  — FR-02/03/08/09/11: full guest session state machine (idle→complete), ADB/ESP32/FFmpeg/WA orchestration
      auth.ts             — bcrypt login, in-memory session store, requireSession/requireRole guards
    ipc/
      index.ts            — registers all IPC handlers
      auth.ts             — auth:login, auth:logout, auth:get-session
      dashboard.ts        — dashboard:get-data, kiosk:open
  renderer/
    operator/
      index.html          — login form + full dashboard UI
      login.ts            — renderer auth script (script-mode TS)
      dashboard.ts        — dashboard renderer: event details, hw status, activity log, kiosk btn
    kiosk/
      index.html          — full 5-screen kiosk UI (QR Home → Movement Preview → Get Ready → Countdown → Recording → Video Preview)
      kiosk.ts            — state machine: IPC listeners + dev overlay (backtick to toggle)
  shared/
    ipc-channels.ts       — all IPC channel name constants
    types.ts              — shared TypeScript interfaces
  scripts/
    seed-admin.ts         — CLI: creates initial Admin account (run via npm run seed-admin)
docs/                     — full spec, wireframes, build plan, progress tracker
```

## Build plan

See `plan.md` for the phased implementation plan and `progress.md` for current status.
