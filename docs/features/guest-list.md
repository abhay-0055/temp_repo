# FR-13 — Guest List with Videos

## Requirement
Admin-only page listing all confirmed sessions filtered by event.
Supports in-app video playback, WhatsApp re-send, and PDF export of guest details.

## Inputs
- Event filter selection
- Playback / re-send / export / delete actions

## Outputs
- Filtered session list: guest name, phone, movement, timestamp, delivery status
- In-app video player
- WhatsApp re-send trigger
- PDF download (columns: name, phone, movement, timestamp)

## Constraints
- **Admin only** — Operators have no access
- Displays only sessions with confirmed WhatsApp delivery (i.e., persisted SQLite records)
- Failed sessions appear only in Activity Log, not here
- AC-11: Admin can filter by event, play video in-app, re-send, and export PDF

## UI Details

### Filters (top bar)
- Search by name / phone
- Event dropdown
- Movement dropdown
- Status dropdown (All / Delivered / Failed / Pending)
- "Export PDF" button

### Table columns
| Column | Notes |
|---|---|
| Name | |
| Phone | Partially masked in display (e.g., `+234 *** 0001`) |
| Movement | |
| Timestamp | |
| Status | DELIVERED / FAILED / PENDING badge |
| Actions | ▶ Play · Resend · Delete |

### Pagination
- "Showing 1–N of total" with Prev / Next controls

## Wireframe Reference
- `@docs/wireframes/09-guest-list.svg` — nav tabs, search + filter bar, table with sample rows, pagination

## Acceptance Criteria
- AC-11: Admin can filter Guest List by event, play a video in-app, re-send a video, and export a PDF of guest details.
