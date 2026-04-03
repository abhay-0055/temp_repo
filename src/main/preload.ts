/**
 * Preload script — runs in an isolated context with access to both
 * the DOM and a limited set of Node/Electron APIs.
 *
 * IPC bridge methods will be exposed here via contextBridge once
 * feature-level IPC handlers are implemented.
 */
import { contextBridge } from 'electron';

contextBridge.exposeInMainWorld('videobooth', {
  // IPC methods will be added here as features are implemented
});
