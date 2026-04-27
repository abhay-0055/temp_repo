/** Shared TypeScript types used by both main and renderer processes. */

export type LogSeverity = 'info' | 'success' | 'warning' | 'error';

export interface LogEntry {
  timestamp: string;   // ISO 8601
  severity: LogSeverity;
  module: string;
  message: string;
  metadata?: Record<string, unknown>;
}

export type UserRole = 'operator' | 'admin';

export interface User {
  id: number;
  name: string;
  username: string;
  role: UserRole;
  isActive: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface Event {
  id: number;
  name: string;
  slug: string;
  logo1Path: string | null;
  logo2Path: string | null;
  logo3Path: string | null;
  logo1X: number | null; logo1Y: number | null; logo1W: number | null; logo1H: number | null;
  logo2X: number | null; logo2Y: number | null; logo2W: number | null; logo2H: number | null;
  logo3X: number | null; logo3Y: number | null; logo3W: number | null; logo3H: number | null;
  musicPath: string | null;
  recordingDurationS: number;
  slowMotionFactor: number;
  repeatGuestAllowed: boolean;
  isActive: boolean;
  videoDirectory: string | null;
  createdAt: string;
  updatedAt: string;
  createdBy: number | null;
}

export interface Movement {
  id: number;
  name: string;
  serialCommand: string;
  previewAssetPath: string | null;
  description: string | null;
  durationS: number | null;
  createdAt: string;
}

export interface GuestSession {
  id: number;
  guestName: string;
  guestPhone: string;
  eventId: number;
  movementId: number;
  timestamp: string;
  videoPath: string;
  deliveryStatus: 'success';
  whatsappMessageId: string | null;
  operatorId: number | null;
  createdAt: string;
  updatedAt: string;
}

export interface GuestSessionRow {
  id: number;
  guestName: string;
  guestPhone: string;
  eventId: number;
  eventName: string;
  movementId: number;
  movementName: string;
  timestamp: string;
  videoPath: string;
  deliveryStatus: string;
  whatsappMessageId: string | null;
  createdAt: string;
}

export interface GuestSessionFilters {
  token: string;
  search?: string;
  eventId?: number;
  movementId?: number;
  status?: string;
  page?: number;
  pageSize?: number;
}

export interface PaginatedSessions {
  rows: GuestSessionRow[];
  total: number;
  page: number;
  pageSize: number;
}

export interface FilterOption {
  id: number;
  name: string;
}

export interface GuestListFilterData {
  events: FilterOption[];
  movements: FilterOption[];
}

export type LoginResult =
  | { success: true; token: string; name: string; username: string; role: UserRole }
  | { success: false; error: string };

export interface SessionInfo {
  userId: number;
  name: string;
  username: string;
  role: UserRole;
}

export type HardwareStatus = 'connected' | 'disconnected' | 'error';

export interface HardwareStatusUpdate {
  adb: HardwareStatus;
  esp32: HardwareStatus;
  ngrok: HardwareStatus;
}

export interface SessionCounts {
  total: number;
  delivered: number;
  failed: number;
  pending: number;
}

/** Compact event summary used by the Dashboard (avoids shipping full raw DB row). */
export interface ActiveEventInfo {
  id: number;
  name: string;
  isActive: boolean;
  recordingDurationS: number;
  slowMotionFactor: number;
  repeatGuestAllowed: boolean;
  logo1: boolean;
  logo2: boolean;
  logo3: boolean;
  hasMusic: boolean;
  movementNames: string[];
}

export interface DashboardData {
  activeEvent: ActiveEventInfo | null;
  sessionCounts: SessionCounts;
  hardwareStatus: HardwareStatusUpdate;
}

// ---------------------------------------------------------------------------
// Events extended types (FR-17)
// ---------------------------------------------------------------------------

/** Event record with ordered movement IDs (for the Settings Events tab). */
export interface EventRecord extends Event {
  movementIds: number[];
}

/** Payload sent to saveEventDraft IPC handler. id=null → create; id=number → update. */
export interface EventSaveData {
  id: number | null;
  name: string;
  logo1Path: string | null;
  logo2Path: string | null;
  logo3Path: string | null;
  logo1X: number | null; logo1Y: number | null; logo1W: number | null; logo1H: number | null;
  logo2X: number | null; logo2Y: number | null; logo2W: number | null; logo2H: number | null;
  logo3X: number | null; logo3Y: number | null; logo3W: number | null; logo3H: number | null;
  musicPath: string | null;
  recordingDurationS: number;
  slowMotionFactor: number;
  repeatGuestAllowed: boolean;
  movementIds: number[];
}

// ---------------------------------------------------------------------------
// Asset library types (FR-15)
// ---------------------------------------------------------------------------

export interface AssetItem {
  id: number;
  type: 'logo' | 'music';
  filename: string;
  /** app-protocol URL safe to use in the renderer; raw FS path never exposed */
  url: string;
  createdAt: string;
}

export interface AssetLibrary {
  logos: AssetItem[];
  music: AssetItem[];
}

// ---------------------------------------------------------------------------
// Kiosk IPC payload types (main → kiosk renderer)
// ---------------------------------------------------------------------------

export interface KioskMovementItem {
  id: number;
  name: string;
  durationS: number | null;
  previewAssetPath: string | null;
}

export interface KioskMovementPreviewPayload {
  movements: KioskMovementItem[];
}

export interface KioskCountdownStartPayload {
  movementName: string;
}

export interface KioskRecordingStartPayload {
  durationS: number;
}

export interface KioskVideoPreviewPayload {
  videoPath: string;
  guestName: string;
  /** 'pending' = video playing, awaiting delivery result; updated via a second emit */
  deliveryStatus: 'pending' | 'success' | 'error';
  errorMessage?: string;
}

// ---------------------------------------------------------------------------
// WhatsApp / ngrok credentials (FR-18)
// ---------------------------------------------------------------------------

/**
 * Returned by WA_CONFIG_GET.
 * Sensitive fields are never returned in plaintext — only a boolean indicating
 * whether they are configured.  phoneNumberId and ngrokStaticDomain are not
 * secret and are returned as-is.
 */
export interface WhatsAppConfigDisplay {
  accessTokenSet: boolean;
  accessTokenLength: number;
  phoneNumberId: string;
  webhookVerifyTokenSet: boolean;
  webhookVerifyTokenLength: number;
  ngrokAuthTokenSet: boolean;
  ngrokAuthTokenLength: number;
  ngrokStaticDomain: string;
  webhookUrl: string;
  tunnelStatus: 'ACTIVE' | 'OFFLINE';
}

/** Returned by WA_CONFIG_REVEAL — plaintext sensitive values for admin viewing only. */
export interface WhatsAppConfigReveal {
  accessToken: string;
  webhookVerifyToken: string;
  ngrokAuthToken: string;
}

/**
 * Sent by WA_CONFIG_SAVE.
 * Leaving a sensitive field as an empty string means "keep existing value".
 */
export interface WhatsAppConfigSaveData {
  accessToken: string;
  phoneNumberId: string;
  webhookVerifyToken: string;
  ngrokAuthToken: string;
  ngrokStaticDomain: string;
}

/** Returned by ESP32_CONFIG_GET. */
export interface Esp32ConfigDisplay {
  portPath: string;
  baudRate: number;
}

/** Sent by ESP32_CONFIG_SAVE. */
export interface Esp32ConfigSaveData {
  portPath: string;
  baudRate: number;
}

/** A single serial port entry returned by ESP32_CONFIG_SCAN_PORTS. */
export interface SerialPortInfo {
  path: string;
  manufacturer?: string;
  serialNumber?: string;
}
