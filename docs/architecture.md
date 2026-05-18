# Architecture

## Overview

Single Electron process running on the booth machine. No cloud backend, no remote servers.
All data stored locally in SQLite. Cloudflare Tunnel exposes the local webhook server to WhatsApp Cloud API.

## Multi-Window Setup

Two independent `BrowserWindow` instances in the same Electron process, communicating via IPC:

| Window | Purpose |
|---|---|
| **Operator/Admin Window** | Dashboard, Guest List, Settings |
| **Kiosk Window** | Guest-facing 5-screen display cycle; opened on demand, auto-fullscreened on secondary display |

## Layer Diagram

```
Presentation Layer (Renderer processes)
  ├── Operator/Admin Window  (Dashboard · Guest List · Settings)
  └── Kiosk Window           (QR Home · Movement Preview · Countdown · Recording · Video Preview)
          │ IPC (both directions)
Application Layer (Electron Main Process — Node.js)
  ├── Session Manager        (orchestrates the full guest flow state machine)
  ├── WhatsApp Webhook       (Express server on :3000, exposed via Cloudflare Tunnel)
  ├── ADB Controller         (child_process → adb CLI)
  ├── ESP32 Controller       (HTTP GET over WiFi)
  ├── FFmpeg Pipeline        (child_process → ffmpeg CLI)
  ├── Activity Logger        (IPC broadcast + rotating log file on disk)
  └── SQLite DB              (better-sqlite3, single file)
          │ HTTPS / USB / WiFi
External
  ├── WhatsApp Cloud API     (Meta — inbound webhook + outbound messages/media)
  ├── Cloudflare Tunnel      (HTTPS tunnel — cloudflared child process)
  ├── Android Phone          (ADB/USB — recording camera)
  └── ESP32 Microcontroller  (WiFi/HTTP — robot arm)
```

## Design Constraints

- **Local-only:** no cloud backend, no remote API server, no containers
- **Single active session:** one guest session at a time (single-booth, single-camera)
- **Android-only camera:** ADB; iOS not supported
- **No in-app Admin creation:** initial Admin account seeded by Developer via setup script/CLI
- **No OS file system exposure to renderer:** all asset/event tasks done entirely from the UI
- **Cross-platform:** single codebase runs on Linux (Ubuntu 22+), macOS (13+), Windows 10/11 — no platform-specific code branches

## Target Hardware

| Component | Role | Connection |
|---|---|---|
| Booth Machine (PC/Mac) | Runs the Electron app; hosts SQLite, FFmpeg, webhook server | — |
| Android Smartphone | Recording camera | USB (ADB) |
| ESP32 Microcontroller | Robot arm actuators | WiFi/HTTP |
| External Monitor (optional) | Kiosk Window guest-facing display | HDMI/DisplayPort |
| Network Router | Internet for WhatsApp API and Cloudflare Tunnel | Wi-Fi or Ethernet |

## Software Dependencies

| Dependency | Purpose | Bundling |
|---|---|---|
| Electron | App framework | Bundled |
| Node.js | Runtime (embedded in Electron) | Bundled |
| FFmpeg | Video processing | Bundled or pre-installed |
| ADB | Android camera control | Bundled or pre-installed |
| SQLite (`better-sqlite3`) | Local database | npm |
| `cloudflared` | Cloudflare Tunnel (webhook) | System binary; token configured in Settings |
| Express | Webhook HTTP server | npm |

## Operating Systems

| Platform | Minimum Version |
|---|---|
| Linux | Ubuntu 22.04 LTS or equivalent |
| macOS | macOS 13 (Ventura) |
| Windows | Windows 10 / Windows 11 |

## Predecessor System (for context only)

The old system was two separate Flask + FastAPI servers (Python), Windows-only, hardcoded paths,
single fixed robot arm movement, no event management, no admin panel, no session history.
This new system replaces it entirely.
