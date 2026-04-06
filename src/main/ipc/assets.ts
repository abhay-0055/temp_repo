/**
 * IPC handlers for FR-15 — Asset Library (Admin only).
 * Covers: list, upload logo, upload music, and remove assets.
 *
 * The Electron system dialog is opened from the main process so the raw
 * filesystem path is never exposed to the renderer. The renderer receives
 * only filenames and asset:// URLs served by the registered custom protocol.
 */

import { ipcMain, IpcMainInvokeEvent, dialog, app } from 'electron';
import * as path from 'path';
import * as fs from 'fs';
import { randomUUID } from 'crypto';
import { IpcChannels } from '../../shared/ipc-channels';
import { getDb } from '../services/db';
import { requireRole } from '../services/auth';
import { logger } from '../services/logger';
import type { AssetItem, AssetLibrary } from '../../shared/types';

const MODULE = 'Assets';
const MAX_LOGOS = 5;
const MAX_LOGO_BYTES  = 2  * 1024 * 1024;  // 2 MB
const MAX_MUSIC_BYTES = 20 * 1024 * 1024;  // 20 MB

interface DbAssetRow {
  id: number;
  type: string;
  filename: string;
  stored_name: string;
  created_at: string;
}

function assetDir(subdir: 'logos' | 'music'): string {
  return path.join(app.getPath('userData'), 'assets', subdir);
}

function mapAsset(row: DbAssetRow): AssetItem {
  const subdir = row.type === 'logo' ? 'logos' : 'music';
  return {
    id: row.id,
    type: row.type as 'logo' | 'music',
    filename: row.filename,
    url: `asset://${subdir}/${row.stored_name}`,
    createdAt: row.created_at,
  };
}

export function registerAssetHandlers(): void {
  // --- List all assets ---
  ipcMain.handle(
    IpcChannels.ASSET_LIST,
    (_event: IpcMainInvokeEvent, token: string): AssetLibrary => {
      requireRole(token, 'admin');
      const rows = getDb()
        .prepare('SELECT id, type, filename, stored_name, created_at FROM assets ORDER BY created_at ASC')
        .all() as DbAssetRow[];
      return {
        logos: rows.filter((r) => r.type === 'logo').map(mapAsset),
        music: rows.filter((r) => r.type === 'music').map(mapAsset),
      };
    },
  );

  // --- Upload logo (opens dialog in main process) ---
  ipcMain.handle(
    IpcChannels.ASSET_UPLOAD_LOGO,
    async (
      _event: IpcMainInvokeEvent,
      token: string,
    ): Promise<{ success: boolean; asset?: AssetItem; error?: string }> => {
      try {
        requireRole(token, 'admin');

        const count = (
          getDb()
            .prepare("SELECT COUNT(*) AS cnt FROM assets WHERE type = 'logo'")
            .get() as { cnt: number }
        ).cnt;
        if (count >= MAX_LOGOS) {
          return { success: false, error: `Logo library is full (max ${MAX_LOGOS}). Remove a logo first.` };
        }

        const { canceled, filePaths } = await dialog.showOpenDialog({
          title: 'Select Logo PNG',
          filters: [{ name: 'PNG Images', extensions: ['png'] }],
          properties: ['openFile'],
        });
        if (canceled || filePaths.length === 0) {
          return { success: false, error: 'cancelled' };
        }

        const srcPath = filePaths[0];
        const stat = fs.statSync(srcPath);
        if (stat.size > MAX_LOGO_BYTES) {
          return { success: false, error: 'File exceeds 2 MB limit.' };
        }

        const originalName = path.basename(srcPath);
        const storedName   = `${randomUUID()}.png`;
        const destDir      = assetDir('logos');
        fs.mkdirSync(destDir, { recursive: true });
        fs.copyFileSync(srcPath, path.join(destDir, storedName));

        const now  = new Date().toISOString();
        const info = getDb()
          .prepare("INSERT INTO assets (type, filename, stored_name, created_at) VALUES ('logo', ?, ?, ?)")
          .run(originalName, storedName, now);
        const row  = getDb()
          .prepare('SELECT id, type, filename, stored_name, created_at FROM assets WHERE id = ?')
          .get(info.lastInsertRowid) as DbAssetRow;

        logger.success(MODULE, 'Logo uploaded', { filename: originalName });
        return { success: true, asset: mapAsset(row) };
      } catch (err) {
        logger.error(MODULE, 'Logo upload failed', { error: (err as Error).message });
        return { success: false, error: (err as Error).message };
      }
    },
  );

  // --- Upload music (opens dialog in main process) ---
  ipcMain.handle(
    IpcChannels.ASSET_UPLOAD_MUSIC,
    async (
      _event: IpcMainInvokeEvent,
      token: string,
    ): Promise<{ success: boolean; asset?: AssetItem; error?: string }> => {
      try {
        requireRole(token, 'admin');

        const { canceled, filePaths } = await dialog.showOpenDialog({
          title: 'Select Background Music MP3',
          filters: [{ name: 'MP3 Audio', extensions: ['mp3'] }],
          properties: ['openFile'],
        });
        if (canceled || filePaths.length === 0) {
          return { success: false, error: 'cancelled' };
        }

        const srcPath = filePaths[0];
        const stat = fs.statSync(srcPath);
        if (stat.size > MAX_MUSIC_BYTES) {
          return { success: false, error: 'File exceeds 20 MB limit.' };
        }

        const originalName = path.basename(srcPath);
        const storedName   = `${randomUUID()}.mp3`;
        const destDir      = assetDir('music');
        fs.mkdirSync(destDir, { recursive: true });
        fs.copyFileSync(srcPath, path.join(destDir, storedName));

        const now  = new Date().toISOString();
        const info = getDb()
          .prepare("INSERT INTO assets (type, filename, stored_name, created_at) VALUES ('music', ?, ?, ?)")
          .run(originalName, storedName, now);
        const row  = getDb()
          .prepare('SELECT id, type, filename, stored_name, created_at FROM assets WHERE id = ?')
          .get(info.lastInsertRowid) as DbAssetRow;

        logger.success(MODULE, 'Music uploaded', { filename: originalName });
        return { success: true, asset: mapAsset(row) };
      } catch (err) {
        logger.error(MODULE, 'Music upload failed', { error: (err as Error).message });
        return { success: false, error: (err as Error).message };
      }
    },
  );

  // --- Remove asset ---
  ipcMain.handle(
    IpcChannels.ASSET_REMOVE,
    (
      _event: IpcMainInvokeEvent,
      token: string,
      id: number,
    ): { success: boolean; error?: string } => {
      try {
        requireRole(token, 'admin');

        const row = getDb()
          .prepare('SELECT id, type, filename, stored_name, created_at FROM assets WHERE id = ?')
          .get(id) as DbAssetRow | undefined;
        if (!row) return { success: false, error: 'Asset not found.' };

        const subdir  = row.type === 'logo' ? 'logos' : 'music';
        const filePath = path.join(assetDir(subdir), row.stored_name);
        try {
          fs.unlinkSync(filePath);
        } catch {
          // File already gone — continue with DB cleanup
          logger.warn(MODULE, 'Asset file missing during remove', { path: filePath });
        }

        getDb().prepare('DELETE FROM assets WHERE id = ?').run(id);
        logger.info(MODULE, 'Asset removed', { id, filename: row.filename });
        return { success: true };
      } catch (err) {
        logger.error(MODULE, 'Asset remove failed', { id, error: (err as Error).message });
        return { success: false, error: (err as Error).message };
      }
    },
  );
}
