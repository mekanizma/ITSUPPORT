import { useEffect, useState, type FormEvent } from 'react';
import { api } from '../api';
import { useAuth } from '../auth';
import { ConfirmDialog } from '../components/ConfirmDialog';
import { useI18n } from '../i18n/I18nContext';
import type { User, UserGroup, UserRole } from '../types';

function initials(name: string) {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (!parts.length) return '?';
  if (parts.length === 1) return parts[0].slice(0, 2).toLocaleUpperCase('tr-TR');
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toLocaleUpperCase('tr-TR');
}

type Tab = 'users' | 'groups';

export function UsersPage() {
  const { user: me } = useAuth();
  const { t, roleLabel } = useI18n();
  const [tab, setTab] = useState<Tab>('users');
  const [users, setUsers] = useState<User[]>([]);
  const [groups, setGroups] = useState<UserGroup[]>([]);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [showCreate, setShowCreate] = useState(false);
  const [form, setForm] = useState({
    email: '',
    password: '',
    fullName: '',
    role: 'technician' as UserRole,
    waPhone: '',
    waUsername: '',
  });
  const [editing, setEditing] = useState<User | null>(null);
  const [editForm, setEditForm] = useState({
    fullName: '',
    role: 'technician' as UserRole,
    password: '',
    waPhone: '',
    waUsername: '',
  });
  const [pendingDelete, setPendingDelete] = useState<User | null>(null);

  const [showGroupForm, setShowGroupForm] = useState(false);
  const [editingGroup, setEditingGroup] = useState<UserGroup | null>(null);
  const [groupForm, setGroupForm] = useState({
    name: '',
    description: '',
    memberIds: [] as string[],
  });
  const [pendingDeleteGroup, setPendingDeleteGroup] = useState<UserGroup | null>(null);

  async function loadUsers() {
    const data = await api<{ users: User[] }>('/api/users');
    setUsers(data.users);
  }

  async function loadGroups() {
    const data = await api<{ groups: UserGroup[] }>('/api/groups');
    setGroups(data.groups);
  }

  async function loadAll() {
    await Promise.all([loadUsers(), loadGroups()]);
  }

  useEffect(() => {
    loadAll().catch((err) => setError((err as Error).message));
  }, []);

  async function onCreate(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError('');
    try {
      await api('/api/users', {
        method: 'POST',
        body: JSON.stringify({
          ...form,
          waPhone: form.waPhone.trim() || null,
          waUsername: form.waUsername.trim() || null,
        }),
      });
      setForm({
        email: '',
        password: '',
        fullName: '',
        role: 'technician',
        waPhone: '',
        waUsername: '',
      });
      setShowCreate(false);
      await loadUsers();
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  }

  function openEdit(user: User) {
    setEditing(user);
    setEditForm({
      fullName: user.fullName,
      role: user.role,
      password: '',
      waPhone: user.waPhone || '',
      waUsername: user.waUsername || '',
    });
    setError('');
  }

  async function onSaveEdit(e: FormEvent) {
    e.preventDefault();
    if (!editing) return;
    setBusy(true);
    setError('');
    try {
      await api(`/api/users/${editing.id}`, {
        method: 'PATCH',
        body: JSON.stringify({
          fullName: editForm.fullName.trim(),
          role: editForm.role,
          password: editForm.password.trim() || undefined,
          waPhone: editForm.waPhone.trim() || null,
          waUsername: editForm.waUsername.trim() || null,
        }),
      });
      setEditing(null);
      await loadUsers();
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  }

  async function toggleActive(user: User) {
    setBusy(true);
    setError('');
    try {
      await api(`/api/users/${user.id}`, {
        method: 'PATCH',
        body: JSON.stringify({ isActive: !user.isActive }),
      });
      await loadUsers();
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
      await api(`/api/users/${pendingDelete.id}`, { method: 'DELETE' });
      setPendingDelete(null);
      await loadAll();
    } catch (err) {
      setError((err as Error).message || t('deleteUserFailed'));
      setPendingDelete(null);
    } finally {
      setBusy(false);
    }
  }

  function openCreateGroup() {
    setEditingGroup(null);
    setGroupForm({ name: '', description: '', memberIds: [] });
    setShowGroupForm(true);
    setError('');
  }

  function openEditGroup(group: UserGroup) {
    setEditingGroup(group);
    setGroupForm({
      name: group.name,
      description: group.description || '',
      memberIds: group.members.map((m) => m.id),
    });
    setShowGroupForm(true);
    setError('');
  }

  function toggleMember(userId: string) {
    setGroupForm((prev) => ({
      ...prev,
      memberIds: prev.memberIds.includes(userId)
        ? prev.memberIds.filter((id) => id !== userId)
        : [...prev.memberIds, userId],
    }));
  }

  async function onSaveGroup(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError('');
    try {
      const payload = {
        name: groupForm.name.trim(),
        description: groupForm.description.trim() || null,
        memberIds: groupForm.memberIds,
      };
      if (editingGroup) {
        await api(`/api/groups/${editingGroup.id}`, {
          method: 'PATCH',
          body: JSON.stringify(payload),
        });
      } else {
        await api('/api/groups', {
          method: 'POST',
          body: JSON.stringify(payload),
        });
      }
      setShowGroupForm(false);
      setEditingGroup(null);
      await loadGroups();
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  }

  async function confirmDeleteGroup() {
    if (!pendingDeleteGroup) return;
    setBusy(true);
    setError('');
    try {
      await api(`/api/groups/${pendingDeleteGroup.id}`, { method: 'DELETE' });
      setPendingDeleteGroup(null);
      await loadGroups();
    } catch (err) {
      setError((err as Error).message || t('deleteGroupFailed'));
      setPendingDeleteGroup(null);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="users-page">
      <div className="users-toolbar">
        <div>
          <h2 className="users-title">
            {tab === 'users' ? t('usersList') : t('usersTabGroups')}
          </h2>
          <p className="users-sub">
            {tab === 'users'
              ? t('usersListSub', { count: users.length })
              : t('groupsListSub', { count: groups.length })}
          </p>
        </div>
        <div className="users-toolbar-actions">
          <div className="users-tabs" role="tablist">
            <button
              type="button"
              role="tab"
              aria-selected={tab === 'users'}
              className={`users-tab ${tab === 'users' ? 'active' : ''}`}
              onClick={() => setTab('users')}
            >
              {t('usersTabUsers')}
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={tab === 'groups'}
              className={`users-tab ${tab === 'groups' ? 'active' : ''}`}
              onClick={() => setTab('groups')}
            >
              {t('usersTabGroups')}
            </button>
          </div>
          {tab === 'users' ? (
            <button
              className="btn btn-primary"
              type="button"
              onClick={() => {
                setError('');
                setShowCreate(true);
              }}
            >
              {t('newUser')}
            </button>
          ) : (
            <button className="btn btn-primary" type="button" onClick={openCreateGroup}>
              {t('newGroup')}
            </button>
          )}
        </div>
      </div>

      {error && <div className="alert danger">{error}</div>}

      {tab === 'users' && (
        <>
          {users.length === 0 ? (
            <div className="users-empty">{t('noUsers')}</div>
          ) : (
            <div className="users-grid">
              {users.map((u) => {
                const isSelf = me?.id === u.id;
                return (
                  <article
                    key={u.id}
                    className={`staff-card ${u.isActive ? '' : 'is-inactive'}`}
                  >
                    <div className="staff-card-main">
                      <div
                        className={`staff-avatar ${u.role === 'admin' ? 'admin' : 'tech'}`}
                        aria-hidden
                      >
                        {initials(u.fullName)}
                      </div>
                      <div className="staff-meta">
                        <div className="staff-name-row">
                          <strong className="staff-name">{u.fullName}</strong>
                          {isSelf && <span className="staff-you">{t('you')}</span>}
                        </div>
                        <div className="staff-email">{u.email}</div>
                        {u.waPhone && (
                          <div className="staff-email">WA: +{u.waPhone}</div>
                        )}
                        {u.waUsername && (
                          <div className="staff-email">@{u.waUsername}</div>
                        )}
                        <div className="staff-tags">
                          <span className={`staff-role ${u.role}`}>
                            {roleLabel(u.role)}
                          </span>
                          <span className={`staff-status ${u.isActive ? 'on' : 'off'}`}>
                            {u.isActive ? t('active') : t('inactive')}
                          </span>
                        </div>
                      </div>
                    </div>

                    <div className="staff-actions">
                      <button
                        type="button"
                        className="staff-btn"
                        disabled={busy}
                        title={t('editUser')}
                        aria-label={t('editUser')}
                        onClick={() => openEdit(u)}
                      >
                        <IconEdit />
                        <span>{t('editUser')}</span>
                      </button>
                      <button
                        type="button"
                        className="staff-btn"
                        disabled={busy || isSelf}
                        title={u.isActive ? t('deactivate') : t('activate')}
                        aria-label={u.isActive ? t('deactivate') : t('activate')}
                        onClick={() => void toggleActive(u)}
                      >
                        {u.isActive ? <IconPause /> : <IconPlay />}
                        <span>{u.isActive ? t('deactivate') : t('activate')}</span>
                      </button>
                      <button
                        type="button"
                        className="staff-btn danger"
                        disabled={busy || isSelf}
                        title={t('deleteUser')}
                        aria-label={t('deleteUser')}
                        onClick={() => setPendingDelete(u)}
                      >
                        <IconTrash />
                        <span>{t('deleteUser')}</span>
                      </button>
                    </div>
                  </article>
                );
              })}
            </div>
          )}
        </>
      )}

      {tab === 'groups' && (
        <>
          {groups.length === 0 ? (
            <div className="users-empty">{t('noGroups')}</div>
          ) : (
            <div className="users-grid">
              {groups.map((g) => (
                <article key={g.id} className="staff-card group-card">
                  <div className="staff-card-main">
                    <div className="staff-avatar group" aria-hidden>
                      <IconGroup />
                    </div>
                    <div className="staff-meta">
                      <div className="staff-name-row">
                        <strong className="staff-name">{g.name}</strong>
                      </div>
                      {g.description && (
                        <div className="staff-email">{g.description}</div>
                      )}
                      <div className="staff-tags">
                        <span className="staff-role tech">
                          {t('groupMemberCount', { count: g.memberCount })}
                        </span>
                      </div>
                      {g.members.length > 0 && (
                        <div className="group-member-chips">
                          {g.members.map((m) => (
                            <span key={m.id} className="group-chip" title={m.email}>
                              {m.fullName}
                            </span>
                          ))}
                        </div>
                      )}
                    </div>
                  </div>
                  <div className="staff-actions">
                    <button
                      type="button"
                      className="staff-btn"
                      disabled={busy}
                      title={t('editGroup')}
                      aria-label={t('editGroup')}
                      onClick={() => openEditGroup(g)}
                    >
                      <IconEdit />
                      <span>{t('editGroup')}</span>
                    </button>
                    <button
                      type="button"
                      className="staff-btn danger"
                      disabled={busy}
                      title={t('deleteGroup')}
                      aria-label={t('deleteGroup')}
                      onClick={() => setPendingDeleteGroup(g)}
                    >
                      <IconTrash />
                      <span>{t('deleteGroup')}</span>
                    </button>
                  </div>
                </article>
              ))}
            </div>
          )}
        </>
      )}

      {showCreate && (
        <div
          className="confirm-overlay"
          role="presentation"
          onClick={() => {
            if (!busy) setShowCreate(false);
          }}
        >
          <div
            className="form-dialog"
            role="dialog"
            aria-modal="true"
            aria-labelledby="create-user-title"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="form-dialog-header">
              <h2 id="create-user-title">{t('newUser')}</h2>
              <button
                className="btn btn-secondary btn-sm"
                type="button"
                disabled={busy}
                onClick={() => setShowCreate(false)}
              >
                {t('close')}
              </button>
            </div>
            <form className="form-stack form-dialog-body" onSubmit={onCreate}>
              <label>
                {t('fullName')}
                <input
                  className="input"
                  value={form.fullName}
                  onChange={(e) => setForm({ ...form, fullName: e.target.value })}
                  required
                />
              </label>
              <label>
                {t('email')}
                <input
                  className="input"
                  type="email"
                  value={form.email}
                  onChange={(e) => setForm({ ...form, email: e.target.value })}
                  required
                />
              </label>
              <label>
                {t('password')}
                <input
                  className="input"
                  type="password"
                  minLength={8}
                  value={form.password}
                  onChange={(e) => setForm({ ...form, password: e.target.value })}
                  required
                />
              </label>
              <label>
                {t('role')}
                <select
                  className="select"
                  value={form.role}
                  onChange={(e) =>
                    setForm({ ...form, role: e.target.value as UserRole })
                  }
                >
                  <option value="technician">{t('roleTechnician')}</option>
                  <option value="admin">{t('roleAdmin')}</option>
                </select>
              </label>
              <label>
                {t('waPhone')}
                <input
                  className="input"
                  inputMode="tel"
                  value={form.waPhone}
                  onChange={(e) => setForm({ ...form, waPhone: e.target.value })}
                  placeholder={t('waPhonePlaceholder')}
                />
              </label>
              <label>
                {t('waUsername')}
                <input
                  className="input"
                  value={form.waUsername}
                  onChange={(e) => setForm({ ...form, waUsername: e.target.value })}
                  placeholder={t('waUsernamePlaceholder')}
                  autoCapitalize="none"
                  autoCorrect="off"
                  spellCheck={false}
                />
              </label>
              <p className="muted" style={{ margin: 0, fontSize: '0.85rem' }}>
                {t('userWaPhoneHint')}
              </p>
              <p className="muted" style={{ margin: 0, fontSize: '0.85rem' }}>
                {t('userWaUsernameHint')}
              </p>
              <div className="form-dialog-actions">
                <button
                  className="btn btn-secondary"
                  type="button"
                  disabled={busy}
                  onClick={() => setShowCreate(false)}
                >
                  {t('cancel')}
                </button>
                <button className="btn btn-primary" type="submit" disabled={busy}>
                  {t('createUser')}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {editing && (
        <div
          className="confirm-overlay"
          role="presentation"
          onClick={() => {
            if (!busy) setEditing(null);
          }}
        >
          <div
            className="form-dialog"
            role="dialog"
            aria-modal="true"
            aria-labelledby="edit-user-title"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="form-dialog-header">
              <h2 id="edit-user-title">{t('editUser')}</h2>
              <button
                className="btn btn-secondary btn-sm"
                type="button"
                disabled={busy}
                onClick={() => setEditing(null)}
              >
                {t('close')}
              </button>
            </div>
            <form className="form-stack form-dialog-body" onSubmit={onSaveEdit}>
              <div className="muted">{editing.email}</div>
              <label>
                {t('fullName')}
                <input
                  className="input"
                  value={editForm.fullName}
                  onChange={(e) =>
                    setEditForm({ ...editForm, fullName: e.target.value })
                  }
                  required
                />
              </label>
              <label>
                {t('role')}
                <select
                  className="select"
                  value={editForm.role}
                  onChange={(e) =>
                    setEditForm({
                      ...editForm,
                      role: e.target.value as UserRole,
                    })
                  }
                >
                  <option value="technician">{t('roleTechnician')}</option>
                  <option value="admin">{t('roleAdmin')}</option>
                </select>
              </label>
              <label>
                {t('waPhone')}
                <input
                  className="input"
                  inputMode="tel"
                  value={editForm.waPhone}
                  onChange={(e) =>
                    setEditForm({ ...editForm, waPhone: e.target.value })
                  }
                  placeholder={t('waPhonePlaceholder')}
                />
              </label>
              <label>
                {t('waUsername')}
                <input
                  className="input"
                  value={editForm.waUsername}
                  onChange={(e) =>
                    setEditForm({ ...editForm, waUsername: e.target.value })
                  }
                  placeholder={t('waUsernamePlaceholder')}
                  autoCapitalize="none"
                  autoCorrect="off"
                  spellCheck={false}
                />
              </label>
              <p className="muted" style={{ margin: 0, fontSize: '0.85rem' }}>
                {t('userWaPhoneHint')}
              </p>
              <p className="muted" style={{ margin: 0, fontSize: '0.85rem' }}>
                {t('userWaUsernameHint')}
              </p>
              <label>
                {t('passwordOptional')}
                <input
                  className="input"
                  type="password"
                  minLength={8}
                  value={editForm.password}
                  onChange={(e) =>
                    setEditForm({ ...editForm, password: e.target.value })
                  }
                  placeholder={t('changePassword')}
                  autoComplete="new-password"
                />
              </label>
              <p className="muted" style={{ margin: 0, fontSize: '0.85rem' }}>
                {t('changePasswordHint')}
              </p>
              <div className="form-dialog-actions">
                <button
                  className="btn btn-secondary"
                  type="button"
                  disabled={busy}
                  onClick={() => setEditing(null)}
                >
                  {t('cancel')}
                </button>
                <button className="btn btn-primary" type="submit" disabled={busy}>
                  {t('saveUser')}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {showGroupForm && (
        <div
          className="confirm-overlay"
          role="presentation"
          onClick={() => {
            if (!busy) {
              setShowGroupForm(false);
              setEditingGroup(null);
            }
          }}
        >
          <div
            className="form-dialog form-dialog-wide"
            role="dialog"
            aria-modal="true"
            aria-labelledby="group-form-title"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="form-dialog-header">
              <h2 id="group-form-title">
                {editingGroup ? t('editGroup') : t('newGroup')}
              </h2>
              <button
                className="btn btn-secondary btn-sm"
                type="button"
                disabled={busy}
                onClick={() => {
                  setShowGroupForm(false);
                  setEditingGroup(null);
                }}
              >
                {t('close')}
              </button>
            </div>
            <form className="form-stack form-dialog-body" onSubmit={onSaveGroup}>
              <label>
                {t('groupName')}
                <input
                  className="input"
                  value={groupForm.name}
                  onChange={(e) => setGroupForm({ ...groupForm, name: e.target.value })}
                  required
                  minLength={2}
                />
              </label>
              <label>
                {t('groupDescription')}
                <input
                  className="input"
                  value={groupForm.description}
                  onChange={(e) =>
                    setGroupForm({ ...groupForm, description: e.target.value })
                  }
                />
              </label>
              <fieldset className="member-picker">
                <legend>{t('selectMembers')}</legend>
                <div className="member-picker-list">
                  {users
                    .filter((u) => u.isActive !== false)
                    .map((u) => {
                      const checked = groupForm.memberIds.includes(u.id);
                      return (
                        <label key={u.id} className={`member-option ${checked ? 'on' : ''}`}>
                          <input
                            type="checkbox"
                            checked={checked}
                            onChange={() => toggleMember(u.id)}
                          />
                          <span className="member-option-text">
                            <strong>{u.fullName}</strong>
                            <em>{roleLabel(u.role)}</em>
                          </span>
                        </label>
                      );
                    })}
                </div>
              </fieldset>
              <div className="form-dialog-actions">
                <button
                  className="btn btn-secondary"
                  type="button"
                  disabled={busy}
                  onClick={() => {
                    setShowGroupForm(false);
                    setEditingGroup(null);
                  }}
                >
                  {t('cancel')}
                </button>
                <button className="btn btn-primary" type="submit" disabled={busy}>
                  {editingGroup ? t('saveGroup') : t('createGroup')}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      <ConfirmDialog
        open={Boolean(pendingDelete)}
        title={t('deleteUserConfirmTitle')}
        message={
          pendingDelete
            ? t('deleteUserConfirm', { name: pendingDelete.fullName })
            : ''
        }
        danger
        busy={busy}
        onCancel={() => {
          if (!busy) setPendingDelete(null);
        }}
        onConfirm={() => {
          void confirmDelete();
        }}
      />

      <ConfirmDialog
        open={Boolean(pendingDeleteGroup)}
        title={t('deleteGroupConfirmTitle')}
        message={
          pendingDeleteGroup
            ? t('deleteGroupConfirm', { name: pendingDeleteGroup.name })
            : ''
        }
        danger
        busy={busy}
        onCancel={() => {
          if (!busy) setPendingDeleteGroup(null);
        }}
        onConfirm={() => {
          void confirmDeleteGroup();
        }}
      />
    </div>
  );
}

function IconEdit() {
  return (
    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" aria-hidden>
      <path
        d="M4 20h4l10.5-10.5a2.1 2.1 0 0 0-3-3L5 17v3ZM14 6l3 3"
        stroke="currentColor"
        strokeWidth="1.8"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

function IconPause() {
  return (
    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" aria-hidden>
      <path d="M8 5h3v14H8V5Zm5 0h3v14h-3V5Z" fill="currentColor" />
    </svg>
  );
}

function IconPlay() {
  return (
    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" aria-hidden>
      <path d="M8 5v14l11-7L8 5Z" fill="currentColor" />
    </svg>
  );
}

function IconTrash() {
  return (
    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" aria-hidden>
      <path
        d="M4 7h16M10 11v6M14 11v6M6 7l1 12a2 2 0 0 0 2 2h6a2 2 0 0 0 2-2l1-12M9 7V5a1 1 0 0 1 1-1h4a1 1 0 0 1 1 1v2"
        stroke="currentColor"
        strokeWidth="1.8"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

function IconGroup() {
  return (
    <svg width="20" height="20" viewBox="0 0 24 24" fill="none" aria-hidden>
      <path
        d="M16 11a3 3 0 1 0-2.83-4M8 11a3 3 0 1 0 0-6 3 3 0 0 0 0 6ZM4.5 19a3.5 3.5 0 0 1 7 0M12.5 19a3.5 3.5 0 0 1 7 0"
        stroke="currentColor"
        strokeWidth="1.8"
        strokeLinecap="round"
      />
    </svg>
  );
}
