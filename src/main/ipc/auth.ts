import { ipcMain, IpcMainInvokeEvent } from 'electron';
import { IpcChannels } from '../../shared/ipc-channels';
import { login, logout, getSession } from '../services/auth';

export function registerAuthHandlers(): void {
  ipcMain.handle(
    IpcChannels.AUTH_LOGIN,
    (_event: IpcMainInvokeEvent, username: string, password: string) =>
      login(username, password),
  );

  ipcMain.handle(IpcChannels.AUTH_LOGOUT, (_event: IpcMainInvokeEvent, token: string) => {
    logout(token);
    return { success: true };
  });

  ipcMain.handle(IpcChannels.AUTH_GET_SESSION, (_event: IpcMainInvokeEvent, token: string) =>
    getSession(token),
  );
}
