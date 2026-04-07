import { registerAuthHandlers } from './auth';
import { registerDashboardHandlers } from './dashboard';
import { registerGuestListHandlers } from './guest-list';
import { registerOperatorHandlers } from './operators';
import { registerAssetHandlers } from './assets';
import { registerMovementHandlers } from './movements';
import { registerEventHandlers } from './events';
import { registerWhatsAppConfigHandlers } from './whatsapp-config';

export function registerIpcHandlers(): void {
  registerAuthHandlers();
  registerDashboardHandlers();
  registerGuestListHandlers();
  registerOperatorHandlers();
  registerAssetHandlers();
  registerMovementHandlers();
  registerEventHandlers();
  registerWhatsAppConfigHandlers();
}
