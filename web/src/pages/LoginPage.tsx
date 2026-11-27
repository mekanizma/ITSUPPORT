import { useState, type FormEvent } from 'react';
import { Navigate } from 'react-router-dom';
import { useAuth } from '../auth';
import { BrandLogo } from '../components/BrandLogo';
import { LanguageSwitcher } from '../components/LanguageSwitcher';
import { useI18n } from '../i18n/I18nContext';

export function LoginPage() {
  const { user, login } = useAuth();
  const { t } = useI18n();
  const [email, setEmail] = useState('admin@universite.edu.tr');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  if (user) return <Navigate to="/" replace />;

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError('');
    try {
      await login(email, password);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="login-page">
      <section className="login-hero">
        <div className="login-hero-brand">
          <BrandLogo variant="login" />
        </div>
        <div>
          <h2>{t('loginHeroTitle')}</h2>
          <p>{t('loginHeroText')}</p>
        </div>
        <div className="login-hero-meta">
          <span className="login-hero-chip">{t('loginChip1')}</span>
          <span className="login-hero-chip">{t('loginChip2')}</span>
          <span className="login-hero-chip">{t('loginChip3')}</span>
        </div>
      </section>

      <section className="login-side">
        <form className="login-card" onSubmit={onSubmit}>
          <div style={{ display: 'flex', justifyContent: 'flex-end', marginBottom: 12 }}>
            <LanguageSwitcher />
          </div>
          <div className="eyebrow">{t('loginEyebrow')}</div>
          <h1>{t('loginTitle')}</h1>
          <p>{t('loginSubtitle')}</p>
          {error && <div className="alert danger">{error}</div>}
          <div className="form-stack">
            <label>
              {t('email')}
              <input
                className="input"
                type="email"
                autoComplete="username"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                required
              />
            </label>
            <label>
              {t('password')}
              <input
                className="input"
                type="password"
                autoComplete="current-password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                required
              />
            </label>
            <button className="btn btn-primary" type="submit" disabled={busy}>
              {busy ? t('signingIn') : t('signIn')}
            </button>
          </div>
        </form>
      </section>
    </div>
  );
}
