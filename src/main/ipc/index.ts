import { registerAuthHandlers } from './auth';
import { registerDashboardHandlers } from './dashboard';
import { registerGuestListHandlers } from './guest-list';
import { registerOperatorHandlers } from './operators';

export function registerIpcHandlers(): void {
  registerAuthHandlers();
  registerDashboardHandlers();
  registerGuestListHandlers();
  registerOperatorHandlers();
}
