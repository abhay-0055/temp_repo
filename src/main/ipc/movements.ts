/**
 * IPC handlers for FR-16 — Upload Robot Movements (Admin only).
 * Covers: list, create, update, delete, and preview asset upload.
 *
 * Preview files (GIF / MP4) are copied into userData/assets/movement-previews/
 * and served via asset://movement-previews/<storedName>.
 * The DB stores the full asset:// URL in preview_asset_path so the kiosk
 * renderer and the admin settings renderer can use it directly.
 */

import { ipcMain, IpcMainInvokeEvent, dialog, app } from 'electron';
import * as path from 'path';
import * as fs from 'fs';
import { randomUUID } from 'crypto';
import { IpcChannels } from '../../shared/ipc-channels';
import { getDb } from '../services/db';
import { requireRole } from '../services/auth';
import { logger } from '../services/logger';
import type { Movement } from '../../shared/types';

const MODULE = 'Movements';
const MAX_PREVIEW_BYTES = 20 * 1024 * 1024; // 20 MB

interface DbMovementRow {
  id: number;
  name: string;
  serial_command: string;
  preview_asset_path: string | null;
  description: string | null;
  duration_s: number | null;
  created_at: string;
}

function previewDir(): string {
  return path.join(app.getPath('userData'), 'assets', 'movement-previews');
}

/** Extract the stored filename from an asset:// URL. */
function storedNameFromUrl(assetUrl: string): string {
  return path.basename(new URL(assetUrl).pathname);
}

function mapMovement(r: DbMovementRow): Movement {
  return {
    id: r.id,
    name: r.name,
    serialCommand: r.serial_command,
    previewAssetPath: r.preview_asset_path,
    description: r.description,
    durationS: r.duration_s,
    createdAt: r.created_at,
  };
}

function deletePreviewFile(assetUrl: string): void {
  try {
    const filename = storedNameFromUrl(assetUrl);
    fs.unlinkSync(path.join(previewDir(), filename));
  } catch {
    logger.warn(MODULE, 'Preview file missing during cleanup', { assetUrl });
  }
}

export function registerMovementHandlers(): void {
  // --- List all movements ---
  ipcMain.handle(
    IpcChannels.MOVEMENTS_LIST,
    (_event: IpcMainInvokeEvent, token: string): Movement[] => {
      requireRole(token, 'admin');
      const rows = getDb()
        .prepare(
          'SELECT id, name, serial_command, preview_asset_path, description, duration_s, created_at FROM movements ORDER BY name',
        )
        .all() as DbMovementRow[];
      return rows.map(mapMovement);
    },
  );

  // --- Upload movement preview asset (opens dialog, copies file, returns asset:// URL) ---
  ipcMain.handle(
    IpcChannels.ASSET_UPLOAD_MOVEMENT_PREVIEW,
    async (
      _event: IpcMainInvokeEvent,
      token: string,
    ): Promise<{ success: boolean; url?: string; filename?: string; error?: string }> => {
      try {
        requireRole(token, 'admin');

        const { canceled, filePaths } = await dialog.showOpenDialog({
          title: 'Select Movement Preview (GIF or MP4)',
          filters: [{ name: 'Preview Media', extensions: ['gif', 'mp4'] }],
          properties: ['openFile'],
        });
        if (canceled || filePaths.length === 0) {
          return { success: false, error: 'cancelled' };
        }

        const srcPath = filePaths[0];
        const stat = fs.statSync(srcPath);
        if (stat.size > MAX_PREVIEW_BYTES) {
          return { success: false, error: 'File exceeds 20 MB limit.' };
        }

        const ext = path.extname(srcPath).toLowerCase(); // '.gif' or '.mp4'
        const storedName = `${randomUUID()}${ext}`;
        const destDir = previewDir();
        fs.mkdirSync(destDir, { recursive: true });
        fs.copyFileSync(srcPath, path.join(destDir, storedName));

        const url = `asset://movement-previews/${storedName}`;
        logger.info(MODULE, 'Preview asset staged', { storedName });
        return { success: true, url, filename: path.basename(srcPath) };
      } catch (err) {
        logger.error(MODULE, 'Preview upload failed', { error: (err as Error).message });
        return { success: false, error: (err as Error).message };
      }
    },
  );

  // --- Create movement ---
  ipcMain.handle(
    IpcChannels.MOVEMENTS_CREATE,
    (
      _event: IpcMainInvokeEvent,
      token: string,
      name: string,
      serialCommand: string,
      previewAssetUrl: string | null,
    ): { success: boolean; movement?: Movement; error?: string } => {
      try {
        requireRole(token, 'admin');
        if (!name.trim()) return { success: false, error: 'Name is required.' };
        if (!serialCommand.trim()) return { success: false, error: 'Serial command is required.' };

        const now = new Date().toISOString();
        const info = getDb()
          .prepare(
            'INSERT INTO movements (name, serial_command, preview_asset_path, created_at) VALUES (?, ?, ?, ?)',
          )
          .run(name.trim(), serialCommand, previewAssetUrl ?? null, now);

        const row = getDb()
          .prepare(
            'SELECT id, name, serial_command, preview_asset_path, description, duration_s, created_at FROM movements WHERE id = ?',
          )
          .get(info.lastInsertRowid) as DbMovementRow;

        logger.success(MODULE, 'Movement created', { name: name.trim(), serialCommand });
        return { success: true, movement: mapMovement(row) };
      } catch (err) {
        logger.error(MODULE, 'Create movement failed', { error: (err as Error).message });
        return { success: false, error: (err as Error).message };
      }
    },
  );

  // --- Update movement ---
  ipcMain.handle(
    IpcChannels.MOVEMENTS_UPDATE,
    (
      _event: IpcMainInvokeEvent,
      token: string,
      id: number,
      fields: { name?: string; serialCommand?: string; previewAssetUrl?: string | null },
    ): { success: boolean; error?: string } => {
      try {
        requireRole(token, 'admin');

        if (fields.name !== undefined && !fields.name.trim()) {
          return { success: false, error: 'Name is required.' };
        }
        if (fields.serialCommand !== undefined && !fields.serialCommand.trim()) {
          return { success: false, error: 'Serial command is required.' };
        }

        const sets: string[] = [];
        const params: unknown[] = [];

        if (fields.name !== undefined) {
          sets.push('name = ?');
          params.push(fields.name.trim());
        }
        if (fields.serialCommand !== undefined) {
          sets.push('serial_command = ?');
          params.push(fields.serialCommand);
        }

        // Fetch current preview URL before updating so we can delete old file
        let oldPreviewUrl: string | null = null;
        if ('previewAssetUrl' in fields) {
          const current = getDb()
            .prepare('SELECT preview_asset_path FROM movements WHERE id = ?')
            .get(id) as { preview_asset_path: string | null } | undefined;
          oldPreviewUrl = current?.preview_asset_path ?? null;

          sets.push('preview_asset_path = ?');
          params.push(fields.previewAssetUrl ?? null);
        }

        if (sets.length === 0) return { success: true };

        params.push(id);
        const info = getDb()
          .prepare(`UPDATE movements SET ${sets.join(', ')} WHERE id = ?`)
          // eslint-disable-next-line @typescript-eslint/no-explicit-any
          .run(...(params as any[]));

        if (info.changes === 0) return { success: false, error: 'Movement not found.' };

        // Delete old preview file if replaced or cleared
        if (oldPreviewUrl && oldPreviewUrl !== fields.previewAssetUrl) {
          deletePreviewFile(oldPreviewUrl);
        }

        logger.success(MODULE, 'Movement updated', { id });
        return { success: true };
      } catch (err) {
        logger.error(MODULE, 'Update movement failed', { id, error: (err as Error).message });
        return { success: false, error: (err as Error).message };
      }
    },
  );

  // --- Delete movement ---
  ipcMain.handle(
    IpcChannels.MOVEMENTS_DELETE,
    (
      _event: IpcMainInvokeEvent,
      token: string,
      id: number,
    ): { success: boolean; error?: string } => {
      try {
        requireRole(token, 'admin');

        const row = getDb()
          .prepare('SELECT preview_asset_path FROM movements WHERE id = ?')
          .get(id) as { preview_asset_path: string | null } | undefined;

        if (!row) return { success: false, error: 'Movement not found.' };

        // Remove from event_movements join table before deleting movement
        getDb().prepare('DELETE FROM event_movements WHERE movement_id = ?').run(id);
        getDb().prepare('DELETE FROM movements WHERE id = ?').run(id);

        // Clean up preview file
        if (row.preview_asset_path) {
          deletePreviewFile(row.preview_asset_path);
        }

        logger.info(MODULE, 'Movement deleted', { id });
        return { success: true };
      } catch (err) {
        logger.error(MODULE, 'Delete movement failed', { id, error: (err as Error).message });
        return { success: false, error: (err as Error).message };
      }
    },
  );
}
