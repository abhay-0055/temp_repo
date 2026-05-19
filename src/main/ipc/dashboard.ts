import { ipcMain, IpcMainInvokeEvent, dialog, BrowserWindow } from 'electron';
import { IpcChannels } from '../../shared/ipc-channels';
import { getDb } from '../services/db';
import { getLastHardwareStatus } from '../services/hardware-status';
import { getOrCreateKioskWindow, getKioskWindow } from '../windows';
import type {
  ActiveEventInfo,
  DashboardData,
  SessionCounts,
} from '../../shared/types';

// ---------------------------------------------------------------------------
// Local DB row shapes (snake_case columns returned by better-sqlite3)
// ---------------------------------------------------------------------------

interface DbEvent {
  id: number;
  name: string;
  is_active: number;
  recording_duration_s: number;
  slow_motion_factor: number;
  repeat_guest_allowed: number;
  logo1_path: string | null;
  logo2_path: string | null;
  logo3_path: string | null;
  music_path: string | null;
}

interface DbMovement {
  name: string;
}

interface DbCount {
  n: number;
}

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

function querySessionCounts(today: string): SessionCounts {
  const db = getDb();
  const count = (status: string | null): number => {
    if (status === null) {
      return (
        db
          .prepare<[string], DbCount>(
            "SELECT COUNT(*) AS n FROM guest_sessions WHERE DATE(created_at) = ?",
          )
          .get(today)?.n ?? 0
      );
    }
    return (
      db
        .prepare<[string, string], DbCount>(
          "SELECT COUNT(*) AS n FROM guest_sessions WHERE DATE(created_at) = ? AND delivery_status = ?",
        )
        .get(today, status)?.n ?? 0
    );
  };

  const total = count(null);
  const delivered = count('success');
  const failed = count('failed');
  const pending = count('pending');
  return { total, delivered, failed, pending };
}

// ---------------------------------------------------------------------------
// Handler registration
// ---------------------------------------------------------------------------

export function registerDashboardHandlers(): void {
  ipcMain.handle(
    IpcChannels.DASHBOARD_GET_DATA,
    (_event: IpcMainInvokeEvent): DashboardData => {
      const db = getDb();

      const row = db
        .prepare<[], DbEvent>(
          `SELECT id, name, is_active, recording_duration_s, slow_motion_factor,
                  repeat_guest_allowed, logo1_path, logo2_path, logo3_path, music_path
           FROM events WHERE is_active = 1 LIMIT 1`,
        )
        .get();

      let activeEvent: ActiveEventInfo | null = null;

      if (row) {
        const movementRows = db
          .prepare<[number], DbMovement>(
            `SELECT m.name FROM movements m
             JOIN event_movements em ON em.movement_id = m.id
             WHERE em.event_id = ?
             ORDER BY em.display_order`,
          )
          .all(row.id);

        activeEvent = {
          id: row.id,
          name: row.name,
          isActive: row.is_active === 1,
          recordingDurationS: row.recording_duration_s,
          slowMotionFactor: row.slow_motion_factor,
          repeatGuestAllowed: row.repeat_guest_allowed === 1,
          logo1: row.logo1_path !== null,
          logo2: row.logo2_path !== null,
          logo3: row.logo3_path !== null,
          hasMusic: row.music_path !== null,
          movementNames: movementRows.map((m) => m.name),
        };
      }

      const today = new Date().toISOString().slice(0, 10); // YYYY-MM-DD
      const sessionCounts = querySessionCounts(today);
      const hardwareStatus = getLastHardwareStatus();

      return { activeEvent, sessionCounts, hardwareStatus };
    },
  );

  ipcMain.handle(IpcChannels.KIOSK_OPEN, async (event: IpcMainInvokeEvent) => {
    const db = getDb();
    const hasActiveEvent = db
      .prepare<[], { n: number }>('SELECT COUNT(*) AS n FROM events WHERE is_active = 1')
      .get()!.n > 0;

    if (!hasActiveEvent) {
      const sender = BrowserWindow.fromWebContents(event.sender);
      await dialog.showMessageBox(sender ?? BrowserWindow.getFocusedWindow()!, {
        type: 'warning',
        title: 'No Active Event',
        message: 'No active event is configured.',
        detail: 'Please go to Settings → Events and create or activate an event before opening the kiosk.',
        buttons: ['OK'],
      });
      return { success: false };
    }

    getOrCreateKioskWindow();
    return { success: true };
  });

  ipcMain.handle(IpcChannels.KIOSK_CLOSE, (_event: IpcMainInvokeEvent) => {
    const kiosk = getKioskWindow();
    if (kiosk && !kiosk.isDestroyed()) {
      kiosk.close(); // triggers the 'closed' event → KIOSK_CLOSED broadcast
    }
    return { success: true };
  });
}
