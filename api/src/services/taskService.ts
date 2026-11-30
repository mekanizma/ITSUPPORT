import { query } from '../db/pool.js';
import { notifyTaskAssigned } from './notificationService.js';

export type TaskStatus = 'open' | 'done';
export type TaskPriority = 'low' | 'normal' | 'high';

const PRIORITY_LABEL: Record<TaskPriority, string> = {
  low: 'Düşük / Low',
  normal: 'Normal',
  high: 'Yüksek / High',
};

export interface TaskRow {
  id: string;
  title: string;
  description: string | null;
  status: TaskStatus;
  priority: TaskPriority;
  createdById: string;
  createdByName: string;
  assigneeId: string;
  assigneeName: string;
  completedById: string | null;
  completedByName: string | null;
  dueAt: string | null;
  completedAt: string | null;
  createdAt: string;
  updatedAt: string;
}

const selectSql = `
  SELECT t.id,
         t.title,
         t.description,
         t.status::text AS status,
         t.priority::text AS priority,
         t.created_by_id AS "createdById",
         cb.full_name AS "createdByName",
         t.assignee_id AS "assigneeId",
         a.full_name AS "assigneeName",
         t.completed_by_id AS "completedById",
         cp.full_name AS "completedByName",
         to_char(t.due_at, 'YYYY-MM-DD') AS "dueAt",
         t.completed_at AS "completedAt",
         t.created_at AS "createdAt",
         t.updated_at AS "updatedAt"
  FROM tasks t
  JOIN users cb ON cb.id = t.created_by_id
  JOIN users a ON a.id = t.assignee_id
  LEFT JOIN users cp ON cp.id = t.completed_by_id
`;

export async function listTasks(params: {
  userId: string;
  role: string;
  filter?: string;
  status?: string;
}) {
  const conditions: string[] = [];
  const values: unknown[] = [];

  const filter = params.filter || 'mine';
  if (params.role !== 'admin' || filter === 'mine') {
    values.push(params.userId);
    const i = values.length;
    conditions.push(`(t.assignee_id = $${i} OR t.created_by_id = $${i})`);
  }

  if (params.status === 'open' || params.status === 'done') {
    values.push(params.status);
    conditions.push(`t.status = $${values.length}::task_status`);
  }

  const where = conditions.length ? `WHERE ${conditions.join(' AND ')}` : '';
  const { rows } = await query<TaskRow>(
    `${selectSql}
     ${where}
     ORDER BY
       CASE t.status WHEN 'open' THEN 0 ELSE 1 END,
       CASE t.priority WHEN 'high' THEN 0 WHEN 'normal' THEN 1 ELSE 2 END,
       t.due_at NULLS LAST,
       t.created_at DESC`,
    values,
  );
  return rows;
}

export async function createTask(params: {
  title: string;
  description?: string | null;
  priority?: TaskPriority;
  assigneeId?: string | null;
  dueAt?: string | null;
  createdById: string;
}) {
  const title = params.title.trim();
  if (!title) {
    return { ok: false as const, error: 'Başlık gerekli.', code: 400 };
  }

  let assigneeId = params.assigneeId?.trim() || params.createdById;
  const assignee = await query<{ id: string; is_active: boolean }>(
    `SELECT id, is_active FROM users WHERE id = $1`,
    [assigneeId],
  );
  if (!assignee.rows[0]?.is_active) {
    return { ok: false as const, error: 'Atanacak kullanıcı bulunamadı.', code: 404 };
  }
  assigneeId = assignee.rows[0].id;

  const priority = params.priority || 'normal';
  const dueAt = params.dueAt?.trim() || null;
  if (dueAt && !/^\d{4}-\d{2}-\d{2}$/.test(dueAt)) {
    return { ok: false as const, error: 'Geçersiz tarih.', code: 400 };
  }

  const { rows } = await query<{ id: string }>(
    `INSERT INTO tasks (title, description, priority, created_by_id, assignee_id, due_at)
     VALUES ($1, $2, $3::task_priority, $4, $5, $6::date)
     RETURNING id`,
    [
      title,
      params.description?.trim() || null,
      priority,
      params.createdById,
      assigneeId,
      dueAt,
    ],
  );

  const task = await getTaskById(rows[0].id);
  if (task && assigneeId !== params.createdById) {
    const actor = await query<{ full_name: string }>(
      `SELECT full_name FROM users WHERE id = $1`,
      [params.createdById],
    );
    void notifyTaskAssigned({
      taskId: task.id,
      title: task.title,
      description: task.description,
      priority: PRIORITY_LABEL[task.priority] || task.priority,
      assigneeId,
      actorId: params.createdById,
      actorName: actor.rows[0]?.full_name || null,
    }).catch((err) =>
      console.error('[mail] görev atama:', (err as Error).message),
    );
  }
  return { ok: true as const, task, notified: assigneeId !== params.createdById };
}

export async function getTaskById(id: string) {
  const { rows } = await query<TaskRow>(`${selectSql} WHERE t.id = $1`, [id]);
  return rows[0] || null;
}

function canManageTask(
  task: TaskRow,
  userId: string,
  role: string,
): boolean {
  return (
    role === 'admin' ||
    task.assigneeId === userId ||
    task.createdById === userId
  );
}

export async function updateTask(params: {
  taskId: string;
  userId: string;
  role: string;
  title?: string;
  description?: string | null;
  priority?: TaskPriority;
  assigneeId?: string | null;
  dueAt?: string | null;
  status?: TaskStatus;
}) {
  const task = await getTaskById(params.taskId);
  if (!task) {
    return { ok: false as const, error: 'Görev bulunamadı.', code: 404 };
  }
  if (!canManageTask(task, params.userId, params.role)) {
    return { ok: false as const, error: 'Bu görev için yetkiniz yok.', code: 403 };
  }

  const title =
    params.title !== undefined ? params.title.trim() : task.title;
  if (!title) {
    return { ok: false as const, error: 'Başlık gerekli.', code: 400 };
  }

  const previousAssigneeId = task.assigneeId;
  let assigneeId = task.assigneeId;
  if (params.assigneeId !== undefined && params.assigneeId !== null) {
    const assignee = await query<{ id: string; is_active: boolean }>(
      `SELECT id, is_active FROM users WHERE id = $1`,
      [params.assigneeId],
    );
    if (!assignee.rows[0]?.is_active) {
      return { ok: false as const, error: 'Atanacak kullanıcı bulunamadı.', code: 404 };
    }
    assigneeId = assignee.rows[0].id;
  }

  const priority = params.priority || (task.priority as TaskPriority);
  const description =
    params.description !== undefined
      ? params.description?.trim() || null
      : task.description;
  const dueAt =
    params.dueAt !== undefined
      ? params.dueAt?.trim() || null
      : task.dueAt;
  if (dueAt && !/^\d{4}-\d{2}-\d{2}$/.test(dueAt)) {
    return { ok: false as const, error: 'Geçersiz tarih.', code: 400 };
  }

  const status = params.status || (task.status as TaskStatus);
  const becomingDone = status === 'done' && task.status !== 'done';
  const becomingOpen = status === 'open' && task.status === 'done';
  const completedAt =
    status === 'done'
      ? becomingDone
        ? new Date().toISOString()
        : task.completedAt || new Date().toISOString()
      : null;
  const completedById = becomingDone
    ? params.userId
    : becomingOpen
      ? null
      : task.completedById;

  await query(
    `UPDATE tasks
     SET title = $1,
         description = $2,
         priority = $3::task_priority,
         assignee_id = $4,
         due_at = $5::date,
         status = $6::task_status,
         completed_at = $7,
         completed_by_id = $8,
         updated_at = NOW()
     WHERE id = $9`,
    [
      title,
      description,
      priority,
      assigneeId,
      dueAt,
      status,
      completedAt,
      completedById,
      params.taskId,
    ],
  );

  const updated = await getTaskById(params.taskId);
  const assigneeChanged = assigneeId !== previousAssigneeId;
  if (updated && assigneeChanged && assigneeId !== params.userId) {
    const actor = await query<{ full_name: string }>(
      `SELECT full_name FROM users WHERE id = $1`,
      [params.userId],
    );
    void notifyTaskAssigned({
      taskId: updated.id,
      title: updated.title,
      description: updated.description,
      priority: PRIORITY_LABEL[updated.priority] || updated.priority,
      assigneeId,
      actorId: params.userId,
      actorName: actor.rows[0]?.full_name || null,
    }).catch((err) =>
      console.error('[mail] görev atama:', (err as Error).message),
    );
  }
  return {
    ok: true as const,
    task: updated,
    notified: assigneeChanged && assigneeId !== params.userId,
  };
}

export async function deleteTask(params: {
  taskId: string;
  userId: string;
  role: string;
}) {
  const task = await getTaskById(params.taskId);
  if (!task) {
    return { ok: false as const, error: 'Görev bulunamadı.', code: 404 };
  }
  if (params.role !== 'admin' && task.createdById !== params.userId) {
    return { ok: false as const, error: 'Bu görevi silme yetkiniz yok.', code: 403 };
  }
  await query(`DELETE FROM tasks WHERE id = $1`, [params.taskId]);
  return { ok: true as const };
}
