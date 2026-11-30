import { Router } from 'express';
import { z } from 'zod';
import { requireAuth } from '../middleware/auth.js';
import {
  createTask,
  deleteTask,
  listTasks,
  updateTask,
} from '../services/taskService.js';
import { getAssignableTargets } from '../services/ticketService.js';

const router = Router();
router.use(requireAuth);

router.get('/', async (req, res) => {
  const filter = typeof req.query.filter === 'string' ? req.query.filter : undefined;
  const status = typeof req.query.status === 'string' ? req.query.status : undefined;
  const tasks = await listTasks({
    userId: req.user!.id,
    role: req.user!.role,
    filter,
    status,
  });
  res.json({ tasks });
});

router.get('/assignees', async (_req, res) => {
  const targets = await getAssignableTargets();
  res.json({ users: targets.users });
});

const createSchema = z.object({
  title: z.string().min(1).max(300),
  description: z.string().max(4000).optional().nullable(),
  priority: z.enum(['low', 'normal', 'high']).optional(),
  assigneeId: z.string().uuid().optional().nullable(),
  dueAt: z.string().optional().nullable(),
});

router.post('/', async (req, res) => {
  const parsed = createSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ error: 'Geçersiz görev bilgileri.' });
  }
  const result = await createTask({
    ...parsed.data,
    createdById: req.user!.id,
  });
  if (!result.ok) return res.status(result.code).json({ error: result.error });
  res.status(201).json({
    task: result.task,
    notified: Boolean(result.notified),
  });
});

const updateSchema = z.object({
  title: z.string().min(1).max(300).optional(),
  description: z.string().max(4000).optional().nullable(),
  priority: z.enum(['low', 'normal', 'high']).optional(),
  assigneeId: z.string().uuid().optional().nullable(),
  dueAt: z.string().optional().nullable(),
  status: z.enum(['open', 'done']).optional(),
});

router.patch('/:id', async (req, res) => {
  const parsed = updateSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ error: 'Geçersiz güncelleme.' });
  }
  const result = await updateTask({
    taskId: req.params.id,
    userId: req.user!.id,
    role: req.user!.role,
    ...parsed.data,
  });
  if (!result.ok) return res.status(result.code).json({ error: result.error });
  res.json({
    task: result.task,
    notified: Boolean(result.notified),
  });
});

router.delete('/:id', async (req, res) => {
  const result = await deleteTask({
    taskId: req.params.id,
    userId: req.user!.id,
    role: req.user!.role,
  });
  if (!result.ok) return res.status(result.code).json({ error: result.error });
  res.json({ ok: true });
});

export default router;
