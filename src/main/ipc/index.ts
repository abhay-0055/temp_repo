import { registerAuthHandlers } from './auth';
import { registerDashboardHandlers } from './dashboard';
import { registerGuestListHandlers } from './guest-list';
import { registerOperatorHandlers } from './operators';
import { registerAssetHandlers } from './assets';
import { registerMovementHandlers } from './movements';

export function registerIpcHandlers(): void {
  registerAuthHandlers();
  registerDashboardHandlers();
  registerGuestListHandlers();
  registerOperatorHandlers();
  registerAssetHandlers();
  registerMovementHandlers();
}
