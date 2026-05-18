# Acceptance Criteria & UAT

## Functional Acceptance Criteria

| ID | Criterion | Linked FR |
|---|---|---|
| AC-01 | Guest who sends `hello_photobooth` receives name prompt within 5 seconds | FR-02 |
| AC-02 | Kiosk Window displays movement previews simultaneously when WhatsApp movement list is sent | FR-03 |
| AC-03 | Kiosk Window opens on secondary monitor when clicked; Open Kiosk button disabled while open | FR-04 |
| AC-04 | ADB recording starts within 2 seconds of countdown completing | FR-05 |
| AC-05 | ESP32 disconnection does not abort recording session; error appears in Activity Log and Hardware Status Indicator | FR-06 |
| AC-06 | Processed video contains event's logo overlays at configured positions and background music | FR-07 |
| AC-07 | After FFmpeg: video sent via WhatsApp, kiosk plays it back, file in event directory — all within session processing window | FR-08 |
| AC-08 | No SQLite session record written for sessions where WhatsApp delivery failed; failed sessions appear only in Activity Log | FR-09 |
| AC-09 | Guest who messages during active session receives "Booth is busy" reply; Activity Log shows "line jumper rejected" | FR-11 |
| AC-10 | Dashboard shows no editable controls other than the Open Kiosk button | FR-12 |
| AC-11 | Admin can filter Guest List by event, play video in-app, re-send a video, and export a PDF of guest details | FR-13 |
| AC-12 | Admin creates an operator account; that operator can log in with the created credentials | FR-14 |
| AC-13 | Admin uploads logo PNG and background music MP3 without accessing OS filesystem outside the app | FR-15 |
| AC-14 | Admin creates a new event with logos, music, movements, and recording settings; event directory created on save | FR-17 |
| AC-15 | Updating WhatsApp credentials in Settings causes Cloudflare Tunnel to restart with new configuration | FR-18 |
| AC-16 | Hardware Status Indicators update within 3 seconds of USB cable being disconnected | FR-20 |

---

## UAT Checklist

### Pre-Event Setup
- [ ] Admin can log in with the initial Admin account
- [ ] Admin creates an Operator account; Operator can log in
- [ ] Admin uploads all three logo PNGs and a background music MP3 via Settings → Assets
- [ ] Admin uploads at least two robot movement definitions via Settings → Movements
- [ ] Admin creates a new event, configures all fields, and sets it as active
- [ ] Event directory is created on disk after saving a new event
- [ ] Admin configures WhatsApp credentials; Cloudflare Tunnel starts successfully

### Hardware Connectivity
- [ ] Hardware Status Indicator shows ADB "Connected" when Android phone is plugged in with ADB debugging enabled
- [ ] Hardware Status Indicator shows ESP32 "Connected" when ESP32 is plugged in
- [ ] Disconnecting Android phone updates indicator to "Disconnected" within 3 s and logs error
- [ ] Disconnecting ESP32 updates indicator to "Disconnected" and logs error

### Guest Flow (end-to-end)
- [ ] Guest sends `hello_photobooth`; system replies "Welcome! What is your name?" within 5 s
- [ ] Guest sends name; system replies with numbered movement list
- [ ] Kiosk Window shows movement preview screen simultaneously with the WhatsApp movement list
- [ ] Guest selects a movement; system sends "Get ready" message; kiosk shows countdown
- [ ] Robot arm moves at recording start (or error logged without aborting if arm fails)
- [ ] ADB recording starts; recording indicator shows on kiosk
- [ ] After configured duration, recording stops; FFmpeg pipeline runs
- [ ] Kiosk plays back processed video with logos and music; delivery status overlay appears
- [ ] Guest receives video on WhatsApp
- [ ] Kiosk auto-resets to QR Home Screen
- [ ] Guest session appears in Guest List (Admin view)

### Busy State
- [ ] During active session, second guest's message triggers "Booth is busy" auto-reply
- [ ] Activity Log shows "line jumper rejected" entry

### Admin Guest List
- [ ] Guest List shows correct data filtered by event
- [ ] In-app video play button works
- [ ] Re-send button sends video to guest's WhatsApp
- [ ] PDF export generates file with name, phone, movement, and timestamp columns
