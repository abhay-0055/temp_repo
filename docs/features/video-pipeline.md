# FR-07, FR-08, FR-09 — Video Processing & Delivery

## FR-07: FFmpeg Pipeline

### Requirement
Two-pass video processing: normalise → slow-motion → logo overlays (up to 3) → background music mix.

### Inputs
- Raw video file (pulled from ADB)
- Event config:
  - `slow_motion_factor` (e.g., 0.5 = half speed)
  - `logo1/2/3_path`, `logo1/2/3_x/y/w/h` (px positions & sizes)
  - `music_path` (MP3)

### Outputs
- Processed, compressed video file ready for WhatsApp delivery

### Pipeline Steps
1. Normalise to 1080px height
2. Apply slow-motion via `setpts` multiplier (`PTS*{1/slow_motion_factor}` + `atempo` for audio)
3. Composite up to 3 PNG logo overlays using `overlay` filter at event-configured pixel positions
4. Mix background music MP3 using `amix` or `amerge`
5. Compress output to stay within WhatsApp media file size cap

### Constraints
- **All parameters from event config — zero hardcoded values**
- Configurable timeout: on timeout, session marked failed in Activity Log; app continues
> Rationale: Because the system is single-session — a hung FFmpeg process would block the entire booth indefinitely, with no guest feedback and no way to recover without a restart.
- AC-06: Processed video contains event's logo overlays at configured positions and the background music

---

## FR-08: Parallel Post-Processing

### Requirement
After FFmpeg completes, three independent actions run **concurrently**:
1. Send video via WhatsApp
2. Make video available for Kiosk playback
3. Save file to event directory

### Inputs
- Processed video file
- WhatsApp API credentials
- Event directory path

### Outputs
1. WhatsApp delivery attempt initiated
2. Video available on Kiosk preview screen
3. Video file saved to event directory

### Constraints
- **Failure in one action does NOT block the others**
> Rationale: Because these three outputs serve different audiences — the guest (WhatsApp), the operator (Kiosk playback), and the admin (file archive). A WhatsApp API timeout shouldn't deny the operator their kiosk preview, and a slow disk write shouldn't delay the guest's delivery. They are genuinely unrelated concerns.
- DB record is written only after WhatsApp delivery is confirmed (see FR-09)
> Rationale: Because the Guest List is an admin tool showing successfully served guests. 
- AC-07: All three happen within the session's processing window

---

## FR-09: DB Write on Delivery Confirmation

### Requirement
Guest session SQLite record is persisted **only** after WhatsApp video delivery is confirmed successful.
Failed deliveries are logged but not persisted.

### Inputs
- WhatsApp delivery confirmation status
- Session data: name, phone, event_id, movement_id, timestamp, video_path

### Outputs
- **On success:** row written to `guest_sessions` table
- **On failure:** error entry in Activity Log only — no DB record

### Constraints
- Zero session data loss for confirmed deliveries (NFR-R-03)
- Failed sessions appear only in Activity Log — not in Guest List
- AC-08: No SQLite session record written for sessions where WhatsApp delivery failed
