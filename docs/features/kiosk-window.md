# FR-04, FR-10 — Kiosk Window

## FR-04: Kiosk Window

### Requirement
Separate Electron `BrowserWindow` providing the full 5-screen guest-facing display cycle.
Opened via the Dashboard's "Open Kiosk Window" button. Automatically positioned and fullscreened on the secondary display (detected via Electron's `screen.getAllDisplays()`); falls back to the primary display if no secondary is connected.

### Screen Cycle

```
1. QR Home Screen          ← default/idle state
2. Movement Preview Screen ← triggered when WhatsApp movement list is sent
3. Get Ready / Countdown   ← triggered when movement confirmed; counts 3→2→1
4. Recording Indicator     ← active while ADB is recording
5. Video Preview & Confirmation ← after FFmpeg processing; shows delivery status
   → auto-resets to QR Home Screen after display period
```

### Inputs
- Session state events from main process via Electron IPC
- "Open Kiosk Window" button click from Dashboard

### Outputs
- Full-screen 5-screen cycle as described above
- "Open Kiosk Window" button disabled while window is open; re-enabled on close
- Auto-resets to QR Home after each session completes

### Constraints
- Must operate independently of the Operator/Admin Window (separate BrowserWindow)
- Full-screen capable (suitable for external monitor at a public event)
- Screen transitions must occur within **500 ms** of triggering event (NFR-P-02)
- AC-03: Kiosk Window opens on secondary monitor when clicked; Open Kiosk button disabled while open

### Recording Timing (camera pre-open sequence)
The kiosk Get Ready screen (3 s) + countdown 3→2→1 (3 s) = **6 s total** from `KIOSK_COUNTDOWN_START` before recording fires. To ensure the Android camera is fully open at countdown = 0:

1. `KIOSK_COUNTDOWN_START` emitted → sleep 4 500 ms
2. `openCameraForRecording()` called (wake screen, `am start VIDEO_CAPTURE`, stabilise 1 500 ms)
3. `KIOSK_RECORDING_START` emitted → `startRecording()` called (press `KEYCODE_CAMERA`)

This means `openCameraForRecording()` overlaps the last 1.5 s of the on-screen countdown, so the camera shutter fires exactly when the countdown reaches 0.

### Wireframe References
- `@docs/wireframes/03-kiosk-qr-home.svg` — event branding, QR code, WhatsApp number, trigger word instructions
- `@docs/wireframes/04-kiosk-movement-preview.svg` — movement cards with loop preview, numbered to match WhatsApp list
- `@docs/wireframes/05-kiosk-get-ready.svg` — spot diagram (Robot Base → SPOT), positioning tip
- `@docs/wireframes/06-kiosk-countdown.svg` — "Recording starts in 3" large countdown, syncing message
- `@docs/wireframes/07-kiosk-recording.svg` — REC badge, time elapsed/remaining, "do not move" message
- `@docs/wireframes/08-kiosk-video-preview.svg` — processed clip plays, delivery status overlay, auto-reset countdown

---

## FR-10: Video Preview & Confirmation Screen

### Requirement
Final Kiosk screen: plays back the processed video and overlays the WhatsApp delivery status.
Auto-resets to QR Home Screen after the display period.

### Inputs
- Processed video file path
- WhatsApp delivery status (success / error)

### Outputs
- Video playback on Kiosk
- Delivery status overlay: "Video sent to [Name] ✓" or error detail
- Auto-reset to QR Home Screen

### Constraints
- Delivery status overlay must appear **as soon as the result arrives**, without waiting for the video to finish playing
- The auto-reset countdown **only starts once delivery is finalised** (`success` or `error`). When `deliveryStatus === 'pending'`, the reset box is hidden and no timer runs — the kiosk waits for the follow-up `KIOSK_VIDEO_PREVIEW` event with the final status. This prevents the kiosk navigating back to QR Home before the delivery confirmation arrives.
- `processedVideoPath` must be converted to a `file://` URL (via `pathToFileURL()`) before being sent to the kiosk renderer — Chromium cannot load raw filesystem paths as media sources.
- AC-07: After FFmpeg, video plays on kiosk, delivery status overlay shown, file in event directory — all within session processing window

### Wireframe Reference
- `@docs/wireframes/08-kiosk-video-preview.svg` — preview player, "Delivered / WhatsApp sent successfully" badge, "Auto reset in 8s" counter
