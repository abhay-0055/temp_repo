# Project Overview

## Project Name
Robot Arm-Powered Video Booth Kiosk App ("VideoBooth")

## One-Line Summary
A self-contained Electron desktop application that runs a robot arm-powered cinematic video booth — guests interact exclusively via WhatsApp and receive a processed, branded video back on their phone within seconds.

## Problem Being Solved
The predecessor system (Python/Flask, Windows-only, hardcoded everything) had no event management, no admin panel, no session history, and only one fixed robot arm movement. All configuration required file system edits and a server restart. This system replaces it entirely with a modern, cross-platform, fully in-app-configurable alternative.

## How It Works (Guest Perspective)
1. Guest scans a QR code at the booth with WhatsApp
2. Types `hello_photobooth` to start
3. Exchanges a few messages to enter their name and choose a robot arm movement
4. Stands in the marked spot; recording starts automatically
5. Receives a professionally processed, slow-motion, branded video on WhatsApp within ~60 seconds
6. No app download, no account, no operator hand-holding required

## How It Works (Operator/Admin Perspective)
- **Operator** logs in, opens the Kiosk Window on the external monitor, monitors the Dashboard
- **Admin** configures events (branding, logos, music, movements), manages operators, and reviews session history from the Guest List

## User Roles

| Role | Access | How They Interact |
|---|---|---|
| Guest | WhatsApp only | Scan QR → WhatsApp conversation |
| Operator | Dashboard + Kiosk Window | Desktop app login |
| Admin | Everything (Dashboard, Guest List, Settings) | Desktop app login |
| Developer | Infrastructure only | Setup scripts, not a runtime user |

## High-Level Feature List
- WhatsApp-driven guest recording flow (trigger → name → movement → record → deliver)
- Robot arm integration (ESP32 via WiFi/HTTP, named movement commands)
- ADB camera control (Android phone via USB)
- FFmpeg two-pass video pipeline (normalise, slow-motion, up to 3 logo overlays, background music)
- Parallel post-processing (WhatsApp delivery + Kiosk playback + file save — concurrent, independent)
- Dedicated Kiosk Window (5-screen cycle, auto-fullscreened on secondary display)
- Event-scoped configuration (per-event branding, movements, recording settings)
- Role-based access control (Operator / Admin)
- Admin Guest List with video playback, re-send, and PDF export
- Real-time Activity Log (colour-coded, on-screen + rotating log file)
- Hardware Status Indicators (ADB + ESP32 + Cloudflare Tunnel)
- Busy state / line-jumper rejection
- Full Settings suite (operator management, asset uploads, movement uploads, event management, WhatsApp credentials)

## What This System Is NOT Responsible For
- Cloud hosting or remote access
- Multi-booth / multi-operator network sync
- Post-production video editing
- iOS camera support
- Payments or ticketing
- GDPR consent flow within the app
- Wireless ADB (future)
- Multi-camera recording (future)
- Animated logo overlays / GIF/APNG (future)

## Key Documents
- Architecture & system context: `@docs/architecture.md`
- Database schema & data models: `@docs/data-models.md`
- External integrations (WhatsApp, ADB, ESP32, FFmpeg, Cloudflare Tunnel): `@docs/integrations.md`
- Non-functional requirements & benchmarks: `@docs/non-functional.md`
- UI wireframes reference: `@docs/ui-wireframes.md`
- Acceptance criteria & UAT checklist: `@docs/acceptance-criteria.md`
- Feature specs: `@docs/features/`
