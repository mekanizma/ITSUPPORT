import type { TicketLocation } from './types';
import { LOCATION_LABELS } from './types';
import type { Lang } from './i18n/translations';

export function formatDateTime(iso: string, locale = 'tr-TR') {
  return new Date(iso).toLocaleString(locale, {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

/** Yerleşke / ofis birimleri — diline göre etiketlenir. */
const LOCALIZABLE_UNITS = new Set<TicketLocation>([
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
]);

/** Listede / detayda gösterilecek tam lokasyon (AS 120, CR120 vb.). */
export function formatTicketLocation(
  ticket: {
    location?: TicketLocation | string | null;
    location_detail?: string | null;
    summary?: string | null;
    original_text?: string | null;
  },
  labels?: Partial<Record<TicketLocation, string>>,
): string {
  const loc = (ticket.location || 'DIGER') as TicketLocation;
  const i18nLabel = labels?.[loc] || LOCATION_LABELS[loc];
  const detail = ticket.location_detail?.trim();

  if (detail) {
    if (/^konferans/i.test(detail)) return labels?.KONFERANS || detail;
    if (/^lab$/i.test(detail)) return labels?.LAB || detail;

    // Yerleşke / ofis: saklanan TR/EN detay yerine aktif dil etiketi
    if (LOCALIZABLE_UNITS.has(loc) && i18nLabel) {
      const parts = detail.split(/\s*[·•]\s*/).map((p) => p.trim()).filter(Boolean);
      const rest = parts.length > 1 ? parts.slice(1).join(' · ') : '';
      // "AS 120" benzeri oda kodu değilse birim adını yerelleştir
      if (!/^(AS|CR)\s*\d/i.test(detail)) {
        return rest ? `${i18nLabel} · ${rest}` : i18nLabel;
      }
    }

    return detail;
  }

  const text = `${ticket.summary || ''} ${ticket.original_text || ''}`;
  const numbered = text.match(/\b(AS|CR|LAB)\s*-?\s*(\d{1,4})\b/i);
  if (numbered) {
    return `${numbered[1].toUpperCase()} ${numbered[2]}`;
  }
  if (/\bKONFERANS\b/i.test(text) || /\bKONF\b/i.test(text)) {
    return labels?.KONFERANS || 'Konferans';
  }
  if (/\bLABORATUVAR\b/i.test(text) || /\bLAB\b/i.test(text)) {
    return labels?.LAB || 'Lab';
  }

  return i18nLabel || String(ticket.location || 'Diğer');
}

export function formatWait(seconds: number, lang: Lang = 'tr') {
  if (lang === 'en') {
    if (seconds < 60) return `${seconds}s`;
    const m = Math.floor(seconds / 60);
    if (m < 60) return `${m}m`;
    const h = Math.floor(m / 60);
    const rem = m % 60;
    if (h < 24) return rem ? `${h}h ${rem}m` : `${h}h`;
    const d = Math.floor(h / 24);
    return `${d}d ${h % 24}h`;
  }
  if (seconds < 60) return `${seconds} sn`;
  const m = Math.floor(seconds / 60);
  if (m < 60) return `${m} dk`;
  const h = Math.floor(m / 60);
  const rem = m % 60;
  if (h < 24) return rem ? `${h} sa ${rem} dk` : `${h} sa`;
  const d = Math.floor(h / 24);
  return `${d} g ${h % 24} sa`;
}
