import { useCallback, useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { useNavigate } from 'react-router-dom';
import { api } from '../api';
import { useI18n } from '../i18n/I18nContext';
import { collectArrivedTicketIds } from '../ticketArrivals';
import {
  bindTicketSoundUnlock,
  isSoundMuted,
  playNewTicketSound,
  setSoundMuted,
  unlockTicketSound,
  vibrateForTicket,
} from '../ticketSound';
import type { Ticket } from '../types';

const POLL_MS = 5000;

export interface TicketAlertToastData {
  ids: string[];
  ticketNumber: string;
  summary: string;
}

export function useNewTicketAlerts() {
  const navigate = useNavigate();
  const { t } = useI18n();
  const [muted, setMuted] = useState(() => isSoundMuted());
  const [ringing, setRinging] = useState(false);
  const [toast, setToast] = useState<TicketAlertToastData | null>(null);

  useEffect(() => bindTicketSoundUnlock(), []);

  useEffect(() => {
    const onStorage = (event: StorageEvent) => {
      if (event.key === 'itdestek_sound_muted') setMuted(isSoundMuted());
    };
    window.addEventListener('storage', onStorage);
    return () => window.removeEventListener('storage', onStorage);
  }, []);

  useEffect(() => {
    let stopped = false;
    let timer: ReturnType<typeof setInterval> | null = null;
    let ringTimer: ReturnType<typeof setTimeout> | null = null;

    async function check() {
      if (document.visibilityState === 'hidden') return;
      try {
        const data = await api<{ tickets: Ticket[] }>('/api/tickets?filter=acik');
        if (stopped) return;
        const fresh = collectArrivedTicketIds(data.tickets.map((ticket) => ticket.id));
        if (!fresh.length) return;

        playNewTicketSound();
        vibrateForTicket();
        setRinging(true);
        if (ringTimer) clearTimeout(ringTimer);
        ringTimer = setTimeout(() => setRinging(false), 2600);

        const latest = data.tickets.find((ticket) => ticket.id === fresh[fresh.length - 1]);
        setToast((prev) => ({
          ids: prev ? [...new Set([...prev.ids, ...fresh])] : fresh,
          ticketNumber: latest?.ticket_number || prev?.ticketNumber || '',
          summary: latest?.summary || prev?.summary || '',
        }));
      } catch {
        /* yoklama hatası paneli kesmesin */
      }
    }

    function start() {
      if (timer) return;
      timer = setInterval(() => {
        void check();
      }, POLL_MS);
    }

    function stop() {
      if (!timer) return;
      clearInterval(timer);
      timer = null;
    }

    function onVisibility() {
      if (document.visibilityState === 'visible') {
        void check();
        start();
      } else {
        stop();
      }
    }

    void check();
    start();
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      stopped = true;
      stop();
      if (ringTimer) clearTimeout(ringTimer);
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, []);

  useEffect(() => {
    if (!toast) return;
    const prev = document.title;
    const count = toast.ids.length;
    document.title =
      count > 1 ? `(${count}) ${t('newTicketAlert')}` : `● ${t('newTicketAlert')}`;
    const hide = window.setTimeout(() => setToast(null), 14000);
    return () => {
      document.title = prev;
      window.clearTimeout(hide);
    };
  }, [toast, t]);

  const toggleMuted = useCallback(() => {
    setMuted((current) => {
      const next = !current;
      setSoundMuted(next);
      if (!next) {
        unlockTicketSound();
        playNewTicketSound();
      }
      return next;
    });
  }, []);

  const dismissToast = useCallback(() => setToast(null), []);

  const openToast = useCallback(() => {
    setToast((current) => {
      if (!current) return null;
      if (current.ids.length === 1) navigate(`/tickets/${current.ids[0]}`);
      else navigate('/tickets?filter=acik');
      return null;
    });
  }, [navigate]);

  return { muted, ringing, toast, toggleMuted, dismissToast, openToast };
}

export function SoundToggle({
  muted,
  ringing,
  onToggle,
}: {
  muted: boolean;
  ringing: boolean;
  onToggle: () => void;
}) {
  const { t } = useI18n();
  return (
    <button
      type="button"
      className={`sound-toggle${muted ? ' is-muted' : ''}${ringing ? ' is-ringing' : ''}`}
      aria-pressed={!muted}
      aria-label={muted ? t('soundOff') : t('soundOn')}
      title={muted ? t('soundOff') : t('soundOn')}
      onClick={onToggle}
    >
      {muted ? <IconMuted /> : <IconSound />}
    </button>
  );
}

export function TicketAlertToast({
  toast,
  onOpen,
  onDismiss,
}: {
  toast: TicketAlertToastData | null;
  onOpen: () => void;
  onDismiss: () => void;
}) {
  const { t } = useI18n();
  if (!toast) return null;
  const many = toast.ids.length > 1;
  return createPortal(
    <div className="ticket-alert" role="status" aria-live="assertive">
      <button type="button" className="ticket-alert-body" onClick={onOpen}>
        <span className="ticket-alert-kicker">
          {many ? t('newTicketAlertMany', { count: toast.ids.length }) : t('newTicketAlert')}
        </span>
        <span className="ticket-alert-text">
          {toast.ticketNumber ? `${toast.ticketNumber} · ` : ''}
          {toast.summary || t('newTicketAlertOpen')}
        </span>
      </button>
      <button
        type="button"
        className="ticket-alert-close"
        aria-label={t('dismissAlert')}
        onClick={onDismiss}
      >
        ×
      </button>
    </div>,
    document.body,
  );
}

function IconSound() {
  return (
    <svg viewBox="0 0 24 24" fill="none" aria-hidden>
      <path
        d="M4 10h3.2L11 6.4v11.2L7.2 14H4v-4Z"
        stroke="currentColor"
        strokeWidth="1.8"
        strokeLinejoin="round"
      />
      <path
        d="M14.2 9.2a3.2 3.2 0 0 1 0 5.6M16.6 7a6 6 0 0 1 0 10"
        stroke="currentColor"
        strokeWidth="1.8"
        strokeLinecap="round"
      />
    </svg>
  );
}

function IconMuted() {
  return (
    <svg viewBox="0 0 24 24" fill="none" aria-hidden>
      <path
        d="M4 10h3.2L11 6.4v11.2L7.2 14H4v-4Z"
        stroke="currentColor"
        strokeWidth="1.8"
        strokeLinejoin="round"
      />
      <path d="M15 10l4 4M19 10l-4 4" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
    </svg>
  );
}
