import { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { api } from '../api';
import { useAuth } from '../auth';
import { useI18n } from '../i18n/I18nContext';
import type { TicketLocation, TicketStatus } from '../types';

interface Stats {
  yeni: number;
  islemde: number;
  beklemede: number;
  sorunDevam: number;
  cozuldu: number;
  acikToplam: number;
  yeni48h?: number;
  islemde48h?: number;
}

type ReportPeriod = 'week' | 'month' | 'all';

interface Report {
  period?: ReportPeriod;
  days?: number;
  summary: {
    total: number;
    open: number;
    closed: number;
    reopened: number;
  };
  byLocation: Array<{ location: string; total: number; open: number }>;
  byUser?: Array<{
    userId: string | null;
    fullName: string;
    total: number;
    open: number;
    closed: number;
  }>;
  byStatus: Record<string, number>;
  bySource: Record<string, number>;
  timeline?: Array<{ day: string; opened: number; closed: number }>;
  last7Days: Array<{ day: string; opened: number; closed: number }>;
  topRooms: Array<{ room: string; location?: string; count: number }>;
}

const STATUS_ORDER: TicketStatus[] = [
  'yeni',
  'islemde',
  'beklemede',
  'cozuldu',
  'sorun_devam',
];

const STATUS_TONE: Record<TicketStatus, string> = {
  yeni: 'tone-info',
  islemde: 'tone-accent',
  beklemede: 'tone-warn',
  cozuldu: 'tone-ok',
  sorun_devam: 'tone-danger',
};

function statusTicketsLink(status: string) {
  return `/tickets?filter=hepsi&status=${status}`;
}

function agingTicketsLink(status: 'yeni' | 'islemde') {
  return `/tickets?filter=hepsi&status=${status}&agingHours=48`;
}

function pct(part: number, whole: number) {
  if (!whole) return 0;
  return Math.round((part / whole) * 100);
}

export function DashboardPage() {
  const navigate = useNavigate();
  const { user } = useAuth();
  const { t, statusLabel, locationLabel, locale } = useI18n();
  const isAdmin = user?.role === 'admin';
  const [stats, setStats] = useState<Stats | null>(null);
  const [report, setReport] = useState<Report | null>(null);
  const [period, setPeriod] = useState<ReportPeriod>('week');
  const [error, setError] = useState('');

  useEffect(() => {
    const load = isAdmin
      ? Promise.all([
          api<Stats>('/api/tickets/stats'),
          api<Report>(`/api/tickets/report?period=${period}`),
        ]).then(([s, r]) => {
          setStats(s);
          setReport(r);
        })
      : api<Stats>('/api/tickets/stats').then((s) => {
          setStats(s);
          setReport(null);
        });

    load.catch((err) => setError((err as Error).message));
  }, [isAdmin, period]);

  const timeline = report?.timeline ?? report?.last7Days ?? [];

  const maxDay = useMemo(() => {
    if (!timeline.length) return 1;
    return Math.max(1, ...timeline.map((d) => Math.max(d.opened, d.closed)));
  }, [timeline]);

  const maxRoom = useMemo(() => {
    if (!report?.topRooms.length) return 1;
    return Math.max(1, ...report.topRooms.map((r) => r.count));
  }, [report]);

  const maxLocation = useMemo(() => {
    if (!report?.byLocation.length) return 1;
    return Math.max(1, ...report.byLocation.map((r) => r.total), 1);
  }, [report]);

  const maxUser = useMemo(() => {
    if (!report?.byUser?.length) return 1;
    return Math.max(1, ...report.byUser.map((r) => r.total));
  }, [report]);

  const resolutionRate = report ? pct(report.summary.closed, report.summary.total) : 0;

  const todayLabel = new Date().toLocaleDateString(locale, {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
  });

  function formatDay(isoDay: string) {
    const d = new Date(`${isoDay}T12:00:00`);
    const opts: Intl.DateTimeFormatOptions =
      period === 'month' || period === 'all'
        ? { day: '2-digit', month: '2-digit' }
        : { weekday: 'short', day: '2-digit', month: '2-digit' };
    return d.toLocaleDateString(locale, opts);
  }

  function roomLabel(room: string, location?: string) {
    if (location) {
      const known = locationLabel(location as TicketLocation);
      if (!room || room === location) return known;
      // Ham enum gelmişse etiketle
      if (
        [
          'AS',
          'CR',
          'KONFERANS',
          'LAB',
          'CATALKOY',
          'SERINLI',
          'LIMAN',
          'SUNRAYS',
          'ALTINKAYA',
          'DIS_HEKIMLIGI',
          'OGRENCI_ISLERI',
          'GENEL_MUHASEBE',
          'OGRENCI_MUHASEBESI',
          'INTERNATIONAL_OFFICE',
          'DANISMA',
          'GENEL_SEKRETERLIK',
          'REKTORLUK',
          'DIGER',
        ].includes(room)
      ) {
        return locationLabel(room as TicketLocation);
      }
    }
    if (/^konferans/i.test(room)) return locationLabel('KONFERANS');
    if (/^lab$/i.test(room)) return locationLabel('LAB');
    return room;
  }

  const periods: Array<{ id: ReportPeriod; label: string }> = [
    { id: 'week', label: t('periodWeek') },
    { id: 'month', label: t('periodMonth') },
    { id: 'all', label: t('periodAll') },
  ];

  return (
    <div className="dash">
      {error && <div className="alert danger">{error}</div>}

      <section className="dash-hero">
        <div className="dash-hero-copy">
          <p className="dash-kicker">
            {t('dashKicker')} · {todayLabel}
          </p>
          <h2>{t('dashTitle')}</h2>
          <p className="dash-hero-text">{t('dashHeroText')}</p>
        </div>
        <div className="dash-hero-actions">
          <div className="dash-hero-metric">
            <span>{t('openWork')}</span>
            <strong>{stats?.acikToplam ?? '—'}</strong>
          </div>
          {isAdmin && (
            <div className="dash-hero-metric">
              <span>{t('resolutionRate')}</span>
              <strong>{report ? `%${resolutionRate}` : '—'}</strong>
            </div>
          )}
          <Link className="btn btn-primary" to="/tickets?filter=acik">
            {t('goOpenTickets')}
          </Link>
        </div>
      </section>

      <section className="dash-kpi-grid">
        <Link className="dash-kpi tone-info" to={statusTicketsLink('yeni')}>
          <div className="dash-kpi-top">
            <span>{t('kpiYeni')}</span>
            <em>{t('listThem')}</em>
          </div>
          <strong>{stats?.yeni ?? '—'}</strong>
          <p>{t('kpiYeniDesc')}</p>
        </Link>
        <Link className="dash-kpi tone-accent" to={statusTicketsLink('islemde')}>
          <div className="dash-kpi-top">
            <span>{t('kpiIslemde')}</span>
            <em>{t('listThem')}</em>
          </div>
          <strong>{stats?.islemde ?? '—'}</strong>
          <p>{t('kpiIslemdeDesc')}</p>
        </Link>
        <Link className="dash-kpi tone-warn" to={statusTicketsLink('beklemede')}>
          <div className="dash-kpi-top">
            <span>{t('kpiBeklemede')}</span>
            <em>{t('listThem')}</em>
          </div>
          <strong>{stats?.beklemede ?? '—'}</strong>
          <p>{t('kpiBeklemedeDesc')}</p>
        </Link>
        <Link className="dash-kpi tone-danger" to={statusTicketsLink('sorun_devam')}>
          <div className="dash-kpi-top">
            <span>{t('kpiReopened')}</span>
            <em>{t('listThem')}</em>
          </div>
          <strong>{stats?.sorunDevam ?? '—'}</strong>
          <p>{t('kpiReopenedDesc')}</p>
        </Link>
      </section>

      {isAdmin && (
        <section className="dash-aging">
          <div className="dash-aging-head">
            <div>
              <p className="dash-kicker">{t('kpiAgingSub')}</p>
              <h3>{t('kpiAgingTitle')}</h3>
            </div>
          </div>
          <div className="dash-kpi-grid dash-aging-grid">
            <Link className="dash-kpi tone-warn" to={agingTicketsLink('yeni')}>
              <div className="dash-kpi-top">
                <span>{t('kpiYeni48h')}</span>
                <em>{t('listThem')}</em>
              </div>
              <strong>{stats?.yeni48h ?? '—'}</strong>
              <p>{t('kpiYeni48hDesc')}</p>
            </Link>
            <Link className="dash-kpi tone-danger" to={agingTicketsLink('islemde')}>
              <div className="dash-kpi-top">
                <span>{t('kpiIslemde48h')}</span>
                <em>{t('listThem')}</em>
              </div>
              <strong>{stats?.islemde48h ?? '—'}</strong>
              <p>{t('kpiIslemde48hDesc')}</p>
            </Link>
          </div>
        </section>
      )}

      {isAdmin && (
        <section className="dash-panel">
          <div className="dash-panel-head">
            <div>
              <p className="dash-kicker">{t('reporting')}</p>
              <h3>{t('analyticsTitle')}</h3>
            </div>
            <div className="dash-panel-tools">
              <div
                className="dash-period"
                role="group"
                aria-label={t('reportPeriod')}
              >
                {periods.map((p) => (
                  <button
                    key={p.id}
                    type="button"
                    className={`dash-period-btn${period === p.id ? ' active' : ''}`}
                    onClick={() => setPeriod(p.id)}
                  >
                    {p.label}
                  </button>
                ))}
              </div>
              <div className="dash-summary-pills">
                <Link to="/tickets?filter=hepsi" className="dash-pill">
                  {t('total')} <strong>{report?.summary.total ?? 0}</strong>
                </Link>
                <Link to="/tickets?filter=acik" className="dash-pill accent">
                  {t('open')} <strong>{report?.summary.open ?? 0}</strong>
                </Link>
                <Link to={statusTicketsLink('cozuldu')} className="dash-pill ok">
                  {t('resolved')} <strong>{report?.summary.closed ?? 0}</strong>
                </Link>
              </div>
            </div>
          </div>

          {!report ? (
            <div className="dash-loading">{t('reportLoading')}</div>
          ) : (
            <div className="dash-report-grid">
              <article className="dash-card">
                <header className="dash-card-head">
                  <h4>{t('byLocation')}</h4>
                  <span className="muted">{t('byLocationSub')}</span>
                </header>
                <div className="dash-bars">
                  {report.byLocation.every((r) => r.total === 0) && (
                    <p className="muted">{t('noRecordsYet')}</p>
                  )}
                  {report.byLocation.map((row) => (
                    <button
                      key={row.location}
                      type="button"
                      className="dash-bar-row"
                      onClick={() =>
                        navigate(`/tickets?filter=hepsi&location=${row.location}`)
                      }
                    >
                      <div className="dash-bar-meta">
                        <strong>
                          {locationLabel(row.location as TicketLocation)}
                        </strong>
                        <span>
                          {row.total} {t('records')} · {row.open} {t('openCount')} · %
                          {pct(row.total, report.summary.total || 1)}
                        </span>
                      </div>
                      <div className="dash-bar-track">
                        <span
                          className="dash-bar-fill accent"
                          style={{ width: `${pct(row.total, maxLocation)}%` }}
                        />
                        <span
                          className="dash-bar-fill open"
                          style={{ width: `${pct(row.open, maxLocation)}%` }}
                        />
                      </div>
                    </button>
                  ))}
                </div>
              </article>

              <article className="dash-card">
                <header className="dash-card-head">
                  <h4>{t('byUser')}</h4>
                  <span className="muted">{t('byUserSub')}</span>
                </header>
                <div className="dash-bars">
                  {(!report.byUser || report.byUser.length === 0) && (
                    <p className="muted">{t('noRecordsYet')}</p>
                  )}
                  {(report.byUser || []).map((row) => (
                    <div
                      key={row.userId || 'unassigned'}
                      className="dash-bar-row static"
                    >
                      <div className="dash-bar-meta">
                        <strong>
                          {row.userId ? row.fullName : t('unassigned')}
                        </strong>
                        <span>
                          {row.total} {t('records')} · {row.open} {t('openCount')} ·{' '}
                          {row.closed} {t('resolved').toLocaleLowerCase(locale)}
                        </span>
                      </div>
                      <div className="dash-bar-track">
                        <span
                          className="dash-bar-fill accent"
                          style={{ width: `${pct(row.total, maxUser)}%` }}
                        />
                        <span
                          className="dash-bar-fill open"
                          style={{ width: `${pct(row.open, maxUser)}%` }}
                        />
                      </div>
                    </div>
                  ))}
                </div>
              </article>

              <article className="dash-card">
                <header className="dash-card-head">
                  <h4>{t('byStatus')}</h4>
                  <span className="muted">{t('byStatusSub')}</span>
                </header>
                <div className="dash-status-grid">
                  {STATUS_ORDER.map((status) => {
                    const count = report.byStatus[status] ?? 0;
                    return (
                      <Link
                        key={status}
                        className={`dash-status-tile ${STATUS_TONE[status]}`}
                        to={statusTicketsLink(status)}
                      >
                        <span className={`badge ${status}`}>{statusLabel(status)}</span>
                        <strong>{count}</strong>
                        <em>
                          %{pct(count, report.summary.total || 1)} {t('share')}
                        </em>
                      </Link>
                    );
                  })}
                </div>

                <div className="dash-source">
                  <div className="dash-source-head">
                    <h5>{t('sourceSplit')}</h5>
                    <span className="muted">
                      {t('sourceWhatsapp')} / {t('sourceManual')}
                    </span>
                  </div>
                  <div className="dash-source-track">
                    <span
                      className="dash-source-wa"
                      style={{
                        width: `${pct(report.bySource.whatsapp ?? 0, report.summary.total || 1)}%`,
                      }}
                    />
                    <span
                      className="dash-source-manual"
                      style={{
                        width: `${pct(report.bySource.manual ?? 0, report.summary.total || 1)}%`,
                      }}
                    />
                  </div>
                  <div className="dash-source-legend">
                    <span>
                      <i className="dot wa" /> {t('sourceWhatsapp')}{' '}
                      <strong>{report.bySource.whatsapp ?? 0}</strong>
                    </span>
                    <span>
                      <i className="dot manual" /> {t('sourceManual')}{' '}
                      <strong>{report.bySource.manual ?? 0}</strong>
                    </span>
                  </div>
                </div>
              </article>

              <article className="dash-card">
                <header className="dash-card-head">
                  <h4>{t('periodTimeline')}</h4>
                  <span className="muted">{t('openedClosed')}</span>
                </header>
                <div
                  className={`dash-week${timeline.length > 10 ? ' dense' : ''}`}
                >
                  {timeline.map((d) => (
                    <div key={d.day} className="dash-week-col">
                      <div className="dash-week-bars">
                        <div
                          className="dash-week-bar opened"
                          style={{ height: `${pct(d.opened, maxDay)}%` }}
                          title={`${t('opened')}: ${d.opened}`}
                        />
                        <div
                          className="dash-week-bar closed"
                          style={{ height: `${pct(d.closed, maxDay)}%` }}
                          title={`${t('closed')}: ${d.closed}`}
                        />
                      </div>
                      <div className="dash-week-nums">
                        <span>{d.opened}</span>
                        <span>{d.closed}</span>
                      </div>
                      <div className="dash-week-label">{formatDay(d.day)}</div>
                    </div>
                  ))}
                </div>
                <div className="dash-week-legend">
                  <span>
                    <i className="dot opened" /> {t('opened')}
                  </span>
                  <span>
                    <i className="dot closed" /> {t('closed')}
                  </span>
                </div>
              </article>

              <article className="dash-card dash-card-span">
                <header className="dash-card-head">
                  <h4>{t('topAreas')}</h4>
                  <span className="muted">{t('roomDensity')}</span>
                </header>
                <div className="dash-rank">
                  {report.topRooms.length === 0 && <p className="muted">{t('noData')}</p>}
                  {report.topRooms.map((r, i) => (
                    <div key={`${r.room}-${r.location || i}`} className="dash-rank-row">
                      <span className="dash-rank-no">{String(i + 1).padStart(2, '0')}</span>
                      <div className="dash-rank-body">
                        <div className="dash-rank-meta">
                          <strong>{roomLabel(r.room, r.location)}</strong>
                          <span>{r.count}</span>
                        </div>
                        <div className="dash-bar-track">
                          <span
                            className="dash-bar-fill accent"
                            style={{ width: `${pct(r.count, maxRoom)}%` }}
                          />
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              </article>
            </div>
          )}
        </section>
      )}
    </div>
  );
}
