# UI Wireframes Reference

Individual SVG files are in `docs/wireframes/` — use these in prompts with `@docs/wireframes/<filename>.svg`.
The original PDF is at `docs/wireframes/VideoBooth_UI_v1_0.pdf` for full-fidelity reference.

Fidelity note: These wireframes are low-fidelity conceptual layouts. They convey screen structure, content hierarchy, and component presence — not visual design. Component sizes, spacing, widths, proportions, colour, and theme are not prescribed. Use your judgement to adjust them for better technical implementation or visual balance. Do not treat pixel dimensions or element widths in the wireframes as fixed constraints.

| Page | SVG File | Screen |
|---|---|---|
| 1 | `01-login.svg` | Login |
| 2 | `02-dashboard.svg` | Dashboard |
| 3 | `03-kiosk-qr-home.svg` | Kiosk: QR Home |
| 4 | `04-kiosk-movement-preview.svg` | Kiosk: Movement Preview |
| 5 | `05-kiosk-get-ready.svg` | Kiosk: Get Ready |
| 6 | `06-kiosk-countdown.svg` | Kiosk: Countdown |
| 7 | `07-kiosk-recording.svg` | Kiosk: Recording Indicator |
| 8 | `08-kiosk-video-preview.svg` | Kiosk: Video Preview & Confirmation |
| 9 | `09-guest-list.svg` | Guest List |
| 10 | `10-settings-events.svg` | Settings: Events Tab |
| 11 | `11-settings-assets.svg` | Settings: Assets Tab |
| 12 | `12-settings-movements.svg` | Settings: Movements Tab |
| 13 | `13-settings-whatsapp.svg` | Settings: WhatsApp Tab |
| 14 | `14-settings-operators.svg` | Settings: Operators Tab |

---

## Page 1 — Login Screen
**Window:** Operator/Admin Window  
Fields: Email, Password  
Button: "Login to Dashboard"  
On success: redirect to Dashboard  

---

## Page 2 — Dashboard
**Window:** Operator/Admin Window (both roles)  
Nav tabs: Dashboard · Guest List · Settings · [Admin avatar]  
Panels:
- Current Event banner (name, ACTIVE status, "To change: Settings → Events")
- Event Details (name, duration, slow-motion, movements, logos, music, repeat guest, read-only info note)
- Hardware Status (3 rows: Android Camera / ESP32 Robot Arm / Cloudflare Tunnel+WhatsApp — each with CONNECTED/ONLINE badge)
- "Open Kiosk Window" button (primary CTA)
- Sessions Today (total / delivered / failed / pending counters)
- Activity Log feed (timestamped entries with severity indicators)

---

## Page 3 — Kiosk: QR Home Screen
**Window:** Kiosk Window  
Content: Event branding/title, QR code, WhatsApp number, trigger word instructions ("Type Hello_Photobooth to begin")  
Footer: "Powered by VideoBooth"  

---

## Page 4 — Kiosk: Movement Preview Screen
**Window:** Kiosk Window  
Content: "Choose Your Movement" heading, instruction text, movement cards (numbered 1/2/3 — each with loop preview placeholder, movement name, duration, "Select [Name]" button)  
Nav: "← Go Back" link  

---

## Page 5 — Kiosk: Get Ready Screen
**Window:** Kiosk Window  
Content: "Get Ready!" heading, "Stand in the spot." subtitle, spot diagram (Robot Base ←→ SPOT ellipse with "Stand here for recording"), tip text  

---

## Page 6 — Kiosk: Countdown Screen
**Window:** Kiosk Window  
Content: "Recording starts in" label, large countdown number (3), "Robot arm and camera are syncing..." status text  
Auto-transition: 3 → 2 → 1 → Recording  

---

## Page 7 — Kiosk: Recording Indicator
**Window:** Kiosk Window  
Content: `REC` badge (red), time elapsed / total (e.g., `00:05 / 00:08`), large time-remaining number, "Recording in progress - do not move away" message  

---

## Page 8 — Kiosk: Video Preview & Confirmation
**Window:** Kiosk Window  
Content: "Your Video Is Ready" heading, processed clip player (with logos + music), delivery status badge ("Delivered / WhatsApp sent successfully"), "Auto reset in 8s" countdown  

---

## Page 9 — Guest List
**Window:** Operator/Admin Window (Admin only)  
Controls: search bar, Event/Movement/Status filter dropdowns, "Export PDF" button  
Table: Name · Phone · Movement · Timestamp · Status badge (DELIVERED/FAILED/PENDING) · Actions (▶ Play · Resend · Delete)  
Pagination: "Showing 1–N of total · ← Prev | Next →"  

---

## Page 10 — Settings: Events Tab
**Window:** Operator/Admin Window (Admin only)  
Left panel: Saved Events list with ACTIVE/INACTIVE badges + "+ New Event" button  
Right panel: Event Configuration form (name, recording duration, slow-motion factor, logo slots from asset library, music track, ordered movement list, repeat-guest toggle, "Save Draft" / "Activate Event" buttons)  
Live Frame Preview: drag-and-drop logo positioning canvas + Logo Position & Size numeric inputs (X / Y / W / H per logo)  

---

## Page 11 — Settings: Assets Tab
**Window:** Operator/Admin Window (Admin only)  
Logo Library: up to 5 PNG slots (shown as cards with filename + Remove button) + "+ Upload Logo" button  
Music Library: MP3 list (filename, duration, Remove button) + "+ Upload Music" button  
Info note about Electron file dialog usage and local storage  

---

## Page 12 — Settings: Movements Tab
**Window:** Operator/Admin Window (Admin only)  
Table: Name · Serial Command · Preview (✓ GIF / —) · Actions (Edit · Delete)  
Add/Edit Movement form: Movement Name field, Serial Command field (with note "sent verbatim to ESP32"), Preview Asset upload (drag-drop / Browse, note about looping kiosk preview), "Save" / "Cancel"  

---

## Page 13 — Settings: WhatsApp Tab
**Window:** Operator/Admin Window (Admin only)  
WhatsApp Cloud API section: Access Token, Phone Number ID, Webhook Verify Token fields  
Webhook URL (auto-generated, read-only)  
Cloudflare Tunnel section: Tunnel Token, Public Hostname fields, Tunnel Status badge (ACTIVE / OFFLINE)  
Warning note about tunnel restart downtime  
Security note: AES-256-GCM encryption, key in OS keychain  
Button: "Save & Reconnect"  

---

## Page 14 — Settings: Operators Tab
**Window:** Operator/Admin Window (Admin only)  
Table: Name · Username · Actions (Edit · Delete)  
Add/Edit Operator form: Full Name, Username, Password, Confirm Password, Role (fixed: Operator), "Save" / "Cancel"
