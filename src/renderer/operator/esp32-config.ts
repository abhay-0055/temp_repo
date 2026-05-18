/**
 * ESP32 WiFi/HTTP configuration sub-tab renderer (Admin only).
 * Script-mode TypeScript (no import/export) — compiled to plain browser JS by tsc.
 * Exposes `setupEsp32SubTab()` on window for dashboard.ts to call after login.
 */

// ---------------------------------------------------------------------------
// Local type declarations
// ---------------------------------------------------------------------------

interface Esp32ConfigDisplay {
  host: string;
  port: number;
}

interface Esp32ConfigSaveData {
  host: string;
  port: number;
}

interface VbSession { token: string; role: string; }

interface Esp32HwStatus {
  adb: 'connected' | 'disconnected' | 'error';
  esp32: 'connected' | 'disconnected' | 'error';
  tunnel: 'connected' | 'disconnected' | 'error';
}

interface Esp32ConfigBridge {
  get(token: string): Promise<Esp32ConfigDisplay>;
  save(token: string, data: Esp32ConfigSaveData): Promise<{ success: boolean; error?: string }>;
  testConnection(token: string): Promise<{ reachable: boolean; error?: string }>;
}

interface Esp32DashBridge {
  onHwStatus(cb: (status: Esp32HwStatus) => void): void;
}

// ---------------------------------------------------------------------------
// Accessors
// ---------------------------------------------------------------------------

// eslint-disable-next-line @typescript-eslint/no-explicit-any
function esp32Api(): Esp32ConfigBridge { return (window as any).videobooth.esp32Config as Esp32ConfigBridge; }
// eslint-disable-next-line @typescript-eslint/no-explicit-any
function esp32DashApi(): Esp32DashBridge { return (window as any).videobooth.dashboard as Esp32DashBridge; }
// eslint-disable-next-line @typescript-eslint/no-explicit-any
function esp32Session(): VbSession | null { return (window as any)._vbSession as VbSession | null; }

// ---------------------------------------------------------------------------
// DOM helpers
// ---------------------------------------------------------------------------

function esp32El<T extends HTMLElement>(id: string): T {
  const e = document.getElementById(id);
  if (!e) throw new Error(`Esp32Config: element #${id} not found`);
  return e as T;
}

// ---------------------------------------------------------------------------
// Panel activation
// ---------------------------------------------------------------------------

function activateEsp32Panel(): void {
  document.getElementById('settings-panel-operators')?.style.setProperty('display', 'none');
  document.getElementById('settings-panel-assets')?.style.setProperty('display', 'none');
  document.getElementById('settings-panel-movements')?.style.setProperty('display', 'none');
  document.getElementById('settings-panel-events')?.style.setProperty('display', 'none');
  document.getElementById('settings-panel-whatsapp')?.style.setProperty('display', 'none');
  document.getElementById('settings-panel-esp32')?.style.setProperty('display', 'flex');

  document.getElementById('settings-subtab-operators')?.classList.remove('active');
  document.getElementById('settings-subtab-assets')?.classList.remove('active');
  document.getElementById('settings-subtab-movements')?.classList.remove('active');
  document.getElementById('settings-subtab-events')?.classList.remove('active');
  document.getElementById('settings-subtab-whatsapp')?.classList.remove('active');
  document.getElementById('settings-subtab-esp32')?.classList.add('active');

  void esp32Load();
}

// ---------------------------------------------------------------------------
// State
// ---------------------------------------------------------------------------

let esp32IsSaving = false;
let esp32IsTesting = false;

// ---------------------------------------------------------------------------
// Load config
// ---------------------------------------------------------------------------

async function esp32Load(): Promise<void> {
  const sess = esp32Session();
  if (!sess) return;
  try {
    const cfg = await esp32Api().get(sess.token);
    esp32ApplyConfig(cfg);
  } catch (err) {
    esp32ShowError(`Failed to load config: ${(err as Error).message}`);
  }
}

function esp32ApplyConfig(cfg: Esp32ConfigDisplay): void {
  (esp32El('esp32-host') as HTMLInputElement).value = cfg.host;
  (esp32El('esp32-port') as HTMLInputElement).value = String(cfg.port);
  esp32ClearMessages();
}

// ---------------------------------------------------------------------------
// Test connection
// ---------------------------------------------------------------------------

async function esp32HandleTest(): Promise<void> {
  if (esp32IsTesting) return;
  const sess = esp32Session();
  if (!sess) return;

  esp32IsTesting = true;
  const btn = esp32El('esp32-test-btn') as HTMLButtonElement;
  btn.disabled = true;
  btn.textContent = 'Testing…';
  esp32ClearMessages();

  try {
    const result = await esp32Api().testConnection(sess.token);
    if (result.reachable) {
      esp32ShowSuccess('ESP32 is reachable — connection OK.');
    } else {
      esp32ShowError('ESP32 did not respond. Check host/port and firmware.');
    }
  } catch (err) {
    esp32ShowError(`Test failed: ${(err as Error).message}`);
  } finally {
    esp32IsTesting = false;
    btn.disabled = false;
    btn.textContent = 'Test Connection';
  }
}

// ---------------------------------------------------------------------------
// Save
// ---------------------------------------------------------------------------

async function esp32HandleSave(): Promise<void> {
  if (esp32IsSaving) return;
  const sess = esp32Session();
  if (!sess) return;

  const host = (esp32El('esp32-host') as HTMLInputElement).value.trim();
  const port = parseInt((esp32El('esp32-port') as HTMLInputElement).value.trim(), 10) || 80;

  if (!host) {
    esp32ShowError('Host is required.');
    return;
  }

  esp32IsSaving = true;
  const btn = esp32El('esp32-save-btn') as HTMLButtonElement;
  btn.disabled = true;
  btn.textContent = 'Saving…';
  esp32ClearMessages();

  try {
    const result = await esp32Api().save(sess.token, { host, port });
    if (result.success) {
      esp32ShowSuccess('ESP32 configuration saved.');
    } else {
      esp32ShowError(result.error ?? 'Save failed.');
    }
  } catch (err) {
    esp32ShowError(`Save failed: ${(err as Error).message}`);
  } finally {
    esp32IsSaving = false;
    btn.disabled = false;
    btn.textContent = 'Save';
  }
}

// ---------------------------------------------------------------------------
// Hardware status badge
// ---------------------------------------------------------------------------

function esp32SetStatusBadge(status: 'connected' | 'disconnected' | 'error'): void {
  const badge = document.getElementById('esp32-status-badge');
  if (!badge) return;
  if (status === 'connected') {
    badge.textContent = 'CONNECTED';
    badge.className = 'hw-badge connected';
  } else {
    badge.textContent = 'DISCONNECTED';
    badge.className = 'hw-badge disconnected';
  }
}

// ---------------------------------------------------------------------------
// Messages
// ---------------------------------------------------------------------------

function esp32ShowError(msg: string): void {
  const el = document.getElementById('esp32-message');
  if (!el) return;
  el.textContent = msg;
  el.className = 'wa-message wa-message--error';
}

function esp32ShowSuccess(msg: string): void {
  const el = document.getElementById('esp32-message');
  if (!el) return;
  el.textContent = msg;
  el.className = 'wa-message wa-message--success';
}

function esp32ClearMessages(): void {
  const el = document.getElementById('esp32-message');
  if (!el) return;
  el.textContent = '';
  el.className = 'wa-message';
}

// ---------------------------------------------------------------------------
// Setup
// ---------------------------------------------------------------------------

function setupEsp32SubTab(): void {
  document.getElementById('settings-subtab-esp32')?.addEventListener('click', activateEsp32Panel);
  document.getElementById('esp32-save-btn')?.addEventListener('click', () => { void esp32HandleSave(); });
  document.getElementById('esp32-test-btn')?.addEventListener('click', () => { void esp32HandleTest(); });

  esp32DashApi().onHwStatus((status: Esp32HwStatus) => {
    const panel = document.getElementById('settings-panel-esp32');
    if (!panel || panel.style.display === 'none') return;
    esp32SetStatusBadge(status.esp32);
  });
}

// Exposed for dashboard.ts
// eslint-disable-next-line @typescript-eslint/no-explicit-any
(window as any).setupEsp32SubTab = setupEsp32SubTab;
