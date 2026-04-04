/**
 * Window factory and reference store.
 * Kept separate from index.ts so that IPC handlers can access window
 * references without creating a circular import with the app entry point.
 */
import { BrowserWindow } from 'electron';
import * as path from 'path';
import { IpcChannels } from '../shared/ipc-channels';

const PRELOAD_PATH = path.join(__dirname, 'preload.js');

let operatorWindow: BrowserWindow | null = null;
let kioskWindow: BrowserWindow | null = null;

// ---------------------------------------------------------------------------
// Factories
// ---------------------------------------------------------------------------

export function createOperatorWindow(): BrowserWindow {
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
    // No active operator session remains — close the kiosk if it is open.
    if (kioskWindow && !kioskWindow.isDestroyed()) {
      kioskWindow.close();
    }
  });

  operatorWindow = win;
  return win;
}

export function createKioskWindow(): BrowserWindow {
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
    // Notify the operator renderer so it can re-enable the Open Kiosk button.
    if (operatorWindow && !operatorWindow.isDestroyed()) {
      operatorWindow.webContents.send(IpcChannels.KIOSK_CLOSED);
    }
  });

  kioskWindow = win;
  return win;
}

/** Returns existing kiosk window (showing it if hidden) or creates a new one. */
export function getOrCreateKioskWindow(): BrowserWindow {
  if (kioskWindow && !kioskWindow.isDestroyed()) {
    kioskWindow.show();
    return kioskWindow;
  }
  return createKioskWindow();
}

// ---------------------------------------------------------------------------
// Getters
// ---------------------------------------------------------------------------

export function getOperatorWindow(): BrowserWindow | null { return operatorWindow; }
export function getKioskWindow(): BrowserWindow | null { return kioskWindow; }
