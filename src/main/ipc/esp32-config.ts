/**
 * IPC handlers for ESP32 serial port configuration (Admin only).
 *
 * ESP32_CONFIG_GET       — returns current port path + baud rate
 * ESP32_CONFIG_SAVE      — persists new config; closes existing port so it reopens on next command
 * ESP32_CONFIG_SCAN_PORTS — lists detected USB serial ports
 */

import { ipcMain, IpcMainInvokeEvent } from 'electron';
import { SerialPort } from 'serialport';
import { IpcChannels } from '../../shared/ipc-channels';
import { getDb } from '../services/db';
import { requireRole } from '../services/auth';
import { closeEsp32Port } from '../services/esp32-controller';
import { logger } from '../services/logger';
import type { Esp32ConfigDisplay, Esp32ConfigSaveData, SerialPortInfo } from '../../shared/types';

const MODULE = 'Esp32Config';
const DEFAULT_BAUD = 115200;

function getRow(): { port_path: string; baud_rate: number } {
  return getDb()
    .prepare('SELECT port_path, baud_rate FROM esp32_config WHERE id = 1')
    .get() as { port_path: string; baud_rate: number };
}

export function registerEsp32ConfigHandlers(): void {
  ipcMain.handle(
    IpcChannels.ESP32_CONFIG_GET,
    (_event: IpcMainInvokeEvent, token: string): Esp32ConfigDisplay => {
      requireRole(token, 'admin');
      const row = getRow();
      return { portPath: row.port_path ?? '', baudRate: row.baud_rate ?? DEFAULT_BAUD };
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
        const portPath = data.portPath.trim();
        const baudRate = Number(data.baudRate) || DEFAULT_BAUD;

        getDb()
          .prepare('UPDATE esp32_config SET port_path = ?, baud_rate = ? WHERE id = 1')
          .run(portPath, baudRate);

        // Close the active port so it reopens with the new config on the next sendCommand() call.
        closeEsp32Port();

        logger.success(MODULE, 'ESP32 config saved', { portPath, baudRate });
        return { success: true };
      } catch (err) {
        logger.error(MODULE, 'Failed to save ESP32 config', { error: (err as Error).message });
        return { success: false, error: (err as Error).message };
      }
    },
  );

  ipcMain.handle(
    IpcChannels.ESP32_CONFIG_SCAN_PORTS,
    async (
      _event: IpcMainInvokeEvent,
      token: string,
    ): Promise<{ ports: SerialPortInfo[]; error?: string }> => {
      try {
        requireRole(token, 'admin');
        const all = await SerialPort.list();
        const ports: SerialPortInfo[] = all
          .filter(
            (p) =>
              p.path.includes('ttyUSB') ||
              p.path.includes('ttyACM') ||
              /COM\d+/i.test(p.path) ||
              p.path.includes('cu.usb'),
          )
          .map((p) => ({
            path: p.path,
            manufacturer: p.manufacturer,
            serialNumber: p.serialNumber,
          }));
        return { ports };
      } catch (err) {
        return { ports: [], error: (err as Error).message };
      }
    },
  );
}
