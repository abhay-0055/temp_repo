# VideoBooth

Robot arm-powered cinematic video booth kiosk app. Guests interact via WhatsApp; operators and admins manage the booth from a desktop UI.

> **Current state — Phase 4 (Kiosk Window UI Shell):** The full operator dashboard and the complete 5-screen kiosk UI are both live. Click "Open Kiosk Window" to launch the kiosk. Press **`` ` ``** (backtick) inside the kiosk window to open the dev overlay, then use the numbered buttons to jump to any screen: QR Home, Movement Preview, Get Ready → Countdown, Recording Indicator, and Video Preview (success or error). All screen transitions are under 200 ms. IPC listener hooks are wired up and ready for Phase 9 session orchestration.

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
      db.ts               — SQLite init, full 6-table schema
      logger.ts           — structured logger (file rotation + IPC broadcast to all windows)
      hardware-status.ts  — ADB / ESP32 / ngrok polling every 3 s; broadcasts HW_STATUS_UPDATE
      webhook-server.ts   — Express on :3000, GET/POST /webhook stubs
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
