import { useCallback, useEffect, useState } from 'react';
import { api } from '../api';
import { useI18n } from '../i18n/I18nContext';
import type { WhatsappSettings } from '../types';
import { formatDateTime } from '../utils';

interface LiveState {
  status?: string;
  qr?: string | null;
  connectedPhone?: string | null;
  listening?: boolean;
  reachable?: boolean;
  sessionInvalid?: boolean;
  lastError?: string | null;
}

interface Group {
  id: string;
  name: string;
  participantCount: number;
}

export function WhatsappPage() {
  const { t, locale } = useI18n();
  const [settings, setSettings] = useState<WhatsappSettings | null>(null);
  const [live, setLive] = useState<LiveState | null>(null);
  const [groups, setGroups] = useState<Group[]>([]);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [teamEnabled, setTeamEnabled] = useState(false);

  const statusLabels: Record<string, string> = {
    bagli_degil: t('waNotConnected'),
    qr_bekleniyor: t('waQrWaiting'),
    baglaniyor: t('waConnecting'),
    baglandi: t('waConnected'),
    baglanti_koptu: t('waDisconnected'),
  };

  const refresh = useCallback(async () => {
    const data = await api<{ settings: WhatsappSettings; live: LiveState }>('/api/whatsapp/status');
    setSettings(data.settings);
    setLive(data.live);
    setTeamEnabled(Boolean(data.settings.team_group_enabled));
  }, []);

  useEffect(() => {
    refresh().catch((err) => setError((err as Error).message));
    const timer = setInterval(() => {
      refresh().catch(() => undefined);
    }, 2500);
    return () => clearInterval(timer);
  }, [refresh]);

  async function connect() {
    setBusy(true);
    setError('');
    try {
      await api('/api/whatsapp/connect', {
        method: 'POST',
        body: JSON.stringify({ force: true }),
      });
      await refresh();
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  }

  async function resetSession() {
    setBusy(true);
    setError('');
    try {
      await api('/api/whatsapp/reset', { method: 'POST' });
      await refresh();
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  }

  async function disconnect() {
    setBusy(true);
    setError('');
    try {
      await api('/api/whatsapp/disconnect', { method: 'POST' });
      await refresh();
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  }

  async function loadGroups() {
    setBusy(true);
    setError('');
    try {
      const data = await api<{ groups: Group[] }>('/api/whatsapp/groups');
      setGroups(data.groups);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  }

  async function selectSource(group: Group) {
    setBusy(true);
    setError('');
    try {
      const data = await api<{ settings: WhatsappSettings }>('/api/whatsapp/source-group', {
        method: 'PUT',
        body: JSON.stringify({ groupId: group.id, groupName: group.name }),
      });
      setSettings(data.settings);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  }

  async function selectTeam(group: Group | null, enabled: boolean) {
    setBusy(true);
    setError('');
    try {
      const data = await api<{ settings: WhatsappSettings }>('/api/whatsapp/team-group', {
        method: 'PUT',
        body: JSON.stringify({
          enabled,
          groupId: group?.id ?? null,
          groupName: group?.name ?? null,
        }),
      });
      setSettings(data.settings);
      setTeamEnabled(data.settings.team_group_enabled);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  }

  async function clearCatchup() {
    const data = await api<{ settings: WhatsappSettings }>('/api/whatsapp/clear-catchup-warning', {
      method: 'POST',
    });
    setSettings(data.settings);
  }

  const status =
    live?.reachable === false
      ? 'bagli_degil'
      : live?.status || settings?.connection_status || 'bagli_degil';
  const qr = live?.qr || null;
  const dotClass =
    status === 'baglandi'
      ? 'on'
      : status === 'qr_bekleniyor' || status === 'baglaniyor'
        ? 'wait'
        : 'off';

  return (
    <div className="detail-grid">
      {error && <div className="alert danger">{error}</div>}

      {settings?.catchup_unverified && settings.last_disconnect_at && (
        <div className="alert warn">
          {t('catchupWarn', {
            time: formatDateTime(settings.last_disconnect_at, locale),
          })}
          <div style={{ marginTop: 8 }}>
            <button className="btn btn-secondary btn-sm" type="button" onClick={clearCatchup}>
              {t('dismissWarn')}
            </button>
          </div>
        </div>
      )}

      {settings?.last_notification_error && (
        <div className="alert danger">
          {t('notifyError')}: {settings.last_notification_error}
          <div className="muted" style={{ marginTop: 4 }}>
            {t('notifyErrorHint')}
          </div>
        </div>
      )}

      <div className="grid-2">
        <div className="panel">
          <div className="panel-header">
            <div>
              <h2 style={{ fontSize: '1.1rem' }}>{t('waTitle')}</h2>
              <p className="muted" style={{ margin: '4px 0 0' }}>
                {t('waPhoneHint')}
              </p>
            </div>
            <div className="status-pill">
              <span className={`status-dot ${dotClass}`} />
              {statusLabels[status] || status}
            </div>
          </div>
          <div className="panel-body">
            <div className="qr-box">
              {qr ? (
                <div style={{ textAlign: 'center', width: '100%' }}>
                  <img src={qr} alt={t('waQrAlt')} />
                  <p className="muted" style={{ marginTop: 12, fontSize: '0.85rem' }}>
                    {t('waQrHelp')}
                  </p>
                </div>
              ) : status === 'baglandi' ? (
                <div style={{ textAlign: 'center' }}>
                  <div className="alert ok" style={{ marginBottom: 0 }}>
                    {t('waConnectedOk')}
                    {settings?.connected_phone || live?.connectedPhone
                      ? ` (+${settings?.connected_phone || live?.connectedPhone})`
                      : ''}
                  </div>
                  <p className="muted" style={{ marginTop: 12 }}>
                    {live?.listening ? t('waListening') : t('waSelectSource')}
                  </p>
                </div>
              ) : status === 'baglaniyor' || status === 'qr_bekleniyor' || busy ? (
                <div style={{ textAlign: 'center' }}>
                  <p className="muted" style={{ marginBottom: 8 }}>
                    {status === 'qr_bekleniyor' || busy
                      ? t('waQrLoading')
                      : t('waSessionOpening')}
                  </p>
                  <p className="muted" style={{ fontSize: '0.8rem' }}>
                    {t('waQrWillAppear')}
                  </p>
                </div>
              ) : (
                <p className="muted">{t('waPressConnect')}</p>
              )}
            </div>

            {live?.reachable === false && (
              <div className="alert danger" style={{ marginTop: 14 }}>
                {t('waServiceDown')}
              </div>
            )}

            {live?.lastError && (
              <div className="alert warn" style={{ marginTop: 14 }}>
                {live.lastError}
              </div>
            )}

            {settings?.last_status_reason && (
              <div className="muted" style={{ marginTop: 12, fontSize: '0.85rem', wordBreak: 'break-word' }}>
                {t('waLastReason')}: <code>{settings.last_status_reason}</code>
                {settings.last_disconnect_at
                  ? ` · ${formatDateTime(settings.last_disconnect_at, locale)}`
                  : ''}
              </div>
            )}

            {(live?.sessionInvalid || status === 'bagli_degil') && live?.reachable !== false && (
              <div className="alert info" style={{ marginTop: 14 }}>
                {t('waSessionInvalid')}
              </div>
            )}

            <div className="actions-row" style={{ marginTop: 16 }}>
              <button className="btn btn-primary" type="button" disabled={busy} onClick={connect}>
                {busy ? t('processing') : t('connect')}
              </button>
              <button
                className="btn btn-secondary"
                type="button"
                disabled={busy}
                onClick={resetSession}
              >
                {t('resetQr')}
              </button>
              <button
                className="btn btn-secondary"
                type="button"
                disabled={busy}
                onClick={disconnect}
              >
                {t('disconnect')}
              </button>
              {status === 'baglandi' && (
                <button
                  className="btn btn-secondary"
                  type="button"
                  disabled={busy}
                  onClick={loadGroups}
                >
                  {t('refreshGroups')}
                </button>
              )}
            </div>

            <p className="muted" style={{ marginTop: 16, fontSize: '0.85rem' }}>
              {t('waDisclaimer')}
            </p>
          </div>
        </div>

        <div className="panel">
          <div className="panel-header">
            <h2 style={{ fontSize: '1.1rem' }}>{t('groupSelection')}</h2>
          </div>
          <div className="panel-body">
            <div className="kv">
              <dt>{t('sourceGroup')}</dt>
              <dd>
                {settings?.source_group_name || <span className="muted">{t('notSelected')}</span>}
                {settings?.source_group_id && (
                  <div>
                    <code>{settings.source_group_id}</code>
                  </div>
                )}
              </dd>
            </div>

            <div style={{ margin: '16px 0' }}>
              <label style={{ display: 'flex', gap: 10, alignItems: 'center', fontWeight: 600 }}>
                <input
                  type="checkbox"
                  checked={teamEnabled}
                  onChange={(e) => {
                    const enabled = e.target.checked;
                    setTeamEnabled(enabled);
                    if (!enabled) void selectTeam(null, false);
                  }}
                />
                {t('teamNotify')}
              </label>
              <p className="muted" style={{ margin: '6px 0 0', fontSize: '0.85rem' }}>
                {t('teamNotifyHint')}
              </p>
              {teamEnabled && (
                <>
                  <div className="kv" style={{ marginTop: 10 }}>
                    <dt>{t('teamGroup')}</dt>
                    <dd>
                      {settings?.team_group_name || (
                        <span className="muted">{t('notSelected')}</span>
                      )}
                    </dd>
                  </div>
                  <p className="muted" style={{ margin: '8px 0 0', fontSize: '0.85rem' }}>
                    {t('teamThumbHint')}
                  </p>
                </>
              )}
            </div>

            {groups.length === 0 ? (
              <div className="empty" style={{ padding: 24 }}>
                {status === 'baglandi' ? t('loadGroupsHint') : t('connectFirst')}
              </div>
            ) : (
              <div className="group-list">
                {groups.map((g) => (
                  <div className="group-item" key={g.id}>
                    <div>
                      <strong>{g.name}</strong>
                      <code>{g.id}</code>
                      <div className="muted" style={{ fontSize: '0.8rem' }}>
                        {g.participantCount} {t('members')}
                      </div>
                    </div>
                    <div className="actions-row">
                      <button
                        className="btn btn-primary btn-sm"
                        type="button"
                        disabled={busy}
                        onClick={() => selectSource(g)}
                      >
                        {t('makeSource')}
                      </button>
                      {teamEnabled && (
                        <button
                          className="btn btn-secondary btn-sm"
                          type="button"
                          disabled={busy}
                          onClick={() => selectTeam(g, true)}
                        >
                          {t('makeTeam')}
                        </button>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
