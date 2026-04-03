import { app, BrowserWindow } from 'electron';
import * as path from 'path';
import { initDb } from './services/db';
import { logger } from './services/logger';
import { startWebhookServer } from './services/webhook-server';
import { registerIpcHandlers } from './ipc';

// Set app name before anything reads getPath('userData'), so the path is
// ~/.config/videobooth/ rather than ~/.config/Electron/ when launched via
// `npx electron dist/main/index.js` during development.
app.name = 'videobooth';

const MODULE = 'Main';
const PRELOAD_PATH = path.join(__dirname, 'preload.js');

let operatorWindow: BrowserWindow | null = null;
let kioskWindow: BrowserWindow | null = null;

// ---------------------------------------------------------------------------
// Window factories
// ---------------------------------------------------------------------------

function createOperatorWindow(): BrowserWindow {
  const win = new BrowserWindow({
    width: 1280,
    height: 800,
    minWidth: 1024,
    minHeight: 600,
    title: 'VideoBooth',
    webPreferences: {
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: false,
      preload: PRELOAD_PATH,
    },
  });

  win.loadFile(path.join(__dirname, '../renderer/operator/index.html'));

  win.on('closed', () => {
    operatorWindow = null;
  });

  return win;
}

function createKioskWindow(): BrowserWindow {
  const win = new BrowserWindow({
    width: 1080,
    height: 1920,
    title: 'VideoBooth — Kiosk',
    frame: false,
    fullscreenable: true,
    webPreferences: {
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: false,
      preload: PRELOAD_PATH,
    },
  });

  win.loadFile(path.join(__dirname, '../renderer/kiosk/index.html'));

  win.on('closed', () => {
    kioskWindow = null;
  });

  return win;
}

// ---------------------------------------------------------------------------
// App lifecycle
// ---------------------------------------------------------------------------

async function onReady(): Promise<void> {
  logger.init();
  logger.info(MODULE, 'App ready — initialising services');

  registerIpcHandlers();

  try {
    initDb();
    logger.success(MODULE, 'SQLite database initialised');
  } catch (err) {
    logger.error(MODULE, 'Failed to initialise database', { error: err instanceof Error ? err.message : String(err) });
  }

  try {
    await startWebhookServer();
  } catch (err) {
    logger.error(MODULE, 'Failed to start webhook server', { error: err instanceof Error ? err.message : String(err) });
  }

  operatorWindow = createOperatorWindow();
  logger.info(MODULE, 'Operator window created');

  kioskWindow = createKioskWindow();
  logger.info(MODULE, 'Kiosk window created');
}

app.whenReady().then(onReady).catch((err) => {
  console.error('Fatal error during app startup:', err);
  app.quit();
});

app.on('window-all-closed', () => {
  // On macOS, apps stay in the dock until explicitly quit
  if (process.platform !== 'darwin') app.quit();
});

app.on('activate', () => {
  // Re-create the operator window if the dock icon is clicked (macOS)
  if (operatorWindow === null) {
    operatorWindow = createOperatorWindow();
  }
});

// Expose window references for IPC handlers
export function getOperatorWindow(): BrowserWindow | null { return operatorWindow; }

export function getKioskWindow(): BrowserWindow {
  if (!kioskWindow) {
    kioskWindow = createKioskWindow();
  }
  return kioskWindow;
}
