import { registerAuthHandlers } from './auth';

export function registerIpcHandlers(): void {
  registerAuthHandlers();
}
