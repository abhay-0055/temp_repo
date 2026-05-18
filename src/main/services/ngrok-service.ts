/**
 * @deprecated Replaced by tunnel-service.ts (Cloudflare Tunnel).
 * Re-exported for backward compatibility during the migration.
 */
export {
  startTunnel as startNgrok,
  stopTunnel as stopNgrok,
  restartTunnel as restartNgrok,
  getTunnelStatus as getNgrokStatus,
  getTunnelWebhookUrl as getNgrokWebhookUrl,
} from './tunnel-service';
