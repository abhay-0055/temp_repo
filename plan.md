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
- `seed-admin.ts` — CLI script: `create` bootstraps the first Admin account (exits with warning if one already exists); `list` prints all admin display names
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

- `adb-controller.ts` — `openCameraForRecording()` (wake + launch + stabilise), `startRecording()` (press shutter), `stopRecording()`, `pullVideo()` via child_process
- `esp32-controller.ts` — `sendCommand()` over USB Serial via `serialport`; port/baud from `esp32_config` table
- `hardware-status.ts` — polls ADB + ESP32 + ngrok every 3 s; broadcasts `HW_STATUS_UPDATE`
- All hardware calls wrapped in try/catch — failures logged, never crash the app

---

## Phase 5 — FFmpeg Video Pipeline ✅
**Goal:** Raw ADB video in → branded, processed MP4 out.

- `ffmpeg-pipeline.ts` — `processVideo()` two-pass H.264 encode: normalise to 1080×1920 (portrait 9:16, matching the settings canvas coordinate space), slow-motion (`setpts`), up to 3 logo overlays at configured positions, background music mix, 16 MB WhatsApp size cap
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

### Kiosk & Video Pipeline Bug Fixes (Session 2)

- **Recording timing**: `COUNTDOWN_DURATION_MS` corrected to `6_000` ms (was `3_000`) — kiosk Get Ready (3 s) + countdown 3→2→1 (3 s) = 6 s total before recording starts
- **Music loop after reset**: `transitionTo()` now pauses + clears the `<video>` element when leaving the `video-preview` screen; the hidden element was looping audio indefinitely
- **Video preview blank**: `processedVideoPath` converted to a `file://` URL via `pathToFileURL()` before emitting to the kiosk renderer; Chromium cannot load raw fs paths as media sources
- **Delivery badge pending state**: Added missing `.delivery-badge.pending` CSS rules to `kiosk/index.html`

### WhatsApp Delivery File-Size Fix (Session 3)

- **Target size**: Lowered `TARGET_SIZE_BYTES` from 95% to 88% of the 16 MB cap — encoder + MP4 container overhead overshoots by 3–8% on short clips; 88% leaves ~1.9 MB headroom
- **Maxrate**: Tightened from `1.5 ×` to `1.1 ×` target bitrate to prevent burst encoding from blowing the file-size budget on logo-composited sections
- **bufsize**: Reduced from `2 ×` to `1 ×` target bitrate (one second of bits) for tighter rate distribution
- **Missing `-shortest`**: Added to pass 2 — without it, a long music file extended the output to the music track's full duration

### Bug Fixes & Refinements (Session 4)

- **Camera opens too late**: Split `startRecording()` into `openCameraForRecording()` (wake screen + touch ref file + `am start` + 1.5 s stabilise) and `startRecording()` (just `KEYCODE_CAMERA` press). Session manager now sleeps `6000 − 1500 = 4500 ms` after `KIOSK_COUNTDOWN_START`, calls `openCameraForRecording()`, then emits `KIOSK_RECORDING_START` and calls `startRecording()` — camera fires exactly at countdown = 0.
- **Kiosk page-flow bounce** (`sending → QR home → success → QR home`): Kiosk's 8 s auto-reset timer now only starts once delivery is finalised (`success` or `error`). When status is `pending` the reset box is hidden and no timer runs — kiosk waits for the follow-up `KIOSK_VIDEO_PREVIEW` event.
- **Video aspect ratio non-standard**: FFmpeg `scale` filter changed from `scale=-2:1080` (608×1080 / 76:135 after GCD reduction) to `scale=1080:1920:force_original_aspect_ratio=decrease,pad=1080:1920:(ow-iw)/2:(oh-ih)/2` — output is always exactly 1080×1920 (9:16 portrait), matching the settings canvas coordinate space.
- **Logo placement mismatch**: Logo x/y/w/h coordinates are stored in 1080×1920 space (the settings canvas). The old 608×1080 FFmpeg output caused logos to be misaligned and over-scaled. The 1080×1920 output fix resolves this — canvas coordinates now map 1:1 to the rendered video frame.
- **`sendTextMessage` transient network failures**: Added up to 3 attempts with 1 s × attempt back-off for network-level errors (`fetch failed`, `ECONNRESET`, etc.). HTTP 4xx/5xx responses from Meta are not retried.

---

---

### ESP32 Settings UI (post-launch addition)

Added **Settings → ESP32** tab so the serial port can be configured from within the app — no direct SQLite access required.

- `ipc/esp32-config.ts` — three handlers (admin only):
  - `esp32-config:get` — returns `{ portPath, baudRate }` from `esp32_config` table
  - `esp32-config:save` — persists new port path + baud rate; closes the active `SerialPort` instance so it reopens with the new config on the next `sendCommand()` call
  - `esp32-config:scan-ports` — calls `SerialPort.list()`, filters to USB serial adapters (`ttyUSB*`, `ttyACM*`, `COM*`, `cu.usb*`), returns path + manufacturer + serial number
- `IpcChannels.ESP32_CONFIG_GET / SAVE / SCAN_PORTS` added to `shared/ipc-channels.ts`
- `Esp32ConfigDisplay`, `Esp32ConfigSaveData`, `SerialPortInfo` types added to `shared/types.ts`
- `window.videobooth.esp32Config` bridge added to `preload.ts`
- `renderer/operator/esp32-config.ts` — script-mode renderer: loads config on panel activate, Scan Ports button lists detected devices with a "Use" button to fill the path input, live ESP32 hardware status badge via `HW_STATUS_UPDATE`, Save button with success/error feedback
- `settings-subtab-esp32` + `settings-panel-esp32` added to `index.html`; CSS for scan results list added
- All five existing `activateXPanel()` functions updated to hide `settings-panel-esp32` and deactivate `settings-subtab-esp32`
- `initDashboard()` in `dashboard.ts` calls `setupEsp32SubTab()` after login

---

## Remaining Work Summary

All 15 phases and all feature requirements (FR-01 – FR-20) are complete. Post-launch fixes and the ESP32 Settings UI addition have been applied. The app is ready for UAT and production hardware testing.
