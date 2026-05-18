/**
 * IPC handlers for ESP32 WiFi/HTTP configuration (Admin only).
 *
 * ESP32_CONFIG_GET   — returns current host + port
 * ESP32_CONFIG_SAVE  — persists new config
 * ESP32_CONFIG_TEST  — pings the ESP32 to verify connectivity
 */

import { ipcMain, IpcMainInvokeEvent } from 'electron';
import { IpcChannels } from '../../shared/ipc-channels';
import { getDb } from '../services/db';
import { requireRole } from '../services/auth';
import { pingEsp32 } from '../services/esp32-controller';
import { logger } from '../services/logger';
import type { Esp32ConfigDisplay, Esp32ConfigSaveData } from '../../shared/types';

const MODULE = 'Esp32Config';
const DEFAULT_PORT = 80;

function getRow(): { host: string; port: number } {
  return getDb()
    .prepare('SELECT host, port FROM esp32_config WHERE id = 1')
    .get() as { host: string; port: number };
}

export function registerEsp32ConfigHandlers(): void {
  ipcMain.handle(
    IpcChannels.ESP32_CONFIG_GET,
    (_event: IpcMainInvokeEvent, token: string): Esp32ConfigDisplay => {
      requireRole(token, 'admin');
      const row = getRow();
      return { host: row.host ?? '', port: row.port ?? DEFAULT_PORT };
    },
  );

  ipcMain.handle(
    IpcChannels.ESP32_CONFIG_SAVE,
    (
      _event: IpcMainInvokeEvent,
      token: string,
      data: Esp32ConfigSaveData,
    ): { success: boolean; error?: string } => {
      try {
        requireRole(token, 'admin');
        const host = data.host.trim();
        const port = Number(data.port) || DEFAULT_PORT;

        getDb()
          .prepare('UPDATE esp32_config SET host = ?, port = ?, updated_at = ? WHERE id = 1')
          .run(host, port, new Date().toISOString());

        logger.success(MODULE, 'ESP32 config saved', { host, port });
        return { success: true };
      } catch (err) {
        logger.error(MODULE, 'Failed to save ESP32 config', { error: (err as Error).message });
        return { success: false, error: (err as Error).message };
      }
    },
  );

  ipcMain.handle(
    IpcChannels.ESP32_CONFIG_TEST,
    async (
      _event: IpcMainInvokeEvent,
      token: string,
    ): Promise<{ reachable: boolean; error?: string }> => {
      try {
        requireRole(token, 'admin');
        const reachable = await pingEsp32();
        return { reachable };
      } catch (err) {
        return { reachable: false, error: (err as Error).message };
      }
    },
  );
}
