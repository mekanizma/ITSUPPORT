import { env } from '../config/env.js';
import {
  getWhatsappSettings,
  updateConnectionStatus,
} from './whatsappSettingsService.js';

const HEAL_COOLDOWN_MS = Number(process.env.WA_WATCHDOG_HEAL_MS ?? 120_000);
const FETCH_TIMEOUT_MS = Number(process.env.WA_WATCHDOG_TIMEOUT_MS ?? 12_000);
/** Tek seferlik timeout ile yanlış kopma ilan etmemek için. */
const UNREACHABLE_STREAK_BEFORE_MARK = Number(
  process.env.WA_WATCHDOG_UNREACHABLE_STREAK ?? 2,
);

let lastHealAt = 0;
let unreachableStreak = 0;

function whatsappBaseUrl() {
  return (env.WHATSAPP_SERVICE_URL || 'http://127.0.0.1:3002').replace(/\/$/, '');
}

async function waWatchFetch(path: string, init?: RequestInit) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), FETCH_TIMEOUT_MS);
  try {
    const res = await fetch(`${whatsappBaseUrl()}${path}`, {
      ...init,
      signal: controller.signal,
      headers: {
        'Content-Type': 'application/json',
        'x-internal-secret': env.WHATSAPP_INTERNAL_SECRET,
        ...(init?.headers ?? {}),
      },
    });
    const data = (await res.json().catch(() => ({}))) as Record<string, unknown>;
    return { ok: res.ok, status: res.status, data };
  } finally {
    clearTimeout(timer);
  }
}

type LiveState = {
  status?: string;
  connectedPhone?: string | null;
  starting?: boolean;
  backgroundReconnect?: boolean;
  lastError?: string | null;
};

/**
 * Sessiz ölüm / IP failover sonrası toparlanma.
 * Not: WA zaten reconnect ediyorsa force connect ile oturumu öldürmez.
 */
export async function processWhatsappWatchdog() {
  const settings = await getWhatsappSettings();
  const dbStatus = String(settings?.connection_status || 'bagli_degil');

  let live: LiveState | null = null;
  let reachable = false;
  try {
    const result = await waWatchFetch('/status');
    reachable = result.ok;
    live = result.data as LiveState;
  } catch (err) {
    console.warn(
      '[wa-watchdog] servise ulaşılamadı:',
      (err as Error).message || err,
    );
  }

  if (!reachable || !live) {
    unreachableStreak += 1;
    if (
      unreachableStreak >= UNREACHABLE_STREAK_BEFORE_MARK &&
      (dbStatus === 'baglandi' || dbStatus === 'baglaniyor')
    ) {
      await updateConnectionStatus({
        status: 'baglanti_koptu',
        catchupUnverified: true,
        reason: `watchdog:service_unreachable_x${unreachableStreak}`,
      });
    }
    return { ok: false as const, action: 'marked_unreachable' as const };
  }

  unreachableStreak = 0;
  const liveStatus = String(live.status || 'bagli_degil');

  if (liveStatus === 'baglandi') {
    if (dbStatus !== 'baglandi') {
      // reason yok: son kopma nedenini (last_status_reason) ezme
      await updateConnectionStatus({
        status: 'baglandi',
        connectedPhone: live.connectedPhone ?? null,
        catchupUnverified: false,
      });
      return { ok: true as const, action: 'synced_connected' as const };
    }
    return { ok: true as const, action: 'healthy' as const };
  }

  // Zaten bağlanıyor / arka plan retry / QR → dokunma (force connect zarar verir)
  if (
    liveStatus === 'qr_bekleniyor' ||
    liveStatus === 'baglaniyor' ||
    live.starting ||
    live.backgroundReconnect
  ) {
    return { ok: true as const, action: 'in_progress' as const };
  }
  if (liveStatus === 'bagli_degil' && dbStatus === 'bagli_degil') {
    return { ok: true as const, action: 'idle' as const };
  }

  const expectsSession =
    dbStatus === 'baglandi' ||
    dbStatus === 'baglaniyor' ||
    dbStatus === 'baglanti_koptu' ||
    Boolean(settings?.last_connected_at);

  const shouldHeal =
    expectsSession &&
    (liveStatus === 'baglanti_koptu' || liveStatus === 'bagli_degil');

  if (!shouldHeal) {
    return { ok: true as const, action: 'no_heal' as const };
  }

  const now = Date.now();
  if (now - lastHealAt < HEAL_COOLDOWN_MS) {
    return { ok: true as const, action: 'heal_cooldown' as const };
  }
  lastHealAt = now;

  if (dbStatus === 'baglandi') {
    await updateConnectionStatus({
      status: 'baglaniyor',
      catchupUnverified: true,
      reason: `watchdog:heal:${liveStatus}${live.lastError ? `:${live.lastError}` : ''}`.slice(
        0,
        240,
      ),
    });
  }

  try {
    await waWatchFetch('/connect', {
      method: 'POST',
      body: JSON.stringify({ force: true, clearSession: false }),
    });
    console.log(`[wa-watchdog] yeniden bağlanma tetiklendi (live=${liveStatus})`);
    return { ok: true as const, action: 'heal_triggered' as const };
  } catch (err) {
    console.error(
      '[wa-watchdog] connect tetiklenemedi:',
      (err as Error).message || err,
    );
    return { ok: false as const, action: 'heal_failed' as const };
  }
}
