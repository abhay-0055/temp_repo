# FR-01 — Authentication & Access Control

## Requirement
Password-protected login for Operator and Admin roles. Credentials validated against local SQLite.
On success, routes user to role-scoped Dashboard.

## Inputs
- Username
- Password

## Outputs
- Authenticated session
- Dashboard rendered for the user's role (Operator or Admin)

## Constraints
- No guest login — guests interact via WhatsApp only
- Developer creates initial Admin account outside the app UI (setup script / CLI)
- Operators created by Admin in Settings only
- Login must complete within 2 seconds (NFR-P-04)
- Passwords stored as bcrypt hashes, cost ≥ 12 (NFR-S-02)
- All role-gated pages (Guest List, Settings) inaccessible without valid session (NFR-S-01)

## Role Permissions

| Capability | Operator | Admin |
|---|---|---|
| Dashboard (read-only) | ✓ | ✓ |
| Open Kiosk Window | ✓ | ✓ |
| Guest List with Videos | — | ✓ |
| Settings (all tabs) | — | ✓ |

## Wireframe Reference
- `@docs/wireframes/01-login.svg` — email/password fields + "Login to Dashboard" button; on success redirect to Dashboard.

## Acceptance Criteria
- AC-12: An Admin can create an operator account; that operator can log in with the created credentials.
