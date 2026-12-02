import { query } from '../db/pool.js';
import type { WaConnectionStatus } from '../types.js';
import { notifyWhatsappDisconnected } from './notificationService.js';

export async function getWhatsappSettings() {
  const { rows } = await query('SELECT * FROM whatsapp_settings WHERE id = 1');
  return rows[0];
}

export async function updateConnectionStatus(params: {
  status: WaConnectionStatus;
  connectedPhone?: string | null;
  catchupUnverified?: boolean;
  reason?: string | null;
}) {
  const previous = await getWhatsappSettings();
  const now = new Date();
  const disconnect =
    params.status === 'baglanti_koptu' || params.status === 'bagli_degil';
  const connected = params.status === 'baglandi';

  const { rows } = await query(
    `UPDATE whatsapp_settings SET
       connection_status = $1,
       connected_phone = COALESCE($2, connected_phone),
       last_disconnect_at = CASE WHEN $3 THEN $5 ELSE last_disconnect_at END,
       last_connected_at = CASE WHEN $4 THEN $5 ELSE last_connected_at END,
       catchup_unverified = COALESCE($6, catchup_unverified),
       updated_at = NOW()
     WHERE id = 1
     RETURNING *`,
    [
      params.status,
      params.connectedPhone ?? null,
      disconnect,
      connected,
      now,
      params.catchupUnverified ?? null,
    ],
  );

  // Kopma maili:
  // - baglandi → baglaniyor / baglanti_koptu (ilk kopma / failover)
  // - baglaniyor → baglanti_koptu (hızlı denemeler bitti, arka plan retry)
  // baglaniyor → baglaniyor için tekrar mail yok.
  const prev = previous?.connection_status;
  const next = params.status;
  const shouldEmail =
    (prev === 'baglandi' &&
      (next === 'baglanti_koptu' || next === 'baglaniyor')) ||
    (prev === 'baglaniyor' && next === 'baglanti_koptu');
  if (shouldEmail) {
    void notifyWhatsappDisconnected({
      reason: params.reason,
      connectedPhone:
        previous?.connected_phone || params.connectedPhone || null,
    }).catch((err) =>
      console.error('[mail] WhatsApp kopma bildirimi:', (err as Error).message),
    );
  }

  return rows[0];
}

export async function setSourceGroup(groupId: string, groupName: string) {
  const { rows } = await query(
    `UPDATE whatsapp_settings SET
       source_group_id = $1,
       source_group_name = $2,
       updated_at = NOW()
     WHERE id = 1
     RETURNING *`,
    [groupId, groupName],
  );
  return rows[0];
}

export async function setTeamGroup(params: {
  enabled: boolean;
  groupId?: string | null;
  groupName?: string | null;
}) {
  const { rows } = await query(
    `UPDATE whatsapp_settings SET
       team_group_enabled = $1,
       team_group_id = CASE WHEN $1 THEN $2 ELSE NULL END,
       team_group_name = CASE WHEN $1 THEN $3 ELSE NULL END,
       updated_at = NOW()
     WHERE id = 1
     RETURNING *`,
    [params.enabled, params.groupId ?? null, params.groupName ?? null],
  );
  return rows[0];
}

export async function setNotificationError(error: string | null) {
  const { rows } = await query(
    `UPDATE whatsapp_settings SET
       last_notification_error = $1,
       updated_at = NOW()
     WHERE id = 1
     RETURNING *`,
    [error],
  );
  return rows[0];
}

export async function clearCatchupWarning() {
  const { rows } = await query(
    `UPDATE whatsapp_settings SET
       catchup_unverified = FALSE,
       updated_at = NOW()
     WHERE id = 1
     RETURNING *`,
    [],
  );
  return rows[0];
}
