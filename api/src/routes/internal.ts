import { Router } from 'express';
import { z } from 'zod';
import { requireInternalSecret } from '../middleware/auth.js';
import {
  assignTicketByReaction,
  processIncomingMessage,
  saveTeamNotifyMessageId,
} from '../services/ticketService.js';
import {
  getWhatsappSettings,
  setNotificationError,
  updateConnectionStatus,
} from '../services/whatsappSettingsService.js';
import type { WaConnectionStatus } from '../types.js';

const router = Router();
router.use(requireInternalSecret);

router.get('/settings', async (_req, res) => {
  const settings = await getWhatsappSettings();
  res.json({ settings });
});

const statusSchema = z.object({
  status: z.enum([
    'bagli_degil',
    'qr_bekleniyor',
    'baglaniyor',
    'baglandi',
    'baglanti_koptu',
  ]),
  connectedPhone: z.string().optional().nullable(),
  catchupUnverified: z.boolean().optional(),
  reason: z.string().optional().nullable(),
});

router.post('/connection-status', async (req, res) => {
  const parsed = statusSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ error: 'Geçersiz durum.' });
  }
  const settings = await updateConnectionStatus({
    status: parsed.data.status as WaConnectionStatus,
    connectedPhone: parsed.data.connectedPhone,
    catchupUnverified: parsed.data.catchupUnverified,
    reason: parsed.data.reason,
  });
  res.json({ settings });
});

const messageSchema = z.object({
  waMessageId: z.string().min(1),
  chatId: z.string().min(1),
  chatName: z.string().optional(),
  senderName: z.string().min(1),
  senderWaId: z.string().optional(),
  body: z.string().default(''),
  caption: z.string().optional(),
  timestamp: z.number(),
  hasMedia: z.boolean().optional(),
  attachment: z
    .object({
      filename: z.string(),
      mime: z.string(),
      path: z.string(),
      status: z.enum(['hazir', 'indirilemedi', 'yok']),
    })
    .optional(),
});

router.post('/messages', async (req, res) => {
  const parsed = messageSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ error: 'Geçersiz mesaj.', details: parsed.error.flatten() });
  }

  const result = await processIncomingMessage(parsed.data);
  res.json(result);
});

router.post('/notification-error', async (req, res) => {
  const error = typeof req.body?.error === 'string' ? req.body.error : null;
  const settings = await setNotificationError(error);
  res.json({ settings });
});

const teamNotifySchema = z.object({
  ticketId: z.string().uuid(),
  waMessageId: z.string().min(1),
});

router.post('/team-notify-sent', async (req, res) => {
  const parsed = teamNotifySchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ error: 'Geçersiz bildirim bilgisi.' });
  }
  const result = await saveTeamNotifyMessageId(
    parsed.data.ticketId,
    parsed.data.waMessageId,
  );
  if (!result.ok) return res.status(result.code).json({ error: result.error });
  res.json({ ok: true, ticket: result.ticket });
});

const reactionSchema = z.object({
  waMessageId: z.string().min(1),
  reactorWaId: z.string().min(1),
  reactorName: z.string().optional().nullable(),
  reactorUsername: z.string().optional().nullable(),
  reactorPhone: z.string().optional().nullable(),
  reaction: z.string(),
});

router.post('/reaction-claim', async (req, res) => {
  const parsed = reactionSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ error: 'Geçersiz reaksiyon.' });
  }
  const result = await assignTicketByReaction(parsed.data);
  res.json(result);
});

export default router;
