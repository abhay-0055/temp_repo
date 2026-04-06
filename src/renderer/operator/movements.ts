/**
 * Movements tab renderer script — FR-16 (Admin only).
 * Script-mode TypeScript (no import/export) — compiled to plain browser JS by tsc.
 * Exposes `setupMovementsSubTab()` on window for dashboard.ts to call after login.
 */

// ---------------------------------------------------------------------------
// Local type declarations (mirrors shared/types.ts — no imports in script mode)
// ---------------------------------------------------------------------------

interface MovementItem {
  id: number;
  name: string;
  serialCommand: string;
  previewAssetPath: string | null;
  description: string | null;
  durationS: number | null;
  createdAt: string;
}

interface VbSession { token: string; role: string; }

interface MovementsBridge {
  list(token: string): Promise<MovementItem[]>;
  uploadPreview(token: string): Promise<{ success: boolean; url?: string; filename?: string; error?: string }>;
  create(token: string, name: string, serialCommand: string, previewAssetUrl: string | null): Promise<{ success: boolean; movement?: MovementItem; error?: string }>;
  update(token: string, id: number, fields: { name?: string; serialCommand?: string; previewAssetUrl?: string | null }): Promise<{ success: boolean; error?: string }>;
  delete(token: string, id: number): Promise<{ success: boolean; error?: string }>;
}

// ---------------------------------------------------------------------------
// Accessors
// ---------------------------------------------------------------------------

// eslint-disable-next-line @typescript-eslint/no-explicit-any
function mvApi(): MovementsBridge { return (window as any).videobooth.movements as MovementsBridge; }
// eslint-disable-next-line @typescript-eslint/no-explicit-any
function mvSession(): VbSession | null { return (window as any)._vbSession as VbSession | null; }

// ---------------------------------------------------------------------------
// State
// ---------------------------------------------------------------------------

let mvEditingId: number | null = null;
/** asset:// URL for the preview staged via Browse but not yet saved */
let mvStagedPreviewUrl: string | null = null;
/** asset:// URL of the preview that was on the movement when editing began */
let mvOriginalPreviewUrl: string | null = null;

// ---------------------------------------------------------------------------
// DOM helpers
// ---------------------------------------------------------------------------

function mvEl<T extends HTMLElement>(id: string): T {
  const e = document.getElementById(id);
  if (!e) throw new Error(`Movements: element #${id} not found`);
  return e as T;
}

function mvEsc(s: string): string {
  return String(s)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function mvSetFormError(msg: string): void {
  const el = document.getElementById('mv-form-error');
  if (!el) return;
  el.textContent = msg;
  el.style.display = msg ? 'block' : 'none';
}

function mvSetFormSaving(saving: boolean): void {
  const btn = document.getElementById('mv-save-btn') as HTMLButtonElement | null;
  if (!btn) return;
  btn.disabled = saving;
  btn.textContent = saving ? 'Saving…' : 'Save';
}

// ---------------------------------------------------------------------------
// Panel switching
// ---------------------------------------------------------------------------

function activateMovementsPanel(): void {
  document.getElementById('settings-panel-operators')?.style.setProperty('display', 'none');
  document.getElementById('settings-panel-assets')?.style.setProperty('display', 'none');
  document.getElementById('settings-panel-movements')?.style.setProperty('display', 'flex');

  document.getElementById('settings-subtab-operators')?.classList.remove('active');
  document.getElementById('settings-subtab-assets')?.classList.remove('active');
  document.getElementById('settings-subtab-movements')?.classList.add('active');

  void mvLoad();
}

// ---------------------------------------------------------------------------
// Data loading
// ---------------------------------------------------------------------------

async function mvLoad(): Promise<void> {
  const session = mvSession();
  if (!session) return;

  const tbody = document.getElementById('mv-tbody');
  if (tbody) tbody.innerHTML = '<tr><td colspan="4" class="gl-cell-empty">Loading…</td></tr>';

  try {
    const movements = await mvApi().list(session.token);
    mvRenderTable(movements);
  } catch (err) {
    if (tbody) {
      tbody.innerHTML = `<tr><td colspan="4" class="gl-cell-empty gl-cell-error">Failed to load movements</td></tr>`;
    }
    console.error('Failed to load movements:', err);
  }
}

// ---------------------------------------------------------------------------
// Table rendering
// ---------------------------------------------------------------------------

function mvRenderTable(movements: MovementItem[]): void {
  const tbody = document.getElementById('mv-tbody');
  if (!tbody) return;

  if (movements.length === 0) {
    tbody.innerHTML =
      '<tr><td colspan="4" class="gl-cell-empty">No movements yet — click "+ Add Movement" to create one</td></tr>';
    return;
  }

  tbody.innerHTML = movements
    .map((m) => {
      const previewBadge = m.previewAssetPath
        ? '<span class="mv-preview-badge mv-badge-yes">&#10003; Preview</span>'
        : '<span class="mv-preview-badge mv-badge-none">—</span>';

      const actions =
        `<button class="gl-action-btn mv-edit-btn" data-id="${m.id}" title="Edit movement">Edit</button>` +
        `<button class="gl-action-btn gl-delete-btn mv-delete-btn" data-id="${m.id}" title="Delete movement">Delete</button>`;

      return (
        `<tr data-id="${m.id}" data-preview="${mvEsc(m.previewAssetPath ?? '')}">` +
        `<td class="gl-td">${mvEsc(m.name)}</td>` +
        `<td class="gl-td gl-td-mono mv-serial-cell">${mvEsc(m.serialCommand)}</td>` +
        `<td class="gl-td">${previewBadge}</td>` +
        `<td class="gl-td gl-td-actions">${actions}</td>` +
        `</tr>`
      );
    })
    .join('');

  tbody.querySelectorAll<HTMLButtonElement>('.mv-edit-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      const id = parseInt(btn.dataset.id ?? '0', 10);
      if (!id) return;
      const row = tbody.querySelector<HTMLTableRowElement>(`tr[data-id="${id}"]`);
      if (!row) return;
      const name = row.cells[0]?.textContent ?? '';
      const serialCommand = row.cells[1]?.textContent ?? '';
      const previewUrl = row.dataset.preview || null;
      mvShowForm('edit', { id, name, serialCommand, previewUrl });
    });
  });

  tbody.querySelectorAll<HTMLButtonElement>('.mv-delete-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      const id = parseInt(btn.dataset.id ?? '0', 10);
      if (id) void mvHandleDelete(id);
    });
  });
}

// ---------------------------------------------------------------------------
// Add / Edit form
// ---------------------------------------------------------------------------

function mvShowForm(
  mode: 'add' | 'edit',
  mv?: { id: number; name: string; serialCommand: string; previewUrl: string | null },
): void {
  mvEditingId = mode === 'edit' && mv ? mv.id : null;
  mvStagedPreviewUrl = null;
  mvOriginalPreviewUrl = mv?.previewUrl ?? null;

  mvEl('mv-form-title').textContent = mode === 'add' ? 'Add Movement' : 'Edit Movement';
  mvEl<HTMLInputElement>('mv-field-name').value = mv?.name ?? '';
  mvEl<HTMLInputElement>('mv-field-serial').value = mv?.serialCommand ?? '';

  mvUpdatePreviewDisplay(mv?.previewUrl ?? null, null);

  mvSetFormError('');
  mvEl('mv-form-panel').style.display = 'flex';
  mvEl<HTMLInputElement>('mv-field-name').focus();
}

function mvHideForm(): void {
  mvEditingId = null;
  mvStagedPreviewUrl = null;
  mvOriginalPreviewUrl = null;

  mvEl('mv-form-panel').style.display = 'none';
  mvEl<HTMLInputElement>('mv-field-name').value = '';
  mvEl<HTMLInputElement>('mv-field-serial').value = '';
  mvUpdatePreviewDisplay(null, null);
  mvSetFormError('');
}

/**
 * Refresh the preview display area.
 * @param savedUrl - asset:// URL already stored (on existing movement), or null
 * @param stagedUrl - asset:// URL just uploaded but not yet saved, or null
 */
function mvUpdatePreviewDisplay(savedUrl: string | null, stagedUrl: string | null): void {
  const activeUrl = stagedUrl ?? savedUrl;
  const area = document.getElementById('mv-preview-area');
  const removeBtn = document.getElementById('mv-remove-preview-btn') as HTMLButtonElement | null;
  if (!area) return;

  if (!activeUrl) {
    area.innerHTML = '<span class="mv-preview-empty">No preview — optional</span>';
    if (removeBtn) removeBtn.style.display = 'none';
    return;
  }

  const isVideo = activeUrl.endsWith('.mp4');
  if (isVideo) {
    area.innerHTML =
      `<video class="mv-preview-media" src="${mvEsc(activeUrl)}" autoplay muted loop playsinline></video>`;
  } else {
    area.innerHTML =
      `<img class="mv-preview-media" src="${mvEsc(activeUrl)}" alt="Movement preview" />`;
  }

  if (removeBtn) removeBtn.style.display = 'inline-block';
}

// ---------------------------------------------------------------------------
// Actions
// ---------------------------------------------------------------------------

async function mvHandleBrowsePreview(): Promise<void> {
  const session = mvSession();
  if (!session) return;

  const browseBtn = document.getElementById('mv-browse-btn') as HTMLButtonElement | null;
  if (browseBtn) { browseBtn.disabled = true; browseBtn.textContent = 'Selecting…'; }

  try {
    const result = await mvApi().uploadPreview(session.token);
    if (result.success && result.url) {
      mvStagedPreviewUrl = result.url;
      mvUpdatePreviewDisplay(mvOriginalPreviewUrl, mvStagedPreviewUrl);
    } else if (result.error && result.error !== 'cancelled') {
      mvSetFormError(`Preview upload failed: ${result.error}`);
    }
  } catch (err) {
    mvSetFormError(`Preview upload error: ${(err as Error).message}`);
  } finally {
    if (browseBtn) { browseBtn.disabled = false; browseBtn.textContent = 'Browse…'; }
  }
}

function mvHandleRemovePreview(): void {
  mvStagedPreviewUrl = null;
  mvOriginalPreviewUrl = null;
  mvUpdatePreviewDisplay(null, null);
}

async function mvHandleSave(): Promise<void> {
  const session = mvSession();
  if (!session) return;

  const name = mvEl<HTMLInputElement>('mv-field-name').value.trim();
  const serialCommand = mvEl<HTMLInputElement>('mv-field-serial').value;

  if (!name) { mvSetFormError('Movement name is required.'); return; }
  if (!serialCommand.trim()) { mvSetFormError('Serial command is required.'); return; }

  // The preview URL to persist: staged takes precedence; null means clear/no preview.
  // If neither staged nor original changed, keep original.
  const previewUrlToSave: string | null = mvStagedPreviewUrl !== null
    ? mvStagedPreviewUrl
    : mvOriginalPreviewUrl;

  mvSetFormSaving(true);

  try {
    let result: { success: boolean; error?: string };

    if (mvEditingId === null) {
      const createResult = await mvApi().create(session.token, name, serialCommand, previewUrlToSave);
      result = createResult;
    } else {
      const fields: { name: string; serialCommand: string; previewAssetUrl?: string | null } = {
        name,
        serialCommand,
      };
      // Only include previewAssetUrl in update if something changed
      if (mvStagedPreviewUrl !== null || mvOriginalPreviewUrl !== previewUrlToSave) {
        fields.previewAssetUrl = previewUrlToSave;
      }
      result = await mvApi().update(session.token, mvEditingId, fields);
    }

    if (result.success) {
      mvHideForm();
      void mvLoad();
    } else {
      mvSetFormError(result.error ?? 'Save failed. Please try again.');
    }
  } catch (err) {
    mvSetFormError(`Error: ${(err as Error).message}`);
  } finally {
    mvSetFormSaving(false);
  }
}

async function mvHandleDelete(id: number): Promise<void> {
  if (!confirm('Permanently delete this movement? It will also be removed from any events it is assigned to.')) return;

  const session = mvSession();
  if (!session) return;

  try {
    const result = await mvApi().delete(session.token, id);
    if (result.success) {
      if (mvEditingId === id) mvHideForm();
      void mvLoad();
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

function setupMovementsSubTab(): void {
  document.getElementById('settings-subtab-movements')?.addEventListener('click', activateMovementsPanel);

  document.getElementById('mv-add-btn')?.addEventListener('click', () => mvShowForm('add'));
  document.getElementById('mv-save-btn')?.addEventListener('click', () => { void mvHandleSave(); });
  document.getElementById('mv-cancel-btn')?.addEventListener('click', mvHideForm);
  document.getElementById('mv-browse-btn')?.addEventListener('click', () => { void mvHandleBrowsePreview(); });
  document.getElementById('mv-remove-preview-btn')?.addEventListener('click', mvHandleRemovePreview);
}

// Expose for dashboard.ts to call after login
// eslint-disable-next-line @typescript-eslint/no-explicit-any
(window as any).setupMovementsSubTab = setupMovementsSubTab;
