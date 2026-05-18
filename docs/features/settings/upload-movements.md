# FR-16 — Upload Robot Movements

## Requirement
Admin defines robot arm movement entries. Each movement has a name, a serial command string,
and an optional looping preview asset. Movements become selectable when configuring events.

## Inputs
- Movement name (e.g., "Slow Sweep")
- Serial command — ASCII string sent to ESP32 as an HTTP GET parameter (e.g., `SWEEP_SLOW`)
- Preview asset (optional) — GIF or MP4, shown as looping preview on Kiosk movement selection screen

## Outputs
- Movement stored in SQLite `movements` table (`name`, `serial_command`, `preview_asset_path`)
- Movement available for assignment to events in Settings → Events

## Constraints
- **Admin only**
- Each movement requires at minimum a **name** and a **serial command string**
- Preview asset is optional — missing preview shows a placeholder tile on the Kiosk (does not break flow)
- Serial command is **case-sensitive** and sent verbatim to ESP32 as an HTTP GET parameter

## UI Details

### Movements Table
Columns: Name · Serial Command · Preview (✓ GIF / —) · Actions (Edit · Delete)

### Add / Edit Movement Form
| Field | Notes |
|---|---|
| Movement Name | e.g., "Slow Sweep" |
| Serial Command (ASCII) | e.g., `SWEEP_SLOW` — note: "Sent verbatim to ESP32 as an HTTP GET parameter. Case-sensitive." |
| Preview Asset (optional) | Drag & drop area or "Browse…" button; accepts GIF or MP4; note: "Shown on the kiosk movement-selection screen as a looping preview." |

Buttons: **Save** · **Cancel**

## Wireframe Reference
- `@docs/wireframes/12-settings-movements.svg` — movements table + Add/Edit form with drag-drop preview upload area
