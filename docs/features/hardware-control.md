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
Named serial command strings sent to the ESP32 microcontroller to execute robot arm movement
routines at recording start and stop.

### Inputs
- Chosen movement's serial command string (from `movements.serial_command`)
- USB Serial port reference (configured in Settings)

### Outputs
- Serial command dispatched to ESP32
- Robot arm executes the configured routine

### Implementation Notes
- Uses `serialport` npm package
- Baud rate and port path configurable in Settings
- Two commands per session: one at recording **start**, one at recording **stop**
> Rationale: The start command moves the arm into position and begins the cinematic movement during recording. The stop command returns it to its home/safe position after recording ends so it's ready for the next guest and doesn't obstruct the space.
- Command sent verbatim as ASCII string

### Constraints
- Arm failure is **non-fatal** — session continues without arm movement
> Rationale: Because the booth is a live event environment — stopping everything for a hardware glitch would cause a visible, embarrassing failure in front of event guests. The operator can see the error on the Dashboard and intervene, but the system should degrade gracefully rather than crash publicly.
- Error logged to Activity Log and reflected in Hardware Status Indicator
- AC-05: ESP32 disconnection does not abort recording session; error appears in Activity Log and Hardware Status Indicator

### Hardware Status Indicator
- Connected / Disconnected shown persistently on Dashboard
- Status update within **3 seconds** of USB disconnect (NFR-20)
