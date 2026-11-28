const KNOWN_KEY = 'itdestek_alert_known_ids';
const SEEDED_KEY = 'itdestek_alert_seeded';
const MAX_KNOWN = 1000;

function readKnown(): Set<string> {
  try {
    const raw = localStorage.getItem(KNOWN_KEY);
    if (!raw) return new Set();
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? new Set(parsed.map(String)) : new Set();
  } catch {
    return new Set();
  }
}

function writeKnown(ids: Set<string>) {
  localStorage.setItem(KNOWN_KEY, JSON.stringify([...ids]));
}

function trimKnown(ids: Set<string>, current: string[]) {
  if (ids.size <= MAX_KNOWN) return ids;
  const live = new Set(current);
  const older = [...ids].filter((id) => !live.has(id));
  const keepOlder = older.slice(-400);
  return new Set([...keepOlder, ...current]);
}

/**
 * İlk okumada açık kayıtları sessizce tanır.
 * Sonraki yoklamalarda yeni gelen kayıt kimliklerini döner ve bir daha çalmaz.
 */
export function collectArrivedTicketIds(ids: string[]): string[] {
  const known = readKnown();
  const seeded = localStorage.getItem(SEEDED_KEY) === '1';

  if (!seeded) {
    writeKnown(trimKnown(new Set([...known, ...ids]), ids));
    localStorage.setItem(SEEDED_KEY, '1');
    return [];
  }

  const fresh = ids.filter((id) => !known.has(id));
  if (fresh.length) {
    for (const id of fresh) known.add(id);
    writeKnown(trimKnown(known, ids));
  }
  return fresh;
}

/** Panelden elle açılan kayıt için ses çalma. */
export function acknowledgeTicketAlert(id: string) {
  if (!id) return;
  const known = readKnown();
  if (known.has(id)) return;
  known.add(id);
  writeKnown(known);
}
