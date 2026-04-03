import * as fs from 'fs';
import * as path from 'path';
import { app, BrowserWindow } from 'electron';
import type { LogEntry, LogSeverity } from '../../shared/types';
import { IpcChannels } from '../../shared/ipc-channels';

const LOG_MAX_BYTES = 5 * 1024 * 1024; // 5 MB per file before rotation
const LOG_MAX_FILES = 5;

let logDir: string;
let currentLogPath: string;

function ensureLogDir(): void {
  logDir = path.join(app.getPath('userData'), 'logs');
  fs.mkdirSync(logDir, { recursive: true });
  currentLogPath = path.join(logDir, 'videobooth.log');
}

function rotateLogs(): void {
  if (!fs.existsSync(currentLogPath)) return;
  const stat = fs.statSync(currentLogPath);
  if (stat.size < LOG_MAX_BYTES) return;

  for (let i = LOG_MAX_FILES - 1; i >= 1; i--) {
    const from = path.join(logDir, `videobooth.${i}.log`);
    const to = path.join(logDir, `videobooth.${i + 1}.log`);
    if (fs.existsSync(from)) fs.renameSync(from, to);
  }
  fs.renameSync(currentLogPath, path.join(logDir, 'videobooth.1.log'));
}

function broadcastToRenderers(entry: LogEntry): void {
  BrowserWindow.getAllWindows().forEach((win) => {
    if (!win.isDestroyed()) {
      win.webContents.send(IpcChannels.LOG_ENTRY, entry);
    }
  });
}

function writeToFile(entry: LogEntry): void {
  try {
    rotateLogs();
    const line = JSON.stringify(entry) + '\n';
    fs.appendFileSync(currentLogPath, line, 'utf8');
  } catch {
    // Never crash the app due to a logging failure
  }
}

function log(severity: LogSeverity, module: string, message: string, metadata?: Record<string, unknown>): void {
  const entry: LogEntry = {
    timestamp: new Date().toISOString(),
    severity,
    module,
    message,
    ...(metadata !== undefined && { metadata }),
  };

  // Always print to stdout in development
  if (!app.isPackaged) {
    const COLOURS: Record<LogSeverity, string> = { info: '\x1b[34m', success: '\x1b[32m', warning: '\x1b[33m', error: '\x1b[31m' };
    const colour = COLOURS[severity];
    console.log(`${colour}[${entry.severity.toUpperCase()}]\x1b[0m [${module}] ${message}`, metadata ?? '');
  }

  writeToFile(entry);
  broadcastToRenderers(entry);
}

export const logger = {
  init: ensureLogDir,
  info:    (module: string, message: string, metadata?: Record<string, unknown>) => log('info',    module, message, metadata),
  success: (module: string, message: string, metadata?: Record<string, unknown>) => log('success', module, message, metadata),
  warn:    (module: string, message: string, metadata?: Record<string, unknown>) => log('warning', module, message, metadata),
  error:   (module: string, message: string, metadata?: Record<string, unknown>) => log('error',   module, message, metadata),
};
