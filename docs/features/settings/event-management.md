# FR-17 — Event Management

## Requirement
Admin creates or edits events with full branding, logo overlay positioning, music, recording settings,
and an ordered movement list. Selects and activates any saved event.

## Inputs
| Field | Notes |
|---|---|
| Event Name | Human-readable; auto-slugified for directory name |
| Logo 1/2/3 | Selected from asset library; each has X/Y/W/H pixel config |
| Music Track | Selected from asset library |
| Recording Duration (s) | Default: 8 |
| Slow-Motion Factor | Default: 1.0 (no slow-motion); 0.5 = half speed |
| Ordered Movement List | Selected from `movements` table; drag to reorder |
| Repeat Guest Allowed | Toggle (yes/no) |

## Outputs
- Event record saved to SQLite `events` table
- New event directory created on disk on first save (path: `<app-data>/events/<slug>/`)
- On activation: `is_active = 1` for this event, `is_active = 0` for all others
- All new sessions use the currently active event's config

## Constraints
- **Admin only**
- Slug auto-generated from event name (lowercase, hyphens); used as the video directory name
- Event directory created **only** when a new event is first saved — not on draft edits
- Only **one** event can be active at a time
- Activating an event replaces the current active event (confirmed in UI with a note)
- Logo position editor: drag-and-drop canvas + numeric pixel input (X / Y / W / H per logo)
- AC-14: Admin creates event with logos, music, movements, and recording settings; event directory created on save
- Repeat Guest Allowed Toggle set to "No" will prevent a guest whose phone number is already in the guest list from participating again. If it happens the repeat guest will receive a whatsapp message reply to "hello_photobooth", letting them know repeat isn't allowed. (it will search current event guest list every time a guest joins, if repeat toggle is set to "no". It is "Yes" by default.)
## UI Details

### Left Panel — Saved Events List
- Lists all saved events with ACTIVE / INACTIVE badge
- **+ New Event** button clears the form for a new entry

### Right Panel — Event Configuration Form
All fields as listed in Inputs above, plus:
- **Save Draft** button — saves without activating
- **Activate Event** button — saves and sets as active; note: "Activating replaces the current active event."

### Live Frame Preview (below or beside form)
- Canvas showing a video frame with draggable logo placeholders
- Resize handles on each logo
- Numeric inputs (X / Y / W / H) sync bidirectionally with the drag handles

## Wireframe Reference
- `@docs/wireframes/10-settings-events.svg` — Saved Events list (left), Event Configuration form (right), Live Frame Preview with drag-and-drop logos, Logo Position & Size numeric inputs per logo
