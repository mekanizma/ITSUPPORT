import { Router } from 'express';
import { z } from 'zod';
import { requireAuth, requireRole } from '../middleware/auth.js';
import {
  clearCatchupWarning,
  getWhatsappSettings,
  setSourceGroup,
  setTeamGroup,
} from '../services/whatsappSettingsService.js';
import { env } from '../config/env.js';

const router = Router();
router.use(requireAuth, requireRole('admin'));

function whatsappBaseUrl() {
  return env.WHATSAPP_SERVICE_URL || process.env.WHATSAPP_SERVICE_URL || 'http://whatsapp:3002';
}

async function waFetch(path: string, init?: RequestInit) {
  const base = whatsappBaseUrl().replace(/\/$/, '');
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 60_000);
  try {
    const res = await fetch(`${base}${path}`, {
      ...init,
      signal: controller.signal,
      headers: {
        'Content-Type': 'application/json',
        'x-internal-secret': env.WHATSAPP_INTERNAL_SECRET,
        ...(init?.headers ?? {}),
      },
    });
    const data = await res.json().catch(() => ({}));
    return { status: res.status, data };
  } finally {
    clearTimeout(timer);
  }
}

router.get('/settings', async (_req, res) => {
  const settings = await getWhatsappSettings();
  res.json({ settings });
});

router.post('/connect', async (req, res) => {
  try {
    const result = await waFetch('/connect', {
      method: 'POST',
      body: JSON.stringify({
        force: Boolean(req.body?.force ?? true),
        clearSession: Boolean(req.body?.clearSession),
      }),
    });
    res.status(result.status).json(result.data);
  } catch {
    res.status(503).json({
      error: 'WhatsApp servisine ulaşılamıyor. Servisin çalıştığından emin olun.',
    });
  }
});

router.post('/reset', async (_req, res) => {
  try {
    const result = await waFetch('/reset', { method: 'POST' });
    res.status(result.status).json(result.data);
  } catch {
    res.status(503).json({
      error: 'WhatsApp servisine ulaşılamıyor. Servisin çalıştığından emin olun.',
    });
  }
});

router.post('/disconnect', async (_req, res) => {
  try {
    const result = await waFetch('/disconnect', { method: 'POST' });
    res.status(result.status).json(result.data);
  } catch {
    res.status(503).json({ error: 'WhatsApp servisine ulaşılamıyor.' });
  }
});

router.get('/status', async (_req, res) => {
  const settings = await getWhatsappSettings();
  try {
    const result = await waFetch('/status');
    res.json({ settings, live: { ...result.data, reachable: true } });
  } catch {
    res.json({
      settings,
      live: {
        status: 'bagli_degil',
        qr: null,
        reachable: false,
        lastError: 'WhatsApp servisine ulaşılamıyor.',
      },
    });
  }
});

router.get('/groups', async (_req, res) => {
  try {
    const result = await waFetch('/groups');
    res.status(result.status).json(result.data);
  } catch {
    res.status(503).json({ error: 'WhatsApp servisine ulaşılamıyor.' });
  }
});

const groupSchema = z.object({
  groupId: z.string().min(1),
  groupName: z.string().min(1),
});

router.put('/source-group', async (req, res) => {
  const parsed = groupSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ error: 'Grup bilgisi gerekli.' });
  }
  const settings = await setSourceGroup(parsed.data.groupId, parsed.data.groupName);
  try {
    await waFetch('/reload-config', { method: 'POST' });
  } catch {
    // Ayar DB'de; servis sonra okur
  }
  res.json({ settings });
});

const teamSchema = z.object({
  enabled: z.boolean(),
  groupId: z.string().optional().nullable(),
  groupName: z.string().optional().nullable(),
});

router.put('/team-group', async (req, res) => {
  const parsed = teamSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ error: 'Geçersiz ekip grubu ayarı.' });
  }
  if (parsed.data.enabled && (!parsed.data.groupId || !parsed.data.groupName)) {
    return res.status(400).json({ error: 'Ekip grubu etkinleştirilirken grup seçilmelidir.' });
  }
  const settings = await setTeamGroup({
    enabled: parsed.data.enabled,
    groupId: parsed.data.groupId,
    groupName: parsed.data.groupName,
  });
  try {
    await waFetch('/reload-config', { method: 'POST' });
  } catch {
    // Ayar DB'de; servis sonra okur
  }
  res.json({ settings });
});

router.post('/clear-catchup-warning', async (_req, res) => {
  const settings = await clearCatchupWarning();
  res.json({ settings });
});

export default router;
