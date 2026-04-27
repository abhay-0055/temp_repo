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

interface WhatsAppConfigSaveData {
  accessToken: string;
  phoneNumberId: string;
  webhookVerifyToken: string;
  ngrokAuthToken: string;
  ngrokStaticDomain: string;
}

interface WhatsAppConfigReveal {
  accessToken: string;
  webhookVerifyToken: string;
  ngrokAuthToken: string;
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
  reveal(token: string): Promise<WhatsAppConfigReveal>;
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
  document.getElementById('settings-panel-esp32')?.style.setProperty('display', 'none');

  document.getElementById('settings-subtab-operators')?.classList.remove('active');
  document.getElementById('settings-subtab-assets')?.classList.remove('active');
  document.getElementById('settings-subtab-movements')?.classList.remove('active');
  document.getElementById('settings-subtab-events')?.classList.remove('active');
  document.getElementById('settings-subtab-whatsapp')?.classList.add('active');
  document.getElementById('settings-subtab-esp32')?.classList.remove('active');

  void waLoad();
}

// ---------------------------------------------------------------------------
// State
// ---------------------------------------------------------------------------

const BULLET = '•';
const makeMask = (len: number) => BULLET.repeat(len || 8);
const isMasked = (v: string) => v.length > 0 && [...v].every((c) => c === BULLET);

let isSaving = false;

// Plaintext values fetched on first reveal; cleared on each applyConfig (re-load)
let revealedValues: WhatsAppConfigReveal | null = null;

type RevealKey = 'access' | 'verify' | 'ngrok';
const revealState: Record<RevealKey, boolean> = { access: false, verify: false, ngrok: false };

// ---------------------------------------------------------------------------
// Eye icons (Feather-style SVG)
// ---------------------------------------------------------------------------

const EYE_ICON = `<svg xmlns="http://www.w3.org/2000/svg" width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z"/><circle cx="12" cy="12" r="3"/></svg>`;
const EYE_OFF_ICON = `<svg xmlns="http://www.w3.org/2000/svg" width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><path d="M17.94 17.94A10.07 10.07 0 0 1 12 20c-7 0-11-8-11-8a18.45 18.45 0 0 1 5.06-5.94M9.9 4.24A9.12 9.12 0 0 1 12 4c7 0 11 8 11 8a18.5 18.5 0 0 1-2.16 3.19m-6.72-1.07a3 3 0 1 1-4.24-4.24"/><line x1="1" y1="1" x2="23" y2="23"/></svg>`;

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
  // Clear cached reveal values whenever config is (re)loaded
  revealedValues = null;
  revealState.access = false;
  revealState.verify = false;
  revealState.ngrok = false;

  // Update set-badges
  setFieldBadge('wa-access-token-set-badge', cfg.accessTokenSet);
  setFieldBadge('wa-verify-token-set-badge', cfg.webhookVerifyTokenSet);
  setFieldBadge('wa-ngrok-token-set-badge', cfg.ngrokAuthTokenSet);

  // Populate non-sensitive fields
  (waEl('wa-phone-number-id') as HTMLInputElement).value = cfg.phoneNumberId;
  (waEl('wa-ngrok-domain') as HTMLInputElement).value = cfg.ngrokStaticDomain;

  // Show masked placeholder for configured fields; blank if not yet set
  resetFieldToMasked('wa-access-token',    'wa-eye-access-token', cfg.accessTokenSet,        cfg.accessTokenLength);
  resetFieldToMasked('wa-verify-token',    'wa-eye-verify-token', cfg.webhookVerifyTokenSet,  cfg.webhookVerifyTokenLength);
  resetFieldToMasked('wa-ngrok-auth-token', 'wa-eye-ngrok-token', cfg.ngrokAuthTokenSet,      cfg.ngrokAuthTokenLength);

  // Update webhook URL
  (waEl('wa-webhook-url') as HTMLInputElement).value = cfg.webhookUrl;

  // Update tunnel status badge
  setTunnelStatus(cfg.tunnelStatus);

  clearMessages();
}

function resetFieldToMasked(inputId: string, eyeId: string, isSet: boolean, length: number): void {
  const input = document.getElementById(inputId) as HTMLInputElement | null;
  const eye = document.getElementById(eyeId) as HTMLButtonElement | null;
  if (input) {
    input.type = 'password';
    input.value = isSet ? makeMask(length) : '';
  }
  if (eye) {
    eye.innerHTML = EYE_ICON;
    eye.classList.remove('revealed');
    eye.style.display = isSet ? '' : 'none';
  }
}

async function toggleReveal(key: RevealKey): Promise<void> {
  const sess = waSession();
  if (!sess) return;

  const fieldMap: Record<RevealKey, { inputId: string; eyeId: string; getValue: () => string }> = {
    access: { inputId: 'wa-access-token',    eyeId: 'wa-eye-access-token', getValue: () => revealedValues?.accessToken ?? '' },
    verify: { inputId: 'wa-verify-token',    eyeId: 'wa-eye-verify-token', getValue: () => revealedValues?.webhookVerifyToken ?? '' },
    ngrok:  { inputId: 'wa-ngrok-auth-token', eyeId: 'wa-eye-ngrok-token',  getValue: () => revealedValues?.ngrokAuthToken ?? '' },
  };

  const { inputId, eyeId, getValue } = fieldMap[key];
  const input = document.getElementById(inputId) as HTMLInputElement | null;
  const eye = document.getElementById(eyeId) as HTMLButtonElement | null;

  if (revealState[key]) {
    // Currently revealed — hide it, using the exact plaintext length for the mask
    revealState[key] = false;
    const currentPlain = getValue();
    if (input) { input.type = 'password'; input.value = makeMask(currentPlain.length); }
    if (eye)   { eye.innerHTML = EYE_ICON; eye.classList.remove('revealed'); eye.title = 'Reveal value'; }
    return;
  }

  // Not yet revealed — fetch if needed then show
  if (!revealedValues) {
    const eyeAll = ['wa-eye-access-token', 'wa-eye-verify-token', 'wa-eye-ngrok-token'];
    eyeAll.forEach((id) => { const b = document.getElementById(id); if (b) b.setAttribute('disabled', ''); });
    try {
      revealedValues = await waApi().reveal(sess.token);
    } catch (err) {
      showError(`Reveal failed: ${(err as Error).message}`);
      eyeAll.forEach((id) => { const b = document.getElementById(id); if (b) b.removeAttribute('disabled'); });
      return;
    }
    eyeAll.forEach((id) => { const b = document.getElementById(id); if (b) b.removeAttribute('disabled'); });
  }

  revealState[key] = true;
  const plaintext = getValue();
  if (input) { input.type = 'text'; input.value = plaintext || '(not set)'; }
  if (eye)   { eye.innerHTML = EYE_OFF_ICON; eye.classList.add('revealed'); eye.title = 'Hide value'; }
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

  const rawAccessToken    = (waEl('wa-access-token') as HTMLInputElement).value;
  const rawVerifyToken    = (waEl('wa-verify-token') as HTMLInputElement).value;
  const rawNgrokAuthToken = (waEl('wa-ngrok-auth-token') as HTMLInputElement).value;

  // If the field still contains only bullet characters, treat as "keep existing" (send empty)
  const accessToken    = isMasked(rawAccessToken)    ? '' : rawAccessToken;
  const verifyToken    = isMasked(rawVerifyToken)    ? '' : rawVerifyToken;
  const ngrokAuthToken = isMasked(rawNgrokAuthToken) ? '' : rawNgrokAuthToken;

  const phoneNumberId  = (waEl('wa-phone-number-id') as HTMLInputElement).value.trim();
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

  // Eye reveal buttons
  document.getElementById('wa-eye-access-token')?.addEventListener('click', () => { void toggleReveal('access'); });
  document.getElementById('wa-eye-verify-token')?.addEventListener('click', () => { void toggleReveal('verify'); });
  document.getElementById('wa-eye-ngrok-token')?.addEventListener('click', () => { void toggleReveal('ngrok'); });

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
