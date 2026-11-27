import { Router } from 'express';
import { z } from 'zod';
import { query } from '../db/pool.js';
import { requireAuth, requireRole } from '../middleware/auth.js';

const router = Router();
router.use(requireAuth);

type GroupRow = {
  id: string;
  name: string;
  description: string | null;
  createdAt: string;
  memberCount: string;
};

async function loadGroupMembers(groupId: string) {
  const { rows } = await query<{
    id: string;
    email: string;
    fullName: string;
    role: string;
    isActive: boolean;
  }>(
    `SELECT u.id, u.email, u.full_name AS "fullName", u.role, u.is_active AS "isActive"
     FROM user_group_members m
     JOIN users u ON u.id = m.user_id
     WHERE m.group_id = $1
     ORDER BY u.full_name ASC`,
    [groupId],
  );
  return rows;
}

router.get('/', async (_req, res) => {
  const { rows } = await query<GroupRow>(
    `SELECT g.id, g.name, g.description,
            g.created_at AS "createdAt",
            COUNT(m.user_id)::text AS "memberCount"
     FROM user_groups g
     LEFT JOIN user_group_members m ON m.group_id = g.id
     GROUP BY g.id
     ORDER BY g.name ASC`,
  );

  const groups = await Promise.all(
    rows.map(async (g) => ({
      id: g.id,
      name: g.name,
      description: g.description,
      createdAt: g.createdAt,
      memberCount: Number(g.memberCount),
      members: await loadGroupMembers(g.id),
    })),
  );

  res.json({ groups });
});

router.get('/:id', async (req, res) => {
  const { rows } = await query<{
    id: string;
    name: string;
    description: string | null;
    createdAt: string;
  }>(
    `SELECT id, name, description, created_at AS "createdAt"
     FROM user_groups WHERE id = $1`,
    [req.params.id],
  );
  if (!rows[0]) return res.status(404).json({ error: 'Grup bulunamadı.' });
  const members = await loadGroupMembers(rows[0].id);
  res.json({
    group: {
      ...rows[0],
      memberCount: members.length,
      members,
    },
  });
});

const createSchema = z.object({
  name: z.string().trim().min(2).max(80),
  description: z.string().trim().max(300).optional().nullable(),
  memberIds: z.array(z.string().uuid()).optional().default([]),
});

router.post('/', requireRole('admin'), async (req, res) => {
  const parsed = createSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ error: 'Geçersiz grup bilgileri.' });
  }

  const { name, description, memberIds } = parsed.data;
  try {
    const { rows } = await query<{
      id: string;
      name: string;
      description: string | null;
      createdAt: string;
    }>(
      `INSERT INTO user_groups (name, description)
       VALUES ($1, $2)
       RETURNING id, name, description, created_at AS "createdAt"`,
      [name, description || null],
    );
    const group = rows[0];

    const uniqueIds = [...new Set(memberIds)];
    for (const userId of uniqueIds) {
      await query(
        `INSERT INTO user_group_members (group_id, user_id)
         SELECT $1, id FROM users WHERE id = $2
         ON CONFLICT DO NOTHING`,
        [group.id, userId],
      );
    }

    const members = await loadGroupMembers(group.id);
    res.status(201).json({
      group: { ...group, memberCount: members.length, members },
    });
  } catch (err: unknown) {
    const e = err as { code?: string };
    if (e.code === '23505') {
      return res.status(409).json({ error: 'Bu grup adı zaten var.' });
    }
    throw err;
  }
});

const updateSchema = z.object({
  name: z.string().trim().min(2).max(80).optional(),
  description: z.string().trim().max(300).optional().nullable(),
  memberIds: z.array(z.string().uuid()).optional(),
});

router.patch('/:id', requireRole('admin'), async (req, res) => {
  const parsed = updateSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ error: 'Geçersiz güncelleme.' });
  }

  const groupId = req.params.id;
  const existing = await query('SELECT id FROM user_groups WHERE id = $1', [groupId]);
  if (!existing.rows[0]) {
    return res.status(404).json({ error: 'Grup bulunamadı.' });
  }

  const data = parsed.data;
  const fields: string[] = [];
  const params: unknown[] = [];

  if (data.name !== undefined) {
    params.push(data.name);
    fields.push(`name = $${params.length}`);
  }
  if (data.description !== undefined) {
    params.push(data.description);
    fields.push(`description = $${params.length}`);
  }

  if (fields.length) {
    fields.push('updated_at = NOW()');
    params.push(groupId);
    try {
      await query(
        `UPDATE user_groups SET ${fields.join(', ')} WHERE id = $${params.length}`,
        params,
      );
    } catch (err: unknown) {
      const e = err as { code?: string };
      if (e.code === '23505') {
        return res.status(409).json({ error: 'Bu grup adı zaten var.' });
      }
      throw err;
    }
  }

  if (data.memberIds) {
    const uniqueIds = [...new Set(data.memberIds)];
    await query('DELETE FROM user_group_members WHERE group_id = $1', [groupId]);
    for (const userId of uniqueIds) {
      await query(
        `INSERT INTO user_group_members (group_id, user_id)
         SELECT $1, id FROM users WHERE id = $2
         ON CONFLICT DO NOTHING`,
        [groupId, userId],
      );
    }
  }

  const { rows } = await query<{
    id: string;
    name: string;
    description: string | null;
    createdAt: string;
  }>(
    `SELECT id, name, description, created_at AS "createdAt"
     FROM user_groups WHERE id = $1`,
    [groupId],
  );
  const members = await loadGroupMembers(groupId);
  res.json({
    group: { ...rows[0], memberCount: members.length, members },
  });
});

router.delete('/:id', requireRole('admin'), async (req, res) => {
  const { rows } = await query('DELETE FROM user_groups WHERE id = $1 RETURNING id', [
    req.params.id,
  ]);
  if (!rows[0]) return res.status(404).json({ error: 'Grup bulunamadı.' });
  res.json({ ok: true });
});

export default router;
