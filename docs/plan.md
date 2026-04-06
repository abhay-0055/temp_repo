# Build Plan

Phased implementation plan for the VideoBooth kiosk app.
Each phase targets a vertical slice of working, testable functionality.

---

## Phase 1 — Project Scaffolding ✅
**Goal:** Runnable Electron + TypeScript skeleton with correct build pipeline.

- TypeScript + Electron project structure (`src/main`, `src/renderer`, `src/shared`)
- `tsconfig.json`, `package.json`, `.gitignore`
- Placeholder `index.html` for operator and kiosk windows
- `npm run dev` / `npm run build` working
- `IpcChannels` and initial `types.ts` stubs

---

## Phase 2 — Database + Auth ✅
**Goal:** SQLite schema initialised on launch; Admin can log in.

- `db.ts` — full 7-table schema (users, events, movements, event_movements, guest_sessions, whatsapp_config, esp32_config)
- `auth.ts` — bcrypt login, in-memory session store, `requireSession` / `requireRole` guards
- `crypto-service.ts` — Electron `safeStorage` AES-256-GCM wrapper
- `seed-admin.ts` — CLI script to bootstrap the first Admin account
- IPC handlers: `auth:login`, `auth:logout`, `auth:get-session`
- Login screen renderer (`login.ts`) — form, error display, session token storage

---

## Phase 3 — Logger + Crypto + Window Shell ✅
**Goal:** Shared infrastructure services and operator window shell post-login.

- `logger.ts` — structured log entries, file rotation, IPC broadcast to renderer
- Dashboard shell: topbar with nav tabs, event banner, panels (event details, hardware status, sessions today, activity log feed)
- `dashboard.ts` renderer — populates panels from `dashboard:get-data` IPC
- Live `log:entry` and `hw:status-update` subscriptions

---

## Phase 4 — Hardware Services ✅
**Goal:** ADB camera, ESP32 robot arm, and hardware status polling live.

- `adb-controller.ts` — `startRecording()`, `stopRecording()`, `pullVideo()` via child_process
- `esp32-controller.ts` — `sendCommand()` over USB Serial via `serialport`; port/baud from `esp32_config` table
- `hardware-status.ts` — polls ADB + ESP32 + ngrok every 3 s; broadcasts `HW_STATUS_UPDATE`
- All hardware calls wrapped in try/catch — failures logged, never crash the app

---

## Phase 5 — FFmpeg Video Pipeline ✅
**Goal:** Raw ADB video in → branded, processed MP4 out.

- `ffmpeg-pipeline.ts` — `processVideo()` two-pass H.264 encode: normalise, slow-motion (`setpts`), up to 3 logo overlays at configured positions, background music mix, 50 MB size cap
- Unit-testable: all FFmpeg arguments built as a plain array before execution

---

## Phase 6 — WhatsApp Service + Webhook Server ✅
**Goal:** Outbound WhatsApp messages; inbound webhook receives guest messages.

- `whatsapp-service.ts` — `sendTextMessage()`, `sendVideoMessage()` (upload → send), delivery status tracking, webhook payload parser, HMAC-SHA256 signature validation
- `webhook-server.ts` — Express on `:3000`, `GET /webhook` verification + `POST /webhook` HMAC validation, routes to `handleWebhookPayload()`
- ngrok tunnel integration (auto-start via `@ngrok/ngrok`)
- Credentials loaded fresh per-request from encrypted `whatsapp_config` DB row

---

## Phase 7 — Kiosk Window ✅
**Goal:** Full 5-screen kiosk cycle driven by IPC from the session manager.

- `kiosk/index.html` + `kiosk.ts` — screens: QR Home → Movement Preview → Get Ready → Countdown → Recording Indicator → Video Preview & Confirmation
- IPC listeners: `kiosk:movement-preview`, `kiosk:countdown-start`, `kiosk:recording-start`, `kiosk:video-preview`
- Auto-opens on secondary monitor; `kiosk:closed` broadcast on window close
- Dev overlay (backtick key) for jumping to any screen with stub data

---

## Phase 8 — Dashboard ✅
**Goal:** Full post-login dashboard with live data and kiosk controls.

- `dashboard:get-data` IPC handler — active event info, session counts (today), hardware status
- `dashboard.ts` renderer — event details panel, hardware badges, sessions-today grid, activity log feed (newest-first, 200-entry cap)
- Open Kiosk Window button (disabled while kiosk is open; re-enabled on `kiosk:closed`)
- `kiosk:open` / `kiosk:close` IPC handlers

---

## Phase 9 — Session State Machine ✅
**Goal:** End-to-end guest session from WhatsApp trigger to DB write.

- `session-manager.ts` — full state machine: idle → awaiting_name → awaiting_movement → recording → processing → complete
- Trigger word detection (`hello_photobooth`), busy/line-jumper rejection
- Movement list dispatch to WhatsApp + kiosk simultaneously
- ADB recording + ESP32 movement command (non-fatal on arm failure)
- FFmpeg pipeline invocation
- Parallel post-processing: WhatsApp video delivery, kiosk video preview (`kiosk:video-preview`), event-dir file save
- SQLite `guest_sessions` write only on confirmed WhatsApp delivery
- Activity log entries at every state transition

---

## Phase 10 — Guest List ✅
**Goal:** Admin-only Guest List page with video playback, resend, delete, and PDF export.

- `ipc/guest-list.ts` — 5 IPC handlers: `guest-list:filter-data`, `guest-sessions:list`, `guest-sessions:resend`, `guest-sessions:delete`, `guest-sessions:export-pdf`
- All handlers guarded with `requireRole(token, 'admin')`
- Filtered, paginated query (search, event, movement, status filters; 20 rows/page)
- Resend: re-triggers `sendVideoMessage()` for an existing session
- Delete: removes `guest_sessions` record with confirmation dialog
- PDF export: builds HTML table, generates PDF via Electron `printToPDF()`, saved via system save dialog
- Renderer: `guest-list.ts` — tab switching, filter bar (debounced search), paginated table, action buttons, in-app `<video>` modal for playback
- Guest List tab hidden for Operator role; visible and functional for Admin

---

## Phase 11 — Settings: Operator Management ✅
**Goal:** Admin can create, edit, and deactivate Operator accounts (FR-14).

- IPC handlers: `operators:list`, `operators:create`, `operators:update`, `operators:deactivate`, `operators:delete`
- Settings → Operators tab UI: table (name, username, status badge, edit/delete actions) + right-side add/edit form panel
- Password stored as bcrypt hash (cost 12); role locked to `operator`
- AC-12: Admin creates operator; operator can log in

---

## Phase 12 — Settings: Asset Uploads ✅
**Goal:** Admin can upload logo PNGs and background music MP3s (FR-15).

- `assets` table in DB stores filename + UUID-based `stored_name`; raw path never leaves main process
- IPC handlers: `asset:list`, `asset:upload-logo`, `asset:upload-music`, `asset:remove` — Electron file dialog → validate size → copy to `userData/assets/{logos,music}/` → insert/delete DB row
- `asset://` custom protocol serves files to renderer; `path.basename()` prevents path traversal
- Settings tab restructured with Operators / Assets sub-navigation
- Settings → Assets tab UI: Logo Library card grid (≤5 slots, thumbnail preview) + Music Library list + info note
- AC-13: Upload without accessing OS filesystem outside the app ✅

---

## Phase 13 — Settings: Movement Management ✅
**Goal:** Admin can create, edit, and delete movement definitions (FR-16).

- IPC handlers: `movements:list`, `movements:create`, `movements:update`, `movements:delete`
- Optional preview asset upload (`asset:upload-movement-preview`) — GIF/MP4, max 20 MB, stored in `userData/assets/movement-previews/`, served via `asset://` protocol
- Serial command stored and sent verbatim (case-sensitive)
- Delete removes from `event_movements` join table + cleans up preview file from disk
- Settings sub-navigation extended to Operators / Assets / Movements
- Settings → Movements tab UI: table (Name · Serial Command · Preview badge · Actions) + right-side add/edit form with preview area (GIF renders as `<img>`, MP4 as `<video autoplay muted loop>`)
- Kiosk CSP updated to allow `asset:` in `img-src` and `media-src`

---

## Phase 14 — Settings: Event Management 🔲
**Goal:** Admin can configure and activate events with full branding (FR-17).

- IPC handlers: `events:list`, `events:create`, `events:update`, `events:delete`, `events:set-active`
- Settings → Events tab UI: left panel (saved events list), right panel (event config form), live logo-position canvas
- Logo position & size numeric inputs (X/Y/W/H per logo slot)
- Event directory created on save; only one event active at a time
- AC-14: New event with logos, music, movements, recording settings; directory created on save

---

## Phase 15 — Settings: WhatsApp Credentials 🔲
**Goal:** Admin can update WhatsApp Cloud API and ngrok credentials in-app (FR-18).

- IPC handlers: `wa-config:get`, `wa-config:save` — read/write encrypted `whatsapp_config` row
- Settings → WhatsApp tab UI: access token, phone number ID, webhook verify token, ngrok auth token + static domain, webhook URL (read-only), tunnel status badge
- "Save & Reconnect" triggers ngrok restart with new config
- AC-15: Updating credentials restarts ngrok tunnel

---

## Remaining Work Summary

| Phase | Feature | Status |
|---|---|---|
| 11 | Operator Management (FR-14) | ✅ Complete |
| 12 | Asset Uploads (FR-15) | ✅ Complete |
| 13 | Movement Management (FR-16) | ✅ Complete |
| 14 | Event Management (FR-17) | 🔲 Not started |
| 15 | WhatsApp Credentials (FR-18) | 🔲 Not started |
