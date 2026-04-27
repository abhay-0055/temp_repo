/**
 * Kiosk renderer — 5-screen state machine driven by IPC events from main process.
 * Script-mode TypeScript (no import/export) — compiled to plain browser JS by tsc.
 *
 * DEV TESTING: press ` (backtick) to toggle the dev overlay, then use the
 * buttons (or number keys 1-6) to jump to any screen with stub data.
 */

// ---------------------------------------------------------------------------
// Local types (no imports in script mode)
// ---------------------------------------------------------------------------

type KioskScreen = 'qr-home' | 'movement-preview' | 'get-ready' | 'countdown' | 'recording' | 'video-preview';

interface MovementStub {
  id: number;
  name: string;
  durationS: number | null;
  previewAssetPath: string | null;
}

interface MovementPreviewPayload {
  movements: MovementStub[];
}

interface CountdownStartPayload {
  movementName: string;
}

interface RecordingStartPayload {
  durationS: number;
}

interface VideoPreviewPayload {
  videoPath: string;
  guestName: string;
  deliveryStatus: 'pending' | 'success' | 'error';
  errorMessage?: string;
}

// ---------------------------------------------------------------------------
// Stub data for dev testing
// ---------------------------------------------------------------------------

const STUB_MOVEMENTS: MovementStub[] = [
  { id: 1, name: 'Wave',  durationS: 30, previewAssetPath: null },
  { id: 2, name: 'Spin',  durationS: 30, previewAssetPath: null },
  { id: 3, name: 'Walk',  durationS: 30, previewAssetPath: null },
];

// ---------------------------------------------------------------------------
// State
// ---------------------------------------------------------------------------

let currentScreen: KioskScreen = 'qr-home';
let devPanelVisible = false;

let getReadyTimer: ReturnType<typeof setTimeout> | null = null;
let countdownInterval: ReturnType<typeof setInterval> | null = null;
let recordingInterval: ReturnType<typeof setInterval> | null = null;
let resetInterval: ReturnType<typeof setInterval> | null = null;

let countdownValue = 3;
let recordingDurationS = 8;
let recordingElapsedS = 0;
let resetSecondsLeft = 8;

// ---------------------------------------------------------------------------
// Utility
// ---------------------------------------------------------------------------

function kioskEl<T extends HTMLElement>(id: string): T {
  const e = document.getElementById(id);
  if (!e) throw new Error(`Kiosk: element #${id} not found`);
  return e as T;
}

function clearAllTimers(): void {
  if (getReadyTimer !== null)    { clearTimeout(getReadyTimer);      getReadyTimer = null; }
  if (countdownInterval !== null) { clearInterval(countdownInterval); countdownInterval = null; }
  if (recordingInterval !== null) { clearInterval(recordingInterval); recordingInterval = null; }
  if (resetInterval !== null)     { clearInterval(resetInterval);     resetInterval = null; }
}

function pad2(n: number): string {
  return String(n).padStart(2, '0');
}

function formatTime(totalS: number): string {
  const m = Math.floor(totalS / 60);
  const s = totalS % 60;
  return `${pad2(m)}:${pad2(s)}`;
}

// ---------------------------------------------------------------------------
// Screen transitions  (< 200 ms — well within the 500 ms NFR requirement)
// ---------------------------------------------------------------------------

function transitionTo(screen: KioskScreen): void {
  clearAllTimers();

  // Stop the preview video whenever we leave the video-preview screen.
  // Without this the hidden <video loop> element keeps playing audio.
  if (screen !== 'video-preview') {
    const videoEl = document.getElementById('preview-video') as HTMLVideoElement | null;
    if (videoEl) {
      videoEl.pause();
      videoEl.removeAttribute('src');
      videoEl.load(); // flush the media pipeline
    }
  }

  document.querySelectorAll<HTMLElement>('.screen').forEach((s) => {
    s.classList.remove('active');
  });
  const target = document.getElementById(`screen-${screen}`);
  if (target) target.classList.add('active');
  currentScreen = screen;
}

// ---------------------------------------------------------------------------
// Screen 1 — QR Home
// ---------------------------------------------------------------------------

function showQrHome(): void {
  transitionTo('qr-home');
}

async function loadActiveEventTitle(): Promise<void> {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const api = (window as any).videobooth?.kiosk;
  if (!api?.getActiveEvent) return;
  try {
    const result: { name: string | null } = await api.getActiveEvent();
    if (result.name) {
      const titleEl = document.getElementById('qr-event-title');
      if (titleEl) titleEl.textContent = result.name;
    }
  } catch {
    // Non-fatal — keep the fallback title
  }
}

// ---------------------------------------------------------------------------
// Screen 2 — Movement Preview
// ---------------------------------------------------------------------------

const CARD_ACCENTS = ['#3b82f6', '#8b5cf6', '#ec4899', '#0ea5e9', '#f59e0b', '#10b981'];

function renderMovementCards(movements: MovementStub[]): void {
  const container = kioskEl('movement-cards');
  container.innerHTML = '';

  movements.forEach((m, i) => {
    const accent = CARD_ACCENTS[i % CARD_ACCENTS.length];
    const duration = m.durationS !== null ? `${m.durationS} s` : '—';

    const card = document.createElement('div');
    card.className = 'movement-card';
    card.style.borderColor = accent;
    card.innerHTML =
      `<div class="card-badge" style="background:${accent}"><span>${i + 1}</span></div>` +
      `<div class="card-preview">` +
        (m.previewAssetPath
          ? `<video src="${kioskEscapeAttr(m.previewAssetPath)}" autoplay loop muted playsinline></video>`
          : `<div class="preview-placeholder"><span style="color:${accent};font-size:2rem;">▶</span><p>loop preview</p></div>`) +
      `</div>` +
      `<div class="card-info">` +
        `<p class="card-name">${kioskEscapeHtml(m.name)}</p>` +
        `<p class="card-duration">Duration: ${duration}</p>` +
      `</div>` +
      `<button class="card-select-btn" style="background:${accent};border-color:${accent}" data-movement-name="${kioskEscapeAttr(m.name)}">` +
        `Select ${kioskEscapeHtml(m.name)}` +
      `</button>`;

    card.querySelector('.card-select-btn')!.addEventListener('click', () => {
      showGetReady(m.name);
    });

    container.appendChild(card);
  });
}

function showMovementPreview(movements: MovementStub[]): void {
  renderMovementCards(movements);
  transitionTo('movement-preview');
}

// ---------------------------------------------------------------------------
// Screen 3 — Get Ready  (auto-advances to Countdown after 3 s)
// ---------------------------------------------------------------------------

function showGetReady(movementName: string): void {
  const nameEl = document.getElementById('get-ready-movement-name');
  if (nameEl) nameEl.textContent = movementName;
  transitionTo('get-ready');

  getReadyTimer = setTimeout(() => {
    showCountdown();
  }, 3000);
}

// ---------------------------------------------------------------------------
// Screen 4 — Countdown  (3 → 2 → 1 at 1-second intervals)
// ---------------------------------------------------------------------------

function updateCountdownDisplay(value: number): void {
  const numEl = document.getElementById('countdown-number');
  if (numEl) numEl.textContent = String(value);
}

function showCountdown(): void {
  countdownValue = 3;
  updateCountdownDisplay(countdownValue);
  transitionTo('countdown');

  countdownInterval = setInterval(() => {
    countdownValue--;
    updateCountdownDisplay(countdownValue);
    if (countdownValue <= 0) {
      clearInterval(countdownInterval!);
      countdownInterval = null;
      // Await KIOSK_RECORDING_START from main process.
      // In dev mode, user presses 4 or the recording screen button.
    }
  }, 1000);
}

// ---------------------------------------------------------------------------
// Screen 5 — Recording Indicator
// ---------------------------------------------------------------------------

function updateRecordingDisplay(): void {
  const remaining = Math.max(0, recordingDurationS - recordingElapsedS);

  // Top bar elapsed / total
  const timerEl = document.getElementById('rec-timer');
  if (timerEl) timerEl.textContent = `${formatTime(recordingElapsedS)} / ${formatTime(recordingDurationS)}`;

  // Large remaining number
  const bigNumEl = document.getElementById('rec-remaining-number');
  if (bigNumEl) bigNumEl.textContent = String(remaining);

  // Progress bar (width % of elapsed)
  const progressEl = document.getElementById('rec-progress-fill');
  if (progressEl) {
    const pct = recordingDurationS > 0
      ? Math.min(100, (recordingElapsedS / recordingDurationS) * 100)
      : 0;
    (progressEl as HTMLElement).style.width = `${pct}%`;
  }
}

function showRecording(durationS: number): void {
  recordingDurationS = durationS;
  recordingElapsedS = 0;
  updateRecordingDisplay();
  transitionTo('recording');

  recordingInterval = setInterval(() => {
    recordingElapsedS++;
    updateRecordingDisplay();
    if (recordingElapsedS >= recordingDurationS) {
      clearInterval(recordingInterval!);
      recordingInterval = null;
      // Await KIOSK_VIDEO_PREVIEW from main process.
    }
  }, 1000);
}

// ---------------------------------------------------------------------------
// Screen 6 — Video Preview & Confirmation
// ---------------------------------------------------------------------------

function updateResetCountdown(value: number): void {
  const resetEl = document.getElementById('reset-countdown');
  if (resetEl) resetEl.textContent = `Auto reset in ${value}s`;
}

function showVideoPreview(data: VideoPreviewPayload): void {
  // Video element
  const videoEl = kioskEl<HTMLVideoElement>('preview-video');
  const placeholderEl = document.getElementById('video-placeholder');

  if (data.videoPath) {
    videoEl.src = data.videoPath;
    videoEl.style.display = 'block';
    if (placeholderEl) placeholderEl.style.display = 'none';
    videoEl.play().catch(() => { /* non-fatal */ });
  } else {
    videoEl.style.display = 'none';
    if (placeholderEl) placeholderEl.style.display = 'flex';
  }

  // Delivery status — must appear immediately regardless of video state
  const deliveryEl = document.getElementById('delivery-status');
  if (deliveryEl) {
    if (data.deliveryStatus === 'success') {
      deliveryEl.className = 'delivery-badge success';
      deliveryEl.innerHTML =
        `<span class="delivery-title">Delivered</span>` +
        `<span class="delivery-sub">WhatsApp sent successfully to ${kioskEscapeHtml(data.guestName)}</span>`;
    } else if (data.deliveryStatus === 'pending') {
      deliveryEl.className = 'delivery-badge pending';
      deliveryEl.innerHTML =
        `<span class="delivery-title">Sending…</span>` +
        `<span class="delivery-sub">WhatsApp delivery in progress</span>`;
    } else {
      deliveryEl.className = 'delivery-badge error';
      deliveryEl.innerHTML =
        `<span class="delivery-title">Delivery Failed</span>` +
        `<span class="delivery-sub">${kioskEscapeHtml(data.errorMessage ?? 'WhatsApp delivery failed')}</span>`;
    }
  }

  transitionTo('video-preview');

  // Show or hide the auto-reset box depending on whether delivery is final.
  // When still pending we don't know how long delivery will take, so we must
  // not start the countdown — it would navigate away before "success" arrives.
  const resetBox = document.querySelector('.vp-reset-box') as HTMLElement | null;

  if (data.deliveryStatus === 'pending') {
    if (resetBox) resetBox.style.display = 'none';
    // resetInterval stays null — the next KIOSK_VIDEO_PREVIEW (success/error)
    // will call showVideoPreview() again, clearing any old state and starting
    // the countdown at that point.
    return;
  }

  // Delivery is finalised (success or error) — show the reset countdown.
  if (resetBox) resetBox.style.display = '';
  resetSecondsLeft = 8;
  updateResetCountdown(resetSecondsLeft);

  resetInterval = setInterval(() => {
    resetSecondsLeft--;
    updateResetCountdown(resetSecondsLeft);
    if (resetSecondsLeft <= 0) {
      clearInterval(resetInterval!);
      resetInterval = null;
      showQrHome();
    }
  }, 1000);
}

// ---------------------------------------------------------------------------
// IPC listener setup (preload bridge)
// ---------------------------------------------------------------------------

function setupIpcListeners(): void {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const api = (window as any).videobooth?.kiosk;
  if (!api) return;

  api.onMovementPreview((payload: MovementPreviewPayload) => {
    showMovementPreview(payload.movements);
  });

  api.onCountdownStart((payload: CountdownStartPayload) => {
    showGetReady(payload.movementName);
  });

  api.onRecordingStart((payload: RecordingStartPayload) => {
    showRecording(payload.durationS);
  });

  api.onVideoPreview((payload: VideoPreviewPayload) => {
    showVideoPreview(payload);
  });

  api.onScreenChange((payload: { screen: string }) => {
    if (payload.screen === 'qr-home') showQrHome();
  });

  api.onActiveEventChanged((payload: { name: string }) => {
    const titleEl = document.getElementById('qr-event-title');
    if (titleEl) titleEl.textContent = payload.name;
  });
}

// ---------------------------------------------------------------------------
// Dev overlay
// ---------------------------------------------------------------------------

function toggleDevPanel(): void {
  devPanelVisible = !devPanelVisible;
  const panel = document.getElementById('dev-panel');
  if (panel) panel.classList.toggle('visible', devPanelVisible);
}

// ---------------------------------------------------------------------------
// HTML helpers (no innerHTML with untrusted input)
// ---------------------------------------------------------------------------

function kioskEscapeHtml(s: string): string {
  return s
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function kioskEscapeAttr(s: string): string {
  return s.replace(/"/g, '&quot;').replace(/'/g, '&#39;');
}

// ---------------------------------------------------------------------------
// Keyboard shortcuts
// ---------------------------------------------------------------------------

document.addEventListener('keydown', (e: KeyboardEvent) => {
  // Backtick toggles dev panel regardless of current state
  if (e.key === '`') {
    toggleDevPanel();
    return;
  }
});

// ---------------------------------------------------------------------------
// Dev button wiring (done after DOM is ready)
// ---------------------------------------------------------------------------

function wireDevButtons(): void {
  function btn(id: string, handler: () => void): void {
    const b = document.getElementById(id);
    if (b) b.addEventListener('click', handler);
  }

  // Movement preview "Go Back" link
  const backLink = document.getElementById('mv-back-link');
  if (backLink) backLink.addEventListener('click', () => showQrHome());

  btn('dev-btn-1', () => showQrHome());
  btn('dev-btn-2', () => showMovementPreview(STUB_MOVEMENTS));
  btn('dev-btn-3', () => showGetReady('Wave'));
  btn('dev-btn-4', () => showRecording(8));
  btn('dev-btn-5', () => showVideoPreview({
    videoPath: '',
    guestName: 'Alice',
    deliveryStatus: 'success',
  }));
  btn('dev-btn-6', () => showVideoPreview({
    videoPath: '',
    guestName: 'Bob',
    deliveryStatus: 'error',
    errorMessage: 'WhatsApp delivery failed',
  }));
  btn('dev-close', () => toggleDevPanel());
}

// ---------------------------------------------------------------------------
// Init
// ---------------------------------------------------------------------------

document.addEventListener('DOMContentLoaded', () => {
  setupIpcListeners();
  wireDevButtons();
  showQrHome();
  loadActiveEventTitle();

  const closeBtn = document.getElementById('kiosk-close-btn');
  if (closeBtn) closeBtn.addEventListener('click', () => window.close());
});
