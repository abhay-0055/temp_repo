# FR-05, FR-06 — Hardware Control

## FR-05: ADB Camera Control

### Requirement
Start and stop video recording on the connected Android phone via ADB shell commands.
Pull the video file over USB on completion.

### Inputs
- ADB start/stop commands
- Recording duration (per-event setting, default: 8 s)

### Outputs
- Video file pulled to local app-managed directory

### Implementation Notes
- ADB CLI invoked as `child_process` (not native binding)
- Start recording: `adb shell` → camera record command
- Stop recording: `adb shell` → stop command
- Pull file: `adb pull <remote> <local_app_managed_path>`
- Local path is within the event's video directory

### Constraints
- Android only; iOS **not** supported
- ADB must be installed or bundled
- ADB disconnection is **non-fatal**: logs an `error` to Activity Log, updates Hardware Status Indicator, does NOT crash the app
> Rationale: Because the booth is a live event environment — stopping everything for a hardware glitch would cause a visible, embarrassing failure in front of event guests. The operator can see the error on the Dashboard and intervene, but the system should degrade gracefully rather than crash publicly.
- ADB recording must start within **2 seconds** of countdown completing (AC-04)

### Hardware Status Indicator
- Polls ADB connection state from main process; status update must appear within **3 seconds** of USB disconnect (NFR)
- Connected / Disconnected shown on Dashboard

---

## FR-06: ESP32 Robot Arm Control

### Requirement
The ESP32 microcontroller connects to the same local WiFi network as the kiosk computer.
The kiosk sends HTTP requests to the ESP32 to trigger pre-programmed Doosan Robot arm
movements via a relay module.  Two triggers fire per recording session: one at recording
start and one at recording stop.

### Physical Setup
```
Kiosk PC ─── WiFi ─── ESP32 ─── Relay Module ─── Doosan Robot Arm
```
- The ESP32 hosts a lightweight HTTP server on a configurable port (default 80).
- The relay module is wired between the ESP32 and the robot arm's external trigger input.
- Robot arm movements are pre-programmed on the Doosan controller; the relay only
  starts/stops the currently selected program.

### Inputs
- Chosen movement's HTTP command string (from `movements.serial_command` DB column,
  repurposed as the HTTP trigger command — no DB rename required)
- ESP32 host (IP address or hostname) and HTTP port — configurable in Settings

### Outputs
- HTTP GET request dispatched to the ESP32: `GET /trigger?cmd=<command>`
- ESP32 activates the relay, which triggers the pre-programmed arm movement

### HTTP Protocol (ESP32 firmware contract)
| Endpoint | Description |
|---|---|
| `GET /ping` | Health check — ESP32 responds `200 OK` |
| `GET /trigger?cmd=<cmd>` | Activate relay for movement `<cmd>` — responds `200 OK` |

- The kiosk waits up to **5 seconds** for a response before treating the request as failed.
- The `cmd` value is URL-encoded and matches the string stored in `movements.serial_command`.

### ESP32 Firmware Requirements
The firmware (Arduino / ESP-IDF) must:
1. Connect to the local WiFi network at startup.
2. Start an HTTP server on the configured port.
3. Respond to `GET /ping` with `200 OK`.
4. On `GET /trigger?cmd=X`, activate the appropriate relay output and respond `200 OK`.
5. The relay pulse duration is controlled entirely by the firmware / Doosan program timing.

### Implementation Notes
- HTTP requests use Node's native `fetch` (available in Electron/Node 18+) with `AbortController` for the 5 s timeout.
- No persistent connection — each command is a fresh HTTP request.
- Two commands per session: one at recording **start**, one at recording **stop**
> Rationale: The start command triggers the arm movement during recording. The stop command returns the arm to its home/safe position after recording ends.

### Settings stored in DB (`esp32_config` table)
| Column | Type | Default | Description |
|---|---|---|---|
| `host` | TEXT | `''` | IP address or hostname of the ESP32 |
| `port` | INTEGER | `80` | HTTP port the ESP32 server listens on |

### Constraints
- Arm failure is **non-fatal** — session continues without arm movement
> Rationale: Because the booth is a live event environment — stopping everything for a hardware glitch would cause a visible, embarrassing failure in front of event guests. The operator can see the error on the Dashboard and intervene, but the system should degrade gracefully rather than crash publicly.
- Error logged to Activity Log and reflected in Hardware Status Indicator
- AC-05: ESP32 disconnection does not abort recording session; error appears in Activity Log and Hardware Status Indicator

### Hardware Status Indicator
- Connected / Disconnected shown persistently on Dashboard
- Status determined by polling `GET /ping` every 3 seconds
- Status update within **3 seconds** of ESP32going offline (NFR-20)
