import express, { Request, Response, NextFunction } from 'express';
import { logger } from './logger';

const MODULE = 'WebhookServer';
const PORT = 3000;

let server: ReturnType<typeof app.listen> | null = null;

const app = express();
app.use(express.json());

app.get('/webhook', (_req: Request, res: Response) => {
  logger.info(MODULE, 'Webhook verification request received');
  res.sendStatus(200);
});

app.post('/webhook', (_req: Request, res: Response) => {
  logger.info(MODULE, 'Inbound webhook payload received');
  res.sendStatus(200); // Acknowledge immediately per Meta requirements
});

// Generic error handler
app.use((err: Error, _req: Request, res: Response, _next: NextFunction) => {
  logger.error(MODULE, 'Unhandled Express error', { error: err.message });
  res.sendStatus(500);
});

export function startWebhookServer(): Promise<void> {
  return new Promise((resolve, reject) => {
    server = app.listen(PORT, () => {
      logger.info(MODULE, `Webhook server listening on port ${PORT}`);
      resolve();
    });
    server.on('error', (err) => {
      logger.error(MODULE, 'Failed to start webhook server', { error: err.message });
      reject(err);
    });
  });
}

export function stopWebhookServer(): Promise<void> {
  return new Promise((resolve, reject) => {
    if (!server) { resolve(); return; }
    server.close((err) => {
      if (err) { reject(err); return; }
      server = null;
      resolve();
    });
  });
}
