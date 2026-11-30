import { useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import { api } from '../api';
import { useAuth } from '../auth';
import { ConfirmDialog } from '../components/ConfirmDialog';
import { useI18n } from '../i18n/I18nContext';
import type { Task, TaskPriority, TaskStatus } from '../types';

interface AssigneeOption {
  id: string;
  fullName: string;
  role: string;
}

type ListFilter = 'mine' | 'all';
type StatusFilter = 'open' | 'done' | 'all';

export function TasksPage() {
  const { user } = useAuth();
  const { t } = useI18n();
  const isAdmin = user?.role === 'admin';
  const titleRef = useRef<HTMLInputElement>(null);

  const [tasks, setTasks] = useState<Task[]>([]);
  const [assignees, setAssignees] = useState<AssigneeOption[]>([]);
  const [error, setError] = useState('');
  const [info, setInfo] = useState('');
  const [busy, setBusy] = useState(false);
  const [listFilter, setListFilter] = useState<ListFilter>('mine');
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('open');
  const [editing, setEditing] = useState<Task | null>(null);
  const [pendingDelete, setPendingDelete] = useState<Task | null>(null);
  const [pendingComplete, setPendingComplete] = useState<Task | null>(null);
  const [pendingReopen, setPendingReopen] = useState<Task | null>(null);
  const [form, setForm] = useState({
    title: '',
    description: '',
    priority: 'normal' as TaskPriority,
    assigneeId: '',
  });

  async function load() {
    const statusQ =
      statusFilter === 'all' ? '' : `&status=${statusFilter}`;
    const filterQ = isAdmin ? `filter=${listFilter}` : 'filter=mine';
    const data = await api<{ tasks: Task[] }>(
      `/api/tasks?${filterQ}${statusQ}`,
    );
    setTasks(data.tasks);
  }

  useEffect(() => {
    load().catch((err) => setError((err as Error).message));
  }, [listFilter, statusFilter, isAdmin]);

  useEffect(() => {
    api<{ users: AssigneeOption[] }>('/api/tasks/assignees')
      .then((data) => setAssignees(data.users || []))
      .catch(() => setAssignees([]));
  }, []);

  useEffect(() => {
    if (!form.assigneeId && user?.id) {
      setForm((f) => ({ ...f, assigneeId: user.id }));
    }
  }, [user?.id, form.assigneeId]);

  const counts = useMemo(() => {
    const open = tasks.filter((x) => x.status === 'open').length;
    const done = tasks.filter((x) => x.status === 'done').length;
    return { open, done, total: tasks.length };
  }, [tasks]);

  function resetForm() {
    setForm({
      title: '',
      description: '',
      priority: 'normal',
      assigneeId: user?.id || '',
    });
    setEditing(null);
  }

  function focusComposer() {
    titleRef.current?.focus();
    titleRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' });
  }

  function openEdit(task: Task) {
    setEditing(task);
    setForm({
      title: task.title,
      description: task.description || '',
      priority: task.priority,
      assigneeId: task.assigneeId,
    });
    setError('');
    requestAnimationFrame(() => focusComposer());
  }

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    if (!form.title.trim()) return;
    setBusy(true);
    setError('');
    setInfo('');
    try {
      const body = {
        title: form.title.trim(),
        description: form.description.trim() || null,
        priority: form.priority,
        assigneeId: form.assigneeId || user?.id,
        dueAt: null,
      };
      const result = editing
        ? await api<{ task: Task; notified?: boolean }>(
            `/api/tasks/${editing.id}`,
            {
              method: 'PATCH',
              body: JSON.stringify(body),
            },
          )
        : await api<{ task: Task; notified?: boolean }>('/api/tasks', {
            method: 'POST',
            body: JSON.stringify(body),
          });
      setInfo(
        result.notified ? t('taskAssignNotifyOk') : t('taskAssignSaved'),
      );
      resetForm();
      await load();
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  }

  async function quickAssign(task: Task, assigneeId: string) {
    if (!assigneeId || assigneeId === task.assigneeId) return;
    setBusy(true);
    setError('');
    setInfo('');
    try {
      const result = await api<{ task: Task; notified?: boolean }>(
        `/api/tasks/${task.id}`,
        {
          method: 'PATCH',
          body: JSON.stringify({ assigneeId }),
        },
      );
      setInfo(
        result.notified ? t('taskAssignNotifyOk') : t('taskAssignSaved'),
      );
      await load();
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  }

  async function setTaskStatus(task: Task, status: TaskStatus) {
    setBusy(true);
    setError('');
    setInfo('');
    try {
      await api(`/api/tasks/${task.id}`, {
        method: 'PATCH',
        body: JSON.stringify({ status }),
      });
      setPendingComplete(null);
      setPendingReopen(null);
      await load();
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  }

  async function confirmDelete() {
    if (!pendingDelete) return;
    setBusy(true);
    setError('');
    try {
      await api(`/api/tasks/${pendingDelete.id}`, { method: 'DELETE' });
      setPendingDelete(null);
      await load();
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  }

  function priorityLabel(p: TaskPriority) {
    if (p === 'high') return t('taskPriorityHigh');
    if (p === 'low') return t('taskPriorityLow');
    return t('taskPriorityNormal');
  }

  function canDelete(task: Task) {
    return isAdmin || task.createdById === user?.id;
  }

  const priorities: TaskPriority[] = ['low', 'normal', 'high'];

  return (
    <div className="tasks-page">
      {error && <div className="alert danger">{error}</div>}
      {info && <div className="alert ok">{info}</div>}

      <section className="panel tickets-board">
        <div className="tickets-board-head">
          <div className="tickets-board-title">
            <p className="tickets-board-kicker">{t('tasksKicker')}</p>
            <h2>{t('pageTasks')}</h2>
            <p className="tickets-board-count">
              {counts.open} {t('taskOpenCount')} · {counts.done}{' '}
              {t('taskDoneCount')}
            </p>
          </div>
          <div className="tickets-board-cta">
            <button
              type="button"
              className="btn btn-primary"
              onClick={() => {
                if (editing) resetForm();
                focusComposer();
              }}
            >
              {t('taskAdd')}
            </button>
          </div>
        </div>

        <form
          className={`task-composer${editing ? ' is-editing' : ''}`}
          onSubmit={onSubmit}
        >
          <div className="task-composer-top">
            <div>
              <p className="task-composer-kicker">{t('tasksKicker')}</p>
              <h3>{editing ? t('taskEdit') : t('taskComposerHint')}</h3>
            </div>
            {editing && (
              <button
                type="button"
                className="btn btn-ghost btn-sm"
                onClick={resetForm}
              >
                {t('cancel')}
              </button>
            )}
          </div>

          <div className="task-composer-fields">
            <label className="task-field task-field-title">
              <span>{t('taskTitle')}</span>
              <input
                ref={titleRef}
                className="input"
                value={form.title}
                onChange={(e) => setForm({ ...form, title: e.target.value })}
                placeholder={t('taskTitlePlaceholder')}
                required
                maxLength={300}
              />
            </label>

            <label className="task-field">
              <span>{t('taskDescription')}</span>
              <textarea
                className="input"
                rows={3}
                value={form.description}
                onChange={(e) =>
                  setForm({ ...form, description: e.target.value })
                }
                placeholder={t('taskDescriptionPlaceholder')}
                maxLength={4000}
              />
            </label>

            <div className="task-field">
              <span>{t('taskPriority')}</span>
              <div
                className="task-priority-seg"
                role="group"
                aria-label={t('taskPriority')}
              >
                {priorities.map((p) => (
                  <button
                    key={p}
                    type="button"
                    className={`task-priority-opt prio-${p}${
                      form.priority === p ? ' active' : ''
                    }`}
                    onClick={() => setForm({ ...form, priority: p })}
                  >
                    {priorityLabel(p)}
                  </button>
                ))}
              </div>
            </div>

            <div className="task-assign-box">
              <div className="task-assign-head">
                <strong>{t('taskAssignSection')}</strong>
                <span>{t('taskAssignHint')}</span>
              </div>
              <label className="task-field">
                <span>{t('taskAssignee')}</span>
                <select
                  className="select"
                  value={form.assigneeId}
                  onChange={(e) =>
                    setForm({ ...form, assigneeId: e.target.value })
                  }
                >
                  {assignees.map((a) => (
                    <option key={a.id} value={a.id}>
                      {a.fullName}
                      {a.id === user?.id ? ` (${t('you')})` : ''}
                    </option>
                  ))}
                </select>
              </label>
            </div>
          </div>

          <div className="task-composer-actions">
            <button
              type="submit"
              className="btn btn-primary"
              disabled={busy || !form.title.trim()}
            >
              {busy
                ? t('creating')
                : editing
                  ? t('saveUser')
                  : t('taskCreate')}
            </button>
            {(editing || form.title || form.description) && (
              <button
                type="button"
                className="btn btn-ghost"
                onClick={resetForm}
                disabled={busy}
              >
                {t('cancel')}
              </button>
            )}
          </div>
        </form>

        <div className="tickets-board-controls tasks-filters">
          <div className="filters" role="group" aria-label={t('taskStatusFilter')}>
            {(
              [
                ['open', t('taskFilterOpen')],
                ['done', t('taskFilterDone')],
                ['all', t('taskFilterAll')],
              ] as const
            ).map(([id, label]) => (
              <button
                key={id}
                type="button"
                className={`chip${statusFilter === id ? ' active' : ''}`}
                onClick={() => setStatusFilter(id)}
              >
                {label}
              </button>
            ))}
          </div>
          {isAdmin && (
            <div className="filters" role="group" aria-label={t('taskScopeFilter')}>
              <button
                type="button"
                className={`chip${listFilter === 'mine' ? ' active' : ''}`}
                onClick={() => setListFilter('mine')}
              >
                {t('taskFilterMine')}
              </button>
              <button
                type="button"
                className={`chip${listFilter === 'all' ? ' active' : ''}`}
                onClick={() => setListFilter('all')}
              >
                {t('taskFilterTeam')}
              </button>
            </div>
          )}
        </div>

        <div className="task-list">
          {tasks.length === 0 && (
            <p className="muted task-empty">{t('taskEmpty')}</p>
          )}
          {tasks.map((task) => (
            <article
              key={task.id}
              className={`task-card status-${task.status}`}
            >
              <div
                className={`task-status-badge${task.status === 'done' ? ' done' : ''}`}
                aria-hidden
              >
                {task.status === 'done' ? <CheckIcon /> : <span className="task-check-dot" />}
              </div>

              <div className="task-body">
                <div className="task-top">
                  <h3 className={task.status === 'done' ? 'done' : undefined}>
                    {task.title}
                  </h3>
                  <span className={`task-priority prio-${task.priority}`}>
                    {priorityLabel(task.priority)}
                  </span>
                </div>
                {task.description && (
                  <p className="task-desc">{task.description}</p>
                )}
                <div className="task-meta">
                  <span>
                    {t('taskAssignee')}: <strong>{task.assigneeName}</strong>
                  </span>
                  {task.createdById !== task.assigneeId && (
                    <span>
                      {t('taskCreatedBy')}: {task.createdByName}
                    </span>
                  )}
                  {task.status === 'done' && task.completedByName && (
                    <span className="task-completed-by">
                      {t('taskCompletedBy')}:{' '}
                      <strong>{task.completedByName}</strong>
                    </span>
                  )}
                </div>
                {task.status === 'open' && (
                  <label className="task-quick-assign">
                    <span>{t('taskQuickAssign')}</span>
                    <select
                      className="select"
                      value={task.assigneeId}
                      disabled={busy}
                      onChange={(e) => quickAssign(task, e.target.value)}
                    >
                      {assignees.map((a) => (
                        <option key={a.id} value={a.id}>
                          {a.fullName}
                          {a.id === user?.id ? ` (${t('you')})` : ''}
                        </option>
                      ))}
                    </select>
                  </label>
                )}
                <div className="task-card-cta">
                  {task.status === 'open' ? (
                    <button
                      type="button"
                      className="btn btn-complete"
                      disabled={busy}
                      onClick={() => setPendingComplete(task)}
                    >
                      <CheckIcon />
                      {t('taskComplete')}
                    </button>
                  ) : (
                    <button
                      type="button"
                      className="btn btn-ghost"
                      disabled={busy}
                      onClick={() => setPendingReopen(task)}
                    >
                      {t('taskReopen')}
                    </button>
                  )}
                </div>
              </div>

              <div className="task-actions">
                <button
                  type="button"
                  className="btn btn-ghost btn-sm"
                  onClick={() => openEdit(task)}
                  disabled={busy}
                >
                  {t('editUser')}
                </button>
                {canDelete(task) && (
                  <button
                    type="button"
                    className="btn btn-ghost btn-sm task-delete-btn"
                    onClick={() => setPendingDelete(task)}
                    disabled={busy}
                  >
                    {t('deleteUser')}
                  </button>
                )}
              </div>
            </article>
          ))}
        </div>
      </section>

      <ConfirmDialog
        open={Boolean(pendingComplete)}
        title={t('taskCompleteTitle')}
        message={t('taskCompleteConfirm', {
          title: pendingComplete?.title || '',
        })}
        confirmLabel={t('yes')}
        cancelLabel={t('no')}
        busy={busy}
        onConfirm={() => {
          if (pendingComplete) void setTaskStatus(pendingComplete, 'done');
        }}
        onCancel={() => setPendingComplete(null)}
      />

      <ConfirmDialog
        open={Boolean(pendingReopen)}
        title={t('taskReopenTitle')}
        message={t('taskReopenConfirm', {
          title: pendingReopen?.title || '',
        })}
        confirmLabel={t('yes')}
        cancelLabel={t('no')}
        busy={busy}
        onConfirm={() => {
          if (pendingReopen) void setTaskStatus(pendingReopen, 'open');
        }}
        onCancel={() => setPendingReopen(null)}
      />

      <ConfirmDialog
        open={Boolean(pendingDelete)}
        title={t('taskDeleteTitle')}
        message={t('taskDeleteConfirm', {
          title: pendingDelete?.title || '',
        })}
        confirmLabel={t('yes')}
        cancelLabel={t('no')}
        danger
        busy={busy}
        onConfirm={confirmDelete}
        onCancel={() => setPendingDelete(null)}
      />
    </div>
  );
}

function CheckIcon() {
  return (
    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" aria-hidden>
      <path
        d="M5 12.5 9.5 17 19 7.5"
        stroke="currentColor"
        strokeWidth="2.4"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}
