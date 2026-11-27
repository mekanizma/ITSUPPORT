import express from 'express';
import cors from 'cors';
import { config } from './config.js';
import { whatsappManager } from './whatsappManager.js';

function requireInternal(
  req: express.Request,
  res: express.Response,
  next: express.NextFunction,
) {
  if (req.headers['x-internal-secret'] !== config.INTERNAL_SECRET) {
    return res.status(403).json({ error: 'Dahili erişim reddedildi.' });
  }
  return next();
}

const app = express();
app.use(
  cors({
    origin: config.CORS_ORIGIN.split(',').map((s) => s.trim()),
  }),
);
app.use(express.json());

app.get('/health', (_req, res) => {
  res.json({ ok: true, service: 'itdestek-whatsapp' });
});

app.post('/connect', requireInternal, async (req, res) => {
  try {
    const force = Boolean(req.body?.force);
    const clearSession = Boolean(req.body?.clearSession);
    const state = await whatsappManager.connect({ force, clearSession });
    res.json({ ok: true, state });
  } catch (err) {
    res.status(500).json({ error: (err as Error).message });
  }
});

app.post('/reset', requireInternal, async (_req, res) => {
  try {
    const state = await whatsappManager.resetAndConnect();
    res.json({ ok: true, state });
  } catch (err) {
    res.status(500).json({ error: (err as Error).message });
  }
});

app.post('/disconnect', requireInternal, async (_req, res) => {
  const state = await whatsappManager.disconnect();
  res.json({ ok: true, state });
});

app.get('/status', requireInternal, (_req, res) => {
  res.json(whatsappManager.getState());
});

app.get('/groups', requireInternal, async (_req, res) => {
  try {
    const groups = await whatsappManager.listGroups();
    res.json({ groups });
  } catch (err) {
    res.status(400).json({ error: (err as Error).message });
  }
});

app.post('/reload-config', requireInternal, async (_req, res) => {
  await whatsappManager.reloadConfig();
  res.json({ ok: true, state: whatsappManager.getState() });
});

app.post('/send-group-message', requireInternal, async (req, res) => {
  try {
    const groupId = typeof req.body?.groupId === 'string' ? req.body.groupId : '';
    const text = typeof req.body?.text === 'string' ? req.body.text : '';
    if (!groupId || !text.trim()) {
      return res.status(400).json({ error: 'groupId ve text gerekli.' });
    }
    const result = await whatsappManager.sendGroupMessage(groupId, text);
    res.json({ ok: true, ...result });
  } catch (err) {
    res.status(400).json({ error: (err as Error).message });
  }
});

app.post('/reply-to-message', requireInternal, async (req, res) => {
  try {
    const groupId = typeof req.body?.groupId === 'string' ? req.body.groupId : '';
    const text = typeof req.body?.text === 'string' ? req.body.text : '';
    const quotedMessageId =
      typeof req.body?.quotedMessageId === 'string'
        ? req.body.quotedMessageId
        : null;
    if (!groupId || !text.trim()) {
      return res.status(400).json({ error: 'groupId ve text gerekli.' });
    }
    const result = await whatsappManager.replyToMessage({
      groupId,
      text,
      quotedMessageId,
    });
    res.json(result);
  } catch (err) {
    res.status(400).json({ error: (err as Error).message });
  }
});

const server = app.listen(config.PORT, async () => {
  console.log(`WhatsApp servisi: http://127.0.0.1:${config.PORT}`);
  console.log(`Oturum klasörü: ${config.SESSION_PATH}`);
  await whatsappManager.reloadConfig();
  try {
    await whatsappManager.autoConnectIfSession();
  } catch (err) {
    console.error('Otomatik bağlanma başarısız:', (err as Error).message);
  }
});

server.on('error', (err: NodeJS.ErrnoException) => {
  if (err.code === 'EADDRINUSE') {
    console.error(`Port ${config.PORT} kullanımda. Eski süreci kapatıp yeniden deneyin.`);
  } else {
    console.error(err);
  }
  process.exit(1);
});

async function shutdown() {
  // tsx watch yeniden başlarken portun serbest kalması için zorla çık
  setTimeout(() => process.exit(0), 2500).unref();
  try {
    await whatsappManager.disconnect();
  } catch {
    // yoksay
  }
  server.close(() => process.exit(0));
}

process.once('SIGINT', () => {
  void shutdown();
});
process.once('SIGTERM', () => {
  void shutdown();
});
process.once('SIGHUP', () => {
  void shutdown();
});
