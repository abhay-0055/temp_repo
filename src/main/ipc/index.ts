import { registerAuthHandlers } from './auth';
import { registerDashboardHandlers } from './dashboard';

export function registerIpcHandlers(): void {
  registerAuthHandlers();
  registerDashboardHandlers();
}
