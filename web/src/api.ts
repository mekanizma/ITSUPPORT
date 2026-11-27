// Coolify / nginx: boş bırakılırsa aynı origin üzerinden /api proxy kullanılır.
const rawApiUrl = import.meta.env.VITE_API_URL;
const API_URL =
  rawApiUrl === undefined || rawApiUrl === null || rawApiUrl === ''
    ? ''
    : String(rawApiUrl).replace(/\/$/, '');

function getToken() {
  return localStorage.getItem('itdestek_token');
}

export async function api<T = unknown>(
  path: string,
  options: RequestInit = {},
): Promise<T> {
  const headers = new Headers(options.headers);
  if (!headers.has('Content-Type') && options.body) {
    headers.set('Content-Type', 'application/json');
  }
  const token = getToken();
  if (token) headers.set('Authorization', `Bearer ${token}`);

  const res = await fetch(`${API_URL}${path}`, { ...options, headers });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error((data as { error?: string }).error || `İstek başarısız (${res.status})`);
  }
  return data as T;
}

export function attachmentUrl(ticketId: string) {
  return `${API_URL}/api/tickets/${ticketId}/attachment?token=${getToken()}`;
}

export { API_URL };
