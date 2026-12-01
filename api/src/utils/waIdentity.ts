import { normalizeWaPhone } from './phone.js';

/** WhatsApp @username — baştaki @ ve büyük/küçük harf farkını yok sayar. */
export function normalizeWaUsername(raw: string | null | undefined): string | null {
  if (!raw) return null;
  const value = String(raw)
    .trim()
    .replace(/^@+/, '')
    .toLocaleLowerCase('en-US');
  if (value.length < 3 || value.length > 30) return null;
  if (!/^[a-z0-9._]+$/.test(value)) return null;
  return value;
}

/**
 * İsim / kullanıcı adı karşılaştırması için sıkıştırılmış anahtar.
 * "Bilal Mahfouth", "bilal.mahfouth", "Bilâl" → bilalmahfouth / bilal
 */
export function compactIdentityKey(raw: string | null | undefined): string | null {
  if (!raw) return null;
  const value = String(raw)
    .normalize('NFC')
    .toLocaleLowerCase('tr-TR')
    .replace(/ı/g, 'i')
    .replace(/İ/g, 'i')
    .replace(/ğ/g, 'g')
    .replace(/ü/g, 'u')
    .replace(/ş/g, 's')
    .replace(/ö/g, 'o')
    .replace(/ç/g, 'c')
    .replace(/â/g, 'a')
    .replace(/ê/g, 'e')
    .replace(/î/g, 'i')
    .replace(/ô/g, 'o')
    .replace(/û/g, 'u')
    .replace(/[^a-z0-9]/g, '');
  return value.length >= 3 ? value : null;
}

/** Görünen ad / kayıtlı ad esnek eşlemesi. */
export function namesMatch(
  a: string | null | undefined,
  b: string | null | undefined,
): boolean {
  if (!a || !b) return false;
  const left = a.trim().toLocaleLowerCase('tr-TR').replace(/\s+/g, ' ');
  const right = b.trim().toLocaleLowerCase('tr-TR').replace(/\s+/g, ' ');
  if (!left || !right) return false;
  if (left === right) return true;

  const ca = compactIdentityKey(left);
  const cb = compactIdentityKey(right);
  if (ca && cb && ca === cb) return true;

  const ta = left.split(' ').filter(Boolean);
  const tb = right.split(' ').filter(Boolean);
  if (ta.length >= 2 && tb.length >= 2) {
    // İlk + son token (Bilal Mahfouth ≈ Bilal A. Mahfouth)
    if (ta[0] === tb[0] && ta[ta.length - 1] === tb[tb.length - 1]) return true;
  }
  return false;
}

/**
 * WA kullanıcı adı ile isim / kayıtlı username eşlemesi.
 * Yabancı numara olmasa da username veya isimle bulunabilsin.
 */
export function usernameMatchesIdentity(
  storedUsername: string | null | undefined,
  candidates: Array<string | null | undefined>,
): boolean {
  const stored = normalizeWaUsername(storedUsername);
  const storedCompact = compactIdentityKey(storedUsername);
  if (!stored && !storedCompact) return false;

  for (const raw of candidates) {
    if (!raw) continue;
    const asUser = normalizeWaUsername(raw);
    if (stored && asUser && stored === asUser) return true;

    const compact = compactIdentityKey(raw);
    if (storedCompact && compact && storedCompact === compact) return true;
    if (stored && compact && stored.replace(/\./g, '') === compact) return true;
  }
  return false;
}

/** 👍 ve ten rengi / VS16 varyantları. */
export function isThumbsUpEmoji(reaction: string | null | undefined): boolean {
  const value = (reaction || '').trim();
  if (!value) return false;
  const normalized = value.replace(/\uFE0F/g, '').replace(/\u200D/g, '').trim();
  if (!normalized) return false;
  if (/^👍[\u{1F3FB}-\u{1F3FF}]?$/u.test(normalized)) return true;
  if (normalized === '+1' || normalized.toLowerCase() === 'thumbsup') return true;
  const points = [...normalized].map((ch) => ch.codePointAt(0) || 0);
  return points.includes(0x1f44d) && points.length <= 2;
}

/** Reaction msgId için olası _serialized / true_|false_ / ham id adayları. */
export function messageIdLookupCandidates(raw: string | null | undefined): string[] {
  if (!raw) return [];
  const serialized = String(raw).trim();
  if (!serialized) return [];

  const out = new Set<string>([serialized]);
  if (serialized.startsWith('true_')) out.add(`false_${serialized.slice(5)}`);
  if (serialized.startsWith('false_')) out.add(`true_${serialized.slice(6)}`);

  // Son segment (mesaj id). Kısa parçalar yanlış eşleşmesin.
  const parts = serialized.split('_');
  const bare = parts[parts.length - 1];
  if (bare && bare.length >= 8) out.add(bare);

  return [...out];
}

/** Kayıtlı team_notify id'si tepki msg id adaylarıyla eşleşir mi? (unit test / debug) */
export function teamNotifyMatchesReaction(
  teamNotifyWaMessageId: string | null | undefined,
  reactionWaMessageId: string | null | undefined,
): boolean {
  if (!teamNotifyWaMessageId || !reactionWaMessageId) return false;
  const candidates = messageIdLookupCandidates(reactionWaMessageId);
  if (candidates.includes(teamNotifyWaMessageId)) return true;
  const bare = teamNotifyWaMessageId.includes('_')
    ? teamNotifyWaMessageId.slice(teamNotifyWaMessageId.lastIndexOf('_') + 1)
    : teamNotifyWaMessageId;
  return bare.length >= 8 && candidates.includes(bare);
}

export function resolveReactorPhone(
  reactorWaId: string | null | undefined,
  contactNumber?: string | null,
): string | null {
  return normalizeWaPhone(contactNumber) || normalizeWaPhone(reactorWaId);
}
