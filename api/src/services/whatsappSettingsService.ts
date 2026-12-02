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

  const reasonText = String(params.reason || '').trim() || null;
  const { rows } = await query(
    `UPDATE whatsapp_settings SET
       connection_status = $1,
       connected_phone = COALESCE($2, connected_phone),
       last_disconnect_at = CASE WHEN $3 THEN $5 ELSE last_disconnect_at END,
       last_connected_at = CASE WHEN $4 THEN $5 ELSE last_connected_at END,
       catchup_unverified = COALESCE($6, catchup_unverified),
       last_status_reason = COALESCE($7, last_status_reason),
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
      reasonText,
    ],
  );

  // Kopma maili yalnızca gerçek düşüşlerde:
  // reconnect / keepalive / watchdog / auth_failure / boot_error
  // boot:session_resume / loading / authenticated → mail YOK (yanlış alarmdı).
  const prev = previous?.connection_status;
  const next = params.status;
  const reason = String(params.reason || '').trim();
  const isRealDropReason =
    /^(reconnect:|keepalive|watchdog:|auth_failure|boot_error:|reconnect_background:|change_state:)/i.test(
      reason,
    );
  const shouldEmail =
    (prev === 'baglandi' && next === 'baglanti_koptu') ||
    (prev === 'baglaniyor' && next === 'baglanti_koptu') ||
    (prev === 'baglandi' && next === 'baglaniyor' && isRealDropReason);
  if (shouldEmail) {
    void notifyWhatsappDisconnected({
      reason: reason || 'bilinmiyor / unknown',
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
