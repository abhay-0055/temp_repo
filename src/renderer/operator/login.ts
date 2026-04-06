/**
 * Operator window renderer script.
 * Script-mode TypeScript (no import/export) — compiled to plain browser JS by tsc.
 * Communicates with the main process via window.videobooth (contextBridge).
 */

// ---------------------------------------------------------------------------
// Window bridge type declarations
// ---------------------------------------------------------------------------

declare interface Window {
  videobooth: {
    auth: {
      login(username: string, password: string): Promise<LoginResult>;
      logout(token: string): Promise<{ success: boolean }>;
      getSession(token: string): Promise<SessionInfo | null>;
    };
  };
}

type UserRole = 'operator' | 'admin';

type LoginResult =
  | { success: true; token: string; name: string; username: string; role: UserRole }
  | { success: false; error: string };

interface SessionInfo {
  userId: number;
  name: string;
  username: string;
  role: UserRole;
}

// ---------------------------------------------------------------------------
// Session state
// ---------------------------------------------------------------------------

let sessionToken: string | null = null;

// ---------------------------------------------------------------------------
// DOM helpers
// ---------------------------------------------------------------------------

function el<T extends HTMLElement>(id: string): T {
  const e = document.getElementById(id);
  if (!e) throw new Error(`Element #${id} not found`);
  return e as T;
}

function showView(view: 'login' | 'dashboard'): void {
  el('login-view').style.display = view === 'login' ? 'flex' : 'none';
  el('dashboard-view').style.display = view === 'dashboard' ? 'block' : 'none';
}

function setError(msg: string): void {
  const err = el('login-error');
  err.textContent = msg;
  err.style.display = msg ? 'block' : 'none';
}

function setLoading(loading: boolean): void {
  const btn = el<HTMLButtonElement>('login-btn');
  btn.disabled = loading;
  btn.textContent = loading ? 'Logging in…' : 'Login to Dashboard';
}

// ---------------------------------------------------------------------------
// Auth handlers
// ---------------------------------------------------------------------------

async function handleLogin(e: Event): Promise<void> {
  e.preventDefault();
  setError('');
  setLoading(true);

  const username = (el<HTMLInputElement>('username')).value.trim();
  const password = (el<HTMLInputElement>('password')).value;

  if (!username || !password) {
    setError('Username and password are required.');
    setLoading(false);
    return;
  }

  try {
    const result = await window.videobooth.auth.login(username, password);
    if (result.success) {
      sessionToken = result.token;
      // Store session on window for cross-script access (dashboard.ts, guest-list.ts)
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      (window as any)._vbSession = { token: result.token, role: result.role };
      el('dash-name').textContent = result.name;
      el('dash-role').textContent = result.role.charAt(0).toUpperCase() + result.role.slice(1);
      showView('dashboard');
      // Initialise dashboard data + live listeners (defined in dashboard.ts).
      // Accessed via any to avoid a cross-file interface conflict in script mode.
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const initDashboard = (window as any).initDashboard as (() => Promise<void>) | undefined;
      if (typeof initDashboard === 'function') {
        void initDashboard();
      }
    } else {
      setError(result.error);
    }
  } catch (err) {
    console.error('Login IPC error:', err);
    setError('An unexpected error occurred. Please try again.');
  } finally {
    setLoading(false);
  }
}

function resetToDefaultTab(): void {
  // Always land on Dashboard regardless of which tab was active before logout.
  const tabDash     = document.getElementById('tab-dashboard');
  const tabGl       = document.getElementById('tab-guest-list');
  const tabSettings = document.getElementById('tab-settings');
  if (tabDash)     tabDash.style.display     = '';
  if (tabGl)       tabGl.style.display       = 'none';
  if (tabSettings) tabSettings.style.display = 'none';

  document.getElementById('nav-tab-dashboard')?.classList.add('active');
  document.getElementById('nav-tab-dashboard')?.setAttribute('aria-selected', 'true');
  document.getElementById('nav-tab-guest-list')?.classList.remove('active');
  document.getElementById('nav-tab-guest-list')?.setAttribute('aria-selected', 'false');
  document.getElementById('nav-tab-settings')?.classList.remove('active');
  document.getElementById('nav-tab-settings')?.setAttribute('aria-selected', 'false');
}

async function handleLogout(): Promise<void> {
  // Close the kiosk window before ending the session so it is never left open
  // without an active operator. Fire-and-forget — logout proceeds regardless.
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  void (window as any).videobooth?.dashboard?.closeKiosk?.();
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  (window as any)._vbSession = null;

  if (sessionToken) {
    await window.videobooth.auth.logout(sessionToken);
    sessionToken = null;
  }
  resetToDefaultTab();
  (el<HTMLInputElement>('username')).value = '';
  (el<HTMLInputElement>('password')).value = '';
  setError('');
  showView('login');
}

// ---------------------------------------------------------------------------
// Init
// ---------------------------------------------------------------------------

document.addEventListener('DOMContentLoaded', () => {
  el('login-form').addEventListener('submit', (e) => { void handleLogin(e); });
  el('logout-btn').addEventListener('click', () => { void handleLogout(); });
  showView('login');
});
