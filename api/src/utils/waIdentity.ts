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

  const parts = serialized.split('_');
  const bare = parts[parts.length - 1];
  if (bare && bare.length >= 6) out.add(bare);

  return [...out];
}

export function resolveReactorPhone(
  reactorWaId: string | null | undefined,
  contactNumber?: string | null,
): string | null {
  return normalizeWaPhone(contactNumber) || normalizeWaPhone(reactorWaId);
}
