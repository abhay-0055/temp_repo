# VideoBooth Kiosk App

Robot arm-powered cinematic video booth. Guests interact via WhatsApp; operators/admins use a desktop UI.

## Stack
- **Framework:** Electron (latest stable) + TypeScript
- **Database:** SQLite via `better-sqlite3`
- **Video processing:** FFmpeg (CLI child process)
- **Camera:** ADB (CLI child process, Android only)
- **Robot arm:** ESP32 over USB Serial (`serialport` npm package)
- **Tunnel:** ngrok
- **Webhook server:** Express (embedded in Electron main process)

## Housekeeping
- **`.gitignore`:** Every time a new file type or directory is introduced (build outputs, uploaded assets, runtime data, tool caches, etc.), add it to `.gitignore` if it should not be committed.
- **`README.md`:** Keep it current with what actually runs right now. After each phase, update the "Current state" note, prerequisites, and run instructions to reflect what a developer can actually do at that point.
- **`memory/MEMORY.md`** Keep an eye out on this file. It has important reminders.

## Key Conventions
- Language: TypeScript throughout — no plain JS files
- DB columns: `snake_case` | Variables/functions: `camelCase` | Classes/BrowserWindow: `PascalCase`
- Files: `kebab-case` | UI components: `PascalCase`
- No hardcoded credentials or API tokens anywhere in source
- All hardware calls (ADB, ESP32, FFmpeg) wrapped in try/catch — failures are logged, never crash the app
- Log entries are structured: `{ timestamp, severity, module, message, metadata? }`
- Passwords stored as bcrypt hashes; WhatsApp/ngrok credentials encrypted AES-256-GCM, key in OS keychain

## Project Structure (target)
```
src/
  main/           # Electron main process
    services/     # adb, esp32, ffmpeg, whatsapp, ngrok, session, db
    ipc/          # IPC handlers
  renderer/
    operator/     # Dashboard, GuestList, Settings windows
    kiosk/        # Kiosk window (5-screen cycle)
  shared/         # Types, constants
docs/             # Full spec files — reference with @docs/filename.md
```

## Commands
```bash
npm run dev       # Start Electron in dev mode
npm run build     # Build for production
npm test          # Run test suite
```

## Full Specs
- Project overview & scope: `@docs/overview.md`
- **Build plan (phases + session checklists):** `@docs/plan.md`
- **Live progress tracker:** `@docs/progress.md`
- Architecture & context: `@docs/architecture.md`
- Data models & schema: `@docs/data-models.md`
- External integrations: `@docs/integrations.md`
- Non-functional requirements: `@docs/non-functional.md`
- UI wireframes (SVG, one per screen): `@docs/wireframes/<filename>.svg` — see index in `@docs/ui-wireframes.md`. **Wireframes are low-fidelity conceptual guides only — structure and content hierarchy are fixed, but sizing, spacing, theme, and visual balance are yours to decide.**
- Original wireframe PDF (backup): `docs/wireframes/VideoBooth_UI_v1_0.pdf`
- Acceptance criteria & UAT: `@docs/acceptance-criteria.md`

### Feature specs (`@docs/features/`)
- `auth.md` — FR-01 login & RBAC
- `whatsapp-guest-flow.md` — FR-02, FR-03, FR-11 guest flow, movement preview, busy state
- `kiosk-window.md` — FR-04, FR-10 kiosk 5-screen cycle
- `hardware-control.md` — FR-05, FR-06 ADB camera + ESP32 robot arm
- `video-pipeline.md` — FR-07, FR-08, FR-09 FFmpeg + parallel delivery + DB write
- `dashboard.md` — FR-12, FR-19, FR-20 dashboard, activity log, hardware indicators
- `guest-list.md` — FR-13 admin guest list with playback/resend/export
- `settings/operator-management.md` — FR-14
- `settings/upload-assets.md` — FR-15
- `settings/upload-movements.md` — FR-16
- `settings/event-management.md` — FR-17
- `settings/whatsapp-credentials.md` — FR-18
