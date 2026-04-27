/**
 * Assets tab renderer script — FR-15 (Admin only).
 * Script-mode TypeScript (no import/export) — compiled to plain browser JS by tsc.
 * Exposes `setupAssetsSubTab()` on window for dashboard.ts to call after login.
 *
 * The raw filesystem path is never touched here — the main process opens the
 * Electron dialog and returns only filename + asset:// URL to the renderer.
 */

// ---------------------------------------------------------------------------
// Local type declarations (mirrors shared/types.ts — no imports in script mode)
// ---------------------------------------------------------------------------

interface AssetItem {
  id: number;
  type: 'logo' | 'music';
  filename: string;
  url: string;
  createdAt: string;
}

interface AssetLibrary {
  logos: AssetItem[];
  music: AssetItem[];
}

interface VbSession { token: string; role: string; }

interface AssetsBridge {
  list(token: string): Promise<AssetLibrary>;
  uploadLogo(token: string): Promise<{ success: boolean; asset?: AssetItem; error?: string }>;
  uploadMusic(token: string): Promise<{ success: boolean; asset?: AssetItem; error?: string }>;
  remove(token: string, id: number): Promise<{ success: boolean; error?: string }>;
}

// ---------------------------------------------------------------------------
// Accessors
// ---------------------------------------------------------------------------

// eslint-disable-next-line @typescript-eslint/no-explicit-any
function assetApi(): AssetsBridge { return (window as any).videobooth.assets as AssetsBridge; }
// eslint-disable-next-line @typescript-eslint/no-explicit-any
function assetSession(): VbSession | null { return (window as any)._vbSession as VbSession | null; }

// ---------------------------------------------------------------------------
// DOM helpers
// ---------------------------------------------------------------------------

function assetEl<T extends HTMLElement>(id: string): T {
  const el = document.getElementById(id);
  if (!el) throw new Error(`Assets: element #${id} not found`);
  return el as T;
}

function assetEscHtml(s: string): string {
  return String(s)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function setLogoError(msg: string): void {
  const el = document.getElementById('asset-logo-error');
  if (!el) return;
  el.textContent = msg;
  el.style.display = msg ? 'block' : 'none';
}

function setMusicError(msg: string): void {
  const el = document.getElementById('asset-music-error');
  if (!el) return;
  el.textContent = msg;
  el.style.display = msg ? 'block' : 'none';
}

// ---------------------------------------------------------------------------
// Panel switching (Assets sub-panel inside Settings tab)
// ---------------------------------------------------------------------------

function activateAssetsPanel(): void {
  document.getElementById('settings-panel-operators')?.style.setProperty('display', 'none');
  document.getElementById('settings-panel-assets')?.style.setProperty('display', 'flex');
  document.getElementById('settings-panel-movements')?.style.setProperty('display', 'none');
  document.getElementById('settings-panel-events')?.style.setProperty('display', 'none');
  document.getElementById('settings-panel-whatsapp')?.style.setProperty('display', 'none');
  document.getElementById('settings-panel-esp32')?.style.setProperty('display', 'none');
  document.getElementById('settings-subtab-operators')?.classList.remove('active');
  document.getElementById('settings-subtab-assets')?.classList.add('active');
  document.getElementById('settings-subtab-movements')?.classList.remove('active');
  document.getElementById('settings-subtab-events')?.classList.remove('active');
  document.getElementById('settings-subtab-whatsapp')?.classList.remove('active');
  document.getElementById('settings-subtab-esp32')?.classList.remove('active');
  void loadAssets();
}

// ---------------------------------------------------------------------------
// Data loading
// ---------------------------------------------------------------------------

async function loadAssets(): Promise<void> {
  const session = assetSession();
  if (!session) return;

  setLogoError('');
  setMusicError('');

  try {
    const lib = await assetApi().list(session.token);
    renderLogoGrid(lib.logos);
    renderMusicList(lib.music);
  } catch (err) {
    setLogoError(`Failed to load assets: ${(err as Error).message}`);
  }
}

// ---------------------------------------------------------------------------
// Rendering
// ---------------------------------------------------------------------------

function renderLogoGrid(logos: AssetItem[]): void {
  const grid = document.getElementById('asset-logo-grid');
  if (!grid) return;

  if (logos.length === 0) {
    grid.innerHTML = '<span class="asset-empty">No logos uploaded yet.</span>';
    return;
  }

  grid.innerHTML = logos
    .map(
      (logo) =>
        `<div class="asset-logo-card" data-id="${logo.id}">` +
        `<img class="asset-logo-img" src="${assetEscHtml(logo.url)}" alt="${assetEscHtml(logo.filename)}" />` +
        `<span class="asset-logo-name" title="${assetEscHtml(logo.filename)}">${assetEscHtml(logo.filename)}</span>` +
        `<button class="asset-remove-btn" data-id="${logo.id}" title="Remove logo">Remove</button>` +
        `</div>`,
    )
    .join('');

  grid.querySelectorAll<HTMLButtonElement>('.asset-remove-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      const id = parseInt(btn.dataset.id ?? '0', 10);
      if (id) void handleRemove(id);
    });
  });
}

function renderMusicList(tracks: AssetItem[]): void {
  const list = document.getElementById('asset-music-list');
  if (!list) return;

  if (tracks.length === 0) {
    list.innerHTML = '<span class="asset-empty">No music uploaded yet.</span>';
    return;
  }

  list.innerHTML = tracks
    .map(
      (track) =>
        `<div class="asset-music-item" data-id="${track.id}">` +
        `<span class="asset-music-icon">&#9835;</span>` +
        `<span class="asset-music-name" title="${assetEscHtml(track.filename)}">${assetEscHtml(track.filename)}</span>` +
        `<button class="asset-remove-btn" data-id="${track.id}" title="Remove track">Remove</button>` +
        `</div>`,
    )
    .join('');

  list.querySelectorAll<HTMLButtonElement>('.asset-remove-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      const id = parseInt(btn.dataset.id ?? '0', 10);
      if (id) void handleRemove(id);
    });
  });
}

// ---------------------------------------------------------------------------
// Actions
// ---------------------------------------------------------------------------

async function handleUploadLogo(): Promise<void> {
  const session = assetSession();
  if (!session) return;

  setLogoError('');
  const btn = document.getElementById('asset-upload-logo-btn') as HTMLButtonElement | null;
  if (btn) { btn.disabled = true; btn.textContent = 'Uploading…'; }

  try {
    const result = await assetApi().uploadLogo(session.token);
    if (result.success) {
      void loadAssets();
    } else if (result.error && result.error !== 'cancelled') {
      setLogoError(result.error);
    }
  } catch (err) {
    setLogoError(`Upload error: ${(err as Error).message}`);
  } finally {
    if (btn) { btn.disabled = false; btn.textContent = '+ Upload Logo'; }
  }
}

async function handleUploadMusic(): Promise<void> {
  const session = assetSession();
  if (!session) return;

  setMusicError('');
  const btn = document.getElementById('asset-upload-music-btn') as HTMLButtonElement | null;
  if (btn) { btn.disabled = true; btn.textContent = 'Uploading…'; }

  try {
    const result = await assetApi().uploadMusic(session.token);
    if (result.success) {
      void loadAssets();
    } else if (result.error && result.error !== 'cancelled') {
      setMusicError(result.error);
    }
  } catch (err) {
    setMusicError(`Upload error: ${(err as Error).message}`);
  } finally {
    if (btn) { btn.disabled = false; btn.textContent = '+ Upload Music'; }
  }
}

async function handleRemove(id: number): Promise<void> {
  if (!confirm('Remove this asset? This cannot be undone.')) return;

  const session = assetSession();
  if (!session) return;

  try {
    const result = await assetApi().remove(session.token, id);
    if (result.success) {
      void loadAssets();
    } else {
      alert(`Remove failed: ${result.error ?? 'Unknown error'}`);
    }
  } catch (err) {
    alert(`Remove error: ${(err as Error).message}`);
  }
}

// ---------------------------------------------------------------------------
// Initialization
// ---------------------------------------------------------------------------

function setupAssetsSubTab(): void {
  // Assets sub-tab within the Settings panel
  assetEl('settings-subtab-assets').addEventListener('click', activateAssetsPanel);

  // Upload buttons
  document.getElementById('asset-upload-logo-btn')?.addEventListener('click', () => {
    void handleUploadLogo();
  });
  document.getElementById('asset-upload-music-btn')?.addEventListener('click', () => {
    void handleUploadMusic();
  });
}

// Expose for dashboard.ts to call after login
// eslint-disable-next-line @typescript-eslint/no-explicit-any
(window as any).setupAssetsSubTab = setupAssetsSubTab;
