export type TicketLocation =
  | 'AS'
  | 'CR'
  | 'KONFERANS'
  | 'LAB'
  | 'CATALKOY'
  | 'SERINLI'
  | 'LIMAN'
  | 'SUNRAYS'
  | 'ALTINKAYA'
  | 'DIS_HEKIMLIGI'
  | 'OGRENCI_ISLERI'
  | 'GENEL_MUHASEBE'
  | 'OGRENCI_MUHASEBESI'
  | 'INTERNATIONAL_OFFICE'
  | 'DANISMA'
  | 'GENEL_SEKRETERLIK'
  | 'REKTORLUK'
  | 'DIGER';

export interface LocationInfo {
  location: TicketLocation;
  detail: string | null;
}

export interface CampusDef {
  id: TicketLocation;
  labelTr: string;
  labelEn: string;
  /** Metin eşleme anahtarları (normalize edilmiş) */
  aliases: string[];
}

/** Yerleşke / yurt / fakülte listesi */
export const CAMPUS_DEFS: CampusDef[] = [
  {
    id: 'CATALKOY',
    labelTr: 'Çatalköy Yerleşkesi',
    labelEn: 'Catalkoy Campus',
    aliases: ['CATALKOY', 'CATALKOYYERLESKESI', 'CATALKOY YURT', 'CATALKOYYURT'],
  },
  {
    id: 'SERINLI',
    labelTr: 'Serinli Yerleşkesi',
    labelEn: 'Serinli Campus',
    aliases: ['SERINLI', 'SERINLIYERLESKESI', 'SERINLIYURT'],
  },
  {
    id: 'LIMAN',
    labelTr: 'Liman Yerleşkesi',
    labelEn: 'Liman Campus',
    aliases: ['LIMAN', 'LIMANYERLESKESI', 'LIMANYURT'],
  },
  {
    id: 'SUNRAYS',
    labelTr: 'Sunrays Yerleşkesi',
    labelEn: 'Sunrays Campus',
    aliases: ['SUNRAYS', 'SUNRAYSYERLESKESI', 'SUNRAYSYURT', 'SUNRAY'],
  },
  {
    id: 'ALTINKAYA',
    labelTr: 'Altınkaya Yerleşkesi',
    labelEn: 'Altinkaya Campus',
    aliases: ['ALTINKAYA', 'ALTINKAYAYERLESKESI', 'ALTINKAYAYURT'],
  },
  {
    id: 'DIS_HEKIMLIGI',
    labelTr: 'Diş Hekimliği Fakültesi',
    labelEn: 'Faculty of Dentistry',
    aliases: [
      'DISHEKIMLIGI',
      'DISHEKIMLIGIFAKULTESI',
      'DISFAKULTESI',
      'DENTISTRY',
      'FACULTYOFDENTISTRY',
    ],
  },
];

/** İdari ofis / birim listesi */
export const OFFICE_DEFS: CampusDef[] = [
  {
    id: 'OGRENCI_ISLERI',
    labelTr: 'Öğrenci İşleri',
    labelEn: 'Student Affairs',
    aliases: [
      'OGRENCIISLERI',
      'OGRENCI ISLERI',
      'STUDENTAFFAIRS',
      'STUDENT AFFAIRS',
    ],
  },
  {
    id: 'GENEL_MUHASEBE',
    labelTr: 'Genel Muhasebe',
    labelEn: 'General Accounting',
    aliases: [
      'GENELMUHASEBE',
      'GENEL MUHASEBE',
      'GENERALACCOUNTING',
      'GENERAL ACCOUNTING',
    ],
  },
  {
    id: 'OGRENCI_MUHASEBESI',
    labelTr: 'Öğrenci Muhasebesi',
    labelEn: 'Student Accounting',
    aliases: [
      'OGRENCIMUHASEBESI',
      'OGRENCI MUHASEBESI',
      'STUDENTACCOUNTING',
      'STUDENT ACCOUNTING',
    ],
  },
  {
    id: 'INTERNATIONAL_OFFICE',
    labelTr: 'Uluslararası Ofis',
    labelEn: 'International Office',
    aliases: [
      'INTERNATIONALOFFICE',
      'INTERNATIONAL OFFICE',
      'ULUSLARARASIOFIS',
      'ULUSLARARASI OFIS',
      'INTOOFFICE',
      'INTLOFFICE',
    ],
  },
  {
    id: 'DANISMA',
    labelTr: 'Danışma',
    labelEn: 'Information Desk',
    aliases: [
      'DANISMA',
      'INFORMATIONDESK',
      'INFORMATION DESK',
      'RECEPTION',
      'INFO DESK',
      'INFODESK',
    ],
  },
  {
    id: 'GENEL_SEKRETERLIK',
    labelTr: 'Genel Sekreterlik',
    labelEn: 'General Secretariat',
    aliases: [
      'GENELSEKRETERLIK',
      'GENEL SEKRETERLIK',
      'GENERALSECRETARIAT',
      'GENERAL SECRETARIAT',
    ],
  },
  {
    id: 'REKTORLUK',
    labelTr: 'Rektörlük',
    labelEn: 'Rectorate',
    aliases: [
      'REKTORLUK',
      'RECTORATE',
      'RECTORS OFFICE',
      'RECTORSOFFICE',
      'OFFICEOFTHERECTOR',
    ],
  },
];

export const CAMPUS_IDS = CAMPUS_DEFS.map((c) => c.id);
export const OFFICE_IDS = OFFICE_DEFS.map((c) => c.id);
/** Yerleşke + ofis (oda numarası opsiyonel birimler) */
export const UNIT_DEFS = [...CAMPUS_DEFS, ...OFFICE_DEFS];
export const UNIT_IDS = UNIT_DEFS.map((c) => c.id);

/** Görseldeki oda numarası aralıkları (AS / CR ortak). */
const ROOM_NUMBERS = [
  101, 102, 103, 104, 105, 106, 107, 108,
  112, 113, 114, 115, 116, 117, 118, 119, 120, 121, 122,
  201, 202, 203, 204, 205, 206, 207, 208,
  212, 213, 214, 215, 216, 217, 218, 219, 220, 221, 222,
];

function roomsFor(prefix: 'AS' | 'CR'): string[] {
  return ROOM_NUMBERS.map((n) => `${prefix} ${n}`);
}

/** Panel önerisi ve otomatik eşleme için kanonik lokasyonlar. */
export const KNOWN_LOCATION_LABELS: string[] = [
  ...roomsFor('AS'),
  ...roomsFor('CR'),
  'Konferans',
  'Konferans Salonu',
  'Lab',
  'LAB 1',
  'LAB 2',
  'LAB 3',
  'LAB 4',
  ...CAMPUS_DEFS.map((c) => c.labelTr),
  ...OFFICE_DEFS.map((c) => c.labelTr),
];

interface KnownLocationEntry {
  key: string;
  location: TicketLocation;
  detail: string;
}

export function normalizeLocationKey(text: string): string {
  return text
    .toLocaleUpperCase('tr-TR')
    .replace(/İ/g, 'I')
    .replace(/[^A-Z0-9]/g, '');
}

function campusShortName(id: TicketLocation): string {
  const def = UNIT_DEFS.find((c) => c.id === id);
  if (!def) return id;
  return def.labelTr
    .replace(/ Yerleşkesi$/i, '')
    .replace(/ Fakültesi$/i, '');
}

/** Normalize edilmiş anahtar → kanonik kayıt */
export const KNOWN_LOCATION_INDEX: Map<string, KnownLocationEntry> = (() => {
  const map = new Map<string, KnownLocationEntry>();

  for (const prefix of ['AS', 'CR'] as const) {
    for (const n of ROOM_NUMBERS) {
      const detail = `${prefix} ${n}`;
      const key = `${prefix}${n}`;
      map.set(key, { key, location: prefix, detail });
    }
  }

  const konferans: KnownLocationEntry = {
    key: 'KONFERANS',
    location: 'KONFERANS',
    detail: 'Konferans',
  };
  map.set('KONFERANS', konferans);
  map.set('KONFERANSSALONU', konferans);
  map.set('KONF', konferans);

  map.set('LAB', { key: 'LAB', location: 'LAB', detail: 'Lab' });
  map.set('LABORATUVAR', { key: 'LABORATUVAR', location: 'LAB', detail: 'Lab' });
  for (const n of [1, 2, 3, 4]) {
    const key = `LAB${n}`;
    map.set(key, { key, location: 'LAB', detail: `LAB ${n}` });
  }

  for (const unit of UNIT_DEFS) {
    const entry: KnownLocationEntry = {
      key: unit.id,
      location: unit.id,
      detail: unit.labelTr,
    };
    map.set(normalizeLocationKey(unit.labelTr), entry);
    map.set(normalizeLocationKey(unit.labelEn), entry);
    map.set(unit.id.replace(/_/g, ''), entry);
    for (const alias of unit.aliases) {
      map.set(normalizeLocationKey(alias), entry);
    }
  }

  return map;
})();

/**
 * Metindeki bilinen / yakın lokasyon kodunu bulur.
 * as120, AS-120, çatalköy, sunrays vb.
 */
export function matchKnownLocationInText(text: string): LocationInfo | null {
  if (!text) return null;
  const upper = text.toLocaleUpperCase('tr-TR').replace(/İ/g, 'I');
  const compact = normalizeLocationKey(text);

  // Yerleşke / ofis + opsiyonel oda (ör. çatalköy 120, öğrenci işleri)
  for (const unit of UNIT_DEFS) {
    const aliasKeys = [
      normalizeLocationKey(unit.labelTr),
      normalizeLocationKey(unit.labelEn),
      ...unit.aliases.map((a) => normalizeLocationKey(a)),
    ];
    for (const alias of aliasKeys) {
      if (!alias || alias.length < 4) continue;
      const idx = compact.indexOf(alias);
      if (idx < 0) continue;
      const after = compact.slice(idx + alias.length);
      const roomMatch = after.match(/^(\d{1,4}|ODA\d{1,4}|BLOK[A-Z]?\d{0,4})/);
      const short = campusShortName(unit.id);
      if (roomMatch) {
        const room = roomMatch[1].replace(/^ODA/, 'Oda ');
        return {
          location: unit.id,
          detail: `${short} · ${room}`,
        };
      }
      return { location: unit.id, detail: unit.labelTr };
    }

    // Yerleşkelerde kısa ad + opsiyonel oda (çatalköy 120).
    // Ofislerde "genel" gibi tek kelime yanlış eşleşmesin diye sadece tam etiket/alias kullanılır.
    if (!CAMPUS_IDS.includes(unit.id)) continue;
    const name = unit.labelTr.split(' ')[0];
    const re = new RegExp(
      `(?<![\\p{L}\\p{N}_])${name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?:\\s+YERLE[SŞ]KES[Iİ])?(?:\\s+(?:ODA\\s*)?(\\d{1,4}))?(?![\\p{L}\\p{N}_])`,
      'iu',
    );
    const m = upper.match(re);
    if (m) {
      if (m[1]) {
        return {
          location: unit.id,
          detail: `${campusShortName(unit.id)} · ${m[1]}`,
        };
      }
      return { location: unit.id, detail: unit.labelTr };
    }
  }

  const keys = [...KNOWN_LOCATION_INDEX.keys()].sort((a, b) => b.length - a.length);

  for (const key of keys) {
    if (key.length < 3) continue;
    const spaced = key.replace(/^([A-Z]+)(\d+)$/, '$1\\s*-?\\.?\\s*$2');
    const re = new RegExp(`(?<![\\p{L}\\p{N}_])${spaced}(?![\\p{L}\\p{N}_])`, 'iu');
    if (re.test(upper)) {
      const entry = KNOWN_LOCATION_INDEX.get(key)!;
      return { location: entry.location, detail: entry.detail };
    }
  }

  for (const key of keys) {
    if (key.length < 4) continue;
    const idx = compact.indexOf(key);
    if (idx < 0) continue;
    const before = compact[idx - 1];
    const after = compact[idx + key.length];
    if (before && /[A-Z0-9]/.test(before)) continue;
    if (after && /[0-9]/.test(after)) continue;
    const entry = KNOWN_LOCATION_INDEX.get(key)!;
    return { location: entry.location, detail: entry.detail };
  }

  return null;
}

export function resolveKnownLabel(raw: string): LocationInfo | null {
  const key = normalizeLocationKey(raw);
  const entry = KNOWN_LOCATION_INDEX.get(key);
  if (entry) return { location: entry.location, detail: entry.detail };

  // "Çatalköy 120" / "CATALKOY · 205"
  const campusHit = matchKnownLocationInText(raw);
  if (campusHit && campusHit.location !== 'DIGER') return campusHit;

  return null;
}

export function isCampusLocation(loc: string): boolean {
  return CAMPUS_IDS.includes(loc as TicketLocation);
}

export function isOfficeLocation(loc: string): boolean {
  return OFFICE_IDS.includes(loc as TicketLocation);
}

export function isUnitLocation(loc: string): boolean {
  return UNIT_IDS.includes(loc as TicketLocation);
}

export function buildCampusLocationText(
  campusId: TicketLocation,
  roomText: string,
  lang: 'tr' | 'en' = 'tr',
): string {
  const def = UNIT_DEFS.find((c) => c.id === campusId);
  const label = def ? (lang === 'en' ? def.labelEn : def.labelTr) : campusId;
  const room = roomText.trim();
  if (!room) return label;
  const short = lang === 'en'
    ? (def?.labelEn
        .replace(/ Campus$/i, '')
        .replace(/^Faculty of /i, '')
        .replace(/ Office$/i, '')
        .replace(/ Desk$/i, '') || label)
    : campusShortName(campusId);
  return `${short} · ${room}`;
}
