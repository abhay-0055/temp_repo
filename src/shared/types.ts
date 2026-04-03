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
