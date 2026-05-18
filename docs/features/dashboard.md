# FR-12, FR-19, FR-20 — Dashboard & System Monitoring

## FR-12: Dashboard

### Requirement
Read-only landing page for all logged-in roles. Shows current event details, live Activity Log,
Hardware Status Indicators, and the Open Kiosk button.

### Inputs
- Real-time session and hardware state via Electron IPC

### Outputs (UI panels)
- **Current Event Banner:** event name + ACTIVE/INACTIVE status
- **Event Details Panel:** name, recording duration, slow-motion factor, movements list, logos, music, repeat-guest setting
- **Live Activity Log:** colour-coded, real-time (see FR-19)
- **Hardware Status Indicators:** ADB + ESP32 + Cloudflare Tunnel/WhatsApp connection state (see FR-20)
- **Sessions Today summary:** total / delivered / failed / pending counts
- **Open Kiosk Window button** (the only interactive control)

### Constraints
- **Fully read-only** — Open Kiosk button is the only interactive control
- Open Kiosk button disabled while Kiosk Window is open; re-enabled on close
- AC-10: Dashboard shows no editable controls other than the Open Kiosk button

### Wireframe Reference
- `@docs/wireframes/02-dashboard.svg` — nav tabs (Dashboard · Guest List · Settings · Admin avatar), Current Event banner, Event Details panel, Hardware Status, Open Kiosk button, Sessions Today stats, Activity Log feed

---

## FR-19: Activity Log

### Requirement
Real-time colour-coded stream of system events displayed on the Dashboard.
Entries also written to a rotating log file on disk.

### Inputs
- System events from: session manager, hardware controllers, WhatsApp API, FFmpeg pipeline

### Outputs
- On-screen log entries colour-coded by severity (info/success/warning/error)
- Rotating log file on disk at a known, documented path (accessible to Developer without app access)

### Constraints
- Visible to all logged-in roles
- New entries must appear within **1 second** of the underlying event (NFR-P-03)
- Log entry format: `{ timestamp, severity, module, message, metadata? }`
- Plain language — no raw stack traces

### Severity Colours
| Level | Colour |
|---|---|
| `info` | Blue |
| `success` | Green |
| `warning` | Yellow/Amber |
| `error` | Red |

---

## FR-20: Hardware Status Indicators

### Requirement
Persistent ADB and ESP32 connection status indicators on the Dashboard.
Update in real time when hardware connects or disconnects.

### Inputs
- ADB and ESP32 connection state, polled from main process

### Outputs
- Connected / Disconnected status for:
  - Android Camera (ADB)
  - ESP32 / Robot Arm (WiFi/HTTP)
  - Cloudflare Tunnel / WhatsApp (tunnel + API online state)

### Constraints
- Neither disconnection crashes the app or requires a restart
- Status update must appear within **3 seconds** of a USB disconnect
- Disconnection creates an Activity Log entry (`error` severity)
- AC-16: Hardware Status Indicators update within 3 seconds of USB cable being disconnected

### Wireframe Reference
- `@docs/wireframes/02-dashboard.svg` — Hardware Status section: three rows (Android Camera / ESP32 Robot Arm / Cloudflare Tunnel + WhatsApp) each with CONNECTED/ONLINE badge
