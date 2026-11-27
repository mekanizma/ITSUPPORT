import { useI18n } from '../i18n/I18nContext';

interface BrandLogoProps {
  variant?: 'sidebar' | 'login' | 'compact';
}

export function BrandLogo({ variant = 'sidebar' }: BrandLogoProps) {
  const { t } = useI18n();
  // Koyu arka planlarda açık metinli logo; açık zemin için orijinal
  const src = variant === 'compact' ? '/fiun-logo.png' : '/fiun-logo-on-dark.png';

  return (
    <div className={`brand-logo brand-logo-${variant}`}>
      <img
        src={src}
        alt="Final International University / Uluslararası Final Üniversitesi"
        className="brand-logo-img"
      />
      {variant !== 'compact' && (
        <div className="brand-logo-meta">
          <strong>{t('appName')}</strong>
          <span>{t('appTagline')}</span>
        </div>
      )}
    </div>
  );
}
