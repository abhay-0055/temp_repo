# FR-14 — Operator Management

## Requirement
Admin creates, edits, deactivates, and deletes Operator accounts entirely through the Settings UI.

## Inputs
- Operator full name
- Username
- Password (+ confirm password)
- Edit / deactivate / delete actions

## Outputs
- Operator account created or updated in SQLite (`users` table, `role = 'operator'`)
- Role-scoped login credentials activated or revoked

## Constraints
- **Admin only** — Operators cannot access Settings
- **Deactivate** is a soft delete: sets `is_active = 0`, record retained
- **Delete** removes the record permanently from SQLite
- Role is always fixed as `operator` when created from this UI (only Developer creates Admin accounts)
- Password stored as bcrypt hash (cost ≥ 12) — never plaintext

## UI Details

### Operator Table
Columns: Full Name · Username · Actions (Edit · Delete)

### Add / Edit Form (right panel or modal)
| Field | Notes |
|---|---|
| Full Name | e.g., Alice Santos |
| Username | e.g., alice.santos |
| Password | masked input |
| Confirm Password | masked input |
| Role | Fixed: "Operator" (read-only) |

Buttons: **Save** · **Cancel**

## Wireframe Reference
- `@docs/wireframes/14-settings-operators.svg` — table of existing operators + Add/Edit form panel

## Acceptance Criteria
- AC-12: Admin creates an operator account; that operator can log in with the created credentials.
