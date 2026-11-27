import { config } from './config.js';

async function call(path: string, init?: RequestInit) {
  const res = await fetch(`${config.API_INTERNAL_URL}/api/internal${path}`, {
    ...init,
    headers: {
      'Content-Type': 'application/json',
      'x-internal-secret': config.INTERNAL_SECRET,
      ...(init?.headers ?? {}),
    },
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error((data as { error?: string }).error || `API ${res.status}`);
  }
  return data;
}

export const apiClient = {
  getSettings: () => call('/settings'),
  setConnectionStatus: (body: {
    status: string;
    connectedPhone?: string | null;
    catchupUnverified?: boolean;
    reason?: string | null;
  }) => call('/connection-status', { method: 'POST', body: JSON.stringify(body) }),
  postMessage: (body: unknown) =>
    call('/messages', { method: 'POST', body: JSON.stringify(body) }),
  setNotificationError: (error: string | null) =>
    call('/notification-error', { method: 'POST', body: JSON.stringify({ error }) }),
  markTeamNotifySent: (body: { ticketId: string; waMessageId: string }) =>
    call('/team-notify-sent', { method: 'POST', body: JSON.stringify(body) }),
  reactionClaim: (body: {
    waMessageId: string;
    reactorWaId: string;
    reactorName?: string | null;
    reactorUsername?: string | null;
    reactorPhone?: string | null;
    reaction: string;
  }) => call('/reaction-claim', { method: 'POST', body: JSON.stringify(body) }),
};
