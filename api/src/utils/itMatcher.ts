import {
  CAMPUS_DEFS,
  CAMPUS_IDS,
  KNOWN_LOCATION_LABELS,
  OFFICE_DEFS,
  OFFICE_IDS,
  UNIT_DEFS,
  UNIT_IDS,
  buildCampusLocationText,
  isCampusLocation,
  isOfficeLocation,
  isUnitLocation,
  matchKnownLocationInText,
  resolveKnownLabel,
  type LocationInfo,
  type TicketLocation,
} from './knownLocations.js';

export type { LocationInfo, TicketLocation };
export {
  CAMPUS_DEFS,
  CAMPUS_IDS,
  KNOWN_LOCATION_LABELS,
  OFFICE_DEFS,
  OFFICE_IDS,
  UNIT_DEFS,
  UNIT_IDS,
  buildCampusLocationText,
  isCampusLocation,
  isOfficeLocation,
  isUnitLocation,
};

const WORD = String.raw`(?<![\p{L}\p{N}_])`;
const WORD_END = String.raw`(?![\p{L}\p{N}_])`;

const ALL_LOCATION_IDS: TicketLocation[] = [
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
];

/**
 * Türkçe ı/İ/i/I ve aksanlı harfleri ASCII'ye indirger (eşleşme için).
 * "ıt", "İT", "bilgı ıslem", "BİLGİ İŞLEM" aynı kalıba düşer.
 */
export function normalizeForMatch(text: string): string {
  return text
    .normalize('NFC')
    .toLocaleLowerCase('tr-TR')
    .replace(/ı/g, 'i')
    .replace(/ş/g, 's')
    .replace(/ğ/g, 'g')
    .replace(/ü/g, 'u')
    .replace(/ö/g, 'o')
    .replace(/ç/g, 'c');
}

/**
 * IT / BT / IT destek / BT destek / IT support / bilgi işlem vb. yakalar.
 * Türkçe ı/İ varyasyonları dahil. git / bit / kritik tek başına eşleşmez.
 */
export function matchesITTag(text: string): boolean {
  if (!text) return false;

  const t = normalizeForMatch(text);
  const patterns = [
    new RegExp(`${WORD}it\\s+destek${WORD_END}`, 'u'),
    new RegExp(`${WORD}bt\\s+destek${WORD_END}`, 'u'),
    new RegExp(`${WORD}it\\s+support${WORD_END}`, 'u'),
    new RegExp(`${WORD}bt\\s+support${WORD_END}`, 'u'),
    new RegExp(`${WORD}it\\s+ekibi${WORD_END}`, 'u'),
    new RegExp(`${WORD}bt\\s+ekibi${WORD_END}`, 'u'),
    new RegExp(`${WORD}bilgi\\s*[-]?\\s*islem(?:leri)?${WORD_END}`, 'u'),
    new RegExp(`${WORD}bilgiislem(?:leri)?${WORD_END}`, 'u'),
    new RegExp(`${WORD}it${WORD_END}`, 'u'),
    new RegExp(`${WORD}bt${WORD_END}`, 'u'),
  ];

  return patterns.some((re) => re.test(t));
}

/**
 * Bilinen oda / yerleşke yazımlarını yakalar.
 */
export function detectLocationInfo(text: string): LocationInfo {
  if (!text) return { location: 'DIGER', detail: null };

  const known = matchKnownLocationInText(text);
  if (known) return known;

  const t = text.normalize('NFC');

  const numbered = [
    { key: 'AS' as const, re: new RegExp(`${WORD}AS\\s*-?\\.?\\s*(\\d{1,4})${WORD_END}`, 'iu') },
    { key: 'CR' as const, re: new RegExp(`${WORD}CR\\s*-?\\.?\\s*(\\d{1,4})${WORD_END}`, 'iu') },
    { key: 'LAB' as const, re: new RegExp(`${WORD}LAB\\s*-?\\.?\\s*(\\d{1,4})${WORD_END}`, 'iu') },
  ];

  for (const item of numbered) {
    const m = t.match(item.re);
    if (m) {
      return { location: item.key, detail: `${item.key} ${m[1]}` };
    }
  }

  if (
    new RegExp(`${WORD}KONFERANS(?:\\s+SALONU)?${WORD_END}`, 'iu').test(t) ||
    new RegExp(`${WORD}KONF${WORD_END}`, 'iu').test(t)
  ) {
    return { location: 'KONFERANS', detail: 'Konferans' };
  }
  if (
    new RegExp(`${WORD}LABORATUVAR${WORD_END}`, 'iu').test(t) ||
    new RegExp(`${WORD}LAB${WORD_END}`, 'iu').test(t)
  ) {
    return { location: 'LAB', detail: 'Lab' };
  }
  if (new RegExp(`${WORD}AS${WORD_END}`, 'iu').test(t)) {
    return { location: 'AS', detail: 'AS' };
  }
  if (new RegExp(`${WORD}CR${WORD_END}`, 'iu').test(t)) {
    return { location: 'CR', detail: 'CR' };
  }
  return { location: 'DIGER', detail: null };
}

export function detectLocation(text: string): TicketLocation {
  return detectLocationInfo(text).location;
}

/** Kullanıcının yazdığı lokasyon metnini çevirir. */
export function parseLocationInput(raw: string): LocationInfo {
  const text = raw.trim();
  if (!text) return { location: 'DIGER', detail: null };

  const known = resolveKnownLabel(text);
  if (known) return known;

  const upper = text.toLocaleUpperCase('tr-TR').replace(/İ/g, 'I');
  const normalizedId = upper.replace(/\s+/g, '_');
  if (ALL_LOCATION_IDS.includes(normalizedId as TicketLocation)) {
    const loc = normalizedId as TicketLocation;
    if (loc === 'DIGER') return { location: 'DIGER', detail: null };
    if (loc === 'KONFERANS') return { location: 'KONFERANS', detail: 'Konferans' };
    if (loc === 'LAB') return { location: 'LAB', detail: 'Lab' };
    if (isUnitLocation(loc)) {
      const def = UNIT_DEFS.find((c) => c.id === loc)!;
      return { location: loc, detail: def.labelTr };
    }
    return { location: loc, detail: loc };
  }
  if (upper === 'DIĞER' || upper === 'DIGER') {
    return { location: 'DIGER', detail: null };
  }

  const detected = detectLocationInfo(text);
  if (detected.location !== 'DIGER') return detected;

  return { location: 'DIGER', detail: text };
}

export function buildTicketSummary(text: string, maxLen = 120): string {
  const cleaned = text.replace(/\s+/g, ' ').trim();
  if (cleaned.length <= maxLen) return cleaned;
  return `${cleaned.slice(0, maxLen - 1)}…`;
}

export const LOCATION_LABELS: Record<TicketLocation, string> = {
  AS: 'AS Blok',
  CR: 'CR Blok',
  KONFERANS: 'Konferans',
  LAB: 'Lab',
  CATALKOY: 'Çatalköy Yerleşkesi',
  SERINLI: 'Serinli Yerleşkesi',
  LIMAN: 'Liman Yerleşkesi',
  SUNRAYS: 'Sunrays Yerleşkesi',
  ALTINKAYA: 'Altınkaya Yerleşkesi',
  DIS_HEKIMLIGI: 'Diş Hekimliği Fakültesi',
  OGRENCI_ISLERI: 'Öğrenci İşleri',
  GENEL_MUHASEBE: 'Genel Muhasebe',
  OGRENCI_MUHASEBESI: 'Öğrenci Muhasebesi',
  INTERNATIONAL_OFFICE: 'Uluslararası Ofis',
  DANISMA: 'Danışma',
  GENEL_SEKRETERLIK: 'Genel Sekreterlik',
  REKTORLUK: 'Rektörlük',
  DIGER: 'Diğer',
};

export const ALL_TICKET_LOCATIONS = ALL_LOCATION_IDS;
