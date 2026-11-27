import { Router } from 'express';
import bcrypt from 'bcryptjs';
import { z } from 'zod';
import { query } from '../db/pool.js';
import { requireAuth, signToken } from '../middleware/auth.js';

const router = Router();

const loginSchema = z.object({
  email: z.string().email(),
  password: z.string().min(1),
});

router.post('/login', async (req, res) => {
  const parsed = loginSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ error: 'Geçersiz giriş bilgileri.' });
  }

  const { email, password } = parsed.data;
  const { rows } = await query(
    `SELECT id, email, password_hash, full_name, role, is_active
     FROM users WHERE lower(email) = lower($1)`,
    [email],
  );

  const user = rows[0];
  if (!user || !user.is_active) {
    return res.status(401).json({ error: 'E-posta veya şifre hatalı.' });
  }

  const ok = await bcrypt.compare(password, user.password_hash);
  if (!ok) {
    return res.status(401).json({ error: 'E-posta veya şifre hatalı.' });
  }

  const authUser = {
    id: user.id as string,
    email: user.email as string,
    fullName: user.full_name as string,
    role: user.role as 'admin' | 'technician',
  };

  return res.json({
    token: signToken(authUser),
    user: authUser,
  });
});

router.get('/me', requireAuth, async (req, res) => {
  const { rows } = await query(
    `SELECT id, email, full_name AS "fullName", role, is_active AS "isActive"
     FROM users WHERE id = $1`,
    [req.user!.id],
  );
  if (!rows[0] || !rows[0].isActive) {
    return res.status(401).json({ error: 'Kullanıcı bulunamadı.' });
  }
  return res.json({ user: rows[0] });
});

export default router;
