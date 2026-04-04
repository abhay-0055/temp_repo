/**
 * Preload script — runs in an isolated context with access to both
 * the DOM and a limited set of Node/Electron APIs.
 */
import { contextBridge, ipcRenderer } from 'electron';
import { IpcChannels } from '../shared/ipc-channels';
import type {
  LogEntry,
  HardwareStatusUpdate,
  DashboardData,
  KioskMovementPreviewPayload,
  KioskCountdownStartPayload,
  KioskRecordingStartPayload,
  KioskVideoPreviewPayload,
} from '../shared/types';

contextBridge.exposeInMainWorld('videobooth', {
  auth: {
    login: (username: string, password: string) =>
      ipcRenderer.invoke(IpcChannels.AUTH_LOGIN, username, password),
    logout: (token: string) =>
      ipcRenderer.invoke(IpcChannels.AUTH_LOGOUT, token),
    getSession: (token: string) =>
      ipcRenderer.invoke(IpcChannels.AUTH_GET_SESSION, token),
  },

  dashboard: {
    getData: (): Promise<DashboardData> =>
      ipcRenderer.invoke(IpcChannels.DASHBOARD_GET_DATA),

    openKiosk: (): Promise<{ success: boolean }> =>
      ipcRenderer.invoke(IpcChannels.KIOSK_OPEN),

    closeKiosk: (): Promise<{ success: boolean }> =>
      ipcRenderer.invoke(IpcChannels.KIOSK_CLOSE),

    onLogEntry: (cb: (entry: LogEntry) => void): void => {
      ipcRenderer.on(IpcChannels.LOG_ENTRY, (_event, entry: LogEntry) => cb(entry));
    },

    onHwStatus: (cb: (status: HardwareStatusUpdate) => void): void => {
      ipcRenderer.on(IpcChannels.HW_STATUS_UPDATE, (_event, status: HardwareStatusUpdate) =>
        cb(status),
      );
    },

    onKioskClosed: (cb: () => void): void => {
      ipcRenderer.on(IpcChannels.KIOSK_CLOSED, () => cb());
    },
  },

  kiosk: {
    onMovementPreview: (cb: (payload: KioskMovementPreviewPayload) => void): void => {
      ipcRenderer.on(IpcChannels.KIOSK_MOVEMENT_PREVIEW,
        (_event, payload: KioskMovementPreviewPayload) => cb(payload));
    },

    onCountdownStart: (cb: (payload: KioskCountdownStartPayload) => void): void => {
      ipcRenderer.on(IpcChannels.KIOSK_COUNTDOWN_START,
        (_event, payload: KioskCountdownStartPayload) => cb(payload));
    },

    onRecordingStart: (cb: (payload: KioskRecordingStartPayload) => void): void => {
      ipcRenderer.on(IpcChannels.KIOSK_RECORDING_START,
        (_event, payload: KioskRecordingStartPayload) => cb(payload));
    },

    onVideoPreview: (cb: (payload: KioskVideoPreviewPayload) => void): void => {
      ipcRenderer.on(IpcChannels.KIOSK_VIDEO_PREVIEW,
        (_event, payload: KioskVideoPreviewPayload) => cb(payload));
    },
  },
});
