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
| 14 | Settings: Event Management (FR-17) | 🔲 Not started |
| 15 | Settings: WhatsApp Credentials (FR-18) | 🔲 Not started |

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
| FR-17 | Event management (config, logos, music, activate) | 🔲 Not started | AC-14 |
| FR-18 | WhatsApp + ngrok credentials settings | 🔲 Not started | AC-15 |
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
| AC-14 | Admin creates event with full config; event directory created on save | 🔲 |
| AC-15 | Updating WA credentials restarts ngrok tunnel | 🔲 |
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
