import { useI18n } from '../i18n/I18nContext';
import type { Lang } from '../i18n/translations';

export function LanguageSwitcher({ variant = 'light' }: { variant?: 'light' | 'dark' }) {
  const { lang, setLang, t } = useI18n();

  return (
    <div
      className={`lang-switch ${variant === 'dark' ? 'lang-switch-dark' : ''}`}
      role="group"
      aria-label={t('language')}
    >
      {([
        ['tr', t('turkish')],
        ['en', t('english')],
      ] as Array<[Lang, string]>).map(([code, label]) => (
        <button
          key={code}
          type="button"
          className={`lang-btn ${lang === code ? 'active' : ''}`}
          onClick={() => setLang(code)}
          aria-pressed={lang === code}
        >
          {label}
        </button>
      ))}
    </div>
  );
}
