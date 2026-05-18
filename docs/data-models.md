# Data Models

Single SQLite database file on the booth machine.

## Table: `users`
Stores Operator and Admin accounts.

| Column | Type | Constraints | Notes |
|---|---|---|---|
| `id` | INTEGER | PK, AUTOINCREMENT | |
| `name` | TEXT | NOT NULL | Display name |
| `username` | TEXT | NOT NULL, UNIQUE | Login username |
| `password_hash` | TEXT | NOT NULL | bcrypt, cost ≥ 12 — never plaintext |
| `role` | TEXT | NOT NULL, CHECK IN ('operator','admin') | |
| `is_active` | INTEGER | NOT NULL, DEFAULT 1 | 1 = active, 0 = deactivated |
| `created_at` | TEXT | NOT NULL | ISO 8601 |
| `updated_at` | TEXT | NOT NULL | ISO 8601 |

## Table: `events`
Stores per-event configurations.

| Column | Type | Constraints | Notes |
|---|---|---|---|
| `id` | INTEGER | PK, AUTOINCREMENT | |
| `name` | TEXT | NOT NULL | Human-readable |
| `slug` | TEXT | NOT NULL, UNIQUE | Slugified name; used as video directory name |
| `logo1_path` | TEXT | NULLABLE | App-managed path to Logo 1 PNG |
| `logo2_path` | TEXT | NULLABLE | |
| `logo3_path` | TEXT | NULLABLE | |
| `logo1_x/y/w/h` | INTEGER | NULLABLE | Logo 1 position & size (px) |
| `logo2_x/y/w/h` | INTEGER | NULLABLE | |
| `logo3_x/y/w/h` | INTEGER | NULLABLE | |
| `music_path` | TEXT | NULLABLE | App-managed path to background music MP3 |
| `recording_duration_s` | INTEGER | NOT NULL, DEFAULT 8 | Camera recording duration in seconds |
| `slow_motion_factor` | REAL | NOT NULL, DEFAULT 1.0 | FFmpeg setpts multiplier (0.5 = half speed) |
| `repeat_guest_allowed` | INTEGER | NOT NULL, DEFAULT 1 | 1 = allowed, 0 = blocked |
| `is_active` | INTEGER | NOT NULL, DEFAULT 0 | Only one event active at a time |
| `video_directory` | TEXT | NULLABLE | Absolute path to event video directory |
| `created_at` | TEXT | NOT NULL | ISO 8601 |
| `updated_at` | TEXT | NOT NULL | ISO 8601 |
| `created_by` | INTEGER | NULLABLE, FK → users.id | Admin who created this event |

## Table: `movements`
Stores robot arm movement definitions.

| Column | Type | Constraints | Notes |
|---|---|---|---|
| `id` | INTEGER | PK, AUTOINCREMENT | |
| `name` | TEXT | NOT NULL | Human-readable (e.g., "Slow Sweep") |
| `serial_command` | TEXT | NOT NULL | ASCII string sent verbatim to ESP32 (e.g., `SWEEP_SLOW`) |
| `preview_asset_path` | TEXT | NULLABLE | Path to looping GIF or MP4 preview |
| `description` | TEXT | NULLABLE | |
| `duration_s` | INTEGER | NULLABLE | Expected movement duration |
| `created_at` | TEXT | NOT NULL | ISO 8601 |

## Table: `event_movements`
Join table — links movements to events with display ordering.

| Column | Type | Constraints | Notes |
|---|---|---|---|
| `id` | INTEGER | PK, AUTOINCREMENT | |
| `event_id` | INTEGER | NOT NULL, FK → events.id | |
| `movement_id` | INTEGER | NOT NULL, FK → movements.id | |
| `display_order` | INTEGER | NOT NULL | Order shown in WhatsApp numbered list |

## Table: `guest_sessions`
Confirmed session records — written **only** after successful WhatsApp delivery.

| Column | Type | Constraints | Notes |
|---|---|---|---|
| `id` | INTEGER | PK, AUTOINCREMENT | |
| `guest_name` | TEXT | NOT NULL | Self-reported via WhatsApp |
| `guest_phone` | TEXT | NOT NULL | E.164 format (from webhook payload) |
| `event_id` | INTEGER | NOT NULL, FK → events.id | |
| `movement_id` | INTEGER | NOT NULL, FK → movements.id | |
| `timestamp` | TEXT | NOT NULL | ISO 8601 datetime of session completion |
| `video_path` | TEXT | NOT NULL | Absolute path to processed video file |
| `delivery_status` | TEXT | NOT NULL | Always `'success'` here (failures not persisted) |
| `whatsapp_message_id` | TEXT | NULLABLE | Meta's message ID for the delivered video |
| `operator_id` | INTEGER | NULLABLE, FK → users.id | Operator logged in during session |
| `created_at` | TEXT | NOT NULL | ISO 8601 |
| `updated_at` | TEXT | NOT NULL | ISO 8601 |

## Table: `whatsapp_config`
Single-row table (id always = 1). Stores WhatsApp Cloud API and Cloudflare Tunnel credentials.

| Column | Type | Constraints | Notes |
|---|---|---|---|
| `id` | INTEGER | PK, always 1 | |
| `access_token_enc` | TEXT | NULLABLE | AES-256-GCM encrypted WhatsApp access token |
| `phone_number_id` | TEXT | NULLABLE | Meta Phone Number ID |
| `webhook_verify_token_enc` | TEXT | NULLABLE | Encrypted webhook verify token |
| `cf_tunnel_token_enc` | TEXT | NULLABLE | AES-256-GCM encrypted Cloudflare Tunnel token |
| `cf_tunnel_hostname` | TEXT | NULLABLE | Cloudflare public hostname (e.g. `booth.example.com`) |
| `updated_at` | TEXT | NOT NULL | ISO 8601 |
| `updated_by` | INTEGER | NULLABLE, FK → users.id | |

> **Encryption:** All `*_enc` fields use AES-256-GCM. Encryption key stored in OS keychain
> (macOS Keychain / Windows Credential Manager / Linux Secret Service). Decrypted in-memory only.

## Data Dictionary

| Field | Table | Format | Example | Notes |
|---|---|---|---|---|
| `slug` | events | lowercase, hyphens only | `summer-launch-2026` | Auto-generated from event name |
| `slow_motion_factor` | events | Decimal ≥ 0.1 | `0.5` | Applied as FFmpeg `setpts` multiplier |
| `recording_duration_s` | events | Integer seconds | `8` | Default 8 s |
| `guest_phone` | guest_sessions | E.164 | `+919876543210` | From WhatsApp webhook payload |
| `serial_command` | movements | ASCII string | `SLOW_SWEEP_START` | Sent to ESP32 as HTTP GET parameter |
| `display_order` | event_movements | Integer ≥ 1 | `1` | Determines WhatsApp list numbering |
| `password_hash` | users | bcrypt, cost ≥ 12 | `$2b$12$...` | Never plaintext |

## Default Event Values

| Parameter | Default |
|---|---|
| Recording duration | 8 seconds |
| Slow-motion factor | 1.0 (no slow-motion) |
| Repeat guest allowed | Yes |
| Logo positions | Set by Admin per event; no system default |

## Activity Log Severity Levels

| Level | Colour | Usage |
|---|---|---|
| `info` | Blue | Normal flow events (trigger received, name stored, movement chosen, etc.) |
| `success` | Green | Positive outcomes (delivery confirmed, DB record written, etc.) |
| `warning` | Yellow/Amber | Degraded-but-non-fatal states (line-jumper rejected, Cloudflare Tunnel reconnect, etc.) |
| `error` | Red | Failures (ADB disconnect, ESP32 command failed, FFmpeg timeout, delivery failed) |
