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
  GuestSessionFilters,
  PaginatedSessions,
  GuestListFilterData,
  User,
  AssetLibrary,
  AssetItem,
  Movement,
  EventRecord,
  EventSaveData,
  WhatsAppConfigDisplay,
  WhatsAppConfigSaveData,
  WhatsAppConfigReveal,
  Esp32ConfigDisplay,
  Esp32ConfigSaveData,
  SerialPortInfo,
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

  guestList: {
    getFilterData: (token: string): Promise<GuestListFilterData> =>
      ipcRenderer.invoke(IpcChannels.GUEST_LIST_FILTER_DATA, token),

    getSessions: (filters: GuestSessionFilters): Promise<PaginatedSessions> =>
      ipcRenderer.invoke(IpcChannels.GUEST_SESSIONS_LIST, filters),

    resendVideo: (token: string, sessionId: number): Promise<{ success: boolean; error?: string }> =>
      ipcRenderer.invoke(IpcChannels.GUEST_SESSIONS_RESEND, token, sessionId),

    deleteSession: (token: string, sessionId: number): Promise<{ success: boolean; error?: string }> =>
      ipcRenderer.invoke(IpcChannels.GUEST_SESSIONS_DELETE, token, sessionId),

    exportPdf: (
      token: string,
      filters: Omit<GuestSessionFilters, 'token' | 'page' | 'pageSize'>,
    ): Promise<{ success: boolean; filePath?: string; error?: string }> =>
      ipcRenderer.invoke(IpcChannels.GUEST_SESSIONS_EXPORT_PDF, token, filters),
  },

  operators: {
    list: (token: string): Promise<User[]> =>
      ipcRenderer.invoke(IpcChannels.OPERATORS_LIST, token),

    create: (token: string, name: string, username: string, password: string): Promise<{ success: boolean; error?: string }> =>
      ipcRenderer.invoke(IpcChannels.OPERATORS_CREATE, token, name, username, password),

    update: (token: string, id: number, fields: { name?: string; username?: string; password?: string }): Promise<{ success: boolean; error?: string }> =>
      ipcRenderer.invoke(IpcChannels.OPERATORS_UPDATE, token, id, fields),

    deactivate: (token: string, id: number): Promise<{ success: boolean; error?: string }> =>
      ipcRenderer.invoke(IpcChannels.OPERATORS_DEACTIVATE, token, id),

    delete: (token: string, id: number): Promise<{ success: boolean; error?: string }> =>
      ipcRenderer.invoke(IpcChannels.OPERATORS_DELETE, token, id),
  },

  assets: {
    list: (token: string): Promise<AssetLibrary> =>
      ipcRenderer.invoke(IpcChannels.ASSET_LIST, token),

    uploadLogo: (token: string): Promise<{ success: boolean; asset?: AssetItem; error?: string }> =>
      ipcRenderer.invoke(IpcChannels.ASSET_UPLOAD_LOGO, token),

    uploadMusic: (token: string): Promise<{ success: boolean; asset?: AssetItem; error?: string }> =>
      ipcRenderer.invoke(IpcChannels.ASSET_UPLOAD_MUSIC, token),

    remove: (token: string, id: number): Promise<{ success: boolean; error?: string }> =>
      ipcRenderer.invoke(IpcChannels.ASSET_REMOVE, token, id),
  },

  movements: {
    list: (token: string): Promise<Movement[]> =>
      ipcRenderer.invoke(IpcChannels.MOVEMENTS_LIST, token),

    uploadPreview: (token: string): Promise<{ success: boolean; url?: string; filename?: string; error?: string }> =>
      ipcRenderer.invoke(IpcChannels.ASSET_UPLOAD_MOVEMENT_PREVIEW, token),

    create: (
      token: string,
      name: string,
      serialCommand: string,
      previewAssetUrl: string | null,
    ): Promise<{ success: boolean; movement?: Movement; error?: string }> =>
      ipcRenderer.invoke(IpcChannels.MOVEMENTS_CREATE, token, name, serialCommand, previewAssetUrl),

    update: (
      token: string,
      id: number,
      fields: { name?: string; serialCommand?: string; previewAssetUrl?: string | null },
    ): Promise<{ success: boolean; error?: string }> =>
      ipcRenderer.invoke(IpcChannels.MOVEMENTS_UPDATE, token, id, fields),

    delete: (token: string, id: number): Promise<{ success: boolean; error?: string }> =>
      ipcRenderer.invoke(IpcChannels.MOVEMENTS_DELETE, token, id),
  },

  events: {
    list: (token: string): Promise<EventRecord[]> =>
      ipcRenderer.invoke(IpcChannels.EVENTS_LIST, token),

    saveDraft: (
      token: string,
      data: EventSaveData,
    ): Promise<{ success: boolean; event?: EventRecord; error?: string }> =>
      ipcRenderer.invoke(IpcChannels.EVENTS_SAVE_DRAFT, token, data),

    setActive: (token: string, id: number): Promise<{ success: boolean; error?: string }> =>
      ipcRenderer.invoke(IpcChannels.EVENTS_SET_ACTIVE, token, id),
  },

  waConfig: {
    get: (token: string): Promise<WhatsAppConfigDisplay> =>
      ipcRenderer.invoke(IpcChannels.WA_CONFIG_GET, token),

    save: (
      token: string,
      data: WhatsAppConfigSaveData,
    ): Promise<{ success: boolean; webhookUrl: string; error?: string }> =>
      ipcRenderer.invoke(IpcChannels.WA_CONFIG_SAVE, token, data),

    reveal: (token: string): Promise<WhatsAppConfigReveal> =>
      ipcRenderer.invoke(IpcChannels.WA_CONFIG_REVEAL, token),

    getStatus: (
      token: string,
    ): Promise<{ status: 'ACTIVE' | 'OFFLINE'; webhookUrl: string }> =>
      ipcRenderer.invoke(IpcChannels.NGROK_STATUS, token),
  },

  esp32Config: {
    get: (token: string): Promise<Esp32ConfigDisplay> =>
      ipcRenderer.invoke(IpcChannels.ESP32_CONFIG_GET, token),

    save: (
      token: string,
      data: Esp32ConfigSaveData,
    ): Promise<{ success: boolean; error?: string }> =>
      ipcRenderer.invoke(IpcChannels.ESP32_CONFIG_SAVE, token, data),

    scanPorts: (token: string): Promise<{ ports: SerialPortInfo[]; error?: string }> =>
      ipcRenderer.invoke(IpcChannels.ESP32_CONFIG_SCAN_PORTS, token),
  },

  kiosk: {
    getActiveEvent: (): Promise<{ name: string | null }> =>
      ipcRenderer.invoke(IpcChannels.KIOSK_GET_ACTIVE_EVENT),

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

    onScreenChange: (cb: (payload: { screen: string }) => void): void => {
      ipcRenderer.on(IpcChannels.KIOSK_SCREEN_CHANGE,
        (_event, payload: { screen: string }) => cb(payload));
    },

    onActiveEventChanged: (cb: (payload: { name: string }) => void): void => {
      ipcRenderer.on(IpcChannels.KIOSK_ACTIVE_EVENT_CHANGED,
        (_event, payload: { name: string }) => cb(payload));
    },
  },
});
