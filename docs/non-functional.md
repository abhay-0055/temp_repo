# Non-Functional Requirements

## Performance

| ID | Requirement |
|---|---|
| NFR-P-01 | End-to-end time from recording stop → WhatsApp delivery confirmed: **≤ 60 seconds** (8 s recording, target hardware; excluding network latency outside booth LAN) |
| NFR-P-02 | Kiosk Window screen transitions: **≤ 500 ms** of triggering event |
| NFR-P-03 | Activity Log new entry display delay: **≤ 1 second** |
| NFR-P-04 | Login completion: **≤ 2 seconds** after credential submission |

## Reliability & Availability

| ID | Requirement |
|---|---|
| NFR-R-01 | ADB or ESP32 hardware failure must **not crash** the app or require a restart. Surfaced in Activity Log + Hardware Status Indicators. |
| NFR-R-02 | WhatsApp delivery failure must not cause data loss. Video file and kiosk playback unaffected. |
| NFR-R-03 | Every WhatsApp-confirmed delivery must produce a persisted SQLite record. Zero session data loss on confirmed deliveries. |
| NFR-R-04 | FFmpeg pipeline must enforce a configurable timeout. On timeout: session marked failed, app continues. |
| NFR-R-05 | Graceful Cloudflare Tunnel disconnection: log error, alert operator on Dashboard, no crash. |

## Security

| ID | Requirement |
|---|---|
| NFR-S-01 | All role-gated pages (Guest List, Settings) inaccessible without valid authenticated session. |
| NFR-S-02 | Operator passwords stored as bcrypt hashes in SQLite. Plaintext passwords never stored. |
| NFR-S-03 | WhatsApp API credentials (access token, phone number ID, webhook verify token, Cloudflare Tunnel token) encrypted at rest. Not in plaintext config files. |
| NFR-S-04 | Webhook endpoint must validate Meta's `X-Hub-Signature-256` header on all incoming requests. |

## Usability

| ID | Requirement |
|---|---|
| NFR-U-01 | Kiosk Window operable by a guest with no prior training — entire flow guided via WhatsApp messages. |
| NFR-U-02 | Operator can open Kiosk Window and prepare for a guest session with a single button click from Dashboard. |
| NFR-U-03 | Admin can create a new event, upload all assets, configure logos and movements, and activate — entirely from Settings UI — in under 10 minutes. |
| NFR-U-04 | Error messages and Activity Log entries must use plain language. No raw stack traces in user-visible UI. |

## Maintainability

| ID | Requirement |
|---|---|
| NFR-M-01 | FFmpeg pipeline parameters (logo positions, slow-motion factor, audio mix) configurable through event settings UI — no code changes required. |
| NFR-M-02 | Activity Log's rotating log file accessible to Developer for debugging without app access (stored at a known, documented filesystem path). |

## Scalability

| ID | Requirement |
|---|---|
| NFR-SC-01 | Designed for single-booth, single-session operation. Multi-booth is a future enhancement — not required now. |
| NFR-SC-02 | SQLite must support ≥ 10,000 guest session records without degradation in Guest List query response time. |

## Compliance & Standards

| ID | Requirement |
|---|---|
| NFR-C-01 | Comply with Meta's WhatsApp Business Policy and messaging guidelines for automated messages and media. |
| NFR-C-02 | Guest personal data (name, phone number) stored only locally in SQLite. No data transmitted to third-party analytics or cloud services. |
| NFR-C-03 | App runs on Linux (Ubuntu 22+), macOS (13+), and Windows 10/11 without platform-specific code branches or binaries. |

## Performance Benchmarks (UAT targets)

| Benchmark | Target |
|---|---|
| Recording stop → WhatsApp delivery confirmed | ≤ 60 s |
| Kiosk screen transition latency | ≤ 500 ms |
| Activity Log entry display delay | ≤ 1 s |
| Login completion | ≤ 2 s |
| Successful WhatsApp delivery rate | ≥ 95% across all completed sessions |
| Session data loss rate on confirmed deliveries | 0% |
| Admin event setup time (new event, all assets) | ≤ 10 minutes |
