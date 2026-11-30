import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { api, API_URL } from '../api';
import { useAuth } from '../auth';
import { CampusLocationFields } from '../components/CampusLocationFields';
import { ConfirmDialog } from '../components/ConfirmDialog';
import { useI18n } from '../i18n/I18nContext';
import type { Ticket, TicketLocation, TicketStatus } from '../types';
import { markTicketSeen } from '../seenTickets';
import { formatDateTime, formatTicketLocation } from '../utils';

export function TicketDetailPage() {
  const { id } = useParams();
  const navigate = useNavigate();
  const { user } = useAuth();
  const { t, statusLabel, locationLabel, locale } = useI18n();
  const isAdmin = user?.role === 'admin';
  const [ticket, setTicket] = useState<Ticket | null>(null);
  const [error, setError] = useState('');
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const [locationText, setLocationText] = useState('');
  const [knownLocations, setKnownLocations] = useState<string[]>([]);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [assignables, setAssignables] = useState<{
    users: Array<{ id: string; fullName: string; role: string }>;
    groups: Array<{ id: string; name: string; memberCount: number }>;
  }>({ users: [], groups: [] });
  const [assignMode, setAssignMode] = useState<'none' | 'user' | 'group'>('none');
  const [assignUserId, setAssignUserId] = useState('');
  const [assignGroupId, setAssignGroupId] = useState('');

  const locLabels = {
    AS: locationLabel('AS'),
    CR: locationLabel('CR'),
    KONFERANS: locationLabel('KONFERANS'),
    LAB: locationLabel('LAB'),
    CATALKOY: locationLabel('CATALKOY'),
    SERINLI: locationLabel('SERINLI'),
    LIMAN: locationLabel('LIMAN'),
    SUNRAYS: locationLabel('SUNRAYS'),
    ALTINKAYA: locationLabel('ALTINKAYA'),
    DIS_HEKIMLIGI: locationLabel('DIS_HEKIMLIGI'),
    OGRENCI_ISLERI: locationLabel('OGRENCI_ISLERI'),
    GENEL_MUHASEBE: locationLabel('GENEL_MUHASEBE'),
    OGRENCI_MUHASEBESI: locationLabel('OGRENCI_MUHASEBESI'),
    INTERNATIONAL_OFFICE: locationLabel('INTERNATIONAL_OFFICE'),
    DANISMA: locationLabel('DANISMA'),
    GENEL_SEKRETERLIK: locationLabel('GENEL_SEKRETERLIK'),
    REKTORLUK: locationLabel('REKTORLUK'),
    DIGER: locationLabel('DIGER'),
  } as Record<TicketLocation, string>;

  const syncAssignForm = useCallback((data: Ticket) => {
    if (data.assignee_id) {
      setAssignMode('user');
      setAssignUserId(data.assignee_id);
      setAssignGroupId('');
    } else if (data.assignee_group_id) {
      setAssignMode('group');
      setAssignGroupId(data.assignee_group_id);
      setAssignUserId('');
    } else {
      setAssignMode('none');
      setAssignUserId('');
      setAssignGroupId('');
    }
  }, []);

  const load = useCallback(async () => {
    if (!id) return;
    const data = await api<{ ticket: Ticket }>(`/api/tickets/${id}`);
    setTicket(data.ticket);
    syncAssignForm(data.ticket);
    setLocationText(
      data.ticket.location_detail ||
        locationLabel((data.ticket.location as TicketLocation) || 'DIGER') ||
        '',
    );
  }, [id, locationLabel, syncAssignForm]);

  useEffect(() => {
    load().catch((err) => setError((err as Error).message));
  }, [load]);

  useEffect(() => {
    if (id) markTicketSeen(id);
  }, [id]);

  useEffect(() => {
    api<{ locations: string[] }>('/api/tickets/locations')
      .then((data) => setKnownLocations(data.locations || []))
      .catch(() => undefined);
    api<{
      users: Array<{ id: string; fullName: string; role: string }>;
      groups: Array<{ id: string; name: string; memberCount: number }>;
    }>('/api/tickets/assignables')
      .then((data) => setAssignables(data))
      .catch(() => undefined);
  }, []);

  async function claim() {
    if (!id) return;
    setBusy(true);
    setError('');
    try {
      await api(`/api/tickets/${id}/claim`, { method: 'POST' });
      await load();
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  }

  async function saveAssignment() {
    if (!id) return;
    setBusy(true);
    setError('');
    try {
      const body =
        assignMode === 'user'
          ? { assigneeId: assignUserId || null, groupId: null }
          : assignMode === 'group'
            ? { assigneeId: null, groupId: assignGroupId || null }
            : { assigneeId: null, groupId: null };
      if (assignMode === 'user' && !assignUserId) {
        setError(t('selectAssignee'));
        setBusy(false);
        return;
      }
      if (assignMode === 'group' && !assignGroupId) {
        setError(t('selectGroup'));
        setBusy(false);
        return;
      }
      await api(`/api/tickets/${id}/assign`, {
        method: 'POST',
        body: JSON.stringify(body),
      });
      await load();
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  }

  async function setStatus(next: TicketStatus, requiredNote = false) {
    if (!id) return;
    if (requiredNote && !note.trim()) {
      setError(t('resolvedNoteRequired'));
      return;
    }
    setBusy(true);
    setError('');
    try {
      await api(`/api/tickets/${id}/status`, {
        method: 'PATCH',
        body: JSON.stringify({
          status: next,
          note: note.trim() || undefined,
          workDone: next === 'cozuldu' ? note.trim() : undefined,
          locationText: locationText.trim() || undefined,
        }),
      });
      setNote('');
      await load();
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  }

  async function addNote(e: FormEvent) {
    e.preventDefault();
    if (!id || !note.trim()) return;
    setBusy(true);
    setError('');
    try {
      await api(`/api/tickets/${id}/notes`, {
        method: 'POST',
        body: JSON.stringify({
          note,
          locationText: locationText.trim() || undefined,
        }),
      });
      setNote('');
      await load();
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  }

  async function downloadAttachment() {
    if (!id) return;
    const token = localStorage.getItem('itdestek_token');
    const res = await fetch(`${API_URL}/api/tickets/${id}/attachment`, {
      headers: { Authorization: `Bearer ${token}` },
    });
    if (!res.ok) {
      setError(t('attachmentDownloadFailed'));
      return;
    }
    const blob = await res.blob();
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = ticket?.attachment_filename || 'file';
    a.click();
    URL.revokeObjectURL(url);
  }

  function eventLabel(type: string) {
    const map: Record<string, string> = {
      olusturuldu: t('eventCreated'),
      ustlenildi: t('eventClaimed'),
      atandi: t('eventAssigned'),
      durum_degisti: t('eventStatusChanged'),
      yeniden_acildi: t('eventReopened'),
      not: t('eventNote'),
      lokasyon: t('eventLocation'),
    };
    return map[type] || type;
  }

  function currentAssigneeLabel() {
    if (!ticket) return t('unassigned');
    if (ticket.assignee_name) return ticket.assignee_name;
    if (ticket.assignee_group_name) {
      return `${t('assignedGroup')}: ${ticket.assignee_group_name}`;
    }
    return t('unassigned');
  }

  if (!ticket && !error) return <div className="empty">{t('loadingTicket')}</div>;
  if (!ticket) return <div className="alert danger">{error}</div>;

  return (
    <div className="detail-grid">
      <Link to="/tickets" className="back-link">
        {t('backToList')}
      </Link>

      {error && <div className="alert danger">{error}</div>}

      <div className="grid-2">
        <div className="panel">
          <div className="panel-header">
            <div>
              <h2 className="ticket-code" style={{ fontSize: '1.15rem' }}>
                {ticket.ticket_number}
              </h2>
              <p className="muted" style={{ margin: '4px 0 0' }}>
                {ticket.summary}
              </p>
            </div>
            <div className="status-actions">
              <span className={`badge ${ticket.status}`}>{statusLabel(ticket.status)}</span>
              {isAdmin && (
                <button
                  type="button"
                  className="btn-icon-danger"
                  title={t('deleteTicket')}
                  aria-label={t('deleteTicket')}
                  disabled={busy}
                  onClick={() => setConfirmDelete(true)}
                >
                  <svg width="16" height="16" viewBox="0 0 24 24" fill="none" aria-hidden>
                    <path
                      d="M4 7h16M10 11v6M14 11v6M6 7l1 12a2 2 0 0 0 2 2h6a2 2 0 0 0 2-2l1-12M9 7V5a1 1 0 0 1 1-1h4a1 1 0 0 1 1 1v2"
                      stroke="currentColor"
                      strokeWidth="1.8"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                    />
                  </svg>
                </button>
              )}
            </div>
          </div>
          <div className="panel-body">
            <dl>
              <div className="kv">
                <dt>{t('location')}</dt>
                <dd>
                  <span className="badge islemde">
                    {formatTicketLocation(ticket, locLabels)}
                  </span>
                  {ticket.source_type === 'manual' && (
                    <span className="muted" style={{ marginLeft: 8 }}>
                      {t('manualRecord')}
                    </span>
                  )}
                </dd>
              </div>
              <div className="kv">
                <dt>{t('sender')}</dt>
                <dd>{ticket.sender_name}</dd>
              </div>
              <div className="kv">
                <dt>{t('source')}</dt>
                <dd>{ticket.source_group_name || '—'}</dd>
              </div>
              {ticket.work_done && (
                <div className="kv">
                  <dt>{t('workDone')}</dt>
                  <dd style={{ whiteSpace: 'pre-wrap' }}>{ticket.work_done}</dd>
                </div>
              )}
              <div className="kv">
                <dt>{t('openedAt')}</dt>
                <dd>{formatDateTime(ticket.opened_at, locale)}</dd>
              </div>
              <div className="kv">
                <dt>{t('assignee')}</dt>
                <dd>{currentAssigneeLabel()}</dd>
              </div>
              <div className="kv">
                <dt>{t('originalText')}</dt>
                <dd style={{ whiteSpace: 'pre-wrap' }}>{ticket.original_text}</dd>
              </div>
              <div className="kv">
                <dt>{t('attachment')}</dt>
                <dd>
                  {ticket.attachment_status === 'hazir' ? (
                    <button
                      type="button"
                      className="btn btn-secondary btn-sm"
                      onClick={downloadAttachment}
                    >
                      {ticket.attachment_filename || t('openAttachment')}
                    </button>
                  ) : ticket.attachment_status === 'indirilemedi' ? (
                    <span className="badge beklemede">{t('attachmentFailed')}</span>
                  ) : (
                    <span className="muted">{t('noAttachment')}</span>
                  )}
                </dd>
              </div>
            </dl>

            <div className="actions-row" style={{ marginTop: 16 }}>
              {!ticket.assignee_id && ticket.status !== 'cozuldu' && (
                <button className="btn btn-primary" type="button" disabled={busy} onClick={claim}>
                  {t('claim')}
                </button>
              )}
              <button
                className="btn btn-secondary"
                type="button"
                disabled={busy}
                onClick={() => setStatus('islemde')}
              >
                {t('statusIslemde')}
              </button>
              <button
                className="btn btn-secondary"
                type="button"
                disabled={busy}
                onClick={() => setStatus('beklemede')}
              >
                {t('statusBeklemede')}
              </button>
              <button
                className="btn btn-primary"
                type="button"
                disabled={busy}
                onClick={() => setStatus('cozuldu', true)}
              >
                {t('statusCozuldu')}
              </button>
              {ticket.status === 'cozuldu' && (
                <button
                  className="btn btn-danger"
                  type="button"
                  disabled={busy}
                  onClick={() => setStatus('sorun_devam')}
                >
                  {t('statusSorunDevam')}
                </button>
              )}
            </div>

            {ticket.status !== 'cozuldu' && (
              <div className="assign-box">
                <div className="assign-box-head">{t('assignTo')}</div>
                <div className="assign-mode-row">
                  <label className={`assign-mode ${assignMode === 'none' ? 'on' : ''}`}>
                    <input
                      type="radio"
                      name="assign-mode"
                      checked={assignMode === 'none'}
                      onChange={() => setAssignMode('none')}
                    />
                    {t('assignNone')}
                  </label>
                  <label className={`assign-mode ${assignMode === 'user' ? 'on' : ''}`}>
                    <input
                      type="radio"
                      name="assign-mode"
                      checked={assignMode === 'user'}
                      onChange={() => setAssignMode('user')}
                    />
                    {t('assignUser')}
                  </label>
                  <label className={`assign-mode ${assignMode === 'group' ? 'on' : ''}`}>
                    <input
                      type="radio"
                      name="assign-mode"
                      checked={assignMode === 'group'}
                      onChange={() => setAssignMode('group')}
                    />
                    {t('assignGroup')}
                  </label>
                </div>
                {assignMode === 'user' && (
                  <select
                    className="select"
                    value={assignUserId}
                    onChange={(e) => setAssignUserId(e.target.value)}
                  >
                    <option value="">{t('selectAssignee')}</option>
                    {assignables.users.map((u) => (
                      <option key={u.id} value={u.id}>
                        {u.fullName}
                      </option>
                    ))}
                  </select>
                )}
                {assignMode === 'group' && (
                  <select
                    className="select"
                    value={assignGroupId}
                    onChange={(e) => setAssignGroupId(e.target.value)}
                  >
                    <option value="">{t('selectGroup')}</option>
                    {assignables.groups.map((g) => (
                      <option key={g.id} value={g.id}>
                        {g.name} ({g.memberCount})
                      </option>
                    ))}
                  </select>
                )}
                <div className="actions-row" style={{ marginTop: 10 }}>
                  <button
                    className="btn btn-secondary"
                    type="button"
                    disabled={busy}
                    onClick={() => void saveAssignment()}
                  >
                    {assignMode === 'none' ? t('assignClear') : t('assignSave')}
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>

        <div className="panel">
          <div className="panel-header">
            <h2 style={{ fontSize: '1.05rem' }}>{t('notesHistory')}</h2>
          </div>
          <div className="panel-body">
            <form className="form-stack" onSubmit={addNote}>
              <label>
                {t('location')}
                <CampusLocationFields
                  value={locationText}
                  options={knownLocations}
                  onChange={setLocationText}
                  disabled={busy}
                />
              </label>
              <div className="alert danger location-correct-hint" role="note">
                {t('locationCorrectHint')}
              </div>
              <label>
                {t('noteLabel')}
                <textarea
                  className="textarea"
                  value={note}
                  onChange={(e) => setNote(e.target.value)}
                  placeholder={t('notePlaceholder')}
                />
              </label>
              <p className="muted" style={{ margin: 0, fontSize: '0.85rem' }}>
                {t('noteLocationHint')}
              </p>
              <button className="btn btn-secondary" type="submit" disabled={busy || !note.trim()}>
                {t('addNote')}
              </button>
            </form>

            <div className="timeline" style={{ marginTop: 20 }}>
              {(ticket.events || []).map((ev) => (
                <div className="timeline-item" key={ev.id}>
                  <div className="when">{formatDateTime(ev.created_at, locale)}</div>
                  <strong>
                    {ev.actor_name || t('systemActor')} · {eventLabel(ev.event_type)}
                  </strong>
                  {ev.to_status && (
                    <div className="muted">
                      {ev.from_status ? `${statusLabel(ev.from_status)} → ` : ''}
                      {statusLabel(ev.to_status)}
                    </div>
                  )}
                  {ev.note && <div style={{ marginTop: 4 }}>{ev.note}</div>}
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>

      <ConfirmDialog
        open={confirmDelete}
        title={t('deleteConfirmTitle')}
        message={t('deleteConfirm', { number: ticket.ticket_number })}
        danger
        busy={busy}
        onCancel={() => {
          if (!busy) setConfirmDelete(false);
        }}
        onConfirm={() => {
          if (!id) return;
          setBusy(true);
          api(`/api/tickets/${id}`, { method: 'DELETE' })
            .then(() => navigate('/tickets'))
            .catch((err) => {
              setError((err as Error).message || t('deleteFailed'));
              setBusy(false);
              setConfirmDelete(false);
            });
        }}
      />
    </div>
  );
}
