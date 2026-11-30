import express from 'express';
import cors from 'cors';
import fs from 'node:fs';
import { env } from './config/env.js';
import { startNotificationScheduler } from './jobs/notificationScheduler.js';
import { isEmailConfigured } from './services/emailService.js';
import authRoutes from './routes/auth.js';
import ticketRoutes from './routes/tickets.js';
import taskRoutes from './routes/tasks.js';
import userRoutes from './routes/users.js';
import groupRoutes from './routes/groups.js';
import whatsappRoutes from './routes/whatsapp.js';
import internalRoutes from './routes/internal.js';

fs.mkdirSync(env.UPLOAD_DIR, { recursive: true });

const app = express();
app.use(
  cors({
    origin: env.CORS_ORIGIN.split(',').map((s) => s.trim()),
    credentials: true,
  }),
);
app.use(express.json({ limit: '2mb' }));

app.get('/health', (_req, res) => {
  res.json({ ok: true, service: 'itdestek-api' });
});

app.use('/api/auth', authRoutes);
app.use('/api/tickets', ticketRoutes);
app.use('/api/tasks', taskRoutes);
app.use('/api/users', userRoutes);
app.use('/api/groups', groupRoutes);
app.use('/api/whatsapp', whatsappRoutes);
app.use('/api/internal', internalRoutes);

app.use(
  (
    err: Error,
    _req: express.Request,
    res: express.Response,
    _next: express.NextFunction,
  ) => {
    console.error('API hatası:', err.message);
    res.status(500).json({ error: 'Sunucu hatası.' });
  },
);

app.listen(env.API_PORT, env.API_HOST, () => {
  console.log(`API dinleniyor: http://${env.API_HOST}:${env.API_PORT}`);
  console.log(
    isEmailConfigured()
      ? `SMTP aktif: ${env.SMTP_HOST}:${env.SMTP_PORT}`
      : 'SMTP yapılandırılmadı; e-posta bildirimleri kapalı.',
  );
  startNotificationScheduler();
});
