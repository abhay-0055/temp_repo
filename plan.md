# Implementation Plan

Phased build plan for the VideoBooth Kiosk App. Each phase maps to a Claude Code session.
Work through phases in order — each session builds on services established before it.
Use `/clear` between sessions. Reference only the files listed under each session.

---

## Phase 1 — Project Scaffold
**Session files:** `@docs/overview.md` `@docs/architecture.md` `@docs/data-models.md`

- [x] Folder structure created (`src/main/services`, `src/main/ipc`, `src/renderer/operator`, `src/renderer/kiosk`, `src/shared`)
- [x] `package.json` with all dependencies (electron, typescript, better-sqlite3, express, serialport, bcrypt, ngrok)
- [x] `tsconfig.json` configured
- [x] Electron main entry (`src/main/index.ts`) with two BrowserWindow stubs (OperatorWindow, KioskWindow)
- [x] Express webhook server stub on port 3000
- [x] SQLite setup — all 6 tables created with correct schema (users, events, movements, event_movements, guest_sessions, whatsapp_config)
- [x] IPC channel constants (`src/shared/ipc-channels.ts`)
- [x] Activity logger stub (structured format: timestamp, severity, module, message, metadata)
- [x] Project compiles without errors

---

## Phase 2 — Authentication
**Session files:** `@docs/features/auth.md` `@docs/data-models.md`

- [x] Login form renderer (email + password)
- [x] Main process IPC handler validates credentials against `users` table using bcrypt
- [x] On success: role returned, in-memory session established, renderer routed to Dashboard stub
- [x] On failure: error message returned to renderer
- [x] IPC handlers for role-gated features guarded (guest-list, settings reject calls without valid session)
- [x] Developer CLI seed script (`src/scripts/seed-admin.ts`) creates initial Admin account with hashed password

---

## Phase 3 — Dashboard, Activity Log & Hardware Status
**Session files:** `@docs/features/dashboard.md` `@docs/features/hardware-control.md` `@docs/integrations.md` `@docs/wireframes/02-dashboard.svg`

- [x] Dashboard renderer UI (current event banner, event details panel, sessions-today counters, activity log feed, hardware status indicators, Open Kiosk button)
- [x] Activity logger service: broadcasts log entries via IPC to Dashboard within 1 second; writes to rotating log file on disk
- [x] Hardware status polling: ADB + ESP32 + ngrok polled every 3 seconds from main process, broadcast via IPC
- [x] Open Kiosk button: opens KioskWindow, disables while open, re-enables on close
- [x] Dashboard fully read-only — Open Kiosk button is the only interactive control

---

## Phase 4 — Kiosk Window UI Shell
**Session files:** `@docs/features/kiosk-window.md` `@docs/wireframes/03-kiosk-qr-home.svg` `@docs/wireframes/04-kiosk-movement-preview.svg` `@docs/wireframes/05-kiosk-get-ready.svg` `@docs/wireframes/06-kiosk-countdown.svg` `@docs/wireframes/07-kiosk-recording.svg` `@docs/wireframes/08-kiosk-video-preview.svg`

- [x] 5-screen state machine driven by IPC events
- [x] Screen 1: QR Home Screen
- [x] Screen 2: Movement Preview Screen (movement cards with looping preview assets)
- [x] Screen 3: Get Ready + Countdown Screen (spot diagram → 3→2→1)
- [x] Screen 4: Recording Indicator (REC badge, elapsed/remaining time)
- [x] Screen 5: Video Preview & Confirmation (video playback + delivery status overlay)
- [x] Screen transitions within 500ms of IPC event
- [x] Delivery status overlay appears immediately on result, independent of video playback position
- [x] Auto-resets to QR Home after session completes
- [x] Full-screen capable
- [x] All 5 screens visually testable with hardcoded stub IPC events

---

## Phase 5 — ADB Camera Control
**Session files:** `@docs/features/hardware-control.md` `@docs/integrations.md`

- [ ] `adb-controller.ts` service with `startRecording()`, `stopRecording()`, `pullVideo()`
- [ ] All three wrapped in try/catch — failures log error, update Hardware Status, do not crash
- [ ] Recording duration read from active event config (default 8s)
- [ ] ADB invoked as `child_process`
- [ ] ADB connected/disconnected state integrated into hardware status polling from Phase 3

---

## Phase 6 — ESP32 Robot Arm Control
**Session files:** `@docs/features/hardware-control.md` `@docs/integrations.md`

- [ ] `esp32-controller.ts` service with `sendCommand(serialCommand)`
- [ ] Command sent verbatim as ASCII string via `serialport` npm package
- [ ] Baud rate and port path read from SQLite settings
- [ ] Arm failure non-fatal: catch errors, log, update Hardware Status, do not interrupt session
- [ ] ESP32 connected/disconnected state integrated into hardware status polling from Phase 3

---

## Phase 7 — FFmpeg Video Pipeline
**Session files:** `@docs/features/video-pipeline.md` `@docs/integrations.md` `@docs/data-models.md`

- [ ] `ffmpeg-pipeline.ts` service with `processVideo(rawVideoPath, eventConfig)`
- [ ] Step 1: normalise to 1080px height
- [ ] Step 2: slow-motion via `setpts` + `atempo`
- [ ] Step 3: up to 3 PNG logo overlays at event-configured x/y/w/h positions
- [ ] Step 4: background music mix via `amix`
- [ ] Step 5: compress output to WhatsApp media size cap
- [ ] All parameters from eventConfig — zero hardcoded values
- [ ] FFmpeg invoked as `child_process`
- [ ] Configurable timeout: on timeout, reject promise, log error, session marked failed, app continues

---

## Phase 8 — WhatsApp Integration
**Session files:** `@docs/features/whatsapp-guest-flow.md` `@docs/integrations.md` `@docs/data-models.md`

- [ ] `whatsapp-service.ts` with `sendTextMessage()`, `sendVideoMessage()`, `getDeliveryStatus()`
- [ ] Webhook GET handler: verify `hub.challenge` after validating `hub.verify_token`
- [ ] Webhook POST handler: validate `X-Hub-Signature-256` HMAC-SHA256 before processing; reject invalid
- [ ] Credentials read from `whatsapp_config` table (decrypted in-memory)
- [ ] All calls wrapped in try/catch — failures logged, never crash

---

## Phase 9 — Session State Machine & Guest Flow Orchestration
**Session files:** `@docs/features/whatsapp-guest-flow.md` `@docs/features/video-pipeline.md` `@docs/features/hardware-control.md` `@docs/features/kiosk-window.md` `@docs/data-models.md`

- [ ] `session-manager.ts` with state machine: idle → awaiting_name → awaiting_movement → recording → processing → complete
- [ ] Trigger word handling: busy check → name prompt
- [ ] Name received: store, send movement list, emit IPC → Kiosk Movement Preview
- [ ] Movement received: store, send "get ready", emit IPC → Countdown, send ESP32 start command, start ADB
- [ ] Recording complete: stop ADB, send ESP32 stop command, run FFmpeg
- [ ] Post-FFmpeg: three concurrent independent actions (WhatsApp send + Kiosk playback + file save)
- [ ] On WhatsApp confirmed: write `guest_sessions` DB record
- [ ] On WhatsApp failed: log error only, no DB write
- [ ] Delivery status emitted to Kiosk overlay immediately on result
- [ ] Kiosk resets to QR Home after display period; session state returns to idle
- [ ] Busy check window covers trigger receipt → Kiosk reset to QR Home
- [ ] Line-jumper rejection: busy reply + "line jumper rejected" warning log

---

## Phase 10 — Guest List
**Session files:** `@docs/features/guest-list.md` `@docs/data-models.md` `@docs/wireframes/09-guest-list.svg`

- [ ] Guest List renderer UI (search, filters, paginated table, status badges, Play/Resend/Delete actions)
- [ ] IPC handler: `getSessions(filters)` — queries `guest_sessions` with event/movement/status/search filters
- [ ] IPC handler: `resendVideo(sessionId)` — re-triggers WhatsApp video send
- [ ] IPC handler: `deleteSession(sessionId)` — removes record
- [ ] In-app video playback modal
- [ ] PDF export (name, phone, movement, timestamp columns)
- [ ] All handlers Admin-only guarded

---

## Phase 11 — Settings: Operator Management
**Session files:** `@docs/features/settings/operator-management.md` `@docs/data-models.md` `@docs/wireframes/14-settings-operators.svg`

- [ ] Operators tab renderer UI (table + Add/Edit form panel)
- [ ] IPC handler: `getOperators()`
- [ ] IPC handler: `createOperator()` — bcrypt hash, insert into `users`
- [ ] IPC handler: `updateOperator()` — re-hash password if changed
- [ ] IPC handler: `deactivateOperator()` — soft delete (`is_active = 0`)
- [ ] IPC handler: `deleteOperator()` — permanent remove
- [ ] Role fixed as `operator` — not changeable from UI

---

## Phase 12 — Settings: Asset Uploads
**Session files:** `@docs/features/settings/upload-assets.md` `@docs/wireframes/11-settings-assets.svg`

- [ ] Assets tab renderer UI (Logo Library grid + Music Library list)
- [ ] Logo upload: Electron dialog (PNG) → copy to app-managed directory → store path in SQLite
- [ ] Music upload: Electron dialog (MP3) → copy to app-managed directory → store path in SQLite
- [ ] Uploading to existing slot replaces previous file
- [ ] Raw filesystem path never exposed to renderer
- [ ] Remove button: delete file from disk + clear DB reference

---

## Phase 13 — Settings: Robot Movements
**Session files:** `@docs/features/settings/upload-movements.md` `@docs/wireframes/12-settings-movements.svg`

- [ ] Movements tab renderer UI (table + Add/Edit form with preview upload)
- [ ] IPC handler: `getMovements()`
- [ ] IPC handler: `createMovement(name, serialCommand, previewAssetPath?)`
- [ ] IPC handler: `updateMovement()`
- [ ] IPC handler: `deleteMovement()`
- [ ] Preview asset upload: Electron dialog (GIF/MP4) → app-managed directory
- [ ] Serial command stored and sent verbatim, case-sensitive

---

## Phase 14 — Settings: Event Management
**Session files:** `@docs/features/settings/event-management.md` `@docs/data-models.md` `@docs/wireframes/10-settings-events.svg`

- [ ] Events tab renderer UI (saved events list + config form + live frame preview canvas)
- [ ] Drag-and-drop logo positioning synced bidirectionally with numeric X/Y/W/H inputs
- [ ] IPC handler: `getEvents()`
- [ ] IPC handler: `saveEventDraft()` — upsert; create video directory on disk on first save only
- [ ] IPC handler: `activateEvent()` — set `is_active=1` for this event, `0` for all others
- [ ] Slug auto-generated from event name
- [ ] Logo selections from asset library (Phase 12); movements from movements table (Phase 13)

---

## Phase 15 — Settings: WhatsApp Credentials
**Session files:** `@docs/features/settings/whatsapp-credentials.md` `@docs/integrations.md` `@docs/data-models.md` `@docs/wireframes/13-settings-whatsapp.svg`

- [ ] WhatsApp tab renderer UI (API fields, read-only webhook URL, ngrok fields, tunnel status badge)
- [ ] IPC handler: `getWhatsappConfig()` — returns config with sensitive fields masked
- [ ] IPC handler: `saveWhatsappConfig()` — AES-256-GCM encrypt via Electron `safeStorage`, store, restart ngrok
- [ ] Webhook URL auto-generated from ngrok domain, shown read-only, updates after restart
- [ ] Tunnel status polled and shown in real time
- [ ] Save warns user of ~2s downtime

---

## Phase 16 — ngrok Tunnel Service
**Session files:** `@docs/integrations.md` `@docs/features/settings/whatsapp-credentials.md`

- [ ] `ngrok-service.ts` with `start()`, `stop()`, `restart()`, `getPublicUrl()`
- [ ] `onDisconnect`: log error, update ngrok status indicator on Dashboard, no crash
- [ ] Tunnel status broadcast via IPC to Dashboard hardware status indicators
- [ ] Public URL feeds the read-only webhook URL field in Settings

---

## Phase 17 — End-to-End Wiring & Hardening
**Session files:** `@docs/acceptance-criteria.md` `@docs/non-functional.md`

- [ ] Full UAT checklist in `acceptance-criteria.md` passed
- [ ] Trigger → name prompt ≤ 5 seconds
- [ ] Kiosk screen transitions ≤ 500ms
- [ ] Activity Log entries appear ≤ 1 second after event
- [ ] Hardware status updates ≤ 3 seconds after disconnect
- [ ] Login completes ≤ 2 seconds
- [ ] No uncaught exceptions from any hardware service (ADB, ESP32, FFmpeg, ngrok)
- [ ] DB write happens only on confirmed WhatsApp delivery
- [ ] Parallel post-processing verified: WhatsApp failure does not block Kiosk playback or file save
- [ ] Busy state window verified: covers trigger receipt → Kiosk reset to QR Home
- [ ] Full guest flow smoke tested end to end
