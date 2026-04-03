# VideoBooth

Robot arm-powered cinematic video booth kiosk app. Guests interact via WhatsApp; operators and admins manage the booth from a desktop UI.

> **Current state — Phase 2 (Authentication):** Login form is live in the Operator window. Credentials are validated against the local SQLite `users` table using bcrypt (cost 12). On success an in-memory session token is issued and the renderer switches to a dashboard stub showing the user's name and role. All role-gated IPC handlers can be guarded via `requireSession()` / `requireRole()` from `src/main/services/auth.ts`. Use `npm run seed-admin` to create the first Admin account before launching.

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
    index.ts              — app entry: creates OperatorWindow, lazy KioskWindow
    preload.ts            — contextBridge: exposes window.videobooth.auth.*
    services/
      db.ts               — SQLite init, full 6-table schema
      logger.ts           — structured logger (file rotation + IPC broadcast)
      webhook-server.ts   — Express on :3000, GET/POST /webhook stubs
      auth.ts             — bcrypt login, in-memory session store, requireSession/requireRole guards
    ipc/
      index.ts            — registers all IPC handlers
      auth.ts             — auth:login, auth:logout, auth:get-session handlers
  renderer/
    operator/
      index.html          — login form + dashboard stub
      login.ts            — renderer auth script (script-mode TS → plain browser JS)
    kiosk/index.html      — stub
  shared/
    ipc-channels.ts       — all IPC channel name constants
    types.ts              — shared TypeScript interfaces
  scripts/
    seed-admin.ts         — CLI: creates initial Admin account (run via npm run seed-admin)
docs/                     — full spec, wireframes, build plan, progress tracker
```

## Build plan

See `plan.md` for the phased implementation plan and `progress.md` for current status.
