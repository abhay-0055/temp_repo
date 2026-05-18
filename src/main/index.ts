import { app, protocol } from 'electron';
import * as path from 'path';
import { createReadStream, statSync } from 'fs';
import { Readable } from 'stream';
import { initDb } from './services/db';
import { logger } from './services/logger';
import { startWebhookServer } from './services/webhook-server';
import { startHardwarePolling, stopHardwarePolling } from './services/hardware-status';
import { initSessionManager } from './services/session-manager';
import { startTunnel, stopTunnel } from './services/tunnel-service';
import { registerIpcHandlers } from './ipc';
import { createOperatorWindow, getOperatorWindow } from './windows';

// Register the asset:// scheme before the app is ready so Electron allows it
// in CSP and the renderer can use it for logo/music display.
protocol.registerSchemesAsPrivileged([
  { scheme: 'asset', privileges: { standard: true, secure: true, supportFetchAPI: true } },
]);

// Set app name before anything reads getPath('userData'), so the path is
// ~/.config/videobooth/ rather than ~/.config/Electron/ when launched via
// `npx electron dist/main/index.js` during development.
app.name = 'videobooth';

// On Linux, safeStorage requires GNOME Keyring or KWallet. Fall back to the
// Chromium "basic" password store so safeStorage.isEncryptionAvailable()
// returns true in environments without a running keyring service.
if (process.platform === 'linux') {
  app.commandLine.appendSwitch('password-store', 'basic');
}

const MODULE = 'Main';

// ---------------------------------------------------------------------------
// App lifecycle
// ---------------------------------------------------------------------------

async function onReady(): Promise<void> {
  logger.init();
  logger.info(MODULE, 'App ready — initialising services');

  // Serve asset files (logos, music, movement-previews) via asset://<subdir>/<filename>.
  // Uses a custom Range-aware handler so <video> elements stream correctly.
  // The raw filesystem path is never sent to the renderer — it only sees
  // the asset:// URL. path.basename() prevents path traversal.
  const MIME_MAP: Record<string, string> = {
    '.mp4': 'video/mp4',
    '.gif': 'image/gif',
    '.png': 'image/png',
    '.jpg': 'image/jpeg',
    '.jpeg': 'image/jpeg',
    '.webp': 'image/webp',
    '.mp3': 'audio/mpeg',
  };
  protocol.handle('asset', (request) => {
    const url      = new URL(request.url);
    const subdir   = url.hostname;
    const filename = path.basename(decodeURIComponent(url.pathname.slice(1)));
    const filePath = path.join(app.getPath('userData'), 'assets', subdir, filename);
    const mime     = MIME_MAP[path.extname(filename).toLowerCase()] ?? 'application/octet-stream';

    try {
      const stat       = statSync(filePath);
      const rangeHdr   = request.headers.get('range');
      if (rangeHdr) {
        const m      = /bytes=(\d*)-(\d*)/.exec(rangeHdr);
        const start  = (m && m[1]) ? parseInt(m[1], 10) : 0;
        const end    = (m && m[2]) ? parseInt(m[2], 10) : stat.size - 1;
        const length = end - start + 1;
        return new Response(
          Readable.toWeb(createReadStream(filePath, { start, end })) as ReadableStream,
          {
            status: 206,
            headers: {
              'Content-Type':  mime,
              'Content-Length': String(length),
              'Content-Range':  `bytes ${start}-${end}/${stat.size}`,
              'Accept-Ranges':  'bytes',
            },
          },
        );
      }
      return new Response(
        Readable.toWeb(createReadStream(filePath)) as ReadableStream,
        {
          status: 200,
          headers: {
            'Content-Type':  mime,
            'Content-Length': String(stat.size),
            'Accept-Ranges':  'bytes',
          },
        },
      );
    } catch {
      return new Response('Asset not found', { status: 404 });
    }
  });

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

  // Start Cloudflare tunnel if credentials are already configured (non-fatal).
  // Rejects only when cloudflared binary is not on PATH; status updates live
  // via HW_STATUS_UPDATE as the tunnel connects asynchronously.
  startTunnel().catch((err) => {
    logger.error(MODULE, 'Cloudflare tunnel auto-start failed', {
      error: err instanceof Error ? err.message : String(err),
    });
  });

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

app.on('will-quit', () => {
  // Kill the cloudflared child process on app exit to avoid zombie processes.
  void stopTunnel();
  stopHardwarePolling();
});

app.on('window-all-closed', () => {
  // On macOS, apps stay in the dock until explicitly quit
  if (process.platform !== 'darwin') app.quit();
});

app.on('activate', () => {
  // Re-create the operator window if the dock icon is clicked (macOS)
  if (!getOperatorWindow()) {
    createOperatorWindow();
  }
});
