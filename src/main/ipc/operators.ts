/**
 * IPC handlers for FR-14 — Operator Management (Admin only).
 * Covers: list, create, update, deactivate (soft delete), and delete operators.
 */

import { ipcMain, IpcMainInvokeEvent } from 'electron';
import bcrypt from 'bcrypt';
import { IpcChannels } from '../../shared/ipc-channels';
import { getDb } from '../services/db';
import { requireRole } from '../services/auth';
import { logger } from '../services/logger';
import type { User } from '../../shared/types';

const MODULE = 'Operators';
const BCRYPT_COST = 12;

interface DbUserRow {
  id: number;
  name: string;
  username: string;
  role: string;
  is_active: number;
  created_at: string;
  updated_at: string;
}

function mapUser(r: DbUserRow): User {
  return {
    id: r.id,
    name: r.name,
    username: r.username,
    role: r.role as 'operator' | 'admin',
    isActive: r.is_active === 1,
    createdAt: r.created_at,
    updatedAt: r.updated_at,
  };
}

export function registerOperatorHandlers(): void {
  // --- List all operators ---
  ipcMain.handle(
    IpcChannels.OPERATORS_LIST,
    (_event: IpcMainInvokeEvent, token: string): User[] => {
      requireRole(token, 'admin');
      const rows = getDb()
        .prepare(
          "SELECT id, name, username, role, is_active, created_at, updated_at FROM users WHERE role = 'operator' ORDER BY name",
        )
        .all() as DbUserRow[];
      return rows.map(mapUser);
    },
  );

  // --- Create operator ---
  ipcMain.handle(
    IpcChannels.OPERATORS_CREATE,
    async (
      _event: IpcMainInvokeEvent,
      token: string,
      name: string,
      username: string,
      password: string,
    ): Promise<{ success: boolean; error?: string }> => {
      try {
        requireRole(token, 'admin');
        const hash = await bcrypt.hash(password, BCRYPT_COST);
        const now = new Date().toISOString();
        getDb()
          .prepare(
            "INSERT INTO users (name, username, password_hash, role, is_active, created_at, updated_at) VALUES (?, ?, ?, 'operator', 1, ?, ?)",
          )
          .run(name.trim(), username.trim(), hash, now, now);
        logger.success(MODULE, 'Operator created', { username });
        return { success: true };
      } catch (err) {
        const msg = (err as Error).message;
        if (msg.includes('UNIQUE constraint failed')) {
          return { success: false, error: 'Username already exists' };
        }
        logger.error(MODULE, 'Create operator failed', { error: msg });
        return { success: false, error: msg };
      }
    },
  );

  // --- Update operator (name, username, and/or password) ---
  ipcMain.handle(
    IpcChannels.OPERATORS_UPDATE,
    async (
      _event: IpcMainInvokeEvent,
      token: string,
      id: number,
      fields: { name?: string; username?: string; password?: string },
    ): Promise<{ success: boolean; error?: string }> => {
      try {
        requireRole(token, 'admin');
        const sets: string[] = [];
        const params: unknown[] = [];

        if (fields.name !== undefined) {
          sets.push('name = ?');
          params.push(fields.name.trim());
        }
        if (fields.username !== undefined) {
          sets.push('username = ?');
          params.push(fields.username.trim());
        }
        if (fields.password) {
          const hash = await bcrypt.hash(fields.password, BCRYPT_COST);
          sets.push('password_hash = ?');
          params.push(hash);
        }

        if (sets.length === 0) return { success: true };

        sets.push('updated_at = ?');
        params.push(new Date().toISOString());
        params.push(id);

        const info = getDb()
          .prepare(
            `UPDATE users SET ${sets.join(', ')} WHERE id = ? AND role = 'operator'`,
          )
          // eslint-disable-next-line @typescript-eslint/no-explicit-any
          .run(...(params as any[]));

        if (info.changes === 0) return { success: false, error: 'Operator not found' };
        logger.success(MODULE, 'Operator updated', { id });
        return { success: true };
      } catch (err) {
        const msg = (err as Error).message;
        if (msg.includes('UNIQUE constraint failed')) {
          return { success: false, error: 'Username already exists' };
        }
        logger.error(MODULE, 'Update operator failed', { id, error: msg });
        return { success: false, error: msg };
      }
    },
  );

  // --- Deactivate operator (soft delete: sets is_active = 0) ---
  ipcMain.handle(
    IpcChannels.OPERATORS_DEACTIVATE,
    (
      _event: IpcMainInvokeEvent,
      token: string,
      id: number,
    ): { success: boolean; error?: string } => {
      try {
        requireRole(token, 'admin');
        const info = getDb()
          .prepare(
            "UPDATE users SET is_active = 0, updated_at = ? WHERE id = ? AND role = 'operator'",
          )
          .run(new Date().toISOString(), id);
        if (info.changes === 0) return { success: false, error: 'Operator not found' };
        logger.info(MODULE, 'Operator deactivated', { id });
        return { success: true };
      } catch (err) {
        logger.error(MODULE, 'Deactivate failed', { id, error: (err as Error).message });
        return { success: false, error: (err as Error).message };
      }
    },
  );

  // --- Delete operator (permanent removal) ---
  ipcMain.handle(
    IpcChannels.OPERATORS_DELETE,
    (
      _event: IpcMainInvokeEvent,
      token: string,
      id: number,
    ): { success: boolean; error?: string } => {
      try {
        requireRole(token, 'admin');
        const info = getDb()
          .prepare("DELETE FROM users WHERE id = ? AND role = 'operator'")
          .run(id);
        if (info.changes === 0) return { success: false, error: 'Operator not found' };
        logger.info(MODULE, 'Operator deleted', { id });
        return { success: true };
      } catch (err) {
        logger.error(MODULE, 'Delete failed', { id, error: (err as Error).message });
        return { success: false, error: (err as Error).message };
      }
    },
  );
}
