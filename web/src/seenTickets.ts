const SEEN_KEY = 'itdestek_seen_tickets';
const SEEDED_KEY = 'itdestek_seen_seeded';

function readSeen(): Set<string> {
  try {
    const raw = localStorage.getItem(SEEN_KEY);
    if (!raw) return new Set();
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? new Set(parsed.map(String)) : new Set();
  } catch {
    return new Set();
  }
}

function writeSeen(ids: Set<string>) {
  localStorage.setItem(SEEN_KEY, JSON.stringify([...ids]));
}

/** İlk yüklemede mevcut kayıtları "görüldü" say; sonraki yeniler neon yanar. */
export function syncNewTicketIds(ticketIds: string[]): string[] {
  const seen = readSeen();
  const seeded = localStorage.getItem(SEEDED_KEY) === '1';

  if (!seeded) {
    for (const id of ticketIds) seen.add(id);
    writeSeen(seen);
    localStorage.setItem(SEEDED_KEY, '1');
    return [];
  }

  return ticketIds.filter((id) => !seen.has(id));
}

export function markTicketSeen(ticketId: string) {
  if (!ticketId) return;
  const seen = readSeen();
  if (seen.has(ticketId)) return;
  seen.add(ticketId);
  writeSeen(seen);
}

export function isTicketUnseen(ticketId: string) {
  if (localStorage.getItem(SEEDED_KEY) !== '1') return false;
  return !readSeen().has(ticketId);
}
