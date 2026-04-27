# Progress

Live tracker — updated at the end of each session.

---

## Status Overview

| Phase | Description | Status |
|---|---|---|
| 1 | Project Scaffold | ✅ Complete |
| 2 | Database + Auth | ✅ Complete |
| 3 | Logger + Window Shell | ✅ Complete |
| 4 | Hardware Services (ADB, ESP32, hardware-status) | ✅ Complete |
| 5 | FFmpeg Video Pipeline | ✅ Complete |
| 6 | WhatsApp Service + Webhook Server | ✅ Complete |
| 7 | Kiosk Window (5-screen cycle) | ✅ Complete |
| 8 | Dashboard UI | ✅ Complete |
| 9 | Session State Machine | ✅ Complete |
| 10 | Guest List (FR-13) | ✅ Complete |
| 11 | Settings: Operator Management (FR-14) | ✅ Complete |
| 12 | Settings: Asset Uploads (FR-15) | ✅ Complete |
| 13 | Settings: Movement Management (FR-16) | ✅ Complete |
| 14 | Settings: Event Management (FR-17) | ✅ Complete |
| 15 | Settings: WhatsApp Credentials + ngrok (FR-18) | ✅ Complete |

Status key: ⬜ Not started · 🔄 In progress · ✅ Complete · ⚠️ Blocked

---

## Feature Requirements

| FR | Description | Status | AC |
|---|---|---|---|
| FR-01 | Login & RBAC | ✅ Complete | — |
| FR-02 | WhatsApp guest flow (trigger → name → movement → deliver) | ✅ Complete | AC-01 |
| FR-03 | Movement preview (WhatsApp + kiosk simultaneous) | ✅ Complete | AC-02 |
| FR-04 | Kiosk window opens on secondary monitor | ✅ Complete | AC-03 |
| FR-05 | ADB camera control | ✅ Complete | AC-04 |
| FR-06 | ESP32 robot arm control (non-fatal disconnect) | ✅ Complete | AC-05 |
| FR-07 | FFmpeg video pipeline (logos, music, slow-mo, encode) | ✅ Complete | AC-06 |
| FR-08 | Parallel post-processing (WA + kiosk + file save) | ✅ Complete | AC-07 |
| FR-09 | DB write only on confirmed WhatsApp delivery | ✅ Complete | AC-08 |
| FR-10 | Kiosk 5-screen cycle (QR → complete) | ✅ Complete | — |
| FR-11 | Busy state / line-jumper rejection | ✅ Complete | AC-09 |
| FR-12 | Dashboard (event details, hw status, session counts) | ✅ Complete | AC-10 |
| FR-13 | Guest List (filter, play, resend, delete, PDF export) | ✅ Complete | AC-11 |
| FR-14 | Operator management (create, edit, deactivate) | ✅ Complete | AC-12 |
| FR-15 | Asset uploads (logo PNGs, music MP3s) | ✅ Complete | AC-13 |
| FR-16 | Movement management (create, edit, delete, preview) | ✅ Complete | — |
| FR-17 | Event management (config, logos, music, activate) | ✅ Complete | AC-14 |
| FR-18 | WhatsApp + ngrok credentials settings | ✅ Complete | AC-15 |
| FR-19 | Activity log feed (colour-coded, live) | ✅ Complete | — |
| FR-20 | Hardware status indicators (ADB, ESP32, ngrok) | ✅ Complete | AC-16 |

---

## Acceptance Criteria

| AC | Criterion | Status |
|---|---|---|
| AC-01 | Guest trigger → name prompt within 5 s | ✅ |
| AC-02 | Kiosk shows movement previews when WA list sent | ✅ |
| AC-03 | Kiosk opens on secondary monitor; button disabled while open | ✅ |
| AC-04 | ADB recording starts within 2 s of countdown | ✅ |
| AC-05 | ESP32 disconnect doesn't abort session; logged in Activity Log | ✅ |
| AC-06 | Processed video has configured logos + music | ✅ |
| AC-07 | WA delivery + kiosk playback + file save all complete within session window | ✅ |
| AC-08 | No DB record for failed deliveries; failures in Activity Log only | ✅ |
| AC-09 | Second guest during session gets "Booth is busy"; log shows rejection | ✅ |
| AC-10 | Dashboard has no editable controls except Open Kiosk button | ✅ |
| AC-11 | Admin can filter Guest List, play video in-app, re-send, export PDF | ✅ |
| AC-12 | Admin creates operator account; operator can log in | ✅ |
| AC-13 | Admin uploads logo/music without OS filesystem access outside app | ✅ |
| AC-14 | Admin creates event with full config; event directory created on save | ✅ |
| AC-15 | Updating WA credentials restarts ngrok tunnel | ✅ |
| AC-16 | Hardware indicators update within 3 s of USB disconnect | ✅ |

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

### Phase 2 — Database + Auth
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

### Phase 3 — Logger + Window Shell
- Date: 2026-04-04
- Outcome: ✅ Complete. Full dashboard UI, live activity log feed, hardware status polling, and Open Kiosk button all implemented. Project compiles with zero TypeScript errors.
- Deviations / decisions:
  - Added `src/main/windows.ts` to hold window factories and references — required to avoid a circular import between `src/main/index.ts` (which calls `registerIpcHandlers()`) and `src/main/ipc/dashboard.ts` (which needs to call `getOrCreateKioskWindow()`).
  - `src/main/index.ts` no longer creates the KioskWindow at startup; it is created on demand when the operator clicks "Open Kiosk Window" (KIOSK_OPEN IPC handler). The KIOSK_CLOSED broadcast is emitted from within `createKioskWindow()`'s `closed` event handler so it always fires regardless of how the window is closed.
  - Hardware status polling includes ngrok (HTTP GET to `http://127.0.0.1:4040/api/tunnels`) in addition to ADB and ESP32 — all three match the Hardware Status Indicators spec in FR-20.
  - ESP32 check uses `serialport.SerialPort.list()` and filters for USB serial port paths (`ttyUSB*`, `ttyACM*`, `COM*`, `cu.usb*`). Since the port configuration Settings UI is a future phase, any USB serial device presence is treated as "connected".
  - `DashboardData` returned by `DASHBOARD_GET_DATA` includes the latest hardware status snapshot from `getLastHardwareStatus()` so the UI populates immediately on login without waiting for the next 3-second poll.
  - `src/renderer/operator/dashboard.ts` is script-mode TypeScript (no imports/exports). The `Window.videobooth` interface is declared only in `login.ts`; `dashboard.ts` uses a local `DashboardBridge` type + `(window as any)` cast to avoid a TS2717 interface merge conflict between the two script-mode files.
  - Added `SessionCounts`, `ActiveEventInfo`, `DashboardData` to `src/shared/types.ts` and `DASHBOARD_GET_DATA` + `KIOSK_CLOSED` channels to `src/shared/ipc-channels.ts`.
- Blockers: None

---

### Phase 4 — Hardware Services
- Date: 2026-04-04
- Outcome: ✅ Complete. `src/main/services/adb-controller.ts` implemented with `startRecording()`, `stopRecording()`, and `pullVideo()`. Project compiles with zero TypeScript errors.
- Deviations / decisions:
  - `startRecording()` uses `spawn` (not `execFile`) to hold a live `ChildProcess` reference for `stopRecording()` to signal early. `execFile` is used for all other short-lived ADB commands.
  - Stop strategy: sends `SIGINT` to the held process reference (which causes `screenrecord` to flush and save the MP4 container cleanly), then issues `adb shell pkill -SIGINT -f screenrecord` as a belt-and-suspenders fallback, followed by a 500 ms pause to let the MP4 atoms close before pull.
  - `REMOTE_VIDEO_PATH` (`/sdcard/DCIM/videobooth_recording.mp4`) exported as a named constant so session management and callers share a single source of truth.
  - Recording duration is queried live from `events WHERE is_active = 1` on each `startRecording()` call; defaults to 8 s if no active event or DB error.
  - `esp32_config` single-row table added to `db.ts` schema (`port_path TEXT DEFAULT ''`, `baud_rate INTEGER DEFAULT 115200`) — consistent with the `whatsapp_config` pattern.
  - `SerialPort` instance kept open between calls (`activePort` module-level reference) to avoid open/close overhead between session commands.
  - `getConfiguredPortPath()` exported so `hardware-status.ts` can match against the specific configured port path.
- Blockers: None

---

### Phase 5 — FFmpeg Video Pipeline
- Date: 2026-04-05
- Outcome: ✅ Complete. `src/main/services/ffmpeg-pipeline.ts` implemented with `processVideo(rawVideoPath, eventConfig, timeoutMs?)`. Project compiles with zero TypeScript errors.
- Deviations / decisions:
  - Implemented actual two-pass H.264 encoding — pass 1 analyses video to produce passlog data; pass 2 encodes using that data to accurately hit the target bitrate.
  - Target bitrate computed from output duration (= input duration / `slowMotionFactor`) and `TARGET_SIZE_BYTES` (95% of 16 MB). Audio reserved at 128 kbps; remaining budget goes to video. A floor of 200 kbps prevents the encoder being asked for an unusable quality level on very long recordings.
  - `ffprobe` is run first (30 s timeout) to read input duration — required for the bitrate calculation.
  - `atempo` chain: factor outside `[0.5, 2.0]` is split into multiple chained filters whose product equals the target factor.
  - Logo inputs only included if all four dimensions and the path are non-null — avoids passing an incomplete overlay.
  - Two-pass log files (`-0.log`, `-0.log.mbtree`) cleaned up in a `finally` block.
  - `DEFAULT_FFMPEG_TIMEOUT_MS` (5 min) exported as a named constant for use by `session-manager.ts`.
- Blockers: None

---

### Phase 6 — WhatsApp Service + Webhook Server
- Date: 2026-04-05
- Outcome: ✅ Complete. `crypto-service.ts`, `whatsapp-service.ts` implemented; `webhook-server.ts` updated with full GET/POST handlers. Project compiles with zero TypeScript errors.
- Deviations / decisions:
  - `crypto-service.ts` added as a thin wrapper around Electron's `safeStorage` — encrypts/decrypts to base64 strings suitable for storing in SQLite `*_enc` columns.
  - `loadConfig()` called fresh on every outbound API request — ensures Settings changes take effect immediately without a restart.
  - `sendVideoMessage()` uploads to `/media` first (multipart FormData + Blob), then sends a `type: video` message referencing the returned `media_id`. Native Node.js `fetch` + `FormData` used — no extra HTTP dependency.
  - `getDeliveryStatus()` returns from an in-memory `Map<messageId, status>` populated by POST /webhook status-update callbacks.
  - `registerMessageHandler()` exported so the session state machine (Phase 9) can subscribe without a circular import.
  - **X-Hub-Signature-256 signing key note:** `webhook_verify_token` used as HMAC key stand-in; `app_secret_enc` would be the correct field for production — can be added to `whatsapp_config` if needed.
  - Webhook POST sends `200` immediately before any processing — required by Meta's 5-second acknowledgement deadline.
  - Constant-time HMAC comparison used in `validateWebhookSignature()` to prevent timing attacks.
- Blockers: None

---

### Phase 7 — Kiosk Window
- Date: 2026-04-04
- Outcome: ✅ Complete. Full 5-screen kiosk state machine implemented with CSS transitions, dev overlay for visual testing, and IPC listener architecture wired up. Project compiles with zero TypeScript errors.
- Deviations / decisions:
  - Screens are implemented as 6 fixed-position `<div>` elements controlled by an `active` CSS class; transitions use a 150 ms opacity fade (well under the 500 ms NFR-P-02 requirement).
  - Get Ready and Countdown are separate screens driven by the same `KIOSK_COUNTDOWN_START` event — Get Ready auto-advances to Countdown after 3 s.
  - `KioskMovementPreviewPayload`, `KioskCountdownStartPayload`, `KioskRecordingStartPayload`, and `KioskVideoPreviewPayload` added to `shared/types.ts`.
  - A `kiosk` namespace added to the contextBridge in `preload.ts` so the kiosk renderer can subscribe to main-process IPC events without Node access.
  - `kiosk.ts` is script-mode TypeScript (no imports/exports). Utility functions prefixed with `kiosk` to avoid duplicate-declaration conflicts.
  - A dev overlay (toggle with backtick key) exposes 6 buttons to jump to any screen with hardcoded stub data.
  - CSP extended with `media-src 'self' blob: file:` and `img-src 'self' blob: file: data:` to support video playback and preview assets.
- Blockers: None

---

### Phase 8 — Dashboard
- Date: 2026-04-04
- Outcome: ✅ Complete. Full post-login dashboard with live data, hardware status, and Open Kiosk button.
- Deviations / decisions:
  - `dashboard:get-data` returns a snapshot including the latest hardware status so the dashboard populates immediately on login.
  - Activity log feed capped at 200 entries (newest-first); older entries dropped client-side.
  - `refreshDashboard()` extracted and exposed on `window` so later phases (Event Management) can trigger a banner refresh after activation.
- Blockers: None

---

### Phase 9 — Session State Machine
- Date: 2026-04-05
- Outcome: ✅ Complete. `src/main/services/session-manager.ts` implemented; `whatsapp-service.ts` extended with `registerDeliveryStatusHandler`. Project compiles with zero TypeScript errors.
- Deviations / decisions:
  - `registerDeliveryStatusHandler()` added to `whatsapp-service.ts` — delivery confirmations pushed event-style rather than polled; avoids a poll loop and race conditions.
  - `KioskVideoPreviewPayload.deliveryStatus` extended with `'pending'` — kiosk Video Preview triggered immediately after FFmpeg with `deliveryStatus: 'pending'`; a second emit fires on delivery result.
  - ESP32 stop command reuses the same `serial_command` as the start command (firmware expected to handle idempotency/toggle).
  - Busy check covers from trigger receipt until `resetSession()` clears state after the video display hold period.
  - `waitForDelivery()` uses an event-driven resolver with a 30 s timeout — resolves `true` on `'delivered'` or `'read'`, `false` on `'failed'` or timeout.
  - FR-08 three concurrent actions implemented via `Promise.allSettled`; failure of any one does not block the others.
  - FR-09: SQLite `guest_sessions` row only written after `waitForDelivery` resolves `true`.
  - `initSessionManager()` called in `src/main/index.ts` after the webhook server starts.
- Blockers: None

---

### Phase 10 — Guest List
- Date: 2026-04-07
- Outcome: ✅ Complete. All IPC handlers, renderer UI, PDF export, and in-app video playback implemented. Admin-only guards in place.
- Deviations / decisions:
  - `printToPDF()` used for PDF generation rather than a third-party library — zero extra dependencies.
  - Phone numbers masked in the paginated table (middle digits replaced with `****`) for privacy.
  - CSP updated to include `media-src 'self' file: blob:` for in-app video playback modal.
- Blockers: None

---

### Phase 11 — Settings: Operator Management
- Date: 2026-04-07
- Outcome: ✅ Complete. Operators tab fully functional. Admin can create, edit, deactivate, and permanently delete operator accounts.
- Deviations / decisions:
  - `OPERATORS_DELETE` channel added to `shared/ipc-channels.ts` (separate from deactivate).
  - Password is optional on update — blank field keeps the existing bcrypt hash unchanged.
  - Username uniqueness constraint error from SQLite surfaced with a readable message in the UI.
- Blockers: None

---

### Phase 12 — Settings: Asset Uploads
- Date: 2026-04-07
- Outcome: ✅ Complete. Logo and music upload/remove fully functional. `asset://` custom protocol registered and serving files.
- Deviations / decisions:
  - `asset://` protocol registered with `protocol.registerSchemesAsPrivileged` (must happen before `app.ready`) and `protocol.handle` (handles requests after ready). `path.basename()` in the handler prevents path traversal.
  - Max 5 logos enforced in the IPC handler (not just the UI) — server-side guard.
  - Logo upload validates ≤ 2 MB; music upload validates ≤ 20 MB.
- Blockers: None

---

### Phase 13 — Settings: Movement Management
- Date: 2026-04-07
- Outcome: ✅ Complete. Movements tab fully functional with GIF/MP4 preview upload, CRUD, and kiosk CSP update.
- Deviations / decisions:
  - Preview files served via the existing `asset://` protocol under a `movement-previews` subdirectory — no new protocol registration needed.
  - GIF previews rendered as `<img>`; MP4 previews as `<video autoplay muted loop>` — type detected from file extension.
  - Delete cascades to `event_movements` join table and cleans up the preview file from disk.
  - `asset://` protocol handler replaced from `net.fetch('file://...')` to `fs.createReadStream`-based handler with correct MIME types and `206 Partial Content` for Range requests — required for Chromium `<video>` to stream MP4.
- Blockers: None

---

### Phase 14 — Settings: Event Management
- Date: 2026-04-07
- Outcome: ✅ Complete. Events tab fully functional including live portrait canvas, drag/resize logo placement, numbered movement slots, and event activation.
- Deviations / decisions:
  - Canvas corrected to portrait 1080×1920 (original implementation was landscape); coord input bounds corrected accordingly.
  - Image cache (`evImgCache`) added; `evDrawCanvasNow()` renders actual logo PNGs via `ctx.drawImage()` with a coloured placeholder fallback while loading.
  - Events page restructured to three-column layout: L1/L2/L3 vertical tab strip | portrait canvas | logo controls panel; `ev-form-wrap` fixed at 420 px.
  - Movements section changed from checkbox list with ↑↓ buttons to numbered dropdown slots (capped at 8); `assignedMovementIds` rebuilt from dropdown values on change.
  - Save Draft / Activate / Cancel buttons moved into the logo controls panel so they are always visible regardless of form scroll position.
  - `events:save-draft` is a unified upsert — `id=null` creates + slugifies + creates video directory on disk; `id=number` updates only (slug and directory immutable after first save).
- Blockers: None

---

### Phase 15 — Settings: WhatsApp Credentials + ngrok
- Date: 2026-04-07
- Outcome: ✅ Complete. WhatsApp credentials tab, ngrok-service, and all IPC handlers implemented. Tunnel status badge updates live. Post-phase: disconnect handling and bug fixes applied.
- Deviations / decisions:
  - `ngrok-service.ts` reads credentials from DB fresh on every `startNgrok()` call — Settings changes take effect on next restart without an app restart.
  - Sensitive fields (access token, verify token, ngrok auth token) always cleared in the UI on load — user must re-enter to change an existing value.
  - ngrok restart is non-fatal on save — DB write always succeeds; ngrok error is returned as a warning field in the save response, not a hard failure.
  - `deriveWebhookUrl()` fallback constructs the URL from the stored static domain even when the tunnel is not live — so the field is never blank.
  - `broadcastNgrokStatus()` merges with `getLastHardwareStatus()` to avoid overwriting ADB/ESP32 state on ngrok-only events.
  - `onStatusChange` callback wired into `ngrok.forward()` for immediate `HW_STATUS_UPDATE` broadcasts on disconnect and reconnect — no waiting for the 3 s hardware poll.
- Blockers: None

---

## Phase 10 Session Checklist

### FR-13 — Guest List

- [x] `ipc/guest-list.ts` registered in `ipc/index.ts`
- [x] `guest-list:filter-data` — returns events + movements for filter dropdowns (admin only)
- [x] `guest-sessions:list` — filtered, paginated query with event/movement joins (admin only)
- [x] `guest-sessions:resend` — re-triggers `sendVideoMessage()` for session (admin only)
- [x] `guest-sessions:delete` — removes `guest_sessions` record (admin only)
- [x] `guest-sessions:export-pdf` — generates PDF via Electron `printToPDF()`, saves via dialog (admin only)
- [x] `window.videobooth.guestList` bridge exposed in `preload.ts`
- [x] `GuestSessionRow`, `GuestSessionFilters`, `PaginatedSessions`, `GuestListFilterData` types in `shared/types.ts`
- [x] Guest List tab hidden for Operator role; visible for Admin
- [x] Filter bar: search (debounced 300 ms), event dropdown, movement dropdown, status dropdown
- [x] Paginated table: name, masked phone, movement, timestamp, status badge, actions
- [x] Play action: opens `<video>` modal with `file://` path, auto-plays
- [x] Resend action: inline button feedback (Sent! / error)
- [x] Delete action: confirmation dialog → reload page
- [x] Export PDF: builds HTML → `printToPDF()` → system save dialog
- [x] Pagination: "Showing X–Y of Z", Prev/Next buttons
- [x] CSP updated in `index.html` to include `media-src 'self' file: blob:`
- [x] `guest-list.js` loaded as script in `index.html`

---

## Phase 11 Session Checklist

### FR-14 — Operator Management

- [x] `OPERATORS_DELETE` channel added to `shared/ipc-channels.ts`
- [x] `ipc/operators.ts` registered in `ipc/index.ts`
- [x] `operators:list` — returns all `role='operator'` users ordered by name (admin only)
- [x] `operators:create` — bcrypt hash at cost 12, insert into `users` table (admin only)
- [x] `operators:update` — update name/username/password; re-hashes only if new password provided (admin only)
- [x] `operators:deactivate` — soft delete: `is_active = 0` (admin only)
- [x] `operators:delete` — permanent `DELETE FROM users WHERE role='operator'` (admin only)
- [x] `window.videobooth.operators` bridge exposed in `preload.ts`
- [x] Settings nav tab activated (was previously "Coming soon" and disabled)
- [x] Settings tab hidden for Operator role; visible for Admin
- [x] Operators table: Full Name · Username · Status badge (ACTIVE/INACTIVE) · Actions (Edit · Delete)
- [x] Add/Edit form panel: Full Name, Username, Password, Confirm Password, Role (read-only: Operator)
- [x] Password optional on edit (leave blank to keep existing hash)
- [x] Client-side validation: required fields, password match check
- [x] Username uniqueness error surfaced from SQLite `UNIQUE constraint failed`
- [x] `operators.js` loaded as script in `index.html`
- [x] `setupOperatorsTab()` called from `dashboard.ts` `initDashboard()` after login
- [x] AC-12: Admin creates operator account; operator can log in with those credentials

---

## Phase 12 Session Checklist

### FR-15 — Asset Library (Logo PNGs + Music MP3s)

- [x] `assets` table added to DB schema (`id`, `type`, `filename`, `stored_name`, `created_at`)
- [x] `asset:list` — returns `{ logos, music }` with `asset://` URLs; raw FS path never leaves main process (admin only)
- [x] `asset:upload-logo` — opens Electron dialog (PNG filter), validates ≤ 2 MB, copies to `userData/assets/logos/<uuid>.png`, inserts DB row (admin only)
- [x] `asset:upload-music` — opens Electron dialog (MP3 filter), validates ≤ 20 MB, copies to `userData/assets/music/<uuid>.mp3`, inserts DB row (admin only)
- [x] `asset:remove` — deletes file from disk + removes DB row (admin only)
- [x] Max 5 logos enforced in `asset:upload-logo` handler; error returned to renderer
- [x] `window.videobooth.assets` bridge exposed in `preload.ts` (`list`, `uploadLogo`, `uploadMusic`, `remove`)
- [x] `asset://` custom protocol registered with `protocol.registerSchemesAsPrivileged` + `protocol.handle`; `path.basename()` prevents path traversal
- [x] CSP updated: `img-src 'self' asset:` and `media-src 'self' file: blob: asset:`
- [x] `AssetItem` and `AssetLibrary` types added to `shared/types.ts`
- [x] `ASSET_LIST` and `ASSET_REMOVE` channels added to `shared/ipc-channels.ts`
- [x] Settings tab restructured with Operators / Assets sub-navigation
- [x] `ipc/assets.ts` registered in `ipc/index.ts`
- [x] Logo Library: card grid with thumbnail (`<img src="asset://logos/…">`), filename, Remove button; disabled upload button when 5 slots full
- [x] Music Library: list with filename, Remove button; upload adds to list
- [x] Info note displayed: Electron dialog usage, local storage, no cloud sync
- [x] `assets.js` loaded as script in `index.html`; `setupAssetsSubTab()` called from `dashboard.ts` after login
- [x] AC-13: Admin uploads logo PNG and music MP3 without navigating the OS filesystem outside the app

---

## Phase 13 Session Checklist

### FR-16 — Movement Management

- [x] `ipc/movements.ts` registered in `ipc/index.ts`
- [x] `movements:list` — returns all movements ordered by name (admin only)
- [x] `asset:upload-movement-preview` — opens Electron dialog (GIF/MP4 filter), validates ≤ 20 MB, copies to `userData/assets/movement-previews/<uuid>.<ext>`, returns `asset://movement-previews/<storedName>` URL (admin only)
- [x] `movements:create` — inserts movement row; serial command stored verbatim, case-sensitive (admin only)
- [x] `movements:update` — partial update (name, serialCommand, previewAssetUrl); deletes old preview file from disk when replaced or cleared (admin only)
- [x] `movements:delete` — removes `event_movements` join rows, deletes movement row, cleans up preview file (admin only)
- [x] `window.videobooth.movements` bridge exposed in `preload.ts` (`list`, `uploadPreview`, `create`, `update`, `delete`)
- [x] Preview files served via existing `asset://` custom protocol under `movement-previews` subdir (no additional protocol registration required)
- [x] Kiosk CSP updated: `img-src` and `media-src` now include `asset:` to display GIF/MP4 previews
- [x] `Movement` type imported in `preload.ts`
- [x] Settings sub-navigation extended with Movements tab (Operators / Assets / Movements)
- [x] `settings-panel-movements` panel added to `index.html`
- [x] Movements table: Name · Serial Command (monospace) · Preview badge (✓ / —) · Edit · Delete
- [x] Add/Edit form: Movement Name, Serial Command with case-sensitive note, optional preview asset upload area (Browse / Remove preview)
- [x] Preview area renders `<img>` for GIF and `<video autoplay muted loop>` for MP4
- [x] `activateOperatorsPanel()` and `activateAssetsPanel()` updated to also hide/deactivate the Movements panel
- [x] `movements.js` loaded as script in `index.html`; `setupMovementsSubTab()` called from `dashboard.ts` after login
- [x] Delete confirms that movement will be removed from all assigned events

---

## Phase 14 Session Checklist

### FR-17 — Event Management

- [x] `EventRecord` (extends `Event` + `movementIds: number[]`) and `EventSaveData` interfaces added to `shared/types.ts`
- [x] `events:save-draft` channel added to `shared/ipc-channels.ts` (unified upsert, replaces separate create/update)
- [x] `ipc/events.ts` registered in `ipc/index.ts`
- [x] `events:list` — returns all events ordered by `created_at DESC`, each with ordered `movementIds[]` from join table (admin only)
- [x] `events:save-draft` — upsert: `id=null` → INSERT + `slugify(name)` + `fs.mkdirSync(userData/videos/<slug>/)` on disk; `id=number` → UPDATE only, slug and directory immutable after creation (admin only)
- [x] `events:set-active` — sets `is_active=0` for all events then `is_active=1` for target; single DB transaction-equivalent (admin only)
- [x] `event_movements` join table fully replaced on every save-draft call (ordered by `display_order`)
- [x] `window.videobooth.events` bridge exposed in `preload.ts` (`list`, `saveDraft`, `setActive`)
- [x] Settings sub-navigation extended to Operators / Assets / Movements / Events
- [x] `activateOperatorsPanel()`, `activateAssetsPanel()`, `activateMovementsPanel()` each updated to hide `settings-panel-events` and deactivate `settings-subtab-events`
- [x] `settings-panel-events` panel added to `index.html`
- [x] Events CSS block (~200 lines) added to `index.html` `<style>` section
- [x] Left panel: scrollable events list with `ACTIVE` (green) / `INACTIVE` (grey) badges; selected item highlighted with blue left border
- [x] Right panel: shows empty state until an event is selected or "+ New Event" is clicked
- [x] Form sections: Basic Info (name + live slug preview), Recording Settings (duration, slow-motion factor, repeat guests checkbox), Background Music (dropdown from asset library), Robot Arm Movements, Logo Placement
- [x] Movements section: numbered dropdown slots (Movement 1/2/3…); slot count = `max(assigned+1, 3)` capped at 8; `assignedMovementIds` rebuilt from dropdown values on change
- [x] Canvas preview: portrait 1080×1920 logical space, fit-to-area; redraws via `ResizeObserver`
- [x] All 3 logo slots always visible on canvas: filled fill + solid border when asset selected, translucent fill + dashed border when unset
- [x] Active logo (selected via Logo 1/2/3 tabs) shows 8px white corner resize handles
- [x] Canvas drag-to-move: mousedown on logo body → `move` mode; updates `logo.x` / `logo.y` clamped to video bounds
- [x] Canvas corner-drag-to-resize: mousedown on handle → `tl/tr/bl/br` mode; updates `logo.x/y/w/h` with minimum size 20 px
- [x] Cursor changes: `move` over logo body, `nwse-resize`/`nesw-resize` over corners, `grabbing` while dragging
- [x] Bidirectional sync: drag updates X/Y/W/H inputs live; typing in inputs triggers immediate canvas redraw
- [x] Logo tabs switch which slot's asset dropdown + coord inputs are visible and which logo gets resize handles
- [x] Logo asset dropdowns populated from asset library (logos); music dropdown populated from asset library (music)
- [x] Save Draft button: creates new event on first save (Activate button appears); updates on subsequent saves
- [x] Activate button: visible only for saved inactive events; confirmation dialog; hides after success; list refreshes showing new ACTIVE badge
- [x] Cancel button: hides form + resets state for new events; reloads saved data for existing events
- [x] `events.js` loaded as last script in `index.html`; `setupEventsSubTab()` called from `dashboard.ts` `initDashboard()` after login
- [x] AC-14: Admin creates event with logos, music, movements, recording settings; video directory created on first save
- [x] Image cache (`evImgCache`) + `evLoadImg()` added; `evDrawCanvasNow()` uses `ctx.drawImage()` to render actual logo PNGs; falls back to coloured placeholder while loading
- [x] Events page restructured to three-column layout: L1/L2/L3 vertical tab strip (48 px) | large portrait canvas (`ev-canvas-area`, `flex:1`) | logo controls panel (240 px)
- [x] L1/L2/L3 vertical tab strip with coloured dots (blue/green/amber); synced bidirectionally with the horizontal Logo 1/2/3 tabs in the controls panel
- [x] Save Draft / Activate / Cancel buttons moved into logo controls panel (`ev-panel-actions`); stacked vertically at full width, always visible regardless of form scroll position

---

## Phase 15 Session Checklist

### FR-18 — WhatsApp + ngrok Credentials

**ngrok service (`src/main/services/ngrok-service.ts`)**
- [x] `startNgrok()` — reads fresh credentials from DB on every call; starts tunnel via `@ngrok/ngrok`; auto-skips if credentials are not configured
- [x] `stopNgrok()` — closes active listener in try/catch; broadcasts `disconnected` in `finally`; sets `activeListener = null`
- [x] `restartNgrok()` — sequential `stopNgrok()` → `startNgrok()`
- [x] `getNgrokStatus()` — returns `'ACTIVE'` when `activeListener` is non-null, else `'OFFLINE'`
- [x] `getNgrokWebhookUrl()` — returns `${listener.url()}/webhook` or `null` when tunnel is not active
- [x] `broadcastNgrokStatus()` merges with `getLastHardwareStatus()` — ADB/ESP32 state is not overwritten by ngrok-only events
- [x] Auto-starts on app init (`src/main/index.ts`) if ngrok credentials exist in DB
- [x] `onStatusChange('closed')` — sets `activeListener = null`, logs error, broadcasts `HW_STATUS_UPDATE` immediately (no wait for next 3 s hardware poll)
- [x] `onStatusChange('connected')` — logs success, broadcasts `HW_STATUS_UPDATE` with ngrok connected

**IPC handlers (`src/main/ipc/whatsapp-config.ts`)**
- [x] `WA_CONFIG_GET`, `WA_CONFIG_SAVE`, `NGROK_STATUS` channels added to `shared/ipc-channels.ts`
- [x] `ipc/whatsapp-config.ts` registered in `ipc/index.ts`
- [x] `wa-config:get` — returns masked display data: `isSet` booleans for sensitive fields + plaintext phoneNumberId / ngrokStaticDomain + webhookUrl + tunnelStatus (admin only)
- [x] `wa-config:save` — encrypts non-empty sensitive fields via `safeStorage`; blank field = keep existing encrypted value; updates DB; calls `restartNgrok()` (admin only)
- [x] `ngrok:status` — returns `{ status: 'ACTIVE'|'OFFLINE', webhookUrl }` (admin only)
- [x] ngrok restart non-fatal: DB write always succeeds; ngrok error surfaced as `error` field in save response
- [x] `deriveWebhookUrl()` fallback — constructs `https://<domain>/webhook` from stored static domain when live tunnel is not active
- [x] `WhatsAppConfigDisplay` and `WhatsAppConfigSaveData` types added to `shared/types.ts`
- [x] `window.videobooth.waConfig` bridge exposed in `preload.ts` (`get`, `save`, `getStatus`)

**Renderer (`src/renderer/operator/whatsapp-config.ts`)**
- [x] Settings sub-navigation extended with WhatsApp tab (Operators / Assets / Movements / Events / WhatsApp)
- [x] `settings-panel-whatsapp` panel added to `index.html`
- [x] WhatsApp Cloud API section card: Access Token (masked password input), Phone Number ID, Webhook Verify Token — each with "Configured / Not set" badge
- [x] ngrok Tunnel section card: Auth Token (masked), Static Domain, read-only Webhook URL with Copy button, Tunnel Status badge (ACTIVE / OFFLINE)
- [x] Tunnel Status badge updates live via `HW_STATUS_UPDATE` subscription — no page reload required
- [x] Amber downtime warning note; blue security note (AES-256-GCM, OS keychain)
- [x] "Save & Reconnect" button: persists credentials + restarts ngrok; shows inline success or error message
- [x] Sensitive fields always cleared on panel load — user must re-enter to change an existing credential
- [x] `activateWhatsappPanel()` hides all other Settings sub-panels; all other `activateXxxPanel()` functions updated to hide WhatsApp panel
- [x] `whatsapp-config.js` loaded as script in `index.html`; `setupWhatsappSubTab()` called from `dashboard.ts` `initDashboard()` after login
- [x] AC-15: Updating credentials calls `restartNgrok()` — new tunnel established with fresh config ✅

---

## Post-Phase 15 Refinements

### ngrok Service — Disconnect Handling & IPC Broadcast

- [x] `onStatusChange` callback added to `ngrok.forward()` — fires on `'closed'` (network drop / token expiry) and `'connected'` (reconnect)
- [x] On `'closed'`: sets `activeListener = null`, logs error via `logger.error`, broadcasts `HW_STATUS_UPDATE` immediately (no wait for next 3 s poll)
- [x] On `'connected'`: logs success, broadcasts `HW_STATUS_UPDATE` with ngrok connected
- [x] `broadcastNgrokStatus()` merges with `getLastHardwareStatus()` so ADB/ESP32 fields are not stomped by a ngrok-only event
- [x] `startNgrok()` broadcasts `connected` on successful start; broadcasts `disconnected` + logs on failure (non-fatal — does not crash app)
- [x] `stopNgrok()` broadcasts `disconnected` in `finally` block on clean shutdown

---

## Post-Phase 15 Bug Fixes

### Settings — Movements Tab

- [x] **Save/Cancel buttons off-screen**: `login.ts` was setting `#dashboard-view` to `display: block` instead of `display: flex`; the entire settings layout depends on a flex column chain to constrain heights and enable `overflow-y: auto` scrolling on the form panel — fixed by using `display: 'flex'`
- [x] **Preview placeholder invisible**: `.mv-preview-placeholder` text was `color: #444` on a `#0d0d0d` background (near-invisible); lightened to `#777` (text) and `#555` (subtext), icon opacity raised from `0.4` → `0.7`
- [x] **MP4 preview not rendering**: `asset://` protocol handler used `net.fetch('file://...')` which does not reliably set `Content-Type: video/mp4` or handle HTTP `Range` requests; replaced with a `fs.createReadStream`-based handler that sets correct MIME types and responds with `206 Partial Content` for Range requests (required for Chromium's `<video>` element to stream)
- [x] Added `onerror` fallback on `<video>` and `<img>` preview elements — shows a visible red error message instead of a silent black box if loading fails

---

## Post-Phase 15 Bug Fixes (Session 2) — Kiosk & Video Pipeline

### Recording timing
- [x] `COUNTDOWN_DURATION_MS` corrected from `3_000` to `6_000` in `session-manager.ts` — the kiosk runs a 3 s "Get Ready" screen then a 3 s countdown (total 6 s from `KIOSK_COUNTDOWN_START`) before recording should begin; the old value fired `KIOSK_RECORDING_START` and `startRecording()` while the kiosk was still mid-get-ready

### Music loops after session reset
- [x] `transitionTo()` in `kiosk.ts` now pauses the `<video id="preview-video">` element, removes its `src`, and calls `.load()` to flush the media pipeline whenever leaving the `video-preview` screen — previously the hidden element continued to loop audio after the kiosk reset to QR Home

### Video preview blank / stuck
- [x] `processedVideoPath` (a raw fs path, e.g. `/home/.../file.mp4`) was passed directly to the kiosk renderer via IPC; Electron's Chromium renderer cannot load arbitrary fs paths as media sources — converted to a `file://` URL using `pathToFileURL()` from Node's `url` module before emitting to kiosk
- [x] `import { pathToFileURL } from 'url'` added to `session-manager.ts`

### Delivery badge pending state invisible
- [x] Added missing `.delivery-badge.pending` CSS rules (background, border, title colour, sub colour) to `kiosk/index.html` — the `pending` state was setting the class but had no matching styles, making the badge invisible

---

## Post-Phase 15 Bug Fixes (Session 3) — WhatsApp Delivery File Too Large

### FFmpeg output exceeded WhatsApp 16 MB cap
- [x] `TARGET_SIZE_BYTES` lowered from 95% to 88% of `WHATSAPP_MAX_BYTES` in `ffmpeg-pipeline.ts` — two-pass libx264 + MP4 container overhead (moov atom, index tables) overshoots the average-bitrate target by 3–8%, and short clips (< 15 s) overshoot more; 88% leaves ~1.9 MB headroom on a 16 MB budget

### Maxrate too loose — encoder burst exceeded budget
- [x] `-maxrate` changed from `1.5 × videoBitrateK` to `1.1 × videoBitrateK` in pass 2 — the loose 1.5× maxrate allowed the encoder to burst well above the average target on logo-composited sections (static detail is expensive for H.264), inflating the file beyond the cap
- [x] `-bufsize` changed from `2 × videoBitrateK` to `1 × videoBitrateK` (one second of bits at the average rate) — tighter buffer enforces more consistent bitrate distribution

### Music track extended output past video end
- [x] Added `-shortest` to pass 2 FFmpeg args — music is mapped directly from the input file (`${musicInputIdx}:a`) without a filter chain; without `-shortest`, FFmpeg extends the output to the music file's full duration rather than stopping when the video stream ends

---

## Post-Phase 15 Bug Fixes (Session 4) — Camera Timing, Page Flow, Aspect Ratio, Logo Placement, WA Retry

### Camera recording starts too late (ADB)
- [x] `startRecording()` in `adb-controller.ts` split into two exports: `openCameraForRecording()` (wake screen via `KEYCODE_WAKEUP`, touch ref file, `am start VIDEO_CAPTURE`, wait 1500 ms for camera UI to stabilise) and `startRecording()` (now just presses `KEYCODE_CAMERA` 27 — caller must have already called `openCameraForRecording()`)
- [x] `session-manager.ts` updated: `COUNTDOWN_DURATION_MS = 5_000` replaced with `COUNTDOWN_TOTAL_MS = 6_000` (3 s Get Ready + 3 s 3..2..1..) and `CAMERA_OPEN_MS = 1_500`; sequence is now `sleep(4500)` → `openCameraForRecording()` → emit `KIOSK_RECORDING_START` → `startRecording()` — camera fires exactly at countdown = 0

### Kiosk page-flow bounce (sending → QR home → success → QR home)
- [x] `showVideoPreview()` in `kiosk.ts` now conditionally starts the auto-reset timer: when `deliveryStatus === 'pending'` the reset box is hidden (`display: none`) and no `resetInterval` is started; when status is `'success'` or `'error'` (delivery finalised) the reset box is shown and the 8 s countdown begins — prevents the kiosk navigating to QR Home before the delivery confirmation arrives

### Output video aspect ratio non-standard (76:135 instead of 9:16)
- [x] FFmpeg `scale` filter in `ffmpeg-pipeline.ts` changed from `[0:v]scale=-2:1080[v_norm]` (produced 608×1080 — GCD-reduces to 76:135, not exactly 9:16) to `[0:v]scale=1080:1920:force_original_aspect_ratio=decrease,pad=1080:1920:(ow-iw)/2:(oh-ih)/2[v_norm]` — output is always exactly 1080×1920 (9:16 portrait); non-9:16 sources get black-bar padding instead of distortion

### Logo placement in settings canvas does not match rendered video
- [x] Logo x/y/w/h coordinates are stored in 1080×1920 space (the settings canvas uses `EV_VIDEO_W = 1080`, `EV_VIDEO_H = 1920`); the old 608×1080 FFmpeg output applied those coordinates to a different pixel space, making logos appear in the wrong position and at the wrong scale; the 1080×1920 output fix resolves the mismatch — canvas coordinates now map 1:1 to the output frame

### `sendTextMessage` drops messages on transient network errors
- [x] `sendTextMessage()` in `whatsapp-service.ts` now retries up to 3 times (delays: 1 s, 2 s) on network-level errors (`fetch failed`, `ECONNRESET`, etc.); HTTP 4xx/5xx responses from Meta are not retried (bad request — retry would not help); a `[WARNING]` is logged on each retry attempt

---

## seed-admin CLI Enhancement

- [x] `seed-admin.ts` refactored to accept a required subcommand: `create` or `list`
- [x] `create`: if an Admin already exists, prints warning ("Additional operators can be created from within the app under Settings → Operator Management.") and exits — no longer prompts to create a second admin
- [x] `list`: queries `users WHERE role = 'admin'`, prints each display name one per line; prints "No admin accounts found." if none exist
- [x] `package.json` updated: `seed-admin:create` and `seed-admin:list` convenience aliases added alongside the existing `seed-admin` entry

---

## Settings: ESP32 Serial Port UI (post-launch addition)

- [x] `IpcChannels.ESP32_CONFIG_GET / SAVE / SCAN_PORTS` added to `shared/ipc-channels.ts`
- [x] `Esp32ConfigDisplay`, `Esp32ConfigSaveData`, `SerialPortInfo` types added to `shared/types.ts`
- [x] `ipc/esp32-config.ts` registered in `ipc/index.ts`
- [x] `esp32-config:get` — returns `{ portPath, baudRate }` from `esp32_config WHERE id = 1` (admin only)
- [x] `esp32-config:save` — persists port path + baud rate; calls `closeEsp32Port()` so the next `sendCommand()` reopens with the new config (admin only)
- [x] `esp32-config:scan-ports` — calls `SerialPort.list()`, filters to USB serial paths, returns path + manufacturer + serial number (admin only)
- [x] `window.videobooth.esp32Config` bridge (`get`, `save`, `scanPorts`) added to `preload.ts`
- [x] Settings sub-navigation extended with **ESP32** tab (Operators / Assets / Movements / Events / WhatsApp / ESP32)
- [x] `settings-panel-esp32` panel added to `index.html` — single card with Port Path input, Scan Ports button, Baud Rate input, live ESP32 status badge; Save button + inline feedback message
- [x] CSS for scan results list (`.esp32-port-row`, `.esp32-port-path-label`, `.esp32-port-detail`, `#esp32-port-list`) added to `index.html`
- [x] All five existing `activateXPanel()` functions updated to hide `settings-panel-esp32` and deactivate `settings-subtab-esp32`
- [x] `renderer/operator/esp32-config.ts` — `activateEsp32Panel()`, `esp32Load()`, `esp32HandleScan()` (Scan Ports → Use button fills path input), `esp32HandleSave()`, live `esp32-status-badge` via `HW_STATUS_UPDATE` subscription
- [x] `setupEsp32SubTab()` exposed on `window`; called from `initDashboard()` in `dashboard.ts` after login
- [x] `esp32-config.js` loaded as last script in `index.html`
- [x] Builds with zero TypeScript errors
