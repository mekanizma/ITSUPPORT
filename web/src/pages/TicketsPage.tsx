import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type FormEvent,
  type MouseEvent,
} from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { api } from '../api';
import { useAuth } from '../auth';
import { CampusLocationFields } from '../components/CampusLocationFields';
import { ConfirmDialog } from '../components/ConfirmDialog';
import { useI18n } from '../i18n/I18nContext';
import type { Ticket, TicketLocation } from '../types';
import { acknowledgeTicketAlert } from '../ticketArrivals';
import { markTicketSeen, syncNewTicketIds } from '../seenTickets';
import { formatDateTime, formatTicketLocation, formatWait } from '../utils';

const POLL_MS = 5000;

export function TicketsPage() {
  const { user } = useAuth();
  const { t, statusLabel, locationLabel, locale, lang } = useI18n();
  const isAdmin = user?.role === 'admin';
  const [params, setParams] = useSearchParams();
  const filter = params.get('filter') || (params.get('status') ? 'hepsi' : 'acik');
  const location = params.get('location') || '';
  const status = params.get('status') || '';
  const agingHours = params.get('agingHours') || '';
  const [q, setQ] = useState(params.get('q') || '');
  const [tickets, setTickets] = useState<Ticket[]>([]);
  const [newIds, setNewIds] = useState<Set<string>>(() => new Set());
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [lastUpdated, setLastUpdated] = useState<Date | null>(null);
  const [showForm, setShowForm] = useState(false);
  const [busy, setBusy] = useState(false);
  const [locationMenuOpen, setLocationMenuOpen] = useState(false);
  const [locationMenuPos, setLocationMenuPos] = useState<{
    top: number;
    left: number;
    width: number;
    maxHeight: number;
  } | null>(null);
  const [pendingDelete, setPendingDelete] = useState<Ticket | null>(null);
  const fetchGen = useRef(0);
  const locationMenuRef = useRef<HTMLDivElement>(null);
  const locationTriggerRef = useRef<HTMLButtonElement>(null);
  const [form, setForm] = useState({
    summary: '',
    detail: '',
    locationText: '',
    workDone: '',
    closeNow: false,
  });
  const [knownLocations, setKnownLocations] = useState<string[]>([]);
  const navigate = useNavigate();

  const filters = [
    { id: 'acik', label: t('filterOpen') },
    { id: 'bana', label: t('filterMine') },
    { id: 'cozulenler', label: t('filterResolved') },
    { id: 'hepsi', label: t('filterAll') },
  ];

  const locations: Array<{ id: string; label: string; code: string }> = [
    { id: '', label: t('locAll'), code: 'ALL' },
    { id: 'AS', label: locationLabel('AS'), code: 'AS' },
    { id: 'CR', label: locationLabel('CR'), code: 'CR' },
    { id: 'KONFERANS', label: locationLabel('KONFERANS'), code: 'KONF' },
    { id: 'LAB', label: locationLabel('LAB'), code: 'LAB' },
    { id: 'CATALKOY', label: locationLabel('CATALKOY'), code: 'ÇAT' },
    { id: 'SERINLI', label: locationLabel('SERINLI'), code: 'SER' },
    { id: 'LIMAN', label: locationLabel('LIMAN'), code: 'LIM' },
    { id: 'SUNRAYS', label: locationLabel('SUNRAYS'), code: 'SUN' },
    { id: 'ALTINKAYA', label: locationLabel('ALTINKAYA'), code: 'ALT' },
    { id: 'DIS_HEKIMLIGI', label: locationLabel('DIS_HEKIMLIGI'), code: 'DİŞ' },
    { id: 'OGRENCI_ISLERI', label: locationLabel('OGRENCI_ISLERI'), code: 'Öİ' },
    { id: 'GENEL_MUHASEBE', label: locationLabel('GENEL_MUHASEBE'), code: 'GM' },
    {
      id: 'OGRENCI_MUHASEBESI',
      label: locationLabel('OGRENCI_MUHASEBESI'),
      code: 'ÖM',
    },
    {
      id: 'INTERNATIONAL_OFFICE',
      label: locationLabel('INTERNATIONAL_OFFICE'),
      code: 'IO',
    },
    { id: 'DANISMA', label: locationLabel('DANISMA'), code: 'DAN' },
    {
      id: 'GENEL_SEKRETERLIK',
      label: locationLabel('GENEL_SEKRETERLIK'),
      code: 'GS',
    },
    { id: 'REKTORLUK', label: locationLabel('REKTORLUK'), code: 'REK' },
    { id: 'DIGER', label: locationLabel('DIGER'), code: 'DİĞ' },
  ];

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

  useEffect(() => {
    api<{ locations: string[] }>('/api/tickets/locations')
      .then((data) => setKnownLocations(data.locations || []))
      .catch(() => undefined);
  }, []);

  const queryString = useMemo(() => {
    const sp = new URLSearchParams();
    if (status) {
      sp.set('status', status);
    } else if (filter && filter !== 'hepsi') {
      sp.set('filter', filter);
    }
    if (location) sp.set('location', location);
    if (agingHours) sp.set('agingHours', agingHours);
    if (q.trim()) sp.set('q', q.trim());
    return sp.toString();
  }, [agingHours, filter, location, q, status]);

  function assigneeLabel(ticket: Ticket) {
    if (ticket.assignee_name) return ticket.assignee_name;
    if (ticket.assignee_group_name) {
      return `${t('assignedGroup')}: ${ticket.assignee_group_name}`;
    }
    return null;
  }

  const fetchTickets = useCallback(
    async (mode: 'initial' | 'silent' | 'manual' = 'silent') => {
      const gen = ++fetchGen.current;
      if (mode === 'initial') setLoading(true);
      if (mode === 'manual') setRefreshing(true);
      try {
        const data = await api<{ tickets: Ticket[] }>(
          `/api/tickets${queryString ? `?${queryString}` : ''}`,
        );
        if (gen !== fetchGen.current) return;
        setTickets(data.tickets);
        setNewIds(new Set(syncNewTicketIds(data.tickets.map((ticket) => ticket.id))));
        setLastUpdated(new Date());
        setError('');
      } catch (err) {
        if (gen !== fetchGen.current) return;
        if (mode !== 'silent') setError((err as Error).message);
      } finally {
        if (gen !== fetchGen.current) return;
        if (mode === 'initial') setLoading(false);
        if (mode === 'manual') setRefreshing(false);
      }
    },
    [queryString],
  );

  useEffect(() => {
    void fetchTickets('initial');
  }, [fetchTickets]);

  useEffect(() => {
    let timer: ReturnType<typeof setInterval> | null = null;

    function start() {
      if (timer) return;
      timer = setInterval(() => {
        if (document.visibilityState === 'hidden') return;
        void fetchTickets('silent');
      }, POLL_MS);
    }

    function stop() {
      if (!timer) return;
      clearInterval(timer);
      timer = null;
    }

    function onVisibility() {
      if (document.visibilityState === 'visible') {
        void fetchTickets('silent');
        start();
      } else {
        stop();
      }
    }

    start();
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      stop();
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, [fetchTickets]);

  function setFilter(id: string) {
    const next = new URLSearchParams(params);
    next.set('filter', id);
    next.delete('status');
    setParams(next);
  }

  function setLocation(id: string) {
    const next = new URLSearchParams(params);
    if (id) next.set('location', id);
    else next.delete('location');
    setParams(next);
    setLocationMenuOpen(false);
  }

  useEffect(() => {
    if (!locationMenuOpen) {
      setLocationMenuPos(null);
      return;
    }

    function updatePos() {
      const trigger = locationTriggerRef.current;
      if (!trigger) return;
      const rect = trigger.getBoundingClientRect();
      const gap = 6;
      const spaceBelow = window.innerHeight - rect.bottom - gap - 12;
      const spaceAbove = rect.top - 12;
      const openUp = spaceBelow < 220 && spaceAbove > spaceBelow;
      const maxHeight = Math.max(180, Math.min(420, openUp ? spaceAbove : spaceBelow));
      setLocationMenuPos({
        top: openUp ? Math.max(12, rect.top - gap - maxHeight) : rect.bottom + gap,
        left: Math.max(12, Math.min(rect.left, window.innerWidth - rect.width - 12)),
        width: rect.width,
        maxHeight,
      });
    }

    function onPointerDown(e: PointerEvent) {
      const root = locationMenuRef.current;
      if (!root) return;
      if (e.target instanceof Node && !root.contains(e.target)) {
        setLocationMenuOpen(false);
      }
    }
    function onKey(e: KeyboardEvent) {
      if (e.key === 'Escape') setLocationMenuOpen(false);
    }

    updatePos();
    document.addEventListener('pointerdown', onPointerDown);
    document.addEventListener('keydown', onKey);
    window.addEventListener('resize', updatePos);
    // content pane scrolls separately from window
    document.addEventListener('scroll', updatePos, true);
    return () => {
      document.removeEventListener('pointerdown', onPointerDown);
      document.removeEventListener('keydown', onKey);
      window.removeEventListener('resize', updatePos);
      document.removeEventListener('scroll', updatePos, true);
    };
  }, [locationMenuOpen]);

  useEffect(() => {
    if (!showForm) return;
    function onKey(e: KeyboardEvent) {
      if (e.key === 'Escape' && !busy) setShowForm(false);
    }
    document.addEventListener('keydown', onKey);
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.removeEventListener('keydown', onKey);
      document.body.style.overflow = prev;
    };
  }, [showForm, busy]);

  function clearStatus() {
    const next = new URLSearchParams(params);
    next.delete('status');
    if (!next.get('filter')) next.set('filter', 'hepsi');
    setParams(next);
  }

  function openTicket(ticketId: string) {
    markTicketSeen(ticketId);
    setNewIds((prev) => {
      if (!prev.has(ticketId)) return prev;
      const next = new Set(prev);
      next.delete(ticketId);
      return next;
    });
    navigate(`/tickets/${ticketId}`);
  }

  function askDeleteTicket(ticket: Ticket, e: MouseEvent) {
    e.preventDefault();
    e.stopPropagation();
    if (!isAdmin) return;
    setPendingDelete(ticket);
  }

  async function confirmDeleteTicket() {
    if (!pendingDelete || !isAdmin) return;
    const ticket = pendingDelete;
    setBusy(true);
    setError('');
    try {
      await api(`/api/tickets/${ticket.id}`, { method: 'DELETE' });
      setTickets((prev) => prev.filter((row) => row.id !== ticket.id));
      setNewIds((prev) => {
        if (!prev.has(ticket.id)) return prev;
        const next = new Set(prev);
        next.delete(ticket.id);
        return next;
      });
      setPendingDelete(null);
    } catch (err) {
      setError((err as Error).message || t('deleteFailed'));
      setPendingDelete(null);
    } finally {
      setBusy(false);
    }
  }

  async function onCreate(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError('');
    try {
      const data = await api<{ ticket: Ticket }>('/api/tickets', {
        method: 'POST',
        body: JSON.stringify({
          summary: form.summary,
          detail: form.detail,
          location: 'DIGER',
          locationText: form.locationText || undefined,
          workDone: form.workDone || undefined,
          status: form.closeNow ? 'cozuldu' : form.workDone ? 'islemde' : 'yeni',
        }),
      });
      acknowledgeTicketAlert(data.ticket.id);
      setShowForm(false);
      setForm({
        summary: '',
        detail: '',
        locationText: '',
        workDone: '',
        closeNow: false,
      });
      navigate(`/tickets/${data.ticket.id}`);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="detail-grid">
      <div className="panel tickets-board">
        <div className="tickets-board-head">
          <div className="tickets-board-title">
            <p className="tickets-board-kicker">{t('pageTickets')}</p>
            <h2>{filters.find((f) => f.id === filter)?.label || t('pageTickets')}</h2>
            <p className="tickets-board-count">
              {loading
                ? t('loadingTickets')
                : t('ticketsCount', { count: tickets.length })}
            </p>
          </div>
          <div className="tickets-board-cta">
            <div className="live-refresh" title={t('autoRefreshHint')}>
              <span className="live-dot" aria-hidden />
              <span className="live-label">{t('autoRefreshOn')}</span>
              {lastUpdated && (
                <span className="live-time">
                  {lastUpdated.toLocaleTimeString(locale, {
                    hour: '2-digit',
                    minute: '2-digit',
                    second: '2-digit',
                  })}
                </span>
              )}
            </div>
            <button className="btn btn-primary" type="button" onClick={() => setShowForm(true)}>
              {t('newTicket')}
            </button>
          </div>
        </div>

        <div className="tickets-board-controls">
          <div className="tickets-seg" role="tablist" aria-label={t('pageTickets')}>
            {filters.map((f) => (
              <button
                key={f.id}
                type="button"
                role="tab"
                aria-selected={!status && filter === f.id}
                className={`tickets-seg-btn ${!status && filter === f.id ? 'active' : ''}`}
                onClick={() => setFilter(f.id)}
              >
                {f.label}
              </button>
            ))}
          </div>

          <div className="tickets-tools">
            <label className="tickets-search">
              <span className="tickets-search-ico" aria-hidden>
                <SearchIcon />
              </span>
              <input
                className="input search-field"
                placeholder={t('searchPlaceholder')}
                value={q}
                onChange={(e) => setQ(e.target.value)}
              />
            </label>
            <button
              className="btn btn-secondary"
              type="button"
              disabled={refreshing || loading}
              onClick={() => void fetchTickets('manual')}
            >
              {refreshing ? t('refreshing') : t('refresh')}
            </button>
          </div>
        </div>

        <div className="tickets-board-filters">
          <div className="location-filter">
            <div className="location-menu" ref={locationMenuRef}>
              <button
                ref={locationTriggerRef}
                type="button"
                className="location-menu-trigger"
                aria-expanded={locationMenuOpen}
                aria-haspopup="listbox"
                aria-label={
                  locationMenuOpen ? t('locationMenuClose') : t('locationMenuOpen')
                }
                onClick={() => setLocationMenuOpen((open) => !open)}
              >
                <span className="location-menu-burger" aria-hidden>
                  <span />
                  <span />
                  <span />
                </span>
                <span className="location-menu-copy">
                  <span className="location-menu-kicker">{t('location')}</span>
                  <span className="location-menu-value">
                    {locations.find((l) => l.id === location)?.label || t('locAll')}
                  </span>
                </span>
                <span className="location-menu-code">
                  {locations.find((l) => l.id === location)?.code || 'ALL'}
                </span>
              </button>
              {locationMenuOpen && locationMenuPos && (
                <div
                  className="location-menu-panel"
                  role="listbox"
                  aria-label={t('locationMenu')}
                  style={{
                    top: locationMenuPos.top,
                    left: locationMenuPos.left,
                    width: locationMenuPos.width,
                    maxHeight: locationMenuPos.maxHeight,
                  }}
                >
                  {locations.map((loc) => {
                    const active = location === loc.id;
                    return (
                      <button
                        key={loc.id || 'all'}
                        type="button"
                        role="option"
                        aria-selected={active}
                        className={`location-menu-item ${active ? 'active' : ''}`}
                        onClick={() => setLocation(loc.id)}
                      >
                        <span className="location-menu-item-code">{loc.code}</span>
                        <span className="location-menu-item-name">{loc.label}</span>
                      </button>
                    );
                  })}
                </div>
              )}
            </div>
            {status && (
              <div className="actions-row">
                <span className={`badge ${status}`}>
                  {t('statusFilter')}: {statusLabel(status)}
                </span>
                <button className="btn btn-secondary btn-sm" type="button" onClick={clearStatus}>
                  {t('clearStatusFilter')}
                </button>
              </div>
            )}
          </div>
        </div>

        {error && (
          <div className="panel-body">
            <div className="alert danger">{error}</div>
          </div>
        )}

        {loading ? (
          <div className="empty">{t('loadingTickets')}</div>
        ) : tickets.length === 0 ? (
          <div className="empty tickets-empty">
            <strong>{t('noTicketsFilter')}</strong>
            <p className="muted">{t('pageTicketsSub')}</p>
          </div>
        ) : (
          <>
            <div className="table-wrap desktop-only tickets-table-wrap">
              <table className="tickets">
                <thead>
                  <tr>
                    <th>{t('colTicket')}</th>
                    <th>{t('colLocation')}</th>
                    <th>{t('colSummary')}</th>
                    <th>{t('colSender')}</th>
                    <th>{t('colOpened')}</th>
                    <th>{t('colWait')}</th>
                    <th>{t('colAssignee')}</th>
                    <th>{t('colStatus')}</th>
                  </tr>
                </thead>
                <tbody>
                  {tickets.map((ticket) => (
                    <tr
                      key={ticket.id}
                      data-status={ticket.status}
                      className={newIds.has(ticket.id) ? 'ticket-neon' : undefined}
                      onClick={() => openTicket(ticket.id)}
                    >
                      <td>
                        <div className="ticket-code-row">
                          <strong className="ticket-code">{ticket.ticket_number}</strong>
                          {newIds.has(ticket.id) && (
                            <span className="badge-new">{t('newBadge')}</span>
                          )}
                        </div>
                        {ticket.source_type === 'manual' && (
                          <div className="ticket-source-tag">{t('manual')}</div>
                        )}
                      </td>
                      <td>
                        <span
                          className="badge loc-badge"
                          title={formatTicketLocation(ticket, locLabels)}
                        >
                          {formatTicketLocation(ticket, locLabels)}
                        </span>
                      </td>
                      <td>
                        <div className="ticket-summary-cell">{ticket.summary}</div>
                      </td>
                      <td>
                        <div className="ticket-person">{ticket.sender_name}</div>
                      </td>
                      <td>
                        <div className="ticket-time">
                          {formatDateTime(ticket.opened_at, locale)}
                        </div>
                      </td>
                      <td>
                        <div className="ticket-wait">
                          {ticket.status === 'cozuldu'
                            ? '—'
                            : formatWait(ticket.wait_seconds, lang)}
                        </div>
                      </td>
                      <td>
                        {assigneeLabel(ticket) ? (
                          <div className="ticket-person">{assigneeLabel(ticket)}</div>
                        ) : (
                          <span className="muted">{t('unassigned')}</span>
                        )}
                      </td>
                      <td>
                        <div className="status-actions">
                          <span className={`badge ${ticket.status}`}>
                            {statusLabel(ticket.status)}
                          </span>
                          {isAdmin && (
                            <button
                              type="button"
                              className="btn-icon-danger"
                              title={t('deleteTicket')}
                              aria-label={t('deleteTicket')}
                              disabled={busy}
                              onClick={(e) => askDeleteTicket(ticket, e)}
                            >
                              <TrashIcon />
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <div className="ticket-cards">
              {tickets.map((ticket) => (
                <div
                  key={ticket.id}
                  className={`ticket-card ${newIds.has(ticket.id) ? 'ticket-neon' : ''}`}
                  data-status={ticket.status}
                  role="button"
                  tabIndex={0}
                  onClick={() => openTicket(ticket.id)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault();
                      openTicket(ticket.id);
                    }
                  }}
                >
                  <div className="ticket-card-top">
                    <div className="ticket-code-row">
                      <strong className="ticket-code">{ticket.ticket_number}</strong>
                      {newIds.has(ticket.id) && (
                        <span className="badge-new">{t('newBadge')}</span>
                      )}
                    </div>
                    <div className="status-actions">
                      <span className={`badge ${ticket.status}`}>
                        {statusLabel(ticket.status)}
                      </span>
                      {isAdmin && (
                        <button
                          type="button"
                          className="btn-icon-danger"
                          title={t('deleteTicket')}
                          aria-label={t('deleteTicket')}
                          disabled={busy}
                          onClick={(e) => askDeleteTicket(ticket, e)}
                        >
                          <TrashIcon />
                        </button>
                      )}
                    </div>
                  </div>
                  <div className="ticket-card-summary">{ticket.summary}</div>
                  <div className="ticket-card-meta">
                    <span className="ticket-card-chip">
                      {formatTicketLocation(ticket, locLabels)}
                    </span>
                    <span>{ticket.sender_name}</span>
                    <span>{assigneeLabel(ticket) || t('unassigned')}</span>
                    <span>
                      {ticket.status === 'cozuldu'
                        ? formatDateTime(ticket.opened_at, locale)
                        : formatWait(ticket.wait_seconds, lang)}
                    </span>
                  </div>
                </div>
              ))}
            </div>
          </>
        )}
      </div>

      {showForm && (
        <div
          className="confirm-overlay"
          role="presentation"
          onClick={() => {
            if (!busy) setShowForm(false);
          }}
        >
          <div
            className="form-dialog"
            role="dialog"
            aria-modal="true"
            aria-labelledby="new-ticket-title"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="form-dialog-header">
              <h2 id="new-ticket-title">{t('manualTicket')}</h2>
              <button
                className="btn btn-secondary btn-sm"
                type="button"
                disabled={busy}
                onClick={() => setShowForm(false)}
              >
                {t('close')}
              </button>
            </div>
            <form className="form-stack form-dialog-body" onSubmit={onCreate}>
              <label>
                {t('location')}
                <CampusLocationFields
                  value={form.locationText}
                  options={knownLocations}
                  onChange={(locationText) => setForm({ ...form, locationText })}
                  disabled={busy}
                />
              </label>
              <p className="muted" style={{ margin: 0, fontSize: '0.85rem' }}>
                {t('locationHint')}
              </p>
              <label>
                {t('optionalSummary')}
                <input
                  className="input"
                  value={form.summary}
                  onChange={(e) => setForm({ ...form, summary: e.target.value })}
                  placeholder={t('summaryPlaceholder')}
                />
              </label>
              <label>
                {t('detailLabel')}
                <textarea
                  className="textarea"
                  value={form.detail}
                  onChange={(e) => setForm({ ...form, detail: e.target.value })}
                  placeholder={t('detailPlaceholder')}
                  required
                />
              </label>
              <label>
                {t('workDoneLabel')}
                <textarea
                  className="textarea"
                  value={form.workDone}
                  onChange={(e) => setForm({ ...form, workDone: e.target.value })}
                  placeholder={t('workDonePlaceholder')}
                />
              </label>
              <label style={{ display: 'flex', alignItems: 'center', gap: 10, fontWeight: 600 }}>
                <input
                  type="checkbox"
                  checked={form.closeNow}
                  onChange={(e) => setForm({ ...form, closeNow: e.target.checked })}
                />
                {t('closeNow')}
              </label>
              {form.closeNow && <div className="alert info">{t('closeNowHint')}</div>}
              <div className="form-dialog-actions">
                <button
                  className="btn btn-secondary"
                  type="button"
                  disabled={busy}
                  onClick={() => setShowForm(false)}
                >
                  {t('cancel')}
                </button>
                <button className="btn btn-primary" type="submit" disabled={busy}>
                  {busy
                    ? t('creating')
                    : form.closeNow
                      ? t('createAndClose')
                      : t('createTicket')}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      <ConfirmDialog
        open={Boolean(pendingDelete)}
        title={t('deleteConfirmTitle')}
        message={
          pendingDelete
            ? t('deleteConfirm', { number: pendingDelete.ticket_number })
            : ''
        }
        danger
        busy={busy}
        onCancel={() => {
          if (!busy) setPendingDelete(null);
        }}
        onConfirm={() => {
          void confirmDeleteTicket();
        }}
      />
    </div>
  );
}

function SearchIcon() {
  return (
    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" aria-hidden>
      <circle cx="11" cy="11" r="6.5" stroke="currentColor" strokeWidth="1.8" />
      <path d="M16.5 16.5 21 21" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
    </svg>
  );
}

function TrashIcon() {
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
