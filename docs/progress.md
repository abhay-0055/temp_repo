# Progress Tracker

Live status of all feature requirements and phases.

---

## Phase Status

| Phase | Description | Status |
|---|---|---|
| 1 | Project scaffolding | ✅ Complete |
| 2 | Database + Auth | ✅ Complete |
| 3 | Logger + Window shell | ✅ Complete |
| 4 | Hardware services (ADB, ESP32, hardware-status) | ✅ Complete |
| 5 | FFmpeg video pipeline | ✅ Complete |
| 6 | WhatsApp service + webhook server | ✅ Complete |
| 7 | Kiosk window (5-screen cycle) | ✅ Complete |
| 8 | Dashboard UI | ✅ Complete |
| 9 | Session state machine | ✅ Complete |
| 10 | Guest List (FR-13) | ✅ Complete |
| 11 | Settings: Operator Management (FR-14) | ✅ Complete |
| 12 | Settings: Asset Uploads (FR-15) | ✅ Complete |
| 13 | Settings: Movement Management (FR-16) | ✅ Complete |
| 14 | Settings: Event Management (FR-17) | ✅ Complete |
| 15 | Settings: WhatsApp Credentials (FR-18) | ✅ Complete |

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

## Acceptance Criteria Status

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
- [x] Movements section: checkbox list of all movements, checked = assigned; ↑↓ buttons to set display order among assigned movements; order stored in `assignedMovementIds[]`
- [x] Canvas preview: 1920×1080 logical space, rendered at container width maintaining 16:9; redraws via `ResizeObserver`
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

### Phase 14 UI Refinements

- [x] Canvas corrected to portrait 1080×1920 (was incorrectly landscape 1920×1080); coord input bounds corrected (X/W max=1080, Y/H max=1920)
- [x] Image cache (`evImgCache`) + `evLoadImg()` added; `evDrawCanvasNow()` uses `ctx.drawImage()` to render actual logo PNGs; falls back to coloured placeholder while loading
- [x] Dashboard `refreshDashboard()` extracted and exposed on `window`; `evHandleActivate()` calls it so the event banner updates immediately after activation
- [x] Events page restructured to three-column layout: L1/L2/L3 vertical tab strip (48 px) | large portrait canvas (`ev-canvas-area`, `flex:1`) | logo controls panel (240 px)
- [x] Canvas sizing changed to fit-within-area: scale = `min(areaW/1080, areaH/1920)` so the portrait canvas fills the available space without overflow
- [x] L1/L2/L3 vertical tab strip with coloured dots (blue/green/amber); synced bidirectionally with the horizontal Logo 1/2/3 tabs in the controls panel
- [x] `ev-form-wrap` fixed at 420 px; Logo Placement column takes all remaining width (`flex:1`)
- [x] Form flattened — all four `.ev-section` card wrappers and their titles removed; fields listed directly in `ev-form-wrap` with 8 px gap (~228 px vertical space saved)
- [x] Movements section changed from checkbox list with ↑↓ buttons to numbered dropdown slots (Movement 1/2/3…); slot count = `max(assigned+1, 3)` capped at 8; `assignedMovementIds` rebuilt from dropdown values on change
- [x] Save Draft / Activate / Cancel buttons moved into logo controls panel (`ev-panel-actions`); stacked vertically at full width, always visible regardless of form scroll position
- [x] `ResizeObserver` updated to observe `ev-canvas-area` instead of `ev-canvas-wrap`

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
