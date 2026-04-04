# Progress

Live tracker — update this file at the end of each session.
Check off phases as they complete. Note any deviations, blockers, or decisions made during the session.

---

## Status Overview

| Phase | Description | Status |
|---|---|---|
| 1 | Project Scaffold | ✅ Complete |
| 2 | Authentication | ✅ Complete |
| 3 | Dashboard, Activity Log & Hardware Status | ✅ Complete |
| 4 | Kiosk Window UI Shell | ✅ Complete |
| 5 | ADB Camera Control | ✅ Complete |
| 6 | ESP32 Robot Arm Control | ✅ Complete |
| 7 | FFmpeg Video Pipeline | ⬜ Not started |
| 8 | WhatsApp Integration | ⬜ Not started |
| 9 | Session State Machine & Guest Flow | ⬜ Not started |
| 10 | Guest List | ⬜ Not started |
| 11 | Settings: Operator Management | ⬜ Not started |
| 12 | Settings: Asset Uploads | ⬜ Not started |
| 13 | Settings: Robot Movements | ⬜ Not started |
| 14 | Settings: Event Management | ⬜ Not started |
| 15 | Settings: WhatsApp Credentials | ⬜ Not started |
| 16 | ngrok Tunnel Service | ⬜ Not started |
| 17 | End-to-End Wiring & Hardening | ⬜ Not started |

Status key: ⬜ Not started · 🔄 In progress · ✅ Complete · ⚠️ Blocked

---

## Session Notes

### Phase 1 — Project Scaffold
- Date: 2026-04-03
- Outcome: ✅ All checklist items complete. Project compiles with zero TypeScript errors.
- Deviations / decisions:
  - Added `src/shared/types.ts` for shared TypeScript interfaces (LogEntry, User, Event, Movement, GuestSession, HardwareStatusUpdate) — not in checklist but required for the logger and IPC channel types to be meaningful.
  - Added `src/main/preload.ts` as an empty contextBridge stub — required by BrowserWindow `preload` option; will be populated with IPC methods per feature phase.
  - `package.json` uses `@ngrok/ngrok` (the official SDK package) rather than the deprecated `ngrok` package.
  - KioskWindow created hidden on startup; shown/hidden by operator via IPC (Phase 3).
- Blockers: None

### Phase 1 — Extras (same session)
- Date: 2026-04-03
- Outcome: Added repo hygiene files outside the phase checklist.
- Deviations / decisions:
  - `.gitignore` created covering `node_modules/`, `dist/`, SQLite runtime files, app userData, secrets, OS/editor artefacts, and logs.
  - `README.md` created with prerequisites, setup steps, dev/production run instructions, hardware table, and project structure overview.
  - `CLAUDE.md` updated with a Housekeeping section instructing `.gitignore` to be kept current as new file types are introduced.
- Blockers: None

---

### Phase 2 — Authentication
- Date: 2026-04-03
- Outcome: ✅ Complete. Login form, bcrypt credential validation, in-memory session store, IPC handlers, contextBridge bridge, and seed-admin CLI all implemented. Project compiles with zero TypeScript errors.
- Deviations / decisions:
  - `tsconfig.json` lib extended with `"DOM"` to support renderer script types — main process code is unaffected.
  - `src/renderer/operator/login.ts` is script-mode TypeScript (no imports/exports) so it compiles to plain browser JS without a CommonJS wrapper, allowing `script-src 'self'` CSP to remain without `unsafe-inline`.
  - Session tokens are UUID v4 strings held in a `Map<string, Session>` in the main process; the renderer holds its token in a module-level variable (lost on reload, which is correct — no persistent sessions between launches).
  - `requireSession()` / `requireRole()` exported from `auth.ts` for use by role-gated IPC handlers in future phases.
  - Dashboard is a stub (name + role badge + logout button) — full dashboard UI deferred to Phase 3.
  - `seed-admin` script resolves the Electron `userData` DB path per platform without importing Electron (since it runs as a plain Node process).
- Blockers: None

---

### Phase 3 — Dashboard, Activity Log & Hardware Status
- Date: 2026-04-04
- Outcome: ✅ Complete. Full dashboard UI, live activity log feed, hardware status polling, and Open Kiosk button all implemented. Project compiles with zero TypeScript errors.
- Deviations / decisions:
  - Added `src/main/windows.ts` to hold window factories and references — required to avoid a circular import between `src/main/index.ts` (which calls `registerIpcHandlers()`) and `src/main/ipc/dashboard.ts` (which needs to call `getOrCreateKioskWindow()`).
  - `src/main/index.ts` no longer creates the KioskWindow at startup; it is created on demand when the operator clicks "Open Kiosk Window" (KIOSK_OPEN IPC handler). The KIOSK_CLOSED broadcast is emitted from within `createKioskWindow()`'s `closed` event handler so it always fires regardless of how the window is closed.
  - Hardware status polling includes ngrok (HTTP GET to `http://127.0.0.1:4040/api/tunnels`) in addition to ADB and ESP32 — all three match the Hardware Status Indicators spec in FR-20.
  - ESP32 check uses `serialport.SerialPort.list()` and filters for USB serial port paths (`ttyUSB*`, `ttyACM*`, `COM*`, `cu.usb*`). Since the port configuration Settings UI is a future phase (Phase 6/13), any USB serial device presence is treated as "connected" — acceptable for a single-device kiosk environment.
  - `DashboardData` returned by `DASHBOARD_GET_DATA` includes the latest hardware status snapshot from `getLastHardwareStatus()` so the UI populates immediately on login without waiting for the next 3-second poll.
  - `src/renderer/operator/dashboard.ts` is script-mode TypeScript (no imports/exports). The `Window.videobooth` interface is declared only in `login.ts`; `dashboard.ts` uses a local `DashboardBridge` type + `(window as any)` cast to avoid a TS2717 interface merge conflict between the two script-mode files.
  - Added `SessionCounts`, `ActiveEventInfo`, `DashboardData` to `src/shared/types.ts` and `DASHBOARD_GET_DATA` + `KIOSK_CLOSED` channels to `src/shared/ipc-channels.ts`.
- Blockers: None

---

### Phase 4 — Kiosk Window UI Shell
- Date: 2026-04-04
- Outcome: ✅ Complete. Full 5-screen kiosk state machine implemented with CSS transitions, dev overlay for visual testing, and IPC listener architecture wired up. Project compiles with zero TypeScript errors.
- Deviations / decisions:
  - Screens are implemented as 6 fixed-position `<div>` elements controlled by an `active` CSS class; transitions use a 150ms opacity fade (well under the 500ms NFR-P-02 requirement). Get Ready and Countdown are separate screens driven by the same `KIOSK_COUNTDOWN_START` event — Get Ready auto-advances to Countdown after 3 s.
  - `KioskMovementPreviewPayload`, `KioskCountdownStartPayload`, `KioskRecordingStartPayload`, and `KioskVideoPreviewPayload` added to `src/shared/types.ts` to type the main→kiosk IPC payloads.
  - A `kiosk` namespace added to the contextBridge in `preload.ts` (`onMovementPreview`, `onCountdownStart`, `onRecordingStart`, `onVideoPreview`) so the kiosk renderer can subscribe to main-process IPC events without Node access.
  - `kiosk.ts` is script-mode TypeScript (no imports/exports), consistent with the existing `login.ts` / `dashboard.ts` pattern. Utility functions prefixed with `kiosk` (`kioskEl`, `kioskEscapeHtml`, `kioskEscapeAttr`) to avoid duplicate-declaration conflicts in the shared global scope.
  - A dev overlay (toggle with backtick key) exposes 6 buttons to jump to any screen with hardcoded stub data — satisfies the "all 5 screens visually testable" checklist item without any real IPC wiring.
  - Delivery status badge (FR-10) is set immediately inside `showVideoPreview()` before starting the auto-reset countdown, so it is independent of video element `play()` state.
  - Video element's `display: none` / placeholder swap handles the no-video-path case gracefully for the stub phase; `play()` errors are caught and suppressed as non-fatal.
  - CSP extended with `media-src 'self' blob: file:` and `img-src 'self' blob: file: data:` to support video playback and movement preview GIF/MP4 assets when they are wired in later phases.
- Blockers: None

---

### Phase 5 — ADB Camera Control
- Date: 2026-04-04
- Outcome: ✅ Complete. `src/main/services/adb-controller.ts` implemented with `startRecording()`, `stopRecording()`, and `pullVideo()`. Project compiles with zero TypeScript errors.
- Deviations / decisions:
  - `startRecording()` uses `spawn` (not `execFile`) to hold a live `ChildProcess` reference for `stopRecording()` to signal early. `execFile` is used for all other short-lived ADB commands.
  - Stop strategy: sends `SIGINT` to the held process reference (which causes `screenrecord` to flush and save the MP4 container cleanly), then issues `adb shell pkill -SIGINT -f screenrecord` as a belt-and-suspenders fallback for the stale-handle case, followed by a 500 ms pause to let the MP4 atoms close before pull.
  - `REMOTE_VIDEO_PATH` (`/sdcard/DCIM/videobooth_recording.mp4`) exported as a named constant so session management and callers share a single source of truth.
  - Recording duration is queried live from `events WHERE is_active = 1` on each `startRecording()` call; defaults to 8 s if no active event or DB error.
  - ADB connected/disconnected state remains in `hardware-status.ts` `checkAdb()` (already implemented in Phase 3 via `adb devices`); `adb-controller.ts` does not duplicate this logic.
  - Guard added to `startRecording()`: if a recording process is already held, the call is silently skipped with a warning log rather than spawning a second overlapping process.
- Blockers: None

---

### Phase 6 — ESP32 Robot Arm Control
- Date: 2026-04-05
- Outcome: ✅ Complete. `src/main/services/esp32-controller.ts` implemented with `sendCommand()`, `closeEsp32Port()`, and `getConfiguredPortPath()`. `esp32_config` table added to DB schema. Hardware status poller updated. Project compiles with zero TypeScript errors.
- Deviations / decisions:
  - Added `esp32_config` single-row table to `db.ts` schema (`port_path TEXT DEFAULT ''`, `baud_rate INTEGER DEFAULT 115200`) — the data models doc did not define this table, but the spec requires port/baud to be persisted in SQLite settings; this is the natural home for it, consistent with the `whatsapp_config` pattern.
  - `SerialPort` instance is kept open between calls (`activePort` module-level reference) to avoid open/close overhead between the start-command and stop-command of the same session. It is torn down and reopened automatically if the DB config changes.
  - `getConfiguredPortPath()` exported so `hardware-status.ts` can look up the specific configured port path. `checkEsp32()` now matches `SerialPort.list()` output against the configured path when set, falling back to the original USB-device-scan heuristic when no port is configured.
  - `closeEsp32Port()` exported for clean shutdown on app quit (to be called from `app.on('before-quit')` in Phase 17).
  - Write timeout set to 5 s — non-fatal: timeout rejection is caught by the outer try/catch and logged.
- Blockers: None

---

### Phase 7 — FFmpeg Video Pipeline
- Date:
- Outcome:
- Deviations / decisions:
- Blockers:

---

### Phase 8 — WhatsApp Integration
- Date:
- Outcome:
- Deviations / decisions:
- Blockers:

---

### Phase 9 — Session State Machine & Guest Flow
- Date:
- Outcome:
- Deviations / decisions:
- Blockers:

---

### Phase 10 — Guest List
- Date:
- Outcome:
- Deviations / decisions:
- Blockers:

---

### Phase 11 — Settings: Operator Management
- Date:
- Outcome:
- Deviations / decisions:
- Blockers:

---

### Phase 12 — Settings: Asset Uploads
- Date:
- Outcome:
- Deviations / decisions:
- Blockers:

---

### Phase 13 — Settings: Robot Movements
- Date:
- Outcome:
- Deviations / decisions:
- Blockers:

---

### Phase 14 — Settings: Event Management
- Date:
- Outcome:
- Deviations / decisions:
- Blockers:

---

### Phase 15 — Settings: WhatsApp Credentials
- Date:
- Outcome:
- Deviations / decisions:
- Blockers:

---

### Phase 16 — ngrok Tunnel Service
- Date:
- Outcome:
- Deviations / decisions:
- Blockers:

---

### Phase 17 — End-to-End Wiring & Hardening
- Date:
- Outcome:
- Deviations / decisions:
- Blockers:
