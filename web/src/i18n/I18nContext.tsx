import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react';
import {
  translations,
  type Lang,
  type TranslationKey,
} from './translations';
import type { TicketLocation, TicketStatus, UserRole } from '../types';

const STORAGE_KEY = 'itdestek_lang';

type Vars = Record<string, string | number>;

interface I18nValue {
  lang: Lang;
  setLang: (lang: Lang) => void;
  t: (key: TranslationKey, vars?: Vars) => string;
  statusLabel: (status: TicketStatus | string) => string;
  locationLabel: (location: TicketLocation | string) => string;
  roleLabel: (role: UserRole) => string;
  locale: string;
}

const I18nContext = createContext<I18nValue | null>(null);

function detectInitialLang(): Lang {
  const saved = localStorage.getItem(STORAGE_KEY);
  if (saved === 'tr' || saved === 'en') return saved;
  const nav = navigator.language?.toLowerCase() || '';
  return nav.startsWith('tr') ? 'tr' : 'en';
}

function interpolate(template: string, vars?: Vars) {
  if (!vars) return template;
  return template.replace(/\{\{(\w+)\}\}/g, (_, key: string) =>
    vars[key] !== undefined ? String(vars[key]) : '',
  );
}

export function I18nProvider({ children }: { children: ReactNode }) {
  const [lang, setLangState] = useState<Lang>(() => detectInitialLang());

  const setLang = useCallback((next: Lang) => {
    setLangState(next);
    localStorage.setItem(STORAGE_KEY, next);
  }, []);

  useEffect(() => {
    document.documentElement.lang = lang;
    document.title = lang === 'en' ? 'IT Support Panel' : 'IT Destek Paneli';
  }, [lang]);

  const value = useMemo<I18nValue>(() => {
    const dict = translations[lang];
    const t = (key: TranslationKey, vars?: Vars) =>
      interpolate(dict[key] ?? translations.tr[key] ?? key, vars);

    return {
      lang,
      setLang,
      t,
      locale: lang === 'tr' ? 'tr-TR' : 'en-GB',
      statusLabel: (status) => {
        const map: Record<string, TranslationKey> = {
          yeni: 'statusYeni',
          islemde: 'statusIslemde',
          beklemede: 'statusBeklemede',
          cozuldu: 'statusCozuldu',
          sorun_devam: 'statusSorunDevam',
        };
        const key = map[status];
        return key ? t(key) : status;
      },
      locationLabel: (location) => {
        const map: Record<string, TranslationKey> = {
          AS: 'locAS',
          CR: 'locCR',
          KONFERANS: 'locKonferans',
          LAB: 'locLab',
          CATALKOY: 'locCatalkoy',
          SERINLI: 'locSerinli',
          LIMAN: 'locLiman',
          SUNRAYS: 'locSunrays',
          ALTINKAYA: 'locAltinkaya',
          DIS_HEKIMLIGI: 'locDisHekimligi',
          OGRENCI_ISLERI: 'locOgrenciIsleri',
          GENEL_MUHASEBE: 'locGenelMuhasebe',
          OGRENCI_MUHASEBESI: 'locOgrenciMuhasebesi',
          INTERNATIONAL_OFFICE: 'locInternationalOffice',
          DANISMA: 'locDanisma',
          GENEL_SEKRETERLIK: 'locGenelSekreterlik',
          REKTORLUK: 'locRektorluk',
          DIGER: 'locDiger',
          '': 'locAll',
        };
        const key = map[location];
        return key ? t(key) : location;
      },
      roleLabel: (role) => t(role === 'admin' ? 'roleAdmin' : 'roleTechnician'),
    };
  }, [lang, setLang]);

  return <I18nContext.Provider value={value}>{children}</I18nContext.Provider>;
}

export function useI18n() {
  const ctx = useContext(I18nContext);
  if (!ctx) throw new Error('useI18n must be used within I18nProvider');
  return ctx;
}
