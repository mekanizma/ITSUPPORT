/** WhatsApp kimliği / telefonu rakamlara indirger (ülke kodu dahil). */
export function normalizeWaPhone(raw: string | null | undefined): string | null {
  if (!raw) return null;
  const digits = String(raw)
    .replace(/@.+$/, '')
    .replace(/\D+/g, '');
  // LID / dahili WA id'leri çok uzun olabilir; gerçek telefon genelde 7–15 hane
  if (digits.length < 7 || digits.length > 15) return null;
  return digits;
}

/**
 * Uluslararası numaraları da yakalar.
 * Ülke kodu farkı (905xx vs 5xx, 961x vs x) için biri diğerinin son eki olabilir.
 */
export function phonesMatch(
  a: string | null | undefined,
  b: string | null | undefined,
): boolean {
  const left = normalizeWaPhone(a);
  const right = normalizeWaPhone(b);
  if (!left || !right) return false;
  if (left === right) return true;

  const shorter = left.length <= right.length ? left : right;
  const longer = left.length > right.length ? left : right;
  // Ülke kodu eklenmiş / çıkarılmış aynı hat (min 8 hane)
  if (shorter.length >= 8 && longer.endsWith(shorter)) return true;

  for (const n of [10, 9, 8] as const) {
    if (left.length >= n && right.length >= n && left.slice(-n) === right.slice(-n)) {
      return true;
    }
  }
  return false;
}
