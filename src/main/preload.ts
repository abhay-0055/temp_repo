/**
 * Preload script — runs in an isolated context with access to both
 * the DOM and a limited set of Node/Electron APIs.
 */
import { contextBridge, ipcRenderer } from 'electron';
import { IpcChannels } from '../shared/ipc-channels';

contextBridge.exposeInMainWorld('videobooth', {
  auth: {
    login: (username: string, password: string) =>
      ipcRenderer.invoke(IpcChannels.AUTH_LOGIN, username, password),
    logout: (token: string) =>
      ipcRenderer.invoke(IpcChannels.AUTH_LOGOUT, token),
    getSession: (token: string) =>
      ipcRenderer.invoke(IpcChannels.AUTH_GET_SESSION, token),
  },
});
