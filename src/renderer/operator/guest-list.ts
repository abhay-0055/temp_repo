/**
 * Guest List renderer script — FR-13 (Admin only).
 * Script-mode TypeScript (no import/export) — compiled to plain browser JS by tsc.
 *
 * Exposes `setupGuestListTab()` on window for dashboard.ts to call after login.
 */

// ---------------------------------------------------------------------------
// Local type declarations (mirrors shared/types.ts — no imports in script mode)
// ---------------------------------------------------------------------------

interface GuestSessionRow {
  id: number;
  guestName: string;
  guestPhone: string;
  eventId: number;
  eventName: string;
  movementId: number;
  movementName: string;
  timestamp: string;
  videoPath: string;
  deliveryStatus: string;
  whatsappMessageId: string | null;
  createdAt: string;
}

interface PaginatedSessions {
  rows: GuestSessionRow[];
  total: number;
  page: number;
  pageSize: number;
}

interface FilterOption { id: number; name: string; }

interface GuestListFilterData {
  events: FilterOption[];
  movements: FilterOption[];
}

interface GuestSessionFilters {
  token: string;
  search?: string;
  eventId?: number;
  movementId?: number;
  status?: string;
  page?: number;
  pageSize?: number;
}

interface VbSession { token: string; role: string; }

interface GuestListBridge {
  getFilterData(token: string): Promise<GuestListFilterData>;
  getSessions(filters: GuestSessionFilters): Promise<PaginatedSessions>;
  resendVideo(token: string, sessionId: number): Promise<{ success: boolean; error?: string }>;
  deleteSession(token: string, sessionId: number): Promise<{ success: boolean; error?: string }>;
  exportPdf(token: string, filters: Omit<GuestSessionFilters, 'token' | 'page' | 'pageSize'>): Promise<{ success: boolean; filePath?: string; error?: string }>;
}

// ---------------------------------------------------------------------------
// Accessors
// ---------------------------------------------------------------------------

// eslint-disable-next-line @typescript-eslint/no-explicit-any
function glApi(): GuestListBridge { return (window as any).videobooth.guestList as GuestListBridge; }
// eslint-disable-next-line @typescript-eslint/no-explicit-any
function vbSession(): VbSession | null { return (window as any)._vbSession as VbSession | null; }

// ---------------------------------------------------------------------------
// State
// ---------------------------------------------------------------------------

const PAGE_SIZE = 20;

let currentPage = 1;
let currentTotal = 0;
let activeFilters: Omit<GuestSessionFilters, 'token' | 'page' | 'pageSize'> = {};

// ---------------------------------------------------------------------------
// DOM helpers
// ---------------------------------------------------------------------------

function glEl<T extends HTMLElement>(id: string): T {
  const e = document.getElementById(id);
  if (!e) throw new Error(`GuestList: element #${id} not found`);
  return e as T;
}

function escHtml(s: string): string {
  return String(s)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function maskPhone(phone: string): string {
  if (phone.length <= 8) return phone;
  return `${phone.slice(0, 4)} *** ${phone.slice(-4)}`;
}

function formatTs(iso: string): string {
  try {
    return new Date(iso).toLocaleString();
  } catch {
    return iso;
  }
}

function statusBadge(status: string): string {
  const map: Record<string, { cls: string; label: string }> = {
    success:   { cls: 'badge-delivered', label: 'DELIVERED' },
    failed:    { cls: 'badge-failed',    label: 'FAILED' },
    pending:   { cls: 'badge-pending',   label: 'PENDING' },
  };
  const s = map[status] ?? { cls: 'badge-pending', label: status.toUpperCase() };
  return `<span class="gl-badge ${s.cls}">${s.label}</span>`;
}

// ---------------------------------------------------------------------------
// Tab switching
// ---------------------------------------------------------------------------

function switchToDashboard(): void {
  const dashTab = document.getElementById('tab-dashboard');
  const glTab = document.getElementById('tab-guest-list');
  const navDash = document.getElementById('nav-tab-dashboard');
  const navGl = document.getElementById('nav-tab-guest-list');
  if (dashTab) dashTab.style.display = '';
  if (glTab) glTab.style.display = 'none';
  if (navDash) { navDash.classList.add('active'); navDash.setAttribute('aria-selected', 'true'); }
  if (navGl) { navGl.classList.remove('active'); navGl.setAttribute('aria-selected', 'false'); }
}

function switchToGuestList(): void {
  const dashTab = document.getElementById('tab-dashboard');
  const glTab = document.getElementById('tab-guest-list');
  const navDash = document.getElementById('nav-tab-dashboard');
  const navGl = document.getElementById('nav-tab-guest-list');
  if (dashTab) dashTab.style.display = 'none';
  if (glTab) glTab.style.display = 'flex';
  if (navDash) { navDash.classList.remove('active'); navDash.setAttribute('aria-selected', 'false'); }
  if (navGl) { navGl.classList.add('active'); navGl.setAttribute('aria-selected', 'true'); }
  void loadPage(1);
}

// ---------------------------------------------------------------------------
// Filter data (event + movement dropdowns)
// ---------------------------------------------------------------------------

async function loadFilterData(): Promise<void> {
  const session = vbSession();
  if (!session) return;
  try {
    const data = await glApi().getFilterData(session.token);
    populateSelect('gl-filter-event', data.events);
    populateSelect('gl-filter-movement', data.movements);
  } catch (err) {
    console.error('Failed to load guest list filter data:', err);
  }
}

function populateSelect(id: string, options: FilterOption[]): void {
  const sel = document.getElementById(id) as HTMLSelectElement | null;
  if (!sel) return;
  // Keep the first "All" option, clear the rest
  while (sel.options.length > 1) sel.remove(1);
  for (const opt of options) {
    const o = document.createElement('option');
    o.value = String(opt.id);
    o.textContent = opt.name;
    sel.appendChild(o);
  }
}

// ---------------------------------------------------------------------------
// Data loading
// ---------------------------------------------------------------------------

async function loadPage(page: number): Promise<void> {
  const session = vbSession();
  if (!session) return;

  setTableLoading(true);

  try {
    const result = await glApi().getSessions({
      token: session.token,
      ...activeFilters,
      page,
      pageSize: PAGE_SIZE,
    });

    currentPage = result.page;
    currentTotal = result.total;
    renderTable(result.rows);
    renderPagination();
  } catch (err) {
    console.error('Failed to load guest sessions:', err);
    renderTableError('Failed to load sessions. Check the log for details.');
  } finally {
    setTableLoading(false);
  }
}

// ---------------------------------------------------------------------------
// Table rendering
// ---------------------------------------------------------------------------

function setTableLoading(loading: boolean): void {
  const tbody = document.getElementById('gl-tbody');
  if (!tbody) return;
  if (loading) {
    tbody.innerHTML = '<tr><td colspan="6" class="gl-cell-empty">Loading…</td></tr>';
  }
}

function renderTableError(msg: string): void {
  const tbody = document.getElementById('gl-tbody');
  if (!tbody) return;
  tbody.innerHTML = `<tr><td colspan="6" class="gl-cell-empty gl-cell-error">${escHtml(msg)}</td></tr>`;
}

function renderTable(rows: GuestSessionRow[]): void {
  const tbody = document.getElementById('gl-tbody');
  if (!tbody) return;

  if (rows.length === 0) {
    tbody.innerHTML = '<tr><td colspan="6" class="gl-cell-empty">No sessions found</td></tr>';
    return;
  }

  tbody.innerHTML = rows
    .map((r) => {
      const phone = escHtml(maskPhone(r.guestPhone));
      const ts = escHtml(formatTs(r.timestamp));
      return (
        `<tr data-id="${r.id}" data-video="${escHtml(r.videoPath)}">` +
        `<td class="gl-td">${escHtml(r.guestName)}</td>` +
        `<td class="gl-td gl-td-mono">${phone}</td>` +
        `<td class="gl-td">${escHtml(r.movementName)}</td>` +
        `<td class="gl-td gl-td-ts">${ts}</td>` +
        `<td class="gl-td">${statusBadge(r.deliveryStatus)}</td>` +
        `<td class="gl-td gl-td-actions">` +
        `<button class="gl-action-btn gl-play-btn" data-id="${r.id}" data-video="${escHtml(r.videoPath)}" title="Play video">&#9654;</button>` +
        `<button class="gl-action-btn gl-resend-btn" data-id="${r.id}" title="Resend via WhatsApp">Resend</button>` +
        `<button class="gl-action-btn gl-delete-btn" data-id="${r.id}" title="Delete session record">Delete</button>` +
        `</td>` +
        `</tr>`
      );
    })
    .join('');

  // Attach row action handlers
  tbody.querySelectorAll<HTMLButtonElement>('.gl-play-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      const video = btn.dataset.video ?? '';
      if (video) openVideoPlayer(video);
    });
  });

  tbody.querySelectorAll<HTMLButtonElement>('.gl-resend-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      const id = parseInt(btn.dataset.id ?? '0', 10);
      if (id) void handleResend(id, btn);
    });
  });

  tbody.querySelectorAll<HTMLButtonElement>('.gl-delete-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      const id = parseInt(btn.dataset.id ?? '0', 10);
      if (id) void handleDelete(id);
    });
  });
}

// ---------------------------------------------------------------------------
// Pagination
// ---------------------------------------------------------------------------

function renderPagination(): void {
  const totalPages = Math.max(1, Math.ceil(currentTotal / PAGE_SIZE));
  const start = currentTotal === 0 ? 0 : (currentPage - 1) * PAGE_SIZE + 1;
  const end = Math.min(currentPage * PAGE_SIZE, currentTotal);

  const info = document.getElementById('gl-page-info');
  if (info) info.textContent = `Showing ${start}–${end} of ${currentTotal}`;

  const prevBtn = document.getElementById('gl-prev-btn') as HTMLButtonElement | null;
  const nextBtn = document.getElementById('gl-next-btn') as HTMLButtonElement | null;
  if (prevBtn) prevBtn.disabled = currentPage <= 1;
  if (nextBtn) nextBtn.disabled = currentPage >= totalPages;
}

// ---------------------------------------------------------------------------
// Actions
// ---------------------------------------------------------------------------

async function handleResend(sessionId: number, btn: HTMLButtonElement): Promise<void> {
  const session = vbSession();
  if (!session) return;

  const orig = btn.textContent ?? 'Resend';
  btn.disabled = true;
  btn.textContent = '…';

  try {
    const result = await glApi().resendVideo(session.token, sessionId);
    if (result.success) {
      btn.textContent = 'Sent!';
      setTimeout(() => {
        btn.textContent = orig;
        btn.disabled = false;
      }, 2000);
    } else {
      alert(`Resend failed: ${result.error ?? 'Unknown error'}`);
      btn.textContent = orig;
      btn.disabled = false;
    }
  } catch (err) {
    alert(`Resend error: ${(err as Error).message}`);
    btn.textContent = orig;
    btn.disabled = false;
  }
}

async function handleDelete(sessionId: number): Promise<void> {
  if (!confirm('Delete this session record? This cannot be undone.')) return;

  const session = vbSession();
  if (!session) return;

  try {
    const result = await glApi().deleteSession(session.token, sessionId);
    if (result.success) {
      void loadPage(currentPage);
    } else {
      alert(`Delete failed: ${result.error ?? 'Unknown error'}`);
    }
  } catch (err) {
    alert(`Delete error: ${(err as Error).message}`);
  }
}

async function handleExportPdf(): Promise<void> {
  const session = vbSession();
  if (!session) return;

  const exportBtn = document.getElementById('gl-export-btn') as HTMLButtonElement | null;
  if (exportBtn) { exportBtn.disabled = true; exportBtn.textContent = 'Exporting…'; }

  try {
    const result = await glApi().exportPdf(session.token, activeFilters);
    if (!result.success && result.error) {
      alert(`Export failed: ${result.error}`);
    }
  } catch (err) {
    alert(`Export error: ${(err as Error).message}`);
  } finally {
    if (exportBtn) { exportBtn.disabled = false; exportBtn.textContent = 'Export PDF'; }
  }
}

// ---------------------------------------------------------------------------
// Video player modal
// ---------------------------------------------------------------------------

function openVideoPlayer(videoPath: string): void {
  const modal = document.getElementById('gl-video-modal');
  const video = document.getElementById('gl-video-player') as HTMLVideoElement | null;
  if (!modal || !video) return;

  // Build a file:// URL (works on all OS with absolute paths)
  video.src = videoPath.startsWith('file://') ? videoPath : `file://${videoPath}`;
  modal.style.display = 'flex';
  void video.play().catch(() => { /* user interaction not required for auto-play in Electron */ });
}

function closeVideoPlayer(): void {
  const modal = document.getElementById('gl-video-modal');
  const video = document.getElementById('gl-video-player') as HTMLVideoElement | null;
  if (video) { video.pause(); video.src = ''; }
  if (modal) modal.style.display = 'none';
}

// ---------------------------------------------------------------------------
// Filter handling
// ---------------------------------------------------------------------------

function readFilters(): Omit<GuestSessionFilters, 'token' | 'page' | 'pageSize'> {
  const search = (document.getElementById('gl-search') as HTMLInputElement | null)?.value.trim() ?? '';
  const eventId = parseInt((document.getElementById('gl-filter-event') as HTMLSelectElement | null)?.value ?? '0', 10) || undefined;
  const movementId = parseInt((document.getElementById('gl-filter-movement') as HTMLSelectElement | null)?.value ?? '0', 10) || undefined;
  const status = (document.getElementById('gl-filter-status') as HTMLSelectElement | null)?.value ?? 'all';
  return {
    ...(search ? { search } : {}),
    ...(eventId ? { eventId } : {}),
    ...(movementId ? { movementId } : {}),
    ...(status && status !== 'all' ? { status } : {}),
  };
}

// ---------------------------------------------------------------------------
// Initialization (called by dashboard.ts after login)
// ---------------------------------------------------------------------------

function setupGuestListTab(): void {
  const session = vbSession();
  const isAdmin = session?.role === 'admin';

  const glNavTab = document.getElementById('nav-tab-guest-list');
  const dashNavTab = document.getElementById('nav-tab-dashboard');

  // Hide Guest List tab entirely for non-admins
  if (glNavTab) {
    glNavTab.style.display = isAdmin ? '' : 'none';
  }

  if (!isAdmin) return;

  // Tab click handlers
  if (dashNavTab) {
    dashNavTab.addEventListener('click', switchToDashboard);
  }
  if (glNavTab) {
    glNavTab.addEventListener('click', () => {
      switchToGuestList();
      // Load filter data lazily on first activation
      void loadFilterData();
    });
  }

  // Search & filter event listeners
  const searchInput = document.getElementById('gl-search') as HTMLInputElement | null;
  if (searchInput) {
    let debounceTimer = 0;
    searchInput.addEventListener('input', () => {
      clearTimeout(debounceTimer);
      debounceTimer = window.setTimeout(() => {
        activeFilters = readFilters();
        void loadPage(1);
      }, 300);
    });
  }

  const filterIds = ['gl-filter-event', 'gl-filter-movement', 'gl-filter-status'];
  for (const fid of filterIds) {
    document.getElementById(fid)?.addEventListener('change', () => {
      activeFilters = readFilters();
      void loadPage(1);
    });
  }

  // Pagination
  document.getElementById('gl-prev-btn')?.addEventListener('click', () => {
    if (currentPage > 1) void loadPage(currentPage - 1);
  });
  document.getElementById('gl-next-btn')?.addEventListener('click', () => {
    void loadPage(currentPage + 1);
  });

  // Export PDF
  document.getElementById('gl-export-btn')?.addEventListener('click', () => {
    void handleExportPdf();
  });

  // Video modal close
  document.getElementById('gl-modal-close')?.addEventListener('click', closeVideoPlayer);
  document.getElementById('gl-video-modal')?.addEventListener('click', (e) => {
    if ((e.target as HTMLElement).id === 'gl-video-modal') closeVideoPlayer();
  });
}

// Expose for dashboard.ts to call after login
// eslint-disable-next-line @typescript-eslint/no-explicit-any
(window as any).setupGuestListTab = setupGuestListTab;
