/**
 * IPC channel name constants shared between main and renderer processes.
 * All channels use kebab-case namespaced by domain.
 */

export const IpcChannels = {
  // --- Session lifecycle ---
  SESSION_STARTED:          'session:started',
  SESSION_ENDED:            'session:ended',
  SESSION_BUSY_STATE:       'session:busy-state',

  // --- Kiosk window control ---
  KIOSK_OPEN:               'kiosk:open',
  KIOSK_CLOSE:              'kiosk:close',
  KIOSK_SCREEN_CHANGE:      'kiosk:screen-change',   // main → kiosk renderer
  KIOSK_MOVEMENT_PREVIEW:   'kiosk:movement-preview',
  KIOSK_COUNTDOWN_START:    'kiosk:countdown-start',
  KIOSK_RECORDING_START:    'kiosk:recording-start',
  KIOSK_VIDEO_PREVIEW:      'kiosk:video-preview',
  KIOSK_GET_ACTIVE_EVENT:   'kiosk:get-active-event',    // kiosk renderer → main (invoke)
  KIOSK_ACTIVE_EVENT_CHANGED: 'kiosk:active-event-changed', // main → kiosk renderer (push)

  // --- Dashboard data ---
  DASHBOARD_GET_DATA:       'dashboard:get-data',    // renderer → main (invoke)

  // --- Activity log ---
  LOG_ENTRY:                'log:entry',             // main → renderer (broadcast)

  // --- Hardware status ---
  HW_STATUS_UPDATE:         'hw:status-update',      // main → renderer

  // --- Kiosk closed notification ---
  KIOSK_CLOSED:             'kiosk:closed',          // main → operator renderer

  // --- Auth ---
  AUTH_LOGIN:               'auth:login',
  AUTH_LOGOUT:              'auth:logout',
  AUTH_GET_SESSION:         'auth:get-session',

  // --- Events (admin) ---
  EVENTS_LIST:              'events:list',
  EVENTS_SAVE_DRAFT:        'events:save-draft',
  EVENTS_SET_ACTIVE:        'events:set-active',

  // --- Movements (admin) ---
  MOVEMENTS_LIST:           'movements:list',
  MOVEMENTS_CREATE:         'movements:create',
  MOVEMENTS_UPDATE:         'movements:update',
  MOVEMENTS_DELETE:         'movements:delete',

  // --- Guest sessions (admin only) ---
  GUEST_SESSIONS_LIST:        'guest-sessions:list',
  GUEST_SESSIONS_RESEND:      'guest-sessions:resend',
  GUEST_SESSIONS_DELETE:      'guest-sessions:delete',
  GUEST_SESSIONS_EXPORT_PDF:  'guest-sessions:export-pdf',
  GUEST_LIST_FILTER_DATA:     'guest-list:filter-data',

  // --- Operators (admin) ---
  OPERATORS_LIST:           'operators:list',
  OPERATORS_CREATE:         'operators:create',
  OPERATORS_UPDATE:         'operators:update',
  OPERATORS_DEACTIVATE:     'operators:deactivate',
  OPERATORS_DELETE:         'operators:delete',

  // --- Settings: WhatsApp / ngrok credentials ---
  WA_CONFIG_GET:            'wa-config:get',
  WA_CONFIG_SAVE:           'wa-config:save',
  WA_CONFIG_REVEAL:         'wa-config:reveal',

  // --- Asset library ---
  ASSET_LIST:               'asset:list',
  ASSET_UPLOAD_LOGO:        'asset:upload-logo',
  ASSET_UPLOAD_MUSIC:       'asset:upload-music',
  ASSET_REMOVE:             'asset:remove',
  ASSET_UPLOAD_MOVEMENT_PREVIEW: 'asset:upload-movement-preview',

  // --- ngrok tunnel ---
  NGROK_STATUS:             'ngrok:status',
  NGROK_START:              'ngrok:start',
  NGROK_STOP:               'ngrok:stop',

  // --- Settings: ESP32 serial port ---
  ESP32_CONFIG_GET:         'esp32-config:get',
  ESP32_CONFIG_SAVE:        'esp32-config:save',
  ESP32_CONFIG_SCAN_PORTS:  'esp32-config:scan-ports',
} as const;

export type IpcChannel = typeof IpcChannels[keyof typeof IpcChannels];
