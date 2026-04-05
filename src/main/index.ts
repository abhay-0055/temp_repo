import { app } from 'electron';
import { initDb } from './services/db';
import { logger } from './services/logger';
import { startWebhookServer } from './services/webhook-server';
import { startHardwarePolling, stopHardwarePolling } from './services/hardware-status';
import { initSessionManager } from './services/session-manager';
import { registerIpcHandlers } from './ipc';
import { createOperatorWindow, getOperatorWindow } from './windows';

// Set app name before anything reads getPath('userData'), so the path is
// ~/.config/videobooth/ rather than ~/.config/Electron/ when launched via
// `npx electron dist/main/index.js` during development.
app.name = 'videobooth';

const MODULE = 'Main';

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
    logger.error(MODULE, 'Failed to initialise database', {
      error: err instanceof Error ? err.message : String(err),
    });
  }

  try {
    await startWebhookServer();
  } catch (err) {
    logger.error(MODULE, 'Failed to start webhook server', {
      error: err instanceof Error ? err.message : String(err),
    });
  }

  initSessionManager();
  logger.info(MODULE, 'Session manager initialised');

  startHardwarePolling();
  logger.info(MODULE, 'Hardware status polling started');

  createOperatorWindow();
  logger.info(MODULE, 'Operator window created');
  // Kiosk window is created on demand via the Open Kiosk button (KIOSK_OPEN handler).
}

app.whenReady().then(onReady).catch((err) => {
  console.error('Fatal error during app startup:', err);
  app.quit();
});

app.on('window-all-closed', () => {
  stopHardwarePolling();
  // On macOS, apps stay in the dock until explicitly quit
  if (process.platform !== 'darwin') app.quit();
});

app.on('activate', () => {
  // Re-create the operator window if the dock icon is clicked (macOS)
  if (!getOperatorWindow()) {
    createOperatorWindow();
  }
});
