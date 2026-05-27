/**
 * Events sub-tab renderer — FR-17 (Admin only).
 * Script-mode TypeScript (no import/export) — compiled to plain browser JS by tsc.
 * Exposes `setupEventsSubTab()` on window for dashboard.ts to call after login.
 *
 * Layout: left panel = events list, right panel = config form + canvas logo preview.
 * Canvas supports drag-to-move and corner-drag-to-resize for all 3 logo placeholders.
 * X/Y/W/H numeric inputs sync bidirectionally with canvas state.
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

interface MovementItem {
  id: number;
  name: string;
  serialCommand: string;
  previewAssetPath: string | null;
  description: string | null;
  durationS: number | null;
  createdAt: string;
}

interface EventRecord {
  id: number;
  name: string;
  slug: string;
  logo1Path: string | null; logo2Path: string | null; logo3Path: string | null;
  logo1X: number | null; logo1Y: number | null; logo1W: number | null; logo1H: number | null;
  logo2X: number | null; logo2Y: number | null; logo2W: number | null; logo2H: number | null;
  logo3X: number | null; logo3Y: number | null; logo3W: number | null; logo3H: number | null;
  musicPath: string | null;
  recordingDurationS: number;
  slowMotionFactor: number;
  repeatGuestAllowed: boolean;
  isActive: boolean;
  videoDirectory: string | null;
  createdAt: string;
  updatedAt: string;
  createdBy: number | null;
  movementIds: number[];
}

interface EventSaveData {
  id: number | null;
  name: string;
  logo1Path: string | null; logo2Path: string | null; logo3Path: string | null;
  logo1X: number | null; logo1Y: number | null; logo1W: number | null; logo1H: number | null;
  logo2X: number | null; logo2Y: number | null; logo2W: number | null; logo2H: number | null;
  logo3X: number | null; logo3Y: number | null; logo3W: number | null; logo3H: number | null;
  musicPath: string | null;
  recordingDurationS: number;
  slowMotionFactor: number;
  repeatGuestAllowed: boolean;
  movementIds: number[];
}

interface VbSession { token: string; role: string; }

interface EventsBridge {
  list(token: string): Promise<EventRecord[]>;
  saveDraft(token: string, data: EventSaveData): Promise<{ success: boolean; event?: EventRecord; error?: string }>;
  setActive(token: string, id: number): Promise<{ success: boolean; error?: string }>;
}

interface AssetsBridge {
  list(token: string): Promise<{ logos: AssetItem[]; music: AssetItem[] }>;
}

interface MovementsBridge {
  list(token: string): Promise<MovementItem[]>;
}

// ---------------------------------------------------------------------------
// Accessors
// ---------------------------------------------------------------------------

// eslint-disable-next-line @typescript-eslint/no-explicit-any
function evApi(): EventsBridge    { return (window as any).videobooth.events    as EventsBridge; }
// eslint-disable-next-line @typescript-eslint/no-explicit-any
function evAssets(): AssetsBridge { return (window as any).videobooth.assets    as AssetsBridge; }
// eslint-disable-next-line @typescript-eslint/no-explicit-any
function evMvApi(): MovementsBridge { return (window as any).videobooth.movements as MovementsBridge; }
// eslint-disable-next-line @typescript-eslint/no-explicit-any
function evSession(): VbSession | null { return (window as any)._vbSession as VbSession | null; }

// ---------------------------------------------------------------------------
// Canvas constants
// ---------------------------------------------------------------------------

// Portrait video (1080×1920 — phone camera recording normalised by FFmpeg)
const EV_VIDEO_W = 1080;
const EV_VIDEO_H = 1920;
const EV_HANDLE_PX = 8; // handle square size in CSS pixels

// Per-logo visual styles: blue / green / amber
const EV_LOGO_STYLES = [
  { fill: 'rgba(37,99,235,0.25)',  stroke: '#2563eb', text: '#3b82f6' },
  { fill: 'rgba(16,185,129,0.25)', stroke: '#10b981', text: '#34d399' },
  { fill: 'rgba(245,158,11,0.25)', stroke: '#f59e0b', text: '#fbbf24' },
] as const;

// ---------------------------------------------------------------------------
// State
// ---------------------------------------------------------------------------

interface LogoSlot {
  path: string | null;
  x: number; y: number; w: number; h: number;
}

interface EvFormState {
  id: number | null;
  name: string;
  logos: [LogoSlot, LogoSlot, LogoSlot];
  musicPath: string | null;
  recordingDurationS: number;
  slowMotionFactor: number;
  repeatGuestAllowed: boolean;
  assignedMovementIds: number[];
}

function evBlankState(): EvFormState {
  return {
    id: null,
    name: '',
    logos: [
      { path: null, x: 50,  y: 100,  w: 300, h: 150 }, // top-left
      { path: null, x: 730, y: 100,  w: 300, h: 150 }, // top-right
      { path: null, x: 50,  y: 1670, w: 300, h: 150 }, // bottom-left
    ],
    musicPath: null,
    recordingDurationS: 8,
    slowMotionFactor: 1.0,
    repeatGuestAllowed: true,
    assignedMovementIds: [],
  };
}

function evDeepCopyState(s: EvFormState): EvFormState {
  return {
    ...s,
    logos: [{ ...s.logos[0] }, { ...s.logos[1] }, { ...s.logos[2] }],
    assignedMovementIds: [...s.assignedMovementIds],
  };
}

let evFormState: EvFormState = evBlankState();
let evFormSnapshot: EvFormState | null = null;
let evActiveLogo = 0;

let evAllEvents: EventRecord[] = [];
let evAllMovements: MovementItem[] = [];
let evLogoAssets: AssetItem[] = [];
let evMusicAssets: AssetItem[] = [];
let evSelectedEventId: number | null = null;

// Image cache: url → loaded HTMLImageElement (or null while loading)
const evImgCache = new Map<string, HTMLImageElement | null>();

function evLoadImg(url: string): HTMLImageElement | null {
  if (evImgCache.has(url)) return evImgCache.get(url) ?? null;
  evImgCache.set(url, null); // mark as loading
  const img = new Image();
  img.onload = () => { evImgCache.set(url, img); evDrawCanvas(); };
  img.onerror = () => { evImgCache.delete(url); }; // remove on error so retry is possible
  img.src = url;
  return null;
}

// Canvas drag state
type DragMode = 'move' | 'tl' | 'tr' | 'bl' | 'br';
let evDragMode: DragMode | null = null;
let evDragLogoIdx = -1;
let evDragOriginMouse = { vx: 0, vy: 0 };
let evDragOriginBox: LogoSlot = { path: null, x: 0, y: 0, w: 0, h: 0 };
let evCanvasRafPending = false;

// ---------------------------------------------------------------------------
// DOM helpers
// ---------------------------------------------------------------------------

function evEl<T extends HTMLElement>(id: string): T {
  const e = document.getElementById(id);
  if (!e) throw new Error(`Events: element #${id} not found`);
  return e as T;
}

function evEsc(s: string): string {
  return String(s)
    .replace(/&/g, '&amp;').replace(/</g, '&lt;')
    .replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

function evSlugify(name: string): string {
  return name.toLowerCase().trim().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '') || 'event';
}

function evSetError(msg: string): void {
  const el = document.getElementById('ev-form-error');
  if (!el) return;
  el.textContent = msg;
  el.style.display = msg ? 'block' : 'none';
}

function evIsDirty(): boolean {
  if (!evFormSnapshot) return false;
  const snap = evFormSnapshot;
  const name = (document.getElementById('ev-field-name') as HTMLInputElement | null)?.value.trim() ?? '';
  const duration = parseFloat((document.getElementById('ev-field-duration') as HTMLInputElement | null)?.value ?? '8');
  const slowmo = parseFloat((document.getElementById('ev-field-slowmo') as HTMLInputElement | null)?.value ?? '1');
  const repeat = (document.getElementById('ev-field-repeat') as HTMLInputElement | null)?.checked ?? true;
  if (name !== snap.name) return true;
  if (!isNaN(duration) && duration !== snap.recordingDurationS) return true;
  if (!isNaN(slowmo) && slowmo !== snap.slowMotionFactor) return true;
  if (repeat !== snap.repeatGuestAllowed) return true;
  if (evFormState.musicPath !== snap.musicPath) return true;
  if (evFormState.assignedMovementIds.join(',') !== snap.assignedMovementIds.join(',')) return true;
  for (let i = 0; i < 3; i++) {
    const cur = evFormState.logos[i];
    const sn = snap.logos[i];
    if (cur.path !== sn.path) return true;
    if (Math.round(cur.x) !== Math.round(sn.x) || Math.round(cur.y) !== Math.round(sn.y)) return true;
    if (Math.round(cur.w) !== Math.round(sn.w) || Math.round(cur.h) !== Math.round(sn.h)) return true;
  }
  return false;
}

function evUpdateDirtyUI(): void {
  const dirty = evIsDirty();
  const isNew = evFormState.id === null;
  const saveBtn = document.getElementById('ev-save-btn') as HTMLButtonElement | null;
  const cancelBtn = document.getElementById('ev-cancel-btn') as HTMLButtonElement | null;
  const dirtyBadge = document.getElementById('ev-dirty-badge');
  if (saveBtn) saveBtn.disabled = !dirty;
  if (cancelBtn) cancelBtn.textContent = isNew ? 'Discard' : (dirty ? 'Revert' : 'Close');
  if (dirtyBadge) dirtyBadge.style.display = dirty ? 'block' : 'none';
}

// ---------------------------------------------------------------------------
// Panel switching
// ---------------------------------------------------------------------------

function activateEventsPanel(): void {
  document.getElementById('settings-panel-operators')?.style.setProperty('display', 'none');
  document.getElementById('settings-panel-assets')?.style.setProperty('display', 'none');
  document.getElementById('settings-panel-movements')?.style.setProperty('display', 'none');
  document.getElementById('settings-panel-events')?.style.setProperty('display', 'flex');
  document.getElementById('settings-panel-whatsapp')?.style.setProperty('display', 'none');
  document.getElementById('settings-panel-esp32')?.style.setProperty('display', 'none');

  document.getElementById('settings-subtab-operators')?.classList.remove('active');
  document.getElementById('settings-subtab-assets')?.classList.remove('active');
  document.getElementById('settings-subtab-movements')?.classList.remove('active');
  document.getElementById('settings-subtab-events')?.classList.add('active');
  document.getElementById('settings-subtab-whatsapp')?.classList.remove('active');
  document.getElementById('settings-subtab-esp32')?.classList.remove('active');

  void evLoad();
}

// ---------------------------------------------------------------------------
// Data loading
// ---------------------------------------------------------------------------

async function evLoad(): Promise<void> {
  const session = evSession();
  if (!session) return;

  try {
    const [events, assets, movements] = await Promise.all([
      evApi().list(session.token),
      evAssets().list(session.token),
      evMvApi().list(session.token),
    ]);

    evAllEvents = events;
    evLogoAssets = assets.logos;
    evMusicAssets = assets.music;
    evAllMovements = movements;

    evRenderEventList();
    evPopulateAssetDropdowns();

    // Re-render movements in form if form is open
    if (document.getElementById('ev-form-col')?.style.display === 'flex') {
      evRenderMovementsList();
    }
  } catch (err) {
    console.error('Events: failed to load data', err);
  }
}

// ---------------------------------------------------------------------------
// Events list (left panel)
// ---------------------------------------------------------------------------

function evRenderEventList(): void {
  const container = document.getElementById('ev-list-items');
  if (!container) return;

  if (evAllEvents.length === 0) {
    container.innerHTML = '<div class="ev-list-empty">No events yet.<br>Click "+ New Event" to create one.</div>';
    return;
  }

  container.innerHTML = evAllEvents
    .map((ev) => {
      const badge = ev.isActive
        ? '<span class="ev-badge ev-badge-active">ACTIVE</span>'
        : '<span class="ev-badge ev-badge-inactive">INACTIVE</span>';
      const sel = ev.id === evSelectedEventId ? ' ev-list-item-selected' : '';
      return (
        `<div class="ev-list-item${sel}" data-id="${ev.id}">` +
        `<span class="ev-list-name">${evEsc(ev.name)}</span>` +
        badge +
        `</div>`
      );
    })
    .join('');

  container.querySelectorAll<HTMLElement>('.ev-list-item').forEach((item) => {
    item.addEventListener('click', () => {
      const id = parseInt(item.dataset.id ?? '0', 10);
      const ev = evAllEvents.find((e) => e.id === id);
      if (ev) evLoadEventIntoForm(ev);
    });
  });
}

// ---------------------------------------------------------------------------
// Load event into form
// ---------------------------------------------------------------------------

function evLoadEventIntoForm(ev: EventRecord): void {
  evSelectedEventId = ev.id;
  evFormState = {
    id: ev.id,
    name: ev.name,
    logos: [
      { path: ev.logo1Path, x: ev.logo1X ?? 50,  y: ev.logo1Y ?? 100,  w: ev.logo1W ?? 300, h: ev.logo1H ?? 150 },
      { path: ev.logo2Path, x: ev.logo2X ?? 730, y: ev.logo2Y ?? 100,  w: ev.logo2W ?? 300, h: ev.logo2H ?? 150 },
      { path: ev.logo3Path, x: ev.logo3X ?? 50,  y: ev.logo3Y ?? 1670, w: ev.logo3W ?? 300, h: ev.logo3H ?? 150 },
    ],
    musicPath: ev.musicPath,
    recordingDurationS: ev.recordingDurationS,
    slowMotionFactor: ev.slowMotionFactor,
    repeatGuestAllowed: ev.repeatGuestAllowed,
    assignedMovementIds: ev.movementIds.slice(),
  };
  evRenderEventList();
  evShowForm(ev.isActive);
}

function evShowForm(isActive = false): void {
  const formCol = document.getElementById('ev-form-col');
  const emptyState = document.getElementById('ev-empty-state');
  if (formCol) { formCol.style.display = 'flex'; }
  if (emptyState) { emptyState.style.display = 'none'; }

  evEl<HTMLInputElement>('ev-field-name').value = evFormState.name;
  evEl<HTMLInputElement>('ev-field-duration').value = String(evFormState.recordingDurationS);
  evEl<HTMLInputElement>('ev-field-slowmo').value = String(evFormState.slowMotionFactor);
  evEl<HTMLInputElement>('ev-field-repeat').checked = evFormState.repeatGuestAllowed;

  evUpdateSlugPreview();

  const musicSel = document.getElementById('ev-field-music') as HTMLSelectElement | null;
  if (musicSel) musicSel.value = evFormState.musicPath ?? '';

  for (let i = 0; i < 3; i++) {
    const logo = evFormState.logos[i];
    const sel = document.getElementById(`ev-logo${i}-asset`) as HTMLSelectElement | null;
    if (sel) sel.value = logo.path ?? '';
    evSyncLogoInputsFromState(i);
  }

  const activateBtn = document.getElementById('ev-activate-btn') as HTMLButtonElement | null;
  if (activateBtn) {
    activateBtn.style.display = (evFormState.id !== null && !isActive) ? 'inline-block' : 'none';
  }

  evFormSnapshot = evDeepCopyState(evFormState);
  evSetError('');
  evRenderMovementsList();
  evDrawCanvas();
  evUpdateDirtyUI();
}

// ---------------------------------------------------------------------------
// Asset dropdowns
// ---------------------------------------------------------------------------

function evPopulateAssetDropdowns(): void {
  const musicSel = document.getElementById('ev-field-music') as HTMLSelectElement | null;
  if (musicSel) {
    const cur = musicSel.value;
    musicSel.innerHTML = '<option value="">— None —</option>' +
      evMusicAssets.map((a) => `<option value="${evEsc(a.url)}">${evEsc(a.filename)}</option>`).join('');
    musicSel.value = cur;
  }

  for (let i = 0; i < 3; i++) {
    const sel = document.getElementById(`ev-logo${i}-asset`) as HTMLSelectElement | null;
    if (!sel) continue;
    const cur = sel.value;
    sel.innerHTML = '<option value="">— None —</option>' +
      evLogoAssets.map((a) => `<option value="${evEsc(a.url)}">${evEsc(a.filename)}</option>`).join('');
    sel.value = cur;
  }
}

// ---------------------------------------------------------------------------
// Movements list in form
// ---------------------------------------------------------------------------

function evRenderMovementsList(): void {
  const container = document.getElementById('ev-movements-list');
  if (!container) return;

  if (evAllMovements.length === 0) {
    container.innerHTML = '<div class="ev-movements-empty">No movements in library. Add some in the Movements tab first.</div>';
    return;
  }

  const assigned = evFormState.assignedMovementIds;
  // Always show one more slot than currently assigned (min 3, max 8)
  const slotCount = Math.min(Math.max(assigned.length + 1, 3), 8);

  const options = '<option value="">— None —</option>' +
    evAllMovements.map((m) => `<option value="${m.id}">${evEsc(m.name)}</option>`).join('');

  container.innerHTML = Array.from({ length: slotCount }, (_, i) =>
    `<div class="ev-mv-row">` +
    `<label class="ev-mv-label">Movement ${i + 1}</label>` +
    `<select class="ev-mv-select ev-select ev-mv-slot" data-slot="${i}">${options}</select>` +
    `</div>`
  ).join('');

  // Restore selected values
  container.querySelectorAll<HTMLSelectElement>('.ev-mv-slot').forEach((sel) => {
    const slot = parseInt(sel.dataset.slot ?? '0', 10);
    if (assigned[slot]) sel.value = String(assigned[slot]);
  });

  // On change: rebuild assignedMovementIds from all dropdowns
  container.querySelectorAll<HTMLSelectElement>('.ev-mv-slot').forEach((sel) => {
    sel.addEventListener('change', () => {
      const allSels = container.querySelectorAll<HTMLSelectElement>('.ev-mv-slot');
      evFormState.assignedMovementIds = Array.from(allSels)
        .map((s) => parseInt(s.value, 10))
        .filter((v) => !isNaN(v) && v > 0);
      evRenderMovementsList();
      evUpdateDirtyUI();
    });
  });
}

// ---------------------------------------------------------------------------
// Slug preview
// ---------------------------------------------------------------------------

function evUpdateSlugPreview(): void {
  const name = (document.getElementById('ev-field-name') as HTMLInputElement | null)?.value ?? '';
  const el = document.getElementById('ev-slug-preview');
  if (el) el.textContent = evFormState.id ? evAllEvents.find((e) => e.id === evFormState.id)?.slug ?? evSlugify(name) : evSlugify(name);
}

// ---------------------------------------------------------------------------
// Canvas drawing
// ---------------------------------------------------------------------------

function evScheduleDraw(): void {
  if (evCanvasRafPending) return;
  evCanvasRafPending = true;
  requestAnimationFrame(() => {
    evCanvasRafPending = false;
    evDrawCanvasNow();
  });
}

function evDrawCanvas(): void {
  evScheduleDraw();
}

function evDrawCanvasNow(): void {
  const canvas = document.getElementById('ev-canvas') as HTMLCanvasElement | null;
  if (!canvas) return;

  const area = document.getElementById('ev-canvas-area') as HTMLElement | null;
  const dpr = window.devicePixelRatio || 1;

  // Fit portrait canvas within the available area, with 8px padding
  const areaW = (area ? area.clientWidth : 300) - 16;
  const areaH = (area ? area.clientHeight : 600) - 24; // leave room for hint text
  if (areaW <= 0 || areaH <= 0) return;

  const scale = Math.min(areaW / EV_VIDEO_W, areaH / EV_VIDEO_H);
  const cssW = Math.round(EV_VIDEO_W * scale);
  const cssH = Math.round(EV_VIDEO_H * scale);

  canvas.width = Math.round(cssW * dpr);
  canvas.height = Math.round(cssH * dpr);
  canvas.style.width = `${cssW}px`;
  canvas.style.height = `${cssH}px`;

  const ctx = canvas.getContext('2d');
  if (!ctx) return;

  ctx.save();
  ctx.scale(dpr, dpr);

  // Background
  ctx.fillStyle = '#474646';
  ctx.fillRect(0, 0, cssW, cssH);

  // Grid
  const gridStep = Math.round(240 * scale);
  if (gridStep > 8) {
    ctx.strokeStyle = 'rgba(255,255,255,0.12)';
    ctx.lineWidth = 0.5;
    for (let x = gridStep; x < cssW; x += gridStep) {
      ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, cssH); ctx.stroke();
    }
    for (let y = gridStep; y < cssH; y += gridStep) {
      ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(cssW, y); ctx.stroke();
    }
  }

  // Frame border
  ctx.strokeStyle = '#2a2a2a';
  ctx.lineWidth = 1;
  ctx.strokeRect(0.5, 0.5, cssW - 1, cssH - 1);

  // Resolution label
  ctx.fillStyle = 'rgba(255,255,255,0.4)';
  ctx.font = '10px monospace';
  ctx.fillText('1080 × 1920', 6, cssH - 6);

  // Draw logos
  for (let i = 0; i < 3; i++) {
    const logo = evFormState.logos[i];
    const c = EV_LOGO_STYLES[i];
    const isActive = i === evActiveLogo;

    const x = logo.x * scale;
    const y = logo.y * scale;
    const w = Math.max(1, logo.w * scale);
    const h = Math.max(1, logo.h * scale);

    const loadedImg = logo.path ? evLoadImg(logo.path) : null;

    if (loadedImg) {
      // Render the actual logo PNG
      ctx.drawImage(loadedImg, x, y, w, h);
    } else {
      // Placeholder fill (loading or no asset selected)
      ctx.fillStyle = logo.path ? c.fill : 'rgba(255,255,255,0.03)';
      ctx.fillRect(x, y, w, h);
      // Label
      ctx.fillStyle = logo.path ? c.text : 'rgba(255,255,255,0.25)';
      ctx.font = `bold 12px sans-serif`;
      ctx.fillText(logo.path ? `Logo ${i + 1} (loading…)` : `Logo ${i + 1} (none)`, x + 5, y + 16);
    }

    // Border (always drawn on top, dashed if no asset)
    ctx.strokeStyle = isActive ? c.stroke : (logo.path ? '#3a3a3a' : '#242424');
    ctx.lineWidth = isActive ? 2 : 1;
    if (!logo.path) ctx.setLineDash([5, 5]);
    ctx.strokeRect(x + 0.5, y + 0.5, w - 1, h - 1);
    ctx.setLineDash([]);

    // Active logo label overlay (small tag at top-left corner, even when image shown)
    if (isActive && loadedImg) {
      ctx.fillStyle = 'rgba(0,0,0,0.55)';
      ctx.fillRect(x, y, 62, 18);
      ctx.fillStyle = c.text;
      ctx.font = 'bold 11px sans-serif';
      ctx.fillText(`Logo ${i + 1}`, x + 4, y + 13);
    }

    // Resize handles — only for active logo
    if (isActive) {
      const corners: [number, number][] = [
        [x, y], [x + w, y], [x, y + h], [x + w, y + h],
      ];
      const HS = EV_HANDLE_PX;
      ctx.fillStyle = '#ffffff';
      ctx.strokeStyle = c.stroke;
      ctx.lineWidth = 1;
      for (const [hx, hy] of corners) {
        ctx.fillRect(hx - HS / 2, hy - HS / 2, HS, HS);
        ctx.strokeRect(hx - HS / 2, hy - HS / 2, HS, HS);
      }
    }
  }

  ctx.restore();
}

// ---------------------------------------------------------------------------
// Canvas interaction helpers
// ---------------------------------------------------------------------------

function evToVideoCoords(e: MouseEvent): { vx: number; vy: number } {
  const canvas = document.getElementById('ev-canvas') as HTMLCanvasElement;
  const rect = canvas.getBoundingClientRect();
  const scale = canvas.offsetWidth / EV_VIDEO_W;
  return {
    vx: (e.clientX - rect.left) / scale,
    vy: (e.clientY - rect.top) / scale,
  };
}

function evToCssCoords(e: MouseEvent): { cx: number; cy: number } {
  const canvas = document.getElementById('ev-canvas') as HTMLCanvasElement;
  const rect = canvas.getBoundingClientRect();
  return { cx: e.clientX - rect.left, cy: e.clientY - rect.top };
}

/** Returns which corner handle of the active logo is under (cx, cy) in CSS pixels. */
function evHitHandle(cx: number, cy: number): DragMode | null {
  const canvas = document.getElementById('ev-canvas') as HTMLCanvasElement | null;
  if (!canvas) return null;
  const scale = canvas.offsetWidth / EV_VIDEO_W;
  const logo = evFormState.logos[evActiveLogo];
  const x = logo.x * scale; const y = logo.y * scale;
  const w = logo.w * scale; const h = logo.h * scale;
  const HIT = EV_HANDLE_PX + 3;

  if (Math.abs(cx - x) <= HIT && Math.abs(cy - y) <= HIT) return 'tl';
  if (Math.abs(cx - (x + w)) <= HIT && Math.abs(cy - y) <= HIT) return 'tr';
  if (Math.abs(cx - x) <= HIT && Math.abs(cy - (y + h)) <= HIT) return 'bl';
  if (Math.abs(cx - (x + w)) <= HIT && Math.abs(cy - (y + h)) <= HIT) return 'br';
  return null;
}

/** Returns index 0-2 of the logo whose body contains (cx, cy) in CSS pixels, else -1. */
function evHitLogoBody(cx: number, cy: number): number {
  const canvas = document.getElementById('ev-canvas') as HTMLCanvasElement | null;
  if (!canvas) return -1;
  const scale = canvas.offsetWidth / EV_VIDEO_W;
  for (let i = 0; i < 3; i++) {
    const { x, y, w, h } = evFormState.logos[i];
    if (cx >= x * scale && cx <= (x + w) * scale && cy >= y * scale && cy <= (y + h) * scale) return i;
  }
  return -1;
}

// ---------------------------------------------------------------------------
// Canvas mouse events
// ---------------------------------------------------------------------------

function evOnCanvasMouseDown(e: MouseEvent): void {
  const { cx, cy } = evToCssCoords(e);
  const { vx, vy } = evToVideoCoords(e);

  // Check handles of active logo first
  const handle = evHitHandle(cx, cy);
  if (handle) {
    evDragMode = handle;
    evDragLogoIdx = evActiveLogo;
    evDragOriginMouse = { vx, vy };
    evDragOriginBox = { ...evFormState.logos[evActiveLogo] };
    e.preventDefault();
    return;
  }

  // Check logo bodies
  const hitIdx = evHitLogoBody(cx, cy);
  if (hitIdx >= 0) {
    evActiveLogo = hitIdx;
    evActivateLogoTab(hitIdx);

    evDragMode = 'move';
    evDragLogoIdx = hitIdx;
    evDragOriginMouse = { vx, vy };
    evDragOriginBox = { ...evFormState.logos[hitIdx] };
    e.preventDefault();
  }
}

function evOnCanvasMouseMove(e: MouseEvent): void {
  const canvas = document.getElementById('ev-canvas') as HTMLCanvasElement | null;
  if (!canvas) return;

  // Update cursor when not dragging
  if (!evDragMode) {
    const { cx, cy } = evToCssCoords(e);
    const handle = evHitHandle(cx, cy);
    if (handle) {
      const cursorMap: Record<DragMode, string> = {
        tl: 'nwse-resize', tr: 'nesw-resize',
        bl: 'nesw-resize', br: 'nwse-resize', move: 'move',
      };
      canvas.style.cursor = cursorMap[handle];
    } else {
      canvas.style.cursor = evHitLogoBody(cx, cy) >= 0 ? 'move' : 'default';
    }
    return;
  }

  // Dragging
  canvas.style.cursor = 'grabbing';
  const { vx, vy } = evToVideoCoords(e);
  const dx = vx - evDragOriginMouse.vx;
  const dy = vy - evDragOriginMouse.vy;
  const orig = evDragOriginBox;
  const logo = evFormState.logos[evDragLogoIdx];
  const MIN = 20;

  if (evDragMode === 'move') {
    logo.x = Math.max(0, Math.min(EV_VIDEO_W - logo.w, orig.x + dx));
    logo.y = Math.max(0, Math.min(EV_VIDEO_H - logo.h, orig.y + dy));
  } else if (evDragMode === 'br') {
    logo.w = Math.max(MIN, Math.min(EV_VIDEO_W - orig.x, orig.w + dx));
    logo.h = Math.max(MIN, Math.min(EV_VIDEO_H - orig.y, orig.h + dy));
  } else if (evDragMode === 'tr') {
    logo.w = Math.max(MIN, Math.min(EV_VIDEO_W - orig.x, orig.w + dx));
    const newY = Math.max(0, Math.min(orig.y + orig.h - MIN, orig.y + dy));
    logo.h = orig.y + orig.h - newY;
    logo.y = newY;
  } else if (evDragMode === 'bl') {
    const newX = Math.max(0, Math.min(orig.x + orig.w - MIN, orig.x + dx));
    logo.w = orig.x + orig.w - newX;
    logo.x = newX;
    logo.h = Math.max(MIN, Math.min(EV_VIDEO_H - orig.y, orig.h + dy));
  } else if (evDragMode === 'tl') {
    const newX = Math.max(0, Math.min(orig.x + orig.w - MIN, orig.x + dx));
    const newY = Math.max(0, Math.min(orig.y + orig.h - MIN, orig.y + dy));
    logo.w = orig.x + orig.w - newX;
    logo.h = orig.y + orig.h - newY;
    logo.x = newX;
    logo.y = newY;
  }

  evSyncLogoInputsFromState(evDragLogoIdx);
  evDrawCanvas();
}

function evOnCanvasMouseUp(): void {
  evDragMode = null;
  evDragLogoIdx = -1;
  const canvas = document.getElementById('ev-canvas') as HTMLCanvasElement | null;
  if (canvas) canvas.style.cursor = 'default';
  evUpdateDirtyUI();
}

// ---------------------------------------------------------------------------
// Logo input ↔ state sync
// ---------------------------------------------------------------------------

function evSyncLogoInputsFromState(i: number): void {
  const logo = evFormState.logos[i];
  (['x', 'y', 'w', 'h'] as const).forEach((coord) => {
    const el = document.getElementById(`ev-logo${i}-${coord}`) as HTMLInputElement | null;
    if (el) el.value = String(Math.round(logo[coord]));
  });
}

function evSyncLogoStateFromInputs(i: number): void {
  const get = (coord: string): number =>
    parseInt((document.getElementById(`ev-logo${i}-${coord}`) as HTMLInputElement | null)?.value ?? '0', 10) || 0;
  evFormState.logos[i].x = Math.max(0, get('x'));
  evFormState.logos[i].y = Math.max(0, get('y'));
  evFormState.logos[i].w = Math.max(10, get('w'));
  evFormState.logos[i].h = Math.max(10, get('h'));
  evDrawCanvas();
}

// ---------------------------------------------------------------------------
// Logo tab switching
// ---------------------------------------------------------------------------

function evActivateLogoTab(idx: number): void {
  evActiveLogo = idx;
  // Sync horizontal tabs
  document.querySelectorAll<HTMLElement>('.ev-logo-tab').forEach((btn, i) => {
    btn.classList.toggle('active', i === idx);
  });
  // Sync vertical vtabs
  document.querySelectorAll<HTMLElement>('.ev-logo-vtab').forEach((btn, i) => {
    btn.classList.toggle('active', i === idx);
  });
  // Show/hide logo slots
  for (let i = 0; i < 3; i++) {
    const slot = document.getElementById(`ev-logo-slot-${i}`);
    if (slot) slot.style.display = i === idx ? 'flex' : 'none';
  }
  evDrawCanvas();
}

// ---------------------------------------------------------------------------
// Save draft
// ---------------------------------------------------------------------------

async function evHandleSaveDraft(): Promise<void> {
  const session = evSession();
  if (!session) return;

  const name = evEl<HTMLInputElement>('ev-field-name').value.trim();
  if (!name) { evSetError('Event name is required.'); return; }

  const slowmo = parseFloat(evEl<HTMLInputElement>('ev-field-slowmo').value);

  if (isNaN(slowmo) || slowmo <= 0) { evSetError('Slow-motion factor must be greater than 0.'); return; }

  evFormState.name = name;
  evFormState.recordingDurationS = 8;
  evFormState.slowMotionFactor = slowmo;
  evFormState.repeatGuestAllowed = evEl<HTMLInputElement>('ev-field-repeat').checked;
  evFormState.musicPath = (document.getElementById('ev-field-music') as HTMLSelectElement | null)?.value || null;

  const L = evFormState.logos;
  const data: EventSaveData = {
    id: evFormState.id,
    name: evFormState.name,
    logo1Path: L[0].path, logo2Path: L[1].path, logo3Path: L[2].path,
    logo1X: Math.round(L[0].x), logo1Y: Math.round(L[0].y), logo1W: Math.round(L[0].w), logo1H: Math.round(L[0].h),
    logo2X: Math.round(L[1].x), logo2Y: Math.round(L[1].y), logo2W: Math.round(L[1].w), logo2H: Math.round(L[1].h),
    logo3X: Math.round(L[2].x), logo3Y: Math.round(L[2].y), logo3W: Math.round(L[2].w), logo3H: Math.round(L[2].h),
    musicPath: evFormState.musicPath,
    recordingDurationS: evFormState.recordingDurationS,
    slowMotionFactor: evFormState.slowMotionFactor,
    repeatGuestAllowed: evFormState.repeatGuestAllowed,
    movementIds: evFormState.assignedMovementIds,
  };

  const btn = document.getElementById('ev-save-btn') as HTMLButtonElement | null;
  if (btn) { btn.disabled = true; btn.textContent = 'Saving…'; }
  evSetError('');

  try {
    const result = await evApi().saveDraft(session.token, data);
    if (result.success && result.event) {
      evFormState.id = result.event.id;
      evSelectedEventId = result.event.id;
      // Sync duration DOM field to what was actually saved, then capture clean snapshot
      evEl<HTMLInputElement>('ev-field-duration').value = String(evFormState.recordingDurationS);
      evFormSnapshot = evDeepCopyState(evFormState);

      const activateBtn = document.getElementById('ev-activate-btn') as HTMLButtonElement | null;
      if (activateBtn) {
        activateBtn.style.display = !result.event.isActive ? 'inline-block' : 'none';
      }

      // Refresh events list (and asset dropdowns) without collapsing the form
      await evLoad();
    } else {
      evSetError(result.error ?? 'Save failed. Please try again.');
    }
  } catch (err) {
    evSetError(`Error: ${(err as Error).message}`);
  } finally {
    if (btn) btn.textContent = 'Save';
    evUpdateDirtyUI();
  }
}

// ---------------------------------------------------------------------------
// Activate event
// ---------------------------------------------------------------------------

async function evHandleActivate(): Promise<void> {
  const session = evSession();
  if (!session || !evFormState.id) return;

  if (!confirm(`Activate "${evFormState.name}"? The currently active event (if any) will be deactivated.`)) return;

  const btn = document.getElementById('ev-activate-btn') as HTMLButtonElement | null;
  if (btn) { btn.disabled = true; btn.textContent = 'Activating…'; }

  try {
    const result = await evApi().setActive(session.token, evFormState.id);
    if (result.success) {
      if (btn) btn.style.display = 'none';
      await evLoad();
      // Refresh dashboard banner to reflect newly active event
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const refreshDash = (window as any).refreshDashboard as (() => void) | undefined;
      if (typeof refreshDash === 'function') refreshDash();
    } else {
      alert(`Activation failed: ${result.error}`);
    }
  } catch (err) {
    alert(`Activation error: ${(err as Error).message}`);
  } finally {
    if (btn) { btn.disabled = false; btn.textContent = 'Activate'; }
  }
}

// ---------------------------------------------------------------------------
// Cancel
// ---------------------------------------------------------------------------

function evHandleCancel(): void {
  evSetError('');
  if (!evFormState.id) {
    // New event — discard and hide form
    evSelectedEventId = null;
    evFormState = evBlankState();
    evFormSnapshot = null;
    const formCol = document.getElementById('ev-form-col');
    const emptyState = document.getElementById('ev-empty-state');
    if (formCol) formCol.style.display = 'none';
    if (emptyState) emptyState.style.display = 'flex';
    evRenderEventList();
  } else {
    // Existing event — revert to last saved state
    const ev = evAllEvents.find((e) => e.id === evFormState.id);
    if (ev) evLoadEventIntoForm(ev);
  }
}

// ---------------------------------------------------------------------------
// Initialization
// ---------------------------------------------------------------------------

function setupEventsSubTab(): void {
  // Sub-tab button
  document.getElementById('settings-subtab-events')?.addEventListener('click', activateEventsPanel);

  // New Event button
  document.getElementById('ev-new-btn')?.addEventListener('click', () => {
    evSelectedEventId = null;
    evActiveLogo = 0;
    evFormState = evBlankState();
    if (evAllMovements.length > 0) {
      evFormState.assignedMovementIds = [evAllMovements[0].id];
    }
    evActivateLogoTab(0);
    evShowForm(false);
    evRenderEventList();
  });

  // Form action buttons
  document.getElementById('ev-save-btn')?.addEventListener('click', () => { void evHandleSaveDraft(); });
  document.getElementById('ev-activate-btn')?.addEventListener('click', () => { void evHandleActivate(); });
  document.getElementById('ev-cancel-btn')?.addEventListener('click', evHandleCancel);

  // Event Name → slug preview + dirty check
  document.getElementById('ev-field-name')?.addEventListener('input', () => {
    evUpdateSlugPreview();
    evUpdateDirtyUI();
  });

  // Other scalar fields — dirty check only
  document.getElementById('ev-field-duration')?.addEventListener('input', evUpdateDirtyUI);
  document.getElementById('ev-field-slowmo')?.addEventListener('input', evUpdateDirtyUI);
  document.getElementById('ev-field-repeat')?.addEventListener('change', evUpdateDirtyUI);

  // Horizontal logo tabs (in the right panel)
  document.querySelectorAll<HTMLElement>('.ev-logo-tab').forEach((btn, i) => {
    btn.addEventListener('click', () => evActivateLogoTab(i));
  });

  // Vertical L1/L2/L3 tab strip (synced with horizontal tabs)
  document.querySelectorAll<HTMLElement>('.ev-logo-vtab').forEach((btn) => {
    btn.addEventListener('click', () => {
      const idx = parseInt(btn.dataset.logo ?? '0', 10);
      evActivateLogoTab(idx);
    });
  });

  // Logo asset dropdowns
  for (let i = 0; i < 3; i++) {
    document.getElementById(`ev-logo${i}-asset`)?.addEventListener('change', (e) => {
      evFormState.logos[i].path = (e.target as HTMLSelectElement).value || null;
      evDrawCanvas();
      evUpdateDirtyUI();
    });

    (['x', 'y', 'w', 'h'] as const).forEach((coord) => {
      document.getElementById(`ev-logo${i}-${coord}`)?.addEventListener('input', () => {
        evSyncLogoStateFromInputs(i);
        evUpdateDirtyUI();
      });
    });
  }

  // Music dropdown
  document.getElementById('ev-field-music')?.addEventListener('change', (e) => {
    evFormState.musicPath = (e.target as HTMLSelectElement).value || null;
    evUpdateDirtyUI();
  });

  // Canvas events
  const canvas = document.getElementById('ev-canvas') as HTMLCanvasElement | null;
  if (canvas) {
    canvas.addEventListener('mousedown', evOnCanvasMouseDown);
    canvas.addEventListener('mousemove', evOnCanvasMouseMove);
    canvas.addEventListener('mouseup', evOnCanvasMouseUp);
    canvas.addEventListener('mouseleave', evOnCanvasMouseUp);
  }

  // Redraw canvas when its area is resized
  const canvasArea = document.getElementById('ev-canvas-area');
  if (canvasArea && typeof ResizeObserver !== 'undefined') {
    new ResizeObserver(() => evDrawCanvas()).observe(canvasArea);
  }
}

// Expose for dashboard.ts
// eslint-disable-next-line @typescript-eslint/no-explicit-any
(window as any).setupEventsSubTab = setupEventsSubTab;
