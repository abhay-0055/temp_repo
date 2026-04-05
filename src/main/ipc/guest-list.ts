/**
 * IPC handlers for FR-13 — Guest List (Admin only).
 * Covers: session listing with filters/pagination, video resend,
 * session deletion, PDF export, and filter dropdown data.
 */

import { ipcMain, IpcMainInvokeEvent, BrowserWindow, dialog } from 'electron';
import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';
import { IpcChannels } from '../../shared/ipc-channels';
import { getDb } from '../services/db';
import { requireRole } from '../services/auth';
import { sendVideoMessage } from '../services/whatsapp-service';
import { logger } from '../services/logger';
import type {
  GuestSessionFilters,
  GuestSessionRow,
  PaginatedSessions,
  GuestListFilterData,
} from '../../shared/types';

const MODULE = 'GuestList';

// ---------------------------------------------------------------------------
// DB row shapes
// ---------------------------------------------------------------------------

interface DbSessionRow {
  id: number;
  guest_name: string;
  guest_phone: string;
  event_id: number;
  event_name: string;
  movement_id: number;
  movement_name: string;
  timestamp: string;
  video_path: string;
  delivery_status: string;
  whatsapp_message_id: string | null;
  created_at: string;
}

interface DbCountRow { n: number; }
interface DbNamedRow { id: number; name: string; }
interface DbSessionStub { guest_phone: string; video_path: string; }

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

const BASE_SELECT = `
  SELECT gs.id, gs.guest_name, gs.guest_phone, gs.event_id,
         e.name AS event_name, gs.movement_id, m.name AS movement_name,
         gs.timestamp, gs.video_path, gs.delivery_status,
         gs.whatsapp_message_id, gs.created_at
  FROM guest_sessions gs
  JOIN events e ON e.id = gs.event_id
  JOIN movements m ON m.id = gs.movement_id
`;

function mapRow(r: DbSessionRow): GuestSessionRow {
  return {
    id: r.id,
    guestName: r.guest_name,
    guestPhone: r.guest_phone,
    eventId: r.event_id,
    eventName: r.event_name,
    movementId: r.movement_id,
    movementName: r.movement_name,
    timestamp: r.timestamp,
    videoPath: r.video_path,
    deliveryStatus: r.delivery_status,
    whatsappMessageId: r.whatsapp_message_id,
    createdAt: r.created_at,
  };
}

function buildWhere(filters: Omit<GuestSessionFilters, 'token' | 'page' | 'pageSize'>): {
  where: string;
  params: unknown[];
} {
  const conditions: string[] = [];
  const params: unknown[] = [];

  if (filters.eventId) {
    conditions.push('gs.event_id = ?');
    params.push(filters.eventId);
  }
  if (filters.movementId) {
    conditions.push('gs.movement_id = ?');
    params.push(filters.movementId);
  }
  if (filters.status && filters.status !== 'all') {
    conditions.push('gs.delivery_status = ?');
    params.push(filters.status);
  }
  if (filters.search && filters.search.trim()) {
    conditions.push('(gs.guest_name LIKE ? OR gs.guest_phone LIKE ?)');
    const like = `%${filters.search.trim()}%`;
    params.push(like, like);
  }

  return {
    where: conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '',
    params,
  };
}

// ---------------------------------------------------------------------------
// PDF generation
// ---------------------------------------------------------------------------

function maskPhone(phone: string): string {
  if (phone.length <= 8) return phone;
  return `${phone.slice(0, 4)} *** ${phone.slice(-4)}`;
}

function escHtml(s: string): string {
  return String(s)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function buildPdfHtml(rows: GuestSessionRow[]): string {
  const tableRows = rows
    .map((r) => {
      const ts = new Date(r.timestamp).toLocaleString();
      return (
        `<tr>` +
        `<td>${escHtml(r.guestName)}</td>` +
        `<td>${escHtml(maskPhone(r.guestPhone))}</td>` +
        `<td>${escHtml(r.movementName)}</td>` +
        `<td>${escHtml(ts)}</td>` +
        `</tr>`
      );
    })
    .join('');

  const exportedAt = new Date().toLocaleString();
  return `<!DOCTYPE html><html><head><meta charset="UTF-8">
<style>
  body { font-family: Arial, sans-serif; font-size: 11px; margin: 24px; color: #111; }
  h1 { font-size: 17px; margin-bottom: 4px; }
  .meta { color: #555; font-size: 10px; margin-bottom: 18px; }
  table { width: 100%; border-collapse: collapse; }
  th { background: #1e293b; color: #fff; padding: 8px 10px; text-align: left;
       font-size: 10px; text-transform: uppercase; letter-spacing: 0.05em; }
  td { padding: 7px 10px; border-bottom: 1px solid #e5e7eb; }
  tr:nth-child(even) td { background: #f8fafc; }
</style></head><body>
<h1>VideoBooth — Guest List</h1>
<p class="meta">Exported ${escHtml(exportedAt)} &nbsp;·&nbsp; ${rows.length} record${rows.length !== 1 ? 's' : ''}</p>
<table>
  <thead><tr><th>Name</th><th>Phone</th><th>Movement</th><th>Timestamp</th></tr></thead>
  <tbody>${tableRows}</tbody>
</table>
</body></html>`;
}

async function generatePdfBuffer(html: string): Promise<Buffer> {
  const tmpFile = path.join(os.tmpdir(), `vb-pdf-${Date.now()}.html`);
  fs.writeFileSync(tmpFile, html, 'utf8');

  return new Promise<Buffer>((resolve, reject) => {
    const win = new BrowserWindow({
      show: false,
      webPreferences: { nodeIntegration: false, contextIsolation: true },
    });

    win.loadFile(tmpFile);

    win.webContents.once('did-finish-load', () => {
      win.webContents
        .printToPDF({})
        .then((buf) => {
          win.close();
          try { fs.unlinkSync(tmpFile); } catch { /* ignore */ }
          resolve(buf);
        })
        .catch((err: Error) => {
          win.close();
          try { fs.unlinkSync(tmpFile); } catch { /* ignore */ }
          reject(err);
        });
    });

    win.webContents.once('did-fail-load', (_e, code, desc) => {
      win.close();
      try { fs.unlinkSync(tmpFile); } catch { /* ignore */ }
      reject(new Error(`PDF page load failed: ${desc} (${code})`));
    });
  });
}

// ---------------------------------------------------------------------------
// Handler registration
// ---------------------------------------------------------------------------

export function registerGuestListHandlers(): void {
  // --- Filter data (events + movements for dropdowns) ---
  ipcMain.handle(
    IpcChannels.GUEST_LIST_FILTER_DATA,
    (_event: IpcMainInvokeEvent, token: string): GuestListFilterData => {
      requireRole(token, 'admin');
      const db = getDb();
      const events = db.prepare('SELECT id, name FROM events ORDER BY name').all() as DbNamedRow[];
      const movements = db.prepare('SELECT id, name FROM movements ORDER BY name').all() as DbNamedRow[];
      return { events, movements };
    },
  );

  // --- List sessions ---
  ipcMain.handle(
    IpcChannels.GUEST_SESSIONS_LIST,
    (_event: IpcMainInvokeEvent, filters: GuestSessionFilters): PaginatedSessions => {
      requireRole(filters.token, 'admin');
      const db = getDb();
      const { where, params } = buildWhere(filters);
      const page = Math.max(1, filters.page ?? 1);
      const pageSize = Math.min(100, Math.max(1, filters.pageSize ?? 20));
      const offset = (page - 1) * pageSize;

      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const total = (db.prepare(`SELECT COUNT(*) AS n FROM guest_sessions gs ${where}`).get(...(params as any[])) as DbCountRow | undefined)?.n ?? 0;

      const rows = (
        db
          // eslint-disable-next-line @typescript-eslint/no-explicit-any
          .prepare(`${BASE_SELECT} ${where} ORDER BY gs.timestamp DESC LIMIT ? OFFSET ?`)
          .all(...(params as any[]), pageSize, offset) as DbSessionRow[]
      ).map(mapRow);

      return { rows, total, page, pageSize };
    },
  );

  // --- Resend video via WhatsApp ---
  ipcMain.handle(
    IpcChannels.GUEST_SESSIONS_RESEND,
    async (
      _event: IpcMainInvokeEvent,
      token: string,
      sessionId: number,
    ): Promise<{ success: boolean; error?: string }> => {
      try {
        requireRole(token, 'admin');
        const db = getDb();
        const row = db
          .prepare<[number], DbSessionStub>('SELECT guest_phone, video_path FROM guest_sessions WHERE id = ?')
          .get(sessionId);

        if (!row) return { success: false, error: 'Session not found' };
        if (!fs.existsSync(row.video_path)) {
          return { success: false, error: 'Video file not found on disk' };
        }

        logger.info(MODULE, 'Resending video', { sessionId, phone: row.guest_phone });
        const messageId = await sendVideoMessage(row.guest_phone, row.video_path);
        if (messageId) {
          logger.success(MODULE, 'Video resent', { sessionId, messageId });
          return { success: true };
        }
        return { success: false, error: 'WhatsApp send failed — check credentials and logs' };
      } catch (err) {
        logger.error(MODULE, 'Resend failed', { sessionId, error: (err as Error).message });
        return { success: false, error: (err as Error).message };
      }
    },
  );

  // --- Delete session record ---
  ipcMain.handle(
    IpcChannels.GUEST_SESSIONS_DELETE,
    (
      _event: IpcMainInvokeEvent,
      token: string,
      sessionId: number,
    ): { success: boolean; error?: string } => {
      try {
        requireRole(token, 'admin');
        const db = getDb();
        const info = db.prepare<[number]>('DELETE FROM guest_sessions WHERE id = ?').run(sessionId);
        if (info.changes === 0) return { success: false, error: 'Session not found' };
        logger.info(MODULE, 'Session deleted', { sessionId });
        return { success: true };
      } catch (err) {
        logger.error(MODULE, 'Delete failed', { sessionId, error: (err as Error).message });
        return { success: false, error: (err as Error).message };
      }
    },
  );

  // --- Export PDF ---
  ipcMain.handle(
    IpcChannels.GUEST_SESSIONS_EXPORT_PDF,
    async (
      _event: IpcMainInvokeEvent,
      token: string,
      filters: Omit<GuestSessionFilters, 'token' | 'page' | 'pageSize'>,
    ): Promise<{ success: boolean; filePath?: string; error?: string }> => {
      try {
        requireRole(token, 'admin');
        const db = getDb();
        const { where, params } = buildWhere(filters);

        const rows = (
          db
            // eslint-disable-next-line @typescript-eslint/no-explicit-any
            .prepare(`${BASE_SELECT} ${where} ORDER BY gs.timestamp DESC`)
            .all(...(params as any[])) as DbSessionRow[]
        ).map(mapRow);

        const { canceled, filePath } = await dialog.showSaveDialog({
          title: 'Export Guest List PDF',
          defaultPath: `guest-list-${new Date().toISOString().slice(0, 10)}.pdf`,
          filters: [{ name: 'PDF Documents', extensions: ['pdf'] }],
        });

        if (canceled || !filePath) return { success: false };

        const html = buildPdfHtml(rows);
        const buf = await generatePdfBuffer(html);
        fs.writeFileSync(filePath, buf);
        logger.success(MODULE, 'PDF exported', { filePath, count: rows.length });
        return { success: true, filePath };
      } catch (err) {
        logger.error(MODULE, 'PDF export failed', { error: (err as Error).message });
        return { success: false, error: (err as Error).message };
      }
    },
  );
}
