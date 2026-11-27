/** WhatsApp kimliği / telefonu rakamlara indirger (ülke kodu dahil). */
export function normalizeWaPhone(raw: string | null | undefined): string | null {
  if (!raw) return null;
  const digits = String(raw)
    .replace(/@.+$/, '')
    .replace(/\D+/g, '');
  if (digits.length < 7) return null;
  return digits;
}

export function phonesMatch(a: string | null | undefined, b: string | null | undefined): boolean {
  const left = normalizeWaPhone(a);
  const right = normalizeWaPhone(b);
  if (!left || !right) return false;
  if (left === right) return true;
  // Son 10 hane (TR yerel / uluslararası farkı)
  const leftTail = left.slice(-10);
  const rightTail = right.slice(-10);
  return leftTail.length >= 10 && leftTail === rightTail;
}
