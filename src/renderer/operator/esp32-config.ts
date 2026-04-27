/**
 * ESP32 serial port configuration sub-tab renderer (Admin only).
 * Script-mode TypeScript (no import/export) — compiled to plain browser JS by tsc.
 * Exposes `setupEsp32SubTab()` on window for dashboard.ts to call after login.
 */

// ---------------------------------------------------------------------------
// Local type declarations
// ---------------------------------------------------------------------------

interface Esp32ConfigDisplay {
  portPath: string;
  baudRate: number;
}

interface Esp32ConfigSaveData {
  portPath: string;
  baudRate: number;
}

interface SerialPortInfo {
  path: string;
  manufacturer?: string;
  serialNumber?: string;
}

interface VbSession { token: string; role: string; }

interface Esp32HwStatus {
  adb: 'connected' | 'disconnected' | 'error';
  esp32: 'connected' | 'disconnected' | 'error';
  ngrok: 'connected' | 'disconnected' | 'error';
}

interface Esp32ConfigBridge {
  get(token: string): Promise<Esp32ConfigDisplay>;
  save(token: string, data: Esp32ConfigSaveData): Promise<{ success: boolean; error?: string }>;
  scanPorts(token: string): Promise<{ ports: SerialPortInfo[]; error?: string }>;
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
let esp32IsScanning = false;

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
  (esp32El('esp32-port-path') as HTMLInputElement).value = cfg.portPath;
  (esp32El('esp32-baud-rate') as HTMLInputElement).value = String(cfg.baudRate);
  esp32ClearMessages();
  esp32ClearPortList();
}

// ---------------------------------------------------------------------------
// Scan ports
// ---------------------------------------------------------------------------

async function esp32HandleScan(): Promise<void> {
  if (esp32IsScanning) return;
  const sess = esp32Session();
  if (!sess) return;

  esp32IsScanning = true;
  const btn = esp32El('esp32-scan-btn') as HTMLButtonElement;
  btn.disabled = true;
  btn.textContent = 'Scanning…';
  esp32ClearPortList();
  esp32ClearMessages();

  try {
    const result = await esp32Api().scanPorts(sess.token);

    if (result.error) {
      esp32ShowError(`Scan failed: ${result.error}`);
      return;
    }

    if (result.ports.length === 0) {
      esp32ShowPortList('<p class="esp32-no-ports">No USB serial ports detected.</p>');
      return;
    }

    const rows = result.ports
      .map((p) => {
        const detail = [p.manufacturer, p.serialNumber].filter(Boolean).join(' · ');
        return `<div class="esp32-port-row">
          <div class="esp32-port-info">
            <span class="esp32-port-path-label">${p.path}</span>
            ${detail ? `<span class="esp32-port-detail">${detail}</span>` : ''}
          </div>
          <button class="esp32-use-btn wa-copy-btn" type="button" data-path="${p.path}">Use</button>
        </div>`;
      })
      .join('');

    esp32ShowPortList(rows);

    document.querySelectorAll<HTMLButtonElement>('.esp32-use-btn').forEach((useBtn) => {
      useBtn.addEventListener('click', () => {
        const p = useBtn.getAttribute('data-path');
        if (p) (esp32El('esp32-port-path') as HTMLInputElement).value = p;
      });
    });
  } catch (err) {
    esp32ShowError(`Scan failed: ${(err as Error).message}`);
  } finally {
    esp32IsScanning = false;
    btn.disabled = false;
    btn.textContent = 'Scan Ports';
  }
}

function esp32ShowPortList(html: string): void {
  const el = document.getElementById('esp32-port-list');
  if (el) { el.innerHTML = html; el.style.display = 'block'; }
}

function esp32ClearPortList(): void {
  const el = document.getElementById('esp32-port-list');
  if (el) { el.innerHTML = ''; el.style.display = 'none'; }
}

// ---------------------------------------------------------------------------
// Save
// ---------------------------------------------------------------------------

async function esp32HandleSave(): Promise<void> {
  if (esp32IsSaving) return;
  const sess = esp32Session();
  if (!sess) return;

  const portPath = (esp32El('esp32-port-path') as HTMLInputElement).value.trim();
  const baudRate = parseInt((esp32El('esp32-baud-rate') as HTMLInputElement).value.trim(), 10) || 115200;

  esp32IsSaving = true;
  const btn = esp32El('esp32-save-btn') as HTMLButtonElement;
  btn.disabled = true;
  btn.textContent = 'Saving…';
  esp32ClearMessages();

  try {
    const result = await esp32Api().save(sess.token, { portPath, baudRate });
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
  document.getElementById('esp32-scan-btn')?.addEventListener('click', () => { void esp32HandleScan(); });

  esp32DashApi().onHwStatus((status: Esp32HwStatus) => {
    const panel = document.getElementById('settings-panel-esp32');
    if (!panel || panel.style.display === 'none') return;
    esp32SetStatusBadge(status.esp32);
  });
}

// Exposed for dashboard.ts
// eslint-disable-next-line @typescript-eslint/no-explicit-any
(window as any).setupEsp32SubTab = setupEsp32SubTab;
