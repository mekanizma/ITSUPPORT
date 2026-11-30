import { useState, type ReactNode } from 'react';
import { NavLink, Outlet, useLocation } from 'react-router-dom';
import { useAuth } from '../auth';
import { useI18n } from '../i18n/I18nContext';
import { BrandLogo } from './BrandLogo';
import { LanguageSwitcher } from './LanguageSwitcher';
import { SoundToggle, TicketAlertToast, useNewTicketAlerts } from './NewTicketAlerts';

export function Layout() {
  const { user, logout } = useAuth();
  const { t, roleLabel } = useI18n();
  const location = useLocation();
  const [open, setOpen] = useState(false);
  const ticketAlerts = useNewTicketAlerts();

  const isAdmin = user?.role === 'admin';
  const titles: Record<string, { title: string; sub: string }> = {
    '/': {
      title: t('pageHome'),
      sub: isAdmin ? t('pageHomeSub') : t('pageHomeSubTech'),
    },
    '/tickets': { title: t('pageTickets'), sub: t('pageTicketsSub') },
    '/tasks': { title: t('pageTasks'), sub: t('pageTasksSub') },
    '/whatsapp': { title: t('pageWhatsapp'), sub: t('pageWhatsappSub') },
    '/users': { title: t('pageUsers'), sub: t('pageUsersSub') },
  };

  const meta =
    titles[location.pathname] ||
    (location.pathname.startsWith('/tickets/')
      ? { title: t('pageDetail'), sub: t('pageDetailSub') }
      : { title: t('appName'), sub: t('universityPanel') });

  const close = () => setOpen(false);

  return (
    <div className="app-shell">
      <div className={`overlay ${open ? 'open' : ''}`} onClick={close} />
      <aside className={`sidebar ${open ? 'open' : ''}`}>
        <div className="brand">
          <BrandLogo variant="sidebar" />
        </div>
        <nav className="nav" onClick={close}>
          <NavLink to="/" end>
            <IconHome />
            {t('navHome')}
          </NavLink>
          <NavLink to="/tickets">
            <IconTickets />
            {t('navTickets')}
          </NavLink>
          <NavLink to="/tasks">
            <IconTasks />
            {t('navTasks')}
          </NavLink>
          {user?.role === 'admin' && (
            <>
              <NavLink to="/whatsapp">
                <IconWhatsapp />
                {t('navWhatsapp')}
              </NavLink>
              <NavLink to="/users">
                <IconUsers />
                {t('navUsers')}
              </NavLink>
            </>
          )}
        </nav>
        <div className="user-box">
          <div className="name">{user?.fullName}</div>
          <div className="meta">{user ? roleLabel(user.role) : ''}</div>
          <button className="btn btn-ghost btn-sm" type="button" onClick={logout}>
            {t('logout')}
          </button>
        </div>
      </aside>

      <div className="main">
        <header className="topbar">
          <div className="topbar-left">
            <button
              className="mobile-nav-toggle"
              type="button"
              aria-label={t('openMenu')}
              onClick={() => setOpen(true)}
            >
              <MenuIcon />
            </button>
            <div>
              <h1>{meta.title}</h1>
              <p className="page-sub">{meta.sub}</p>
            </div>
          </div>
          <div className="topbar-actions">
            <SoundToggle
              muted={ticketAlerts.muted}
              ringing={ticketAlerts.ringing}
              onToggle={ticketAlerts.toggleMuted}
            />
            <LanguageSwitcher />
          </div>
        </header>
        <TicketAlertToast
          toast={ticketAlerts.toast}
          onOpen={ticketAlerts.openToast}
          onDismiss={ticketAlerts.dismissToast}
        />
        <div className="content">
          <div className="content-inner">
            <Outlet />
          </div>
        </div>
      </div>
    </div>
  );
}

function IconHome() {
  return (
    <svg className="nav-ico" viewBox="0 0 24 24" fill="none" aria-hidden>
      <path
        d="M4 10.5 12 4l8 6.5V20a1 1 0 0 1-1 1h-5v-6H10v6H5a1 1 0 0 1-1-1v-9.5Z"
        stroke="currentColor"
        strokeWidth="1.8"
        strokeLinejoin="round"
      />
    </svg>
  );
}

function IconTickets() {
  return (
    <svg className="nav-ico" viewBox="0 0 24 24" fill="none" aria-hidden>
      <path
        d="M5 7.5A1.5 1.5 0 0 1 6.5 6h11A1.5 1.5 0 0 1 19 7.5v3a1.5 1.5 0 0 0 0 3v3A1.5 1.5 0 0 1 17.5 18h-11A1.5 1.5 0 0 1 5 16.5v-3a1.5 1.5 0 0 0 0-3v-3Z"
        stroke="currentColor"
        strokeWidth="1.8"
      />
      <path d="M9 10h.01M9 14h6" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
    </svg>
  );
}

function IconTasks() {
  return (
    <svg className="nav-ico" viewBox="0 0 24 24" fill="none" aria-hidden>
      <path
        d="M8 6h11M8 12h11M8 18h11"
        stroke="currentColor"
        strokeWidth="1.8"
        strokeLinecap="round"
      />
      <path
        d="M4.5 6.2 5.7 7.4 7.8 5"
        stroke="currentColor"
        strokeWidth="1.8"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <path
        d="M4.5 12.2 5.7 13.4 7.8 11"
        stroke="currentColor"
        strokeWidth="1.8"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <rect
        x="3.6"
        y="16.4"
        width="4"
        height="4"
        rx="1"
        stroke="currentColor"
        strokeWidth="1.8"
      />
    </svg>
  );
}

function IconWhatsapp() {
  return (
    <svg className="nav-ico" viewBox="0 0 24 24" fill="none" aria-hidden>
      <path
        d="M7.5 19.5 6 21l.8-3.2A8 8 0 1 1 9.2 19l-1.7.5Z"
        stroke="currentColor"
        strokeWidth="1.8"
        strokeLinejoin="round"
      />
      <path
        d="M9.2 10.8c.3-.4.6-.4.9-.2l1 .7c.2.2.5.1.7-.1l1.8-1.8c.2-.2.5-.2.7 0l1.4 1.1c.3.2.3.6.1.9-.6.8-1.8 2.4-4.2 2.1-2.2-.3-3.6-2.2-3.9-3.2-.1-.4.1-.8.5-1.1Z"
        fill="currentColor"
      />
    </svg>
  );
}

function IconUsers() {
  return (
    <svg className="nav-ico" viewBox="0 0 24 24" fill="none" aria-hidden>
      <circle cx="9" cy="9" r="3" stroke="currentColor" strokeWidth="1.8" />
      <path
        d="M3.5 18.5c.8-2.4 2.8-3.5 5.5-3.5s4.7 1.1 5.5 3.5"
        stroke="currentColor"
        strokeWidth="1.8"
        strokeLinecap="round"
      />
      <circle cx="17" cy="9" r="2.4" stroke="currentColor" strokeWidth="1.8" />
      <path
        d="M16 15c1.8.1 3.2.8 3.9 2.4"
        stroke="currentColor"
        strokeWidth="1.8"
        strokeLinecap="round"
      />
    </svg>
  );
}

function MenuIcon(): ReactNode {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" aria-hidden>
      <path d="M4 7h16M4 12h16M4 17h16" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
    </svg>
  );
}
