/**
 * IPC handlers for FR-17 — Event Management (Admin only).
 * Covers: list events (with movement IDs), save-draft (upsert), and activate.
 *
 * - Slug is generated on first save and never changed on update.
 * - Video directory (userData/videos/<slug>/) is created on disk on first save only.
 * - event_movements join rows are fully replaced on every save-draft call.
 */

import { ipcMain, IpcMainInvokeEvent, app } from 'electron';
import { getKioskWindow } from '../windows';
import * as path from 'path';
import * as fs from 'fs';
import { IpcChannels } from '../../shared/ipc-channels';
import { getDb } from '../services/db';
import { requireRole } from '../services/auth';
import { logger } from '../services/logger';
import type { EventRecord, EventSaveData } from '../../shared/types';

const MODULE = 'Events';

interface DbEventRow {
  id: number;
  name: string;
  slug: string;
  logo1_path: string | null;
  logo2_path: string | null;
  logo3_path: string | null;
  logo1_x: number | null; logo1_y: number | null; logo1_w: number | null; logo1_h: number | null;
  logo2_x: number | null; logo2_y: number | null; logo2_w: number | null; logo2_h: number | null;
  logo3_x: number | null; logo3_y: number | null; logo3_w: number | null; logo3_h: number | null;
  music_path: string | null;
  recording_duration_s: number;
  slow_motion_factor: number;
  repeat_guest_allowed: number;
  is_active: number;
  video_directory: string | null;
  created_at: string;
  updated_at: string;
  created_by: number | null;
}

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

function slugify(name: string): string {
  return name.toLowerCase().trim().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '') || 'event';
}

function uniqueSlug(name: string): string {
  const base = slugify(name);
  const db = getDb();
  if (!db.prepare('SELECT id FROM events WHERE slug = ?').get(base)) return base;
  for (let i = 2; i < 1000; i++) {
    const candidate = `${base}-${i}`;
    if (!db.prepare('SELECT id FROM events WHERE slug = ?').get(candidate)) return candidate;
  }
  return `${base}-${Date.now()}`;
}

function getMovementIds(eventId: number): number[] {
  const rows = getDb()
    .prepare('SELECT movement_id FROM event_movements WHERE event_id = ? ORDER BY display_order ASC')
    .all(eventId) as { movement_id: number }[];
  return rows.map((r) => r.movement_id);
}

function mapEvent(r: DbEventRow): EventRecord {
  return {
    id: r.id,
    name: r.name,
    slug: r.slug,
    logo1Path: r.logo1_path,
    logo2Path: r.logo2_path,
    logo3Path: r.logo3_path,
    logo1X: r.logo1_x, logo1Y: r.logo1_y, logo1W: r.logo1_w, logo1H: r.logo1_h,
    logo2X: r.logo2_x, logo2Y: r.logo2_y, logo2W: r.logo2_w, logo2H: r.logo2_h,
    logo3X: r.logo3_x, logo3Y: r.logo3_y, logo3W: r.logo3_w, logo3H: r.logo3_h,
    musicPath: r.music_path,
    recordingDurationS: r.recording_duration_s,
    slowMotionFactor: r.slow_motion_factor,
    repeatGuestAllowed: Boolean(r.repeat_guest_allowed),
    isActive: Boolean(r.is_active),
    videoDirectory: r.video_directory,
    createdAt: r.created_at,
    updatedAt: r.updated_at,
    createdBy: r.created_by,
    movementIds: getMovementIds(r.id),
  };
}

function replaceEventMovements(eventId: number, movementIds: number[]): void {
  const db = getDb();
  db.prepare('DELETE FROM event_movements WHERE event_id = ?').run(eventId);
  const insert = db.prepare(
    'INSERT INTO event_movements (event_id, movement_id, display_order) VALUES (?, ?, ?)',
  );
  movementIds.forEach((mid, idx) => insert.run(eventId, mid, idx));
}

// ---------------------------------------------------------------------------
// Handler registration
// ---------------------------------------------------------------------------

export function registerEventHandlers(): void {
  // --- List all events (with movement IDs) ---
  ipcMain.handle(
    IpcChannels.EVENTS_LIST,
    (_event: IpcMainInvokeEvent, token: string): EventRecord[] => {
      requireRole(token, 'admin');
      const rows = getDb()
        .prepare('SELECT * FROM events ORDER BY created_at DESC')
        .all() as DbEventRow[];
      return rows.map(mapEvent);
    },
  );

  // --- Save event draft (upsert) ---
  ipcMain.handle(
    IpcChannels.EVENTS_SAVE_DRAFT,
    (
      _event: IpcMainInvokeEvent,
      token: string,
      data: EventSaveData,
    ): { success: boolean; event?: EventRecord; error?: string } => {
      try {
        requireRole(token, 'admin');
        if (!data.name?.trim()) return { success: false, error: 'Event name is required.' };

        const db = getDb();
        const now = new Date().toISOString();
        let eventId: number;

        if (!data.id) {
          // CREATE — generate slug, create video directory
          const slug = uniqueSlug(data.name);
          const videoDir = path.join(app.getPath('userData'), 'videos', slug);

          const info = db.prepare(`
            INSERT INTO events (
              name, slug,
              logo1_path, logo2_path, logo3_path,
              logo1_x, logo1_y, logo1_w, logo1_h,
              logo2_x, logo2_y, logo2_w, logo2_h,
              logo3_x, logo3_y, logo3_w, logo3_h,
              music_path,
              recording_duration_s, slow_motion_factor, repeat_guest_allowed,
              is_active, video_directory,
              created_at, updated_at
            ) VALUES (
              ?, ?,
              ?, ?, ?,
              ?, ?, ?, ?,
              ?, ?, ?, ?,
              ?, ?, ?, ?,
              ?,
              ?, ?, ?,
              0, ?,
              ?, ?
            )
          `).run(
            data.name.trim(), slug,
            data.logo1Path ?? null, data.logo2Path ?? null, data.logo3Path ?? null,
            data.logo1X ?? null, data.logo1Y ?? null, data.logo1W ?? null, data.logo1H ?? null,
            data.logo2X ?? null, data.logo2Y ?? null, data.logo2W ?? null, data.logo2H ?? null,
            data.logo3X ?? null, data.logo3Y ?? null, data.logo3W ?? null, data.logo3H ?? null,
            data.musicPath ?? null,
            data.recordingDurationS, data.slowMotionFactor, data.repeatGuestAllowed ? 1 : 0,
            videoDir,
            now, now,
          );

          eventId = info.lastInsertRowid as number;
          fs.mkdirSync(videoDir, { recursive: true });
          logger.success(MODULE, 'Event created', { name: data.name.trim(), slug, videoDir });

        } else {
          // UPDATE — slug and video_directory are immutable after creation
          eventId = data.id;
          const info = db.prepare(`
            UPDATE events SET
              name = ?,
              logo1_path = ?, logo2_path = ?, logo3_path = ?,
              logo1_x = ?, logo1_y = ?, logo1_w = ?, logo1_h = ?,
              logo2_x = ?, logo2_y = ?, logo2_w = ?, logo2_h = ?,
              logo3_x = ?, logo3_y = ?, logo3_w = ?, logo3_h = ?,
              music_path = ?,
              recording_duration_s = ?, slow_motion_factor = ?, repeat_guest_allowed = ?,
              updated_at = ?
            WHERE id = ?
          `).run(
            data.name.trim(),
            data.logo1Path ?? null, data.logo2Path ?? null, data.logo3Path ?? null,
            data.logo1X ?? null, data.logo1Y ?? null, data.logo1W ?? null, data.logo1H ?? null,
            data.logo2X ?? null, data.logo2Y ?? null, data.logo2W ?? null, data.logo2H ?? null,
            data.logo3X ?? null, data.logo3Y ?? null, data.logo3W ?? null, data.logo3H ?? null,
            data.musicPath ?? null,
            data.recordingDurationS, data.slowMotionFactor, data.repeatGuestAllowed ? 1 : 0,
            now,
            data.id,
          );
          if (info.changes === 0) return { success: false, error: 'Event not found.' };
          logger.success(MODULE, 'Event updated', { id: data.id, name: data.name.trim() });
        }

        // Replace event_movements
        replaceEventMovements(eventId, data.movementIds);

        const row = db.prepare('SELECT * FROM events WHERE id = ?').get(eventId) as DbEventRow;
        return { success: true, event: mapEvent(row) };
      } catch (err) {
        logger.error(MODULE, 'Save event draft failed', { error: (err as Error).message });
        return { success: false, error: (err as Error).message };
      }
    },
  );

  // --- Active event name (public — no token, used by kiosk renderer) ---
  ipcMain.handle(
    IpcChannels.KIOSK_GET_ACTIVE_EVENT,
    (): { name: string | null } => {
      try {
        const row = getDb()
          .prepare('SELECT name FROM events WHERE is_active = 1 LIMIT 1')
          .get() as { name: string } | undefined;
        return { name: row?.name ?? null };
      } catch (err) {
        logger.error(MODULE, 'Get active event failed', { error: (err as Error).message });
        return { name: null };
      }
    },
  );

  // --- Activate event (set this one active, deactivate all others) ---
  ipcMain.handle(
    IpcChannels.EVENTS_SET_ACTIVE,
    (
      _event: IpcMainInvokeEvent,
      token: string,
      id: number,
    ): { success: boolean; error?: string } => {
      try {
        requireRole(token, 'admin');
        const db = getDb();
        const now = new Date().toISOString();
        db.prepare('UPDATE events SET is_active = 0, updated_at = ? WHERE is_active = 1').run(now);
        const info = db.prepare('UPDATE events SET is_active = 1, updated_at = ? WHERE id = ?').run(now, id);
        if (info.changes === 0) return { success: false, error: 'Event not found.' };
        logger.success(MODULE, 'Event activated', { id });

        // Notify the kiosk window so it can update the QR home heading live.
        const row = getDb()
          .prepare('SELECT name FROM events WHERE id = ?')
          .get(id) as { name: string } | undefined;
        const kiosk = getKioskWindow();
        if (kiosk && !kiosk.isDestroyed() && row) {
          kiosk.webContents.send(IpcChannels.KIOSK_ACTIVE_EVENT_CHANGED, { name: row.name });
        }

        return { success: true };
      } catch (err) {
        logger.error(MODULE, 'Activate event failed', { id, error: (err as Error).message });
        return { success: false, error: (err as Error).message };
      }
    },
  );
}
