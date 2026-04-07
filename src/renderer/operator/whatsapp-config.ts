/**
 * WhatsApp / ngrok credentials sub-tab renderer — FR-18 (Admin only).
 * Script-mode TypeScript (no import/export) — compiled to plain browser JS by tsc.
 * Exposes `setupWhatsappSubTab()` on window for dashboard.ts to call after login.
 */

// ---------------------------------------------------------------------------
// Local type declarations
// ---------------------------------------------------------------------------

interface WhatsAppConfigDisplay {
  accessTokenSet: boolean;
  phoneNumberId: string;
  webhookVerifyTokenSet: boolean;
  ngrokAuthTokenSet: boolean;
  ngrokStaticDomain: string;
  webhookUrl: string;
  tunnelStatus: 'ACTIVE' | 'OFFLINE';
}

interface WhatsAppConfigSaveData {
  accessToken: string;
  phoneNumberId: string;
  webhookVerifyToken: string;
  ngrokAuthToken: string;
  ngrokStaticDomain: string;
}

interface VbSession { token: string; role: string; }

interface WaHwStatusUpdate {
  adb: 'connected' | 'disconnected' | 'error';
  esp32: 'connected' | 'disconnected' | 'error';
  ngrok: 'connected' | 'disconnected' | 'error';
}

interface WaConfigBridge {
  get(token: string): Promise<WhatsAppConfigDisplay>;
  save(token: string, data: WhatsAppConfigSaveData): Promise<{ success: boolean; webhookUrl: string; error?: string }>;
  getStatus(token: string): Promise<{ status: 'ACTIVE' | 'OFFLINE'; webhookUrl: string }>;
}

interface WaDashboardBridge {
  onHwStatus(cb: (status: WaHwStatusUpdate) => void): void;
}

// ---------------------------------------------------------------------------
// Accessors
// ---------------------------------------------------------------------------

// eslint-disable-next-line @typescript-eslint/no-explicit-any
function waApi(): WaConfigBridge { return (window as any).videobooth.waConfig as WaConfigBridge; }
// eslint-disable-next-line @typescript-eslint/no-explicit-any
function waDashApi(): WaDashboardBridge { return (window as any).videobooth.dashboard as WaDashboardBridge; }
// eslint-disable-next-line @typescript-eslint/no-explicit-any
function waSession(): VbSession | null { return (window as any)._vbSession as VbSession | null; }

// ---------------------------------------------------------------------------
// DOM helpers
// ---------------------------------------------------------------------------

function waEl<T extends HTMLElement>(id: string): T {
  const e = document.getElementById(id);
  if (!e) throw new Error(`WaConfig: element #${id} not found`);
  return e as T;
}

// ---------------------------------------------------------------------------
// Panel activation
// ---------------------------------------------------------------------------

function activateWhatsappPanel(): void {
  document.getElementById('settings-panel-operators')?.style.setProperty('display', 'none');
  document.getElementById('settings-panel-assets')?.style.setProperty('display', 'none');
  document.getElementById('settings-panel-movements')?.style.setProperty('display', 'none');
  document.getElementById('settings-panel-events')?.style.setProperty('display', 'none');
  document.getElementById('settings-panel-whatsapp')?.style.setProperty('display', 'flex');

  document.getElementById('settings-subtab-operators')?.classList.remove('active');
  document.getElementById('settings-subtab-assets')?.classList.remove('active');
  document.getElementById('settings-subtab-movements')?.classList.remove('active');
  document.getElementById('settings-subtab-events')?.classList.remove('active');
  document.getElementById('settings-subtab-whatsapp')?.classList.add('active');

  void waLoad();
}

// ---------------------------------------------------------------------------
// State
// ---------------------------------------------------------------------------

let isSaving = false;

// ---------------------------------------------------------------------------
// Load config
// ---------------------------------------------------------------------------

async function waLoad(): Promise<void> {
  const sess = waSession();
  if (!sess) return;

  try {
    const cfg = await waApi().get(sess.token);
    applyConfig(cfg);
  } catch (err) {
    showError(`Failed to load config: ${(err as Error).message}`);
  }
}

function applyConfig(cfg: WhatsAppConfigDisplay): void {
  // Update set-badges
  setFieldBadge('wa-access-token-set-badge', cfg.accessTokenSet);
  setFieldBadge('wa-verify-token-set-badge', cfg.webhookVerifyTokenSet);
  setFieldBadge('wa-ngrok-token-set-badge', cfg.ngrokAuthTokenSet);

  // Populate non-sensitive fields
  (waEl('wa-phone-number-id') as HTMLInputElement).value = cfg.phoneNumberId;
  (waEl('wa-ngrok-domain') as HTMLInputElement).value = cfg.ngrokStaticDomain;

  // Clear sensitive fields (always blank — user must re-enter to change)
  (waEl('wa-access-token') as HTMLInputElement).value = '';
  (waEl('wa-verify-token') as HTMLInputElement).value = '';
  (waEl('wa-ngrok-auth-token') as HTMLInputElement).value = '';

  // Update webhook URL
  (waEl('wa-webhook-url') as HTMLInputElement).value = cfg.webhookUrl;

  // Update tunnel status badge
  setTunnelStatus(cfg.tunnelStatus);

  clearMessages();
}

function setFieldBadge(id: string, isSet: boolean): void {
  const el = document.getElementById(id);
  if (!el) return;
  if (isSet) {
    el.textContent = 'Configured';
    el.className = 'wa-set-badge wa-set-badge--configured';
  } else {
    el.textContent = 'Not set';
    el.className = 'wa-set-badge wa-set-badge--empty';
  }
}

function setTunnelStatus(status: 'ACTIVE' | 'OFFLINE'): void {
  const badge = document.getElementById('wa-tunnel-status-badge');
  if (!badge) return;
  if (status === 'ACTIVE') {
    badge.textContent = 'ACTIVE';
    badge.className = 'hw-badge connected';
  } else {
    badge.textContent = 'OFFLINE';
    badge.className = 'hw-badge disconnected';
  }
}

// ---------------------------------------------------------------------------
// Save
// ---------------------------------------------------------------------------

async function waHandleSave(): Promise<void> {
  if (isSaving) return;
  const sess = waSession();
  if (!sess) return;

  const accessToken    = (waEl('wa-access-token') as HTMLInputElement).value;
  const phoneNumberId  = (waEl('wa-phone-number-id') as HTMLInputElement).value.trim();
  const verifyToken    = (waEl('wa-verify-token') as HTMLInputElement).value;
  const ngrokAuthToken = (waEl('wa-ngrok-auth-token') as HTMLInputElement).value;
  const ngrokDomain    = (waEl('wa-ngrok-domain') as HTMLInputElement).value.trim();

  isSaving = true;
  const btn = waEl('wa-save-btn') as HTMLButtonElement;
  btn.disabled = true;
  btn.textContent = 'Saving…';
  clearMessages();

  try {
    const result = await waApi().save(sess.token, {
      accessToken,
      phoneNumberId,
      webhookVerifyToken: verifyToken,
      ngrokAuthToken,
      ngrokStaticDomain: ngrokDomain,
    });

    if (result.success) {
      // Update the webhook URL field with the new URL
      (waEl('wa-webhook-url') as HTMLInputElement).value = result.webhookUrl;

      if (result.error) {
        // Saved to DB but ngrok had an issue
        showError(result.error);
      } else {
        showSuccess('Credentials saved. ngrok tunnel restarted.');
      }

      // Reload to refresh set-badges
      void waLoad();
    } else {
      showError(result.error ?? 'Save failed.');
    }
  } catch (err) {
    showError(`Save failed: ${(err as Error).message}`);
  } finally {
    isSaving = false;
    btn.disabled = false;
    btn.textContent = 'Save & Reconnect';
  }
}

// ---------------------------------------------------------------------------
// Copy webhook URL
// ---------------------------------------------------------------------------

function handleCopyWebhookUrl(): void {
  const url = (waEl('wa-webhook-url') as HTMLInputElement).value;
  if (!url) return;
  navigator.clipboard.writeText(url).then(() => {
    const btn = waEl('wa-copy-btn') as HTMLButtonElement;
    const orig = btn.textContent;
    btn.textContent = 'Copied!';
    setTimeout(() => { btn.textContent = orig; }, 1500);
  }).catch(() => { /* silent */ });
}

// ---------------------------------------------------------------------------
// Messages
// ---------------------------------------------------------------------------

function showError(msg: string): void {
  const el = document.getElementById('wa-config-message');
  if (!el) return;
  el.textContent = msg;
  el.className = 'wa-message wa-message--error';
}

function showSuccess(msg: string): void {
  const el = document.getElementById('wa-config-message');
  if (!el) return;
  el.textContent = msg;
  el.className = 'wa-message wa-message--success';
}

function clearMessages(): void {
  const el = document.getElementById('wa-config-message');
  if (!el) return;
  el.textContent = '';
  el.className = 'wa-message';
}

// ---------------------------------------------------------------------------
// Setup
// ---------------------------------------------------------------------------

function setupWhatsappSubTab(): void {
  // Sub-tab button
  document.getElementById('settings-subtab-whatsapp')?.addEventListener('click', activateWhatsappPanel);

  // Save button
  document.getElementById('wa-save-btn')?.addEventListener('click', () => { void waHandleSave(); });

  // Copy webhook URL button
  document.getElementById('wa-copy-btn')?.addEventListener('click', handleCopyWebhookUrl);

  // Update tunnel status badge whenever HW_STATUS_UPDATE fires
  waDashApi().onHwStatus((status: WaHwStatusUpdate) => {
    // Only update if the whatsapp panel is currently visible
    const panel = document.getElementById('settings-panel-whatsapp');
    if (!panel || panel.style.display === 'none') return;
    const tunnelStatus = status.ngrok === 'connected' ? 'ACTIVE' : 'OFFLINE';
    setTunnelStatus(tunnelStatus);
  });
}

// Exposed for dashboard.ts
// eslint-disable-next-line @typescript-eslint/no-explicit-any
(window as any).setupWhatsappSubTab = setupWhatsappSubTab;
