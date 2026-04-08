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

## Phase 14 — Settings: Event Management ✅
**Goal:** Admin can configure and activate events with full branding (FR-17).

- IPC handlers: `events:list`, `events:save-draft` (upsert), `events:set-active`
- `events:save-draft`: `id=null` → INSERT + slugify name + `mkdirSync(userData/videos/<slug>/)` on disk; `id=number` → UPDATE only (slug + directory immutable)
- `event_movements` join table fully replaced on every save-draft call
- Settings sub-navigation extended to Operators / Assets / Movements / Events
- Settings → Events tab: left panel (events list with ACTIVE/INACTIVE badges), right section (flat form + 3-column logo placement)
- Form: flat layout (no section cards) — event name (live slug preview), recording duration, slow-motion factor, repeat guests toggle, music dropdown, robot arm movements as numbered dropdown slots
- Logo Placement: 3-column row — L1/L2/L3 vertical tab strip | large portrait canvas | logo controls panel
- Canvas: portrait 1080×1920 logical space; fit-to-area sizing via `ev-canvas-area` dimensions; all 3 logo slots always drawn; actual PNG rendered via image cache + `ctx.drawImage()`; active slot has corner resize handles; drag-to-move and corner-drag-to-resize; bidirectional sync with X/Y/W/H inputs; ResizeObserver redraws on container resize
- Logo controls panel: Logo 1/2/3 horizontal tabs + Asset dropdown + X/Y/W/H 2×2 grid; Save Draft / Activate / Cancel stacked vertically at bottom, always visible
- Activate button: deactivates all events, activates target; dashboard banner refreshes immediately via `window.refreshDashboard()`; one active event at a time
- AC-14: New event with logos, music, movements, recording settings; directory created on first save ✅

---

## Phase 15 — Settings: WhatsApp Credentials ✅
**Goal:** Admin can update WhatsApp Cloud API and ngrok credentials in-app (FR-18).

- `ngrok-service.ts` — `startNgrok()`, `stopNgrok()`, `restartNgrok()`, `getNgrokStatus()`, `getNgrokWebhookUrl()` using `@ngrok/ngrok` SDK; auto-starts on app init if credentials exist; `onStatusChange` callback handles unexpected disconnects — logs error, broadcasts `HW_STATUS_UPDATE` immediately without waiting for the 3 s hardware poll
- IPC handlers: `wa-config:get` (returns `isSet` booleans for sensitive fields + plaintext phoneNumberId / domain), `wa-config:save` (encrypts non-empty sensitive fields via `safeStorage`, skips blank = keep existing, updates DB, restarts ngrok), `ngrok:status`
- ngrok restart non-fatal on save — DB write succeeds regardless; connection error returned as warning in response
- Settings sub-navigation extended to Operators / Assets / Movements / Events / WhatsApp
- Settings → WhatsApp tab UI: two section cards (WhatsApp Cloud API / ngrok Tunnel) — masked password inputs with "Configured/Not set" badges, read-only webhook URL with Copy button, Tunnel Status badge (live via `HW_STATUS_UPDATE`), amber downtime warning, "Save & Reconnect" button, blue security note
- AC-15: Updating credentials calls `restartNgrok()` — new tunnel established with fresh config ✅

---

## Post-Phase 15 Refinements (applied after all phases complete)

### ngrok Disconnect Handling

- `onStatusChange` callback added to `ngrok.forward()` — fires on `'closed'` (network drop / token expiry) and `'connected'` (reconnect)
- On `'closed'`: sets `activeListener = null`, logs error, broadcasts `HW_STATUS_UPDATE` immediately (no wait for next 3 s poll)
- On `'connected'`: logs success, broadcasts `HW_STATUS_UPDATE` with ngrok connected
- `broadcastNgrokStatus()` merges with `getLastHardwareStatus()` — ADB/ESP32 fields not overwritten by ngrok-only events

### Settings Bug Fixes

- **Settings layout overflow**: `login.ts` was setting `#dashboard-view` to `display: block` instead of `display: flex`; the flex-column chain that constrains heights and enables `overflow-y: auto` on sub-panels was broken — fixed
- **Movements preview placeholder invisible**: `.mv-preview-placeholder` text was near-invisible on dark background — lightened text colour and raised icon opacity
- **MP4 preview streaming broken**: `asset://` protocol handler used `net.fetch('file://...')` which did not set `Content-Type: video/mp4` or handle HTTP `Range` requests; replaced with `fs.createReadStream`-based handler with correct MIME types and `206 Partial Content` for Range requests

---

## Remaining Work Summary

All 15 phases and all feature requirements (FR-01 – FR-20) are complete. The app is ready for UAT and production hardware testing.
