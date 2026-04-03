# VideoBooth

Robot arm-powered cinematic video booth kiosk app. Guests interact via WhatsApp; operators and admins manage the booth from a desktop UI.

> **Current state — Phase 1 (Scaffold):** The project compiles and launches an Electron shell. Two stub windows open (Operator and Kiosk), the SQLite database initialises with the full schema, and the Express webhook server starts on port 3000. No UI or feature logic is implemented yet.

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

# Launch Electron
npx electron dist/main/index.js
```

This opens the Operator window. The SQLite database (`videobooth.db`) and log directory are created inside Electron's `userData` path on first launch. The webhook server starts on port 3000.

For development with watch compilation:

```bash
npm run build -- --watch &
npx electron dist/main/index.js
```

## Project structure

```
src/
  main/
    index.ts              — app entry: creates OperatorWindow, lazy KioskWindow
    preload.ts            — contextBridge stub (populated per feature phase)
    services/
      db.ts               — SQLite init, full 6-table schema
      logger.ts           — structured logger (file rotation + IPC broadcast)
      webhook-server.ts   — Express on :3000, GET/POST /webhook stubs
    ipc/                  — IPC handlers (populated per feature phase)
  renderer/
    operator/index.html   — stub
    kiosk/index.html      — stub
  shared/
    ipc-channels.ts       — all IPC channel name constants
    types.ts              — shared TypeScript interfaces
docs/                     — full spec, wireframes, build plan, progress tracker
```

## Build plan

See `plan.md` for the phased implementation plan and `progress.md` for current status.
