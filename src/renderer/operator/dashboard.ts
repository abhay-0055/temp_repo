/**
 * Dashboard renderer script.
 * Script-mode TypeScript (no import/export) — compiled to plain browser JS by tsc.
 * Handles everything shown after login: event details, hardware status,
 * activity log, sessions-today counters, and the Open Kiosk button.
 */

// ---------------------------------------------------------------------------
// Local type declarations (mirrors shared/types.ts — no imports in script mode)
// ---------------------------------------------------------------------------

type LogSeverity = 'info' | 'success' | 'warning' | 'error';
type HardwareStatus = 'connected' | 'disconnected' | 'error';

interface LogEntry {
  timestamp: string;
  severity: LogSeverity;
  module: string;
  message: string;
  metadata?: Record<string, unknown>;
}

interface HardwareStatusUpdate {
  adb: HardwareStatus;
  esp32: HardwareStatus;
  tunnel: HardwareStatus;
}

interface SessionCounts {
  total: number;
  delivered: number;
  failed: number;
  pending: number;
}

interface ActiveEventInfo {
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

interface DashboardData {
  activeEvent: ActiveEventInfo | null;
  sessionCounts: SessionCounts;
  hardwareStatus: HardwareStatusUpdate;
}

// Typed accessor for the dashboard bridge exposed via contextBridge.
// Declared as a local type + cast to avoid conflicting with login.ts's Window declaration.
interface DashboardBridge {
  getData(): Promise<DashboardData>;
  openKiosk(): Promise<{ success: boolean }>;
  closeKiosk(): Promise<{ success: boolean }>;
  onLogEntry(cb: (entry: LogEntry) => void): void;
  onHwStatus(cb: (status: HardwareStatusUpdate) => void): void;
  onKioskClosed(cb: () => void): void;
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
function dashApi(): DashboardBridge { return (window as any).videobooth.dashboard as DashboardBridge; }

// ---------------------------------------------------------------------------
// Constants
// ---------------------------------------------------------------------------

const MAX_LOG_ENTRIES = 200;
let logEntryCount = 0;

// ---------------------------------------------------------------------------
// DOM helpers
// ---------------------------------------------------------------------------

function dashEl<T extends HTMLElement>(id: string): T {
  const e = document.getElementById(id);
  if (!e) throw new Error(`Dashboard: element #${id} not found`);
  return e as T;
}

// ---------------------------------------------------------------------------
// Event details panel
// ---------------------------------------------------------------------------

function renderEventDetails(event: ActiveEventInfo | null): void {
  const banner = dashEl('banner-event-name');
  const statusBadge = dashEl('banner-event-status');

  if (!event) {
    banner.textContent = 'No active event';
    statusBadge.textContent = 'INACTIVE';
    statusBadge.className = 'event-status-badge inactive';
    dashEl('detail-name').textContent = '—';
    dashEl('detail-duration').textContent = '—';
    dashEl('detail-slow-mo').textContent = '—';
    dashEl('detail-movements').innerHTML = '';
    dashEl('detail-logos').textContent = '—';
    dashEl('detail-music').textContent = '—';
    dashEl('detail-repeat').textContent = '—';
    return;
  }

  banner.textContent = event.name;
  statusBadge.textContent = event.isActive ? 'ACTIVE' : 'INACTIVE';
  statusBadge.className = `event-status-badge ${event.isActive ? 'active' : 'inactive'}`;

  dashEl('detail-name').textContent = event.name;
  dashEl('detail-duration').textContent = `${event.recordingDurationS} s`;
  dashEl('detail-slow-mo').textContent = `${event.slowMotionFactor}×`;

  // Movements as tags
  const movementsEl = dashEl('detail-movements');
  if (event.movementNames.length === 0) {
    movementsEl.textContent = 'None';
  } else {
    movementsEl.innerHTML = event.movementNames
      .map((n) => `<span class="movement-tag">${escapeHtml(n)}</span>`)
      .join('');
  }

  // Logos
  const logoCount = [event.logo1, event.logo2, event.logo3].filter(Boolean).length;
  dashEl('detail-logos').textContent = logoCount > 0 ? `${logoCount} configured` : 'None';

  dashEl('detail-music').textContent = event.hasMusic ? 'Configured' : 'None';
  dashEl('detail-repeat').textContent = event.repeatGuestAllowed ? 'Allowed' : 'Not allowed';
}

// ---------------------------------------------------------------------------
// Hardware status
// ---------------------------------------------------------------------------

function renderHwStatus(status: HardwareStatusUpdate): void {
  updateHwBadge('hw-adb', status.adb);
  updateHwBadge('hw-esp32', status.esp32);
  updateHwBadge('hw-tunnel', status.tunnel);
}

function updateHwBadge(id: string, status: HardwareStatus): void {
  const badge = dashEl(id);
  badge.className = `hw-badge ${status}`;
  const labels: Record<HardwareStatus, string> = {
    connected: 'CONNECTED',
    disconnected: 'DISCONNECTED',
    error: 'ERROR',
  };
  badge.textContent = labels[status];
}

// ---------------------------------------------------------------------------
// Sessions today
// ---------------------------------------------------------------------------

function renderSessionCounts(counts: SessionCounts): void {
  dashEl('stat-total').textContent = String(counts.total);
  dashEl('stat-delivered').textContent = String(counts.delivered);
  dashEl('stat-failed').textContent = String(counts.failed);
  dashEl('stat-pending').textContent = String(counts.pending);
}

// ---------------------------------------------------------------------------
// Activity log
// ---------------------------------------------------------------------------

function appendLogEntry(entry: LogEntry): void {
  const feed = dashEl('activity-log-feed');

  // Remove the "no activity" placeholder on first real entry
  const placeholder = document.getElementById('log-empty-msg');
  if (placeholder) placeholder.remove();

  // Prune oldest entries to keep DOM lean
  logEntryCount++;
  if (logEntryCount > MAX_LOG_ENTRIES) {
    const oldest = feed.lastElementChild;
    if (oldest) oldest.remove();
  }

  const ts = formatTimestamp(entry.timestamp);

  const row = document.createElement('div');
  row.className = 'log-entry';
  row.innerHTML =
    `<span class="log-ts">${escapeHtml(ts)}</span>` +
    `<span class="log-module">${escapeHtml(entry.module)}</span>` +
    `<span class="log-msg">${escapeHtml(entry.message)}</span>` +
    `<span class="log-sev ${entry.severity}">${entry.severity.toUpperCase()}</span>`;

  // Prepend so newest appears at the top of the reversed-flex column
  feed.insertBefore(row, feed.firstChild);
}

function formatTimestamp(iso: string): string {
  try {
    const d = new Date(iso);
    const hh = String(d.getHours()).padStart(2, '0');
    const mm = String(d.getMinutes()).padStart(2, '0');
    const ss = String(d.getSeconds()).padStart(2, '0');
    return `${hh}:${mm}:${ss}`;
  } catch {
    return iso;
  }
}

function escapeHtml(s: string): string {
  return s
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

// ---------------------------------------------------------------------------
// Open Kiosk button
// ---------------------------------------------------------------------------

function setKioskBtnEnabled(enabled: boolean): void {
  const btn = dashEl<HTMLButtonElement>('open-kiosk-btn');
  btn.disabled = !enabled;
  btn.textContent = enabled ? 'Open Kiosk Window' : 'Kiosk Window Open';
}

async function handleOpenKiosk(): Promise<void> {
  setKioskBtnEnabled(false);
  try {
    const result = await dashApi().openKiosk();
    if (!result.success) {
      setKioskBtnEnabled(true);
    }
  } catch (err) {
    console.error('Failed to open kiosk window:', err);
    setKioskBtnEnabled(true);
  }
}

// ---------------------------------------------------------------------------
// Dashboard init — called by login.ts after successful login
// ---------------------------------------------------------------------------

/** Fetches fresh dashboard data and re-renders the event banner + stats. */
async function refreshDashboard(): Promise<void> {
  try {
    const data = await dashApi().getData();
    renderEventDetails(data.activeEvent);
    renderHwStatus(data.hardwareStatus);
    renderSessionCounts(data.sessionCounts);
  } catch (err) {
    console.error('Failed to refresh dashboard data:', err);
  }
}

async function initDashboard(): Promise<void> {
  // Always start with the button enabled — kiosk window is not open on a fresh login.
  setKioskBtnEnabled(true);

  // Load initial data
  await refreshDashboard();

  // Subscribe to live updates
  dashApi().onLogEntry((entry) => {
    appendLogEntry(entry);
  });

  dashApi().onHwStatus((status) => {
    renderHwStatus(status);
  });

  dashApi().onKioskClosed(() => {
    setKioskBtnEnabled(true);
  });

  // Kiosk button
  dashEl('open-kiosk-btn').addEventListener('click', () => {
    void handleOpenKiosk();
  });

  // Guest list tab setup (defined in guest-list.ts, loaded after this script)
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const setupGuestListTab = (window as any).setupGuestListTab as (() => void) | undefined;
  if (typeof setupGuestListTab === 'function') {
    setupGuestListTab();
  }

  // Operators tab setup (defined in operators.ts, loaded after this script)
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const setupOperatorsTab = (window as any).setupOperatorsTab as (() => void) | undefined;
  if (typeof setupOperatorsTab === 'function') {
    setupOperatorsTab();
  }

  // Assets sub-tab setup (defined in assets.ts, loaded after this script)
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const setupAssetsSubTab = (window as any).setupAssetsSubTab as (() => void) | undefined;
  if (typeof setupAssetsSubTab === 'function') {
    setupAssetsSubTab();
  }

  // Movements sub-tab setup (defined in movements.ts, loaded after this script)
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const setupMovementsSubTab = (window as any).setupMovementsSubTab as (() => void) | undefined;
  if (typeof setupMovementsSubTab === 'function') {
    setupMovementsSubTab();
  }

  // Events sub-tab setup (defined in events.ts, loaded after this script)
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const setupEventsSubTab = (window as any).setupEventsSubTab as (() => void) | undefined;
  if (typeof setupEventsSubTab === 'function') {
    setupEventsSubTab();
  }

  // WhatsApp/ngrok sub-tab setup (defined in whatsapp-config.ts, loaded after this script)
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const setupWhatsappSubTab = (window as any).setupWhatsappSubTab as (() => void) | undefined;
  if (typeof setupWhatsappSubTab === 'function') {
    setupWhatsappSubTab();
  }

  // ESP32 sub-tab setup (defined in esp32-config.ts, loaded after this script)
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const setupEsp32SubTab = (window as any).setupEsp32SubTab as (() => void) | undefined;
  if (typeof setupEsp32SubTab === 'function') {
    setupEsp32SubTab();
  }
}

// Exposed so login.ts can call it after login succeeds.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
(window as any).initDashboard = initDashboard;
// Exposed so events.ts can trigger a banner refresh after activation.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
(window as any).refreshDashboard = refreshDashboard;
