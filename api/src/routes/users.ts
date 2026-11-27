import { Router } from 'express';
import bcrypt from 'bcryptjs';
import { z } from 'zod';
import { query } from '../db/pool.js';
import { requireAuth, requireRole } from '../middleware/auth.js';
import { normalizeWaPhone } from '../utils/phone.js';
import { normalizeWaUsername } from '../utils/waIdentity.js';

const router = Router();
router.use(requireAuth, requireRole('admin'));

const userSelect = `id, email, full_name AS "fullName", role, is_active AS "isActive",
                    wa_phone AS "waPhone", wa_username AS "waUsername", created_at AS "createdAt"`;

router.get('/', async (_req, res) => {
  const { rows } = await query(
    `SELECT ${userSelect}
     FROM users
     ORDER BY created_at ASC`,
  );
  res.json({ users: rows });
});

const createSchema = z.object({
  email: z.string().email(),
  password: z.string().min(8),
  fullName: z.string().min(2),
  role: z.enum(['admin', 'technician']),
  waPhone: z.string().optional().nullable(),
  waUsername: z.string().optional().nullable(),
});

router.post('/', async (req, res) => {
  const parsed = createSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ error: 'Geçersiz kullanıcı bilgileri.' });
  }
  const { email, password, fullName, role } = parsed.data;
  const waPhone = normalizeWaPhone(parsed.data.waPhone || '') || null;
  const rawUsername = (parsed.data.waUsername || '').trim();
  const waUsername = rawUsername
    ? normalizeWaUsername(rawUsername)
    : null;
  if (rawUsername && !waUsername) {
    return res.status(400).json({
      error: 'Geçersiz WhatsApp kullanıcı adı (3–30 karakter, a-z 0-9 . _).',
    });
  }
  const hash = await bcrypt.hash(password, 12);
  try {
    const { rows } = await query(
      `INSERT INTO users (email, password_hash, full_name, role, wa_phone, wa_username)
       VALUES ($1, $2, $3, $4, $5, $6)
       RETURNING ${userSelect}`,
      [email, hash, fullName, role, waPhone, waUsername],
    );
    res.status(201).json({ user: rows[0] });
  } catch (err: unknown) {
    const e = err as { code?: string };
    if (e.code === '23505') {
      return res.status(409).json({
        error: 'Bu e-posta veya WhatsApp kullanıcı adı zaten kayıtlı.',
      });
    }
    throw err;
  }
});

router.patch('/:id', async (req, res) => {
  const schema = z.object({
    fullName: z.string().min(2).optional(),
    role: z.enum(['admin', 'technician']).optional(),
    isActive: z.boolean().optional(),
    password: z.string().min(8).optional(),
    waPhone: z.string().optional().nullable(),
    waUsername: z.string().optional().nullable(),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ error: 'Geçersiz güncelleme.' });
  }

  const targetId = req.params.id;
  const existing = await query<{ role: string; is_active: boolean }>(
    'SELECT role, is_active FROM users WHERE id = $1',
    [targetId],
  );
  if (!existing.rows[0]) {
    return res.status(404).json({ error: 'Kullanıcı bulunamadı.' });
  }

  const data = parsed.data;
  const wouldLoseAdmin =
    existing.rows[0].role === 'admin' &&
    ((data.role !== undefined && data.role !== 'admin') ||
      (data.isActive === false));

  if (wouldLoseAdmin) {
    const admins = await query<{ count: string }>(
      `SELECT COUNT(*)::text AS count FROM users
       WHERE role = 'admin' AND is_active = TRUE AND id <> $1`,
      [targetId],
    );
    if (Number(admins.rows[0].count) < 1) {
      return res.status(400).json({
        error: 'Son aktif yöneticinin rolü veya durumu değiştirilemez.',
      });
    }
  }

  const fields: string[] = [];
  const params: unknown[] = [];

  if (data.fullName !== undefined) {
    params.push(data.fullName);
    fields.push(`full_name = $${params.length}`);
  }
  if (data.role !== undefined) {
    params.push(data.role);
    fields.push(`role = $${params.length}`);
  }
  if (data.isActive !== undefined) {
    params.push(data.isActive);
    fields.push(`is_active = $${params.length}`);
  }
  if (data.password) {
    params.push(await bcrypt.hash(data.password, 12));
    fields.push(`password_hash = $${params.length}`);
  }
  if (data.waPhone !== undefined) {
    params.push(normalizeWaPhone(data.waPhone || '') || null);
    fields.push(`wa_phone = $${params.length}`);
  }
  if (data.waUsername !== undefined) {
    const rawUsername = (data.waUsername || '').trim();
    const waUsername = rawUsername ? normalizeWaUsername(rawUsername) : null;
    if (rawUsername && !waUsername) {
      return res.status(400).json({
        error: 'Geçersiz WhatsApp kullanıcı adı (3–30 karakter, a-z 0-9 . _).',
      });
    }
    params.push(waUsername);
    fields.push(`wa_username = $${params.length}`);
  }

  if (!fields.length) {
    return res.status(400).json({ error: 'Güncellenecek alan yok.' });
  }

  fields.push('updated_at = NOW()');
  params.push(targetId);

  try {
    const { rows } = await query(
      `UPDATE users SET ${fields.join(', ')}
       WHERE id = $${params.length}
       RETURNING ${userSelect}`,
      params,
    );
    if (!rows[0]) return res.status(404).json({ error: 'Kullanıcı bulunamadı.' });
    res.json({ user: rows[0] });
  } catch (err: unknown) {
    const e = err as { code?: string };
    if (e.code === '23505') {
      return res.status(409).json({
        error: 'Bu e-posta veya WhatsApp kullanıcı adı zaten kayıtlı.',
      });
    }
    throw err;
  }
});

router.delete('/:id', async (req, res) => {
  const targetId = req.params.id;
  if (targetId === req.user!.id) {
    return res.status(400).json({ error: 'Kendi hesabınızı silemezsiniz.' });
  }

  const target = await query<{ role: string; is_active: boolean }>(
    'SELECT role, is_active FROM users WHERE id = $1',
    [targetId],
  );
  if (!target.rows[0]) {
    return res.status(404).json({ error: 'Kullanıcı bulunamadı.' });
  }

  if (target.rows[0].role === 'admin') {
    const admins = await query<{ count: string }>(
      `SELECT COUNT(*)::text AS count FROM users
       WHERE role = 'admin' AND is_active = TRUE AND id <> $1`,
      [targetId],
    );
    if (Number(admins.rows[0].count) < 1) {
      return res.status(400).json({
        error: 'Son aktif yönetici silinemez.',
      });
    }
  }

  await query('DELETE FROM users WHERE id = $1', [targetId]);
  res.json({ ok: true });
});

export default router;
