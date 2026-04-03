# Progress

Live tracker — update this file at the end of each session.
Check off phases as they complete. Note any deviations, blockers, or decisions made during the session.

---

## Status Overview

| Phase | Description | Status |
|---|---|---|
| 1 | Project Scaffold | ✅ Complete |
| 2 | Authentication | ✅ Complete |
| 3 | Dashboard, Activity Log & Hardware Status | ⬜ Not started |
| 4 | Kiosk Window UI Shell | ⬜ Not started |
| 5 | ADB Camera Control | ⬜ Not started |
| 6 | ESP32 Robot Arm Control | ⬜ Not started |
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
- Date:
- Outcome:
- Deviations / decisions:
- Blockers:

---

### Phase 4 — Kiosk Window UI Shell
- Date:
- Outcome:
- Deviations / decisions:
- Blockers:

---

### Phase 5 — ADB Camera Control
- Date:
- Outcome:
- Deviations / decisions:
- Blockers:

---

### Phase 6 — ESP32 Robot Arm Control
- Date:
- Outcome:
- Deviations / decisions:
- Blockers:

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
