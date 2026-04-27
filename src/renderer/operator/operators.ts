/**
 * Operators tab renderer script — FR-14 (Admin only).
 * Script-mode TypeScript (no import/export) — compiled to plain browser JS by tsc.
 * Exposes `setupOperatorsTab()` on window for dashboard.ts to call after login.
 */

// ---------------------------------------------------------------------------
// Local type declarations (mirrors shared/types.ts — no imports in script mode)
// ---------------------------------------------------------------------------

interface OperatorUser {
  id: number;
  name: string;
  username: string;
  role: string;
  isActive: boolean;
  createdAt: string;
  updatedAt: string;
}

interface VbSession { token: string; role: string; }

interface OperatorsBridge {
  list(token: string): Promise<OperatorUser[]>;
  create(token: string, name: string, username: string, password: string): Promise<{ success: boolean; error?: string }>;
  update(token: string, id: number, fields: { name?: string; username?: string; password?: string }): Promise<{ success: boolean; error?: string }>;
  delete(token: string, id: number): Promise<{ success: boolean; error?: string }>;
}

// ---------------------------------------------------------------------------
// Accessors
// ---------------------------------------------------------------------------

// eslint-disable-next-line @typescript-eslint/no-explicit-any
function opApi(): OperatorsBridge { return (window as any).videobooth.operators as OperatorsBridge; }
// eslint-disable-next-line @typescript-eslint/no-explicit-any
function opSession(): VbSession | null { return (window as any)._vbSession as VbSession | null; }

// ---------------------------------------------------------------------------
// State
// ---------------------------------------------------------------------------

let editingId: number | null = null;

// ---------------------------------------------------------------------------
// DOM helpers
// ---------------------------------------------------------------------------

function opEl<T extends HTMLElement>(id: string): T {
  const e = document.getElementById(id);
  if (!e) throw new Error(`Operators: element #${id} not found`);
  return e as T;
}

function opEscHtml(s: string): string {
  return String(s)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

// ---------------------------------------------------------------------------
// Tab / panel switching
// ---------------------------------------------------------------------------

/** Show the Operators sub-panel within the Settings tab. */
function activateOperatorsPanel(): void {
  document.getElementById('settings-panel-operators')?.style.setProperty('display', 'flex');
  document.getElementById('settings-panel-assets')?.style.setProperty('display', 'none');
  document.getElementById('settings-panel-movements')?.style.setProperty('display', 'none');
  document.getElementById('settings-panel-events')?.style.setProperty('display', 'none');
  document.getElementById('settings-panel-whatsapp')?.style.setProperty('display', 'none');
  document.getElementById('settings-panel-esp32')?.style.setProperty('display', 'none');
  document.getElementById('settings-subtab-operators')?.classList.add('active');
  document.getElementById('settings-subtab-assets')?.classList.remove('active');
  document.getElementById('settings-subtab-movements')?.classList.remove('active');
  document.getElementById('settings-subtab-events')?.classList.remove('active');
  document.getElementById('settings-subtab-whatsapp')?.classList.remove('active');
  document.getElementById('settings-subtab-esp32')?.classList.remove('active');
  void loadOperators();
}

function switchToSettings(): void {
  const dashTab    = document.getElementById('tab-dashboard');
  const glTab      = document.getElementById('tab-guest-list');
  const settingsTab = document.getElementById('tab-settings');
  if (dashTab)     dashTab.style.display     = 'none';
  if (glTab)       glTab.style.display       = 'none';
  if (settingsTab) settingsTab.style.display = 'flex';

  document.getElementById('nav-tab-dashboard')?.classList.remove('active');
  document.getElementById('nav-tab-dashboard')?.setAttribute('aria-selected', 'false');
  document.getElementById('nav-tab-guest-list')?.classList.remove('active');
  document.getElementById('nav-tab-guest-list')?.setAttribute('aria-selected', 'false');
  document.getElementById('nav-tab-settings')?.classList.add('active');
  document.getElementById('nav-tab-settings')?.setAttribute('aria-selected', 'true');

  activateOperatorsPanel();
}

// Called when other tabs are activated — hides the settings tab and its nav active state.
function onLeavingSettings(): void {
  const settingsTab = document.getElementById('tab-settings');
  if (settingsTab) settingsTab.style.display = 'none';
  document.getElementById('nav-tab-settings')?.classList.remove('active');
  document.getElementById('nav-tab-settings')?.setAttribute('aria-selected', 'false');
}

// ---------------------------------------------------------------------------
// Data loading
// ---------------------------------------------------------------------------

async function loadOperators(): Promise<void> {
  const session = opSession();
  if (!session) return;

  const tbody = document.getElementById('op-tbody');
  if (tbody) tbody.innerHTML = '<tr><td colspan="4" class="gl-cell-empty">Loading…</td></tr>';

  try {
    const operators = await opApi().list(session.token);
    opRenderTable(operators);
  } catch (err) {
    console.error('Failed to load operators:', err);
    if (tbody) {
      tbody.innerHTML = '<tr><td colspan="4" class="gl-cell-empty gl-cell-error">Failed to load operators</td></tr>';
    }
  }
}

// ---------------------------------------------------------------------------
// Table rendering
// ---------------------------------------------------------------------------

function opRenderTable(operators: OperatorUser[]): void {
  const tbody = document.getElementById('op-tbody');
  if (!tbody) return;

  if (operators.length === 0) {
    tbody.innerHTML = '<tr><td colspan="4" class="gl-cell-empty">No operators yet — click "+ Add Operator" to create one</td></tr>';
    return;
  }

  tbody.innerHTML = operators
    .map((op) => {
      const statusBadge = op.isActive
        ? '<span class="op-status-badge op-badge-active">ACTIVE</span>'
        : '<span class="op-status-badge op-badge-inactive">INACTIVE</span>';

      const actions =
        `<button class="gl-action-btn op-edit-btn" data-id="${op.id}" title="Edit operator">Edit</button>` +
        `<button class="gl-action-btn gl-delete-btn op-delete-btn" data-id="${op.id}" title="Permanently delete operator">Delete</button>`;

      return (
        `<tr data-id="${op.id}">` +
        `<td class="gl-td">${opEscHtml(op.name)}</td>` +
        `<td class="gl-td gl-td-mono">${opEscHtml(op.username)}</td>` +
        `<td class="gl-td">${statusBadge}</td>` +
        `<td class="gl-td gl-td-actions">${actions}</td>` +
        `</tr>`
      );
    })
    .join('');

  tbody.querySelectorAll<HTMLButtonElement>('.op-edit-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      const id = parseInt(btn.dataset.id ?? '0', 10);
      const row = tbody.querySelector<HTMLTableRowElement>(`tr[data-id="${id}"]`);
      if (!row || !id) return;
      const name = row.cells[0]?.textContent ?? '';
      const username = row.cells[1]?.textContent ?? '';
      showForm('edit', { id, name, username });
    });
  });

  tbody.querySelectorAll<HTMLButtonElement>('.op-delete-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      const id = parseInt(btn.dataset.id ?? '0', 10);
      if (id) void opHandleDelete(id);
    });
  });
}

// ---------------------------------------------------------------------------
// Add / Edit form
// ---------------------------------------------------------------------------

function showForm(mode: 'add' | 'edit', op?: { id: number; name: string; username: string }): void {
  editingId = mode === 'edit' && op ? op.id : null;

  opEl('op-form-title').textContent = mode === 'add' ? 'Add Operator' : 'Edit Operator';
  opEl<HTMLInputElement>('op-field-name').value = op?.name ?? '';
  opEl<HTMLInputElement>('op-field-username').value = op?.username ?? '';
  opEl<HTMLInputElement>('op-field-password').value = '';
  opEl<HTMLInputElement>('op-field-confirm').value = '';

  const passwordLabel = document.getElementById('op-password-label');
  if (passwordLabel) {
    passwordLabel.textContent = mode === 'edit' ? 'New Password (leave blank to keep)' : 'Password';
  }

  setFormError('');
  opEl('op-form-panel').style.display = 'flex';
  opEl<HTMLInputElement>('op-field-name').focus();
}

function hideForm(): void {
  editingId = null;
  opEl('op-form-panel').style.display = 'none';
  opEl<HTMLInputElement>('op-field-name').value = '';
  opEl<HTMLInputElement>('op-field-username').value = '';
  opEl<HTMLInputElement>('op-field-password').value = '';
  opEl<HTMLInputElement>('op-field-confirm').value = '';
  setFormError('');
}

function setFormError(msg: string): void {
  const el = opEl('op-form-error');
  el.textContent = msg;
  el.style.display = msg ? 'block' : 'none';
}

function setFormSaving(saving: boolean): void {
  const btn = opEl<HTMLButtonElement>('op-save-btn');
  btn.disabled = saving;
  btn.textContent = saving ? 'Saving…' : 'Save';
}

// ---------------------------------------------------------------------------
// Actions
// ---------------------------------------------------------------------------

async function handleSave(): Promise<void> {
  const session = opSession();
  if (!session) return;

  const name = opEl<HTMLInputElement>('op-field-name').value.trim();
  const username = opEl<HTMLInputElement>('op-field-username').value.trim();
  const password = opEl<HTMLInputElement>('op-field-password').value;
  const confirm = opEl<HTMLInputElement>('op-field-confirm').value;

  if (!name) { setFormError('Full name is required.'); return; }
  if (!username) { setFormError('Username is required.'); return; }

  if (editingId === null) {
    // Creating — password is required
    if (!password) { setFormError('Password is required.'); return; }
  }

  if (password && password !== confirm) {
    setFormError('Passwords do not match.');
    return;
  }

  setFormSaving(true);

  try {
    let result: { success: boolean; error?: string };

    if (editingId === null) {
      result = await opApi().create(session.token, name, username, password);
    } else {
      const fields: { name?: string; username?: string; password?: string } = { name, username };
      if (password) fields.password = password;
      result = await opApi().update(session.token, editingId, fields);
    }

    if (result.success) {
      hideForm();
      void loadOperators();
    } else {
      setFormError(result.error ?? 'Save failed. Please try again.');
    }
  } catch (err) {
    setFormError(`Error: ${(err as Error).message}`);
  } finally {
    setFormSaving(false);
  }
}

async function opHandleDelete(id: number): Promise<void> {
  if (!confirm('Permanently delete this operator? This cannot be undone.')) return;

  const session = opSession();
  if (!session) return;

  try {
    const result = await opApi().delete(session.token, id);
    if (result.success) {
      // If the deleted operator was being edited, close the form
      if (editingId === id) hideForm();
      void loadOperators();
    } else {
      alert(`Delete failed: ${result.error ?? 'Unknown error'}`);
    }
  } catch (err) {
    alert(`Delete error: ${(err as Error).message}`);
  }
}

// ---------------------------------------------------------------------------
// Initialization
// ---------------------------------------------------------------------------

function setupOperatorsTab(): void {
  const session = opSession();
  const isAdmin = session?.role === 'admin';

  const settingsNavTab = document.getElementById('nav-tab-settings');

  // Hide Settings tab entirely for non-admins
  if (settingsNavTab) {
    settingsNavTab.style.display = isAdmin ? '' : 'none';
  }

  if (!isAdmin) return;

  // Settings nav tab → switch to settings view (operators sub-panel by default)
  settingsNavTab?.addEventListener('click', switchToSettings);

  // Dashboard and Guest List nav tabs → hide settings when activated
  document.getElementById('nav-tab-dashboard')?.addEventListener('click', onLeavingSettings);
  document.getElementById('nav-tab-guest-list')?.addEventListener('click', onLeavingSettings);

  // Operators sub-tab within Settings
  document.getElementById('settings-subtab-operators')?.addEventListener('click', activateOperatorsPanel);

  // Add Operator button
  document.getElementById('op-add-btn')?.addEventListener('click', () => showForm('add'));

  // Form Save / Cancel
  document.getElementById('op-save-btn')?.addEventListener('click', () => { void handleSave(); });
  document.getElementById('op-cancel-btn')?.addEventListener('click', hideForm);
}

// Expose for dashboard.ts to call after login
// eslint-disable-next-line @typescript-eslint/no-explicit-any
(window as any).setupOperatorsTab = setupOperatorsTab;
