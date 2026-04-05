import express, { Request, Response, NextFunction } from 'express';
import { logger } from './logger';
import { loadConfig, validateWebhookSignature, handleWebhookPayload } from './whatsapp-service';

const MODULE = 'WebhookServer';
const PORT = 3000;

const app = express();

// Capture raw body for HMAC-SHA256 signature verification before JSON parsing.
app.use(
  express.json({
    verify: (req: Request & { rawBody?: Buffer }, _res: Response, buf: Buffer) => {
      req.rawBody = buf;
    },
  })
);

// ---------------------------------------------------------------------------
// GET /webhook — WhatsApp webhook verification handshake
// ---------------------------------------------------------------------------

app.get('/webhook', (req: Request, res: Response) => {
  const mode      = req.query['hub.mode']         as string | undefined;
  const token     = req.query['hub.verify_token'] as string | undefined;
  const challenge = req.query['hub.challenge']    as string | undefined;

  if (mode !== 'subscribe' || !token || !challenge) {
    logger.warn(MODULE, 'Webhook verification failed — missing parameters', { mode, hasToken: !!token });
    res.sendStatus(400);
    return;
  }

  const config = loadConfig();
  if (!config) {
    logger.error(MODULE, 'Webhook verification failed — credentials not configured');
    res.sendStatus(500);
    return;
  }

  if (token !== config.webhookVerifyToken) {
    logger.warn(MODULE, 'Webhook verification failed — verify_token mismatch');
    res.sendStatus(403);
    return;
  }

  logger.success(MODULE, 'Webhook verified successfully');
  res.status(200).send(challenge);
});

// ---------------------------------------------------------------------------
// POST /webhook — inbound messages and status updates from Meta
// ---------------------------------------------------------------------------

app.post('/webhook', (req: Request & { rawBody?: Buffer }, res: Response) => {
  // Always acknowledge immediately — Meta expects a 200 within 5 seconds.
  res.sendStatus(200);

  const signature = req.headers['x-hub-signature-256'] as string | undefined;

  if (!signature) {
    logger.warn(MODULE, 'Webhook POST rejected — missing X-Hub-Signature-256 header');
    return;
  }

  const rawBody = req.rawBody;
  if (!rawBody) {
    logger.warn(MODULE, 'Webhook POST rejected — raw body unavailable');
    return;
  }

  if (!validateWebhookSignature(rawBody, signature)) {
    logger.warn(MODULE, 'Webhook POST rejected — signature verification failed');
    return;
  }

  try {
    handleWebhookPayload(req.body);
  } catch (err) {
    logger.error(MODULE, 'Error processing webhook payload', { error: (err as Error).message });
  }
});

// ---------------------------------------------------------------------------
// Generic error handler
// ---------------------------------------------------------------------------

app.use((err: Error, _req: Request, res: Response, _next: NextFunction) => {
  logger.error(MODULE, 'Unhandled Express error', { error: err.message });
  res.sendStatus(500);
});

// ---------------------------------------------------------------------------
// Server lifecycle
// ---------------------------------------------------------------------------

let server: ReturnType<typeof app.listen> | null = null;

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
