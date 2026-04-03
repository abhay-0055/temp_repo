# FR-02, FR-03, FR-11 — WhatsApp Guest Flow

## FR-02: WhatsApp Guest Flow

### Requirement
Fully automated step-by-step WhatsApp conversation that drives the entire guest session.

### Flow
```
Guest sends trigger word (hello_photobooth)
  → System replies: "Welcome! What is your name?"
  → Guest sends name
  → System stores name, replies with numbered movement list
  → Guest replies with movement number/name
  → System confirms: "You chose [Movement]. Get ready!"
  → System sends "Get ready" message
  → Recording cycle begins
```

### Session State (in-memory during session)
- Guest phone number (from webhook payload, E.164 format)
- Guest name
- Chosen movement
- Session status (idle / awaiting_name / awaiting_movement / recording / processing / complete)

### Constraints
- **One active session at a time** — any incoming message while session is active triggers FR-11 (busy reply)
> Rationale: Because the hardware is physically incapable of serving two guests simultaneously — there is one camera, one robot arm, one recording spot. Allowing two sessions to proceed would cause them to collide on ADB commands and ESP32 serial writes with no way to untangle the result.
- Text-based only — no WhatsApp interactive buttons required
> Rationale: The reason is Meta's WhatsApp interactive message templates require pre-approval and are session-scoped with stricter rules. Plain text replies require no template approval since the guest initiates the conversation.
- Trigger word is case-insensitive: `hello_photobooth`
- AC-01: Guest who sends trigger receives name prompt within **5 seconds**

---

## FR-03: Movement Selection & Kiosk Preview

### Requirement
When the movement list is sent to the guest via WhatsApp, the Kiosk Window simultaneously switches
to the Movement Preview screen, displaying looping preview (video/GIF) for each movement — numbered to match the WhatsApp list.

### Inputs
- Active event's ordered movement list (names, preview asset paths)

### Outputs
- Numbered WhatsApp message with movement list (e.g., "1. Slow Sweep\n2. Quick Spin\n3. Orbit")
- Kiosk Movement Preview Screen with looping previews (one per movement card)

### Constraints
- Missing preview asset shows a placeholder tile — does not break the flow
- Preview assets must be pre-uploaded via Settings → Movements (FR-16)
- AC-02: Kiosk displays movement previews simultaneously when WhatsApp movement list is sent

---

## FR-11: Busy State / Line-Jumper Rejection

### Requirement
Any incoming WhatsApp message received while a session is active triggers an automated busy reply
and a warning log entry.

### Inputs
- Incoming WhatsApp message during an active session

### Outputs
- Auto-reply: "Booth is busy, please try again shortly."
- Activity Log entry: "line jumper rejected" (severity: `warning`)

### Constraints
- Active session is **not interrupted**
- Busy check applies from trigger receipt until Kiosk resets to QR Home Screen
> Rationale: Because the Kiosk is still showing the previous guest's video during the reset countdown — a new session triggering during that window would cause an IPC state collision between the finishing session and the starting one.
- AC-09: Second guest message during active session receives "Booth is busy" reply; Activity Log shows "line jumper rejected"

---

## Sample WhatsApp Message Texts

```
[On trigger]
Welcome! What is your name?

[On name received]
Nice to meet you, {name}! Choose your robot arm movement:
1. Slow Sweep
2. Quick Spin
3. Orbit
Reply with the number.

[On movement confirmed]
Great choice! Get ready — stand in the spot. Recording starts in a few seconds! 🎬

[On busy]
Booth is busy, please try again shortly.
```
