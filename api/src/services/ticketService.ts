import type { PoolClient } from 'pg';
import { pool, query } from '../db/pool.js';
import { env } from '../config/env.js';
import {
  ALL_TICKET_LOCATIONS,
  buildTicketSummary,
  detectLocation,
  detectLocationInfo,
  matchesITTag,
  parseLocationInput,
  type TicketLocation,
} from '../utils/itMatcher.js';
import type { IncomingWaMessage, TicketStatus } from '../types.js';
import { phonesMatch } from '../utils/phone.js';
import {
  isThumbsUpEmoji,
  messageIdLookupCandidates,
  namesMatch,
  normalizeWaUsername,
  resolveReactorPhone,
  usernameMatchesIdentity,
} from '../utils/waIdentity.js';
import {
  formatSourceAssignedAckMessage,
  formatTeamNotifyMessage,
} from './messageTemplates.js';
import {
  markStaffAction,
  notifyAssigneeAssigned,
  notifyAssigneesNoteAdded,
  notifyGroupAssigned,
  notifySourceGroupAssigned,
} from './notificationService.js';

export async function getSourceGroupId(): Promise<string | null> {
  const { rows } = await query<{ source_group_id: string | null }>(
    'SELECT source_group_id FROM whatsapp_settings WHERE id = 1',
  );
  return rows[0]?.source_group_id ?? null;
}

/** body + caption aynıysa tek kez tut (WP'de caption çoğu zaman body ile gelir). */
function uniqueMessageText(...parts: Array<string | undefined | null>) {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const part of parts) {
    const text = (part || '').trim();
    if (!text) continue;
    const key = text.replace(/\s+/g, ' ').toLocaleLowerCase('tr-TR');
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(text);
  }
  return out.join('\n');
}

export async function processIncomingMessage(msg: IncomingWaMessage) {
  const sourceGroupId = await getSourceGroupId();
  if (!sourceGroupId) {
    console.warn('[wa] kayıt açılmadı: kaynak grup seçili değil');
    return { created: false, reason: 'kaynak_grup_secilmedi' as const };
  }
  if (msg.chatId !== sourceGroupId) {
    console.warn(
      `[wa] kayıt açılmadı: farklı grup msg=${msg.chatId} beklenen=${sourceGroupId}`,
    );
    return { created: false, reason: 'farkli_grup' as const };
  }

  const textForMatch = uniqueMessageText(msg.body, msg.caption);
  if (!matchesITTag(textForMatch)) {
    console.warn(
      `[wa] kayıt açılmadı: IT etiketi yok — "${textForMatch.slice(0, 80)}"`,
    );
    return { created: false, reason: 'eslesmedi' as const };
  }

  const existing = await query('SELECT id FROM tickets WHERE wa_message_id = $1', [
    msg.waMessageId,
  ]);
  if (existing.rows.length > 0) {
    return { created: false, reason: 'tekrar' as const, ticketId: existing.rows[0].id as string };
  }

  const client = await pool.connect();
  try {
    await client.query('BEGIN');

    const counter = await client.query<{ last_number: number }>(
      `UPDATE ticket_counters SET last_number = last_number + 1 WHERE id = 1 RETURNING last_number`,
    );
    const number = counter.rows[0].last_number;
    const ticketNumber = `${env.TICKET_PREFIX}-${String(number).padStart(4, '0')}`;
    const summary = buildTicketSummary(textForMatch);
    const locInfo = detectLocationInfo(textForMatch);
    const openedAt = new Date(msg.timestamp * 1000);

    const attachment = msg.attachment;
    const insert = await client.query(
      `INSERT INTO tickets (
         ticket_number, summary, original_text, sender_name, sender_wa_id,
         source_group_id, source_group_name, wa_message_id, status,
         attachment_status, attachment_filename, attachment_mime, attachment_path,
         opened_at, location, location_detail, source_type
       ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,'yeni',$9,$10,$11,$12,$13,$14::ticket_location,$15,'whatsapp')
       ON CONFLICT (wa_message_id) DO NOTHING
       RETURNING *`,
      [
        ticketNumber,
        summary,
        textForMatch,
        msg.senderName,
        msg.senderWaId ?? null,
        msg.chatId,
        msg.chatName ?? null,
        msg.waMessageId,
        attachment?.status ?? (msg.hasMedia ? 'indirilemedi' : 'yok'),
        attachment?.filename ?? null,
        attachment?.mime ?? null,
        attachment?.path ?? null,
        openedAt,
        locInfo.location,
        locInfo.detail,
      ],
    );

    if (insert.rows.length === 0) {
      await client.query('ROLLBACK');
      return { created: false, reason: 'tekrar' as const };
    }

    const ticket = insert.rows[0];
    await client.query(
      `INSERT INTO ticket_events (ticket_id, event_type, to_status, note, meta)
       VALUES ($1, 'olusturuldu', 'yeni', $2, $3)`,
      [
        ticket.id,
        'WhatsApp grubundan otomatik oluşturuldu',
        JSON.stringify({ waMessageId: msg.waMessageId }),
      ],
    );

    await client.query('COMMIT');

    console.log(`[wa] kayıt oluşturuldu ${ticket.ticket_number} — ${summary.slice(0, 80)}`);
    const notify = await maybeNotifyTeamGroup(ticket);
    return {
      created: true as const,
      ticket,
      notify,
    };
  } catch (err) {
    await client.query('ROLLBACK');
    throw err;
  } finally {
    client.release();
  }
}

async function maybeNotifyTeamGroup(ticket: Record<string, unknown>) {
  const { rows } = await query<{
    team_group_enabled: boolean;
    team_group_id: string | null;
  }>('SELECT team_group_enabled, team_group_id FROM whatsapp_settings WHERE id = 1');

  const settings = rows[0];
  if (!settings?.team_group_enabled || !settings.team_group_id) {
    return { sent: false, skipped: true as const };
  }

  const location =
    (ticket.location_detail as string | null) ||
    (ticket.location as string | null) ||
    null;
  const text = formatTeamNotifyMessage({
    ticketNumber: String(ticket.ticket_number),
    summary: String(ticket.summary),
    senderName: String(ticket.sender_name),
    location,
    ticketId: String(ticket.id),
  });

  return {
    sent: false,
    skipped: false as const,
    teamGroupId: settings.team_group_id,
    text,
    ticketId: ticket.id as string,
    ticketNumber: ticket.ticket_number as string,
  };
}

export async function saveTeamNotifyMessageId(ticketId: string, waMessageId: string) {
  const { rows } = await query(
    `UPDATE tickets
     SET team_notify_wa_message_id = $1,
         team_notify_at = NOW(),
         team_remind_sent_at = NULL,
         updated_at = NOW()
     WHERE id = $2
     RETURNING id, ticket_number`,
    [waMessageId, ticketId],
  );
  if (!rows[0]) {
    return { ok: false as const, error: 'Kayıt bulunamadı.', code: 404 };
  }
  return { ok: true as const, ticket: rows[0] };
}

export async function assignTicketByReaction(params: {
  waMessageId: string;
  reactorWaId: string;
  reactorName?: string | null;
  reactorUsername?: string | null;
  reactorPhone?: string | null;
  reaction: string;
}) {
  if (!isThumbsUpEmoji(params.reaction)) {
    return { ok: false as const, skipped: true as const, reason: 'not_thumbs_up' as const };
  }

  const idCandidates = messageIdLookupCandidates(params.waMessageId);
  if (!idCandidates.length) {
    return { ok: false as const, skipped: true as const, reason: 'ticket_not_found' as const };
  }

  // NOT: SQL LIKE içinde "_" joker karakterdir. '%_' || id yanlışlıkla birden fazla
  // talebi eşleyip ORDER BY team_notify_at DESC ile EN YENİ talebi seçiyordu;
  // eski boş talebe 👍 konunca yeni talep işleniyor / eski açık kalıyordu.
  const ticketRes = await query<{
    id: string;
    ticket_number: string;
    status: TicketStatus;
    assignee_id: string | null;
    wa_message_id: string | null;
    source_group_id: string | null;
  }>(
    `SELECT id, ticket_number, status, assignee_id, wa_message_id, source_group_id
     FROM tickets
     WHERE team_notify_wa_message_id IS NOT NULL
       AND (
         team_notify_wa_message_id = ANY($1::text[])
         OR regexp_replace(team_notify_wa_message_id, '^.*_', '') = ANY($1::text[])
       )
     ORDER BY
       CASE
         WHEN team_notify_wa_message_id = ANY($1::text[]) THEN 0
         ELSE 1
       END,
       team_notify_at DESC NULLS LAST
     LIMIT 1`,
    [idCandidates],
  );
  const ticket = ticketRes.rows[0];
  if (!ticket) {
    return { ok: false as const, skipped: true as const, reason: 'ticket_not_found' as const };
  }
  if (ticket.status === 'cozuldu') {
    return { ok: false as const, skipped: true as const, reason: 'closed' as const };
  }
  if (ticket.assignee_id) {
    return { ok: false as const, skipped: true as const, reason: 'already_assigned' as const };
  }

  const phone = resolveReactorPhone(params.reactorWaId, params.reactorPhone);
  const username = normalizeWaUsername(params.reactorUsername);
  const reactorName = params.reactorName?.trim() || null;

  const users = await query<{
    id: string;
    full_name: string;
    wa_phone: string | null;
    wa_username: string | null;
    is_active: boolean;
  }>(
    `SELECT id, full_name, wa_phone, wa_username, is_active
     FROM users
     WHERE is_active = TRUE`,
  );

  // 1) Telefon — yabancı ülke kodu farkı da dahil (ülke kodu ayırt etmesin)
  let matched =
    phone
      ? users.rows.find((u) => u.wa_phone && phonesMatch(u.wa_phone, phone))
      : undefined;

  // 2) WhatsApp @username (numara olmasa / yabancı olsa da)
  if (!matched && (username || params.reactorUsername || reactorName)) {
    matched = users.rows.find((u) =>
      usernameMatchesIdentity(u.wa_username, [
        username,
        params.reactorUsername,
        reactorName,
      ]),
    );
  }

  // 3) Görünen ad ↔ personel adı (esnek)
  if (!matched && reactorName) {
    matched = users.rows.find((u) => namesMatch(u.full_name, reactorName));
  }

  // 4) Görünen ad ↔ kayıtlı username sıkıştırılmış
  if (!matched && reactorName) {
    matched = users.rows.find((u) =>
      usernameMatchesIdentity(u.wa_username, [reactorName]),
    );
  }

  if (!matched) {
    await query(
      `INSERT INTO ticket_events (ticket_id, event_type, note, meta)
       VALUES ($1, 'reaksiyon', $2, $3)`,
      [
        ticket.id,
        `👍 tepkisi geldi ancak eşleşen personel bulunamadı (${params.reactorName || params.reactorUsername || params.reactorWaId}). Kullanıcıya WhatsApp telefonu veya kullanıcı adı ekleyin.`,
        JSON.stringify({
          reactorWaId: params.reactorWaId,
          reactorName: params.reactorName || null,
          reactorUsername: params.reactorUsername || null,
          reactorPhone: phone,
          reaction: params.reaction,
          waMessageId: params.waMessageId,
          idCandidates,
        }),
      ],
    );
    return {
      ok: false as const,
      skipped: false as const,
      reason: 'user_not_matched' as const,
      ticketNumber: ticket.ticket_number,
    };
  }

  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const { rows } = await client.query(
      `UPDATE tickets
       SET assignee_id = $1,
           status = CASE WHEN status = 'yeni' THEN 'islemde'::ticket_status ELSE status END,
           updated_at = NOW()
       WHERE id = $2
         AND assignee_id IS NULL
       RETURNING *`,
      [matched.id, ticket.id],
    );
    if (!rows[0]) {
      await client.query('ROLLBACK');
      return { ok: false as const, skipped: true as const, reason: 'already_assigned' as const };
    }

    await addEvent(client, {
      ticketId: ticket.id,
      actorId: matched.id,
      eventType: 'atandi',
      fromStatus: ticket.status,
      toStatus: rows[0].status,
      note: `WhatsApp 👍 tepkisi ile atandı (${matched.full_name})`,
    });

    await client.query(
      `UPDATE tickets SET last_staff_action_at = NOW() WHERE id = $1`,
      [ticket.id],
    );

    await client.query('COMMIT');
    return {
      ok: true as const,
      ticket: rows[0],
      assigneeName: matched.full_name,
      ticketNumber: ticket.ticket_number,
      sourceWaMessageId: ticket.wa_message_id,
      sourceGroupId: ticket.source_group_id,
      sourceAck: {
        text: formatSourceAssignedAckMessage({
          assigneeName: matched.full_name,
          ticketNumber: ticket.ticket_number,
        }),
      },
    };
  } catch (err) {
    await client.query('ROLLBACK');
    throw err;
  } finally {
    client.release();
  }
}

export async function createManualTicket(params: {
  userId: string;
  userName: string;
  summary: string;
  detail: string;
  location: TicketLocation;
  locationText?: string;
  workDone?: string;
  status?: 'yeni' | 'islemde' | 'cozuldu';
}) {
  const status = params.status ?? 'yeni';
  const detail = params.detail.trim();
  const summary = params.summary.trim() || buildTicketSummary(detail);
  const workDone = params.workDone?.trim() || null;

  if (!detail) {
    return { ok: false as const, error: 'İşlem / talep açıklaması zorunludur.', code: 400 };
  }
  if (status === 'cozuldu' && !workDone) {
    return {
      ok: false as const,
      error: 'Kaydı kapatırken yapılan işlemi yazmalısınız.',
      code: 400,
    };
  }

  const fromInput = params.locationText?.trim()
    ? parseLocationInput(params.locationText)
    : null;
  const combined = `${summary}\n${detail}\n${params.locationText || ''}\n${params.location}`;
  const fromText = detectLocationInfo(combined);
  const location =
    fromInput?.location && fromInput.location !== 'DIGER'
      ? fromInput.location
      : params.location !== 'DIGER'
        ? params.location
        : fromText.location;
  const locationDetail =
    fromInput?.detail ||
    fromText.detail ||
    (location !== 'DIGER' ? location : null);

  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const counter = await client.query<{ last_number: number }>(
      `UPDATE ticket_counters SET last_number = last_number + 1 WHERE id = 1 RETURNING last_number`,
    );
    const ticketNumber = `${env.TICKET_PREFIX}-${String(counter.rows[0].last_number).padStart(4, '0')}`;

    const { rows } = await client.query(
      `INSERT INTO tickets (
         ticket_number, summary, original_text, sender_name,
         source_group_id, source_group_name, wa_message_id, status,
         assignee_id, created_by_id, location, location_detail, source_type, work_done,
         resolved_at, attachment_status, last_staff_action_at
       ) VALUES (
         $1, $2, $3, $4,
         NULL, 'Manuel kayıt', NULL, $5::ticket_status,
         $6, $6, $7::ticket_location, $8, 'manual', $9,
         CASE WHEN $5::ticket_status = 'cozuldu' THEN NOW() ELSE NULL END,
         'yok', NOW()
       )
       RETURNING *`,
      [
        ticketNumber,
        summary,
        detail,
        params.userName,
        status,
        params.userId,
        location,
        locationDetail,
        workDone,
      ],
    );

    const ticket = rows[0];
    await addEvent(client, {
      ticketId: ticket.id,
      actorId: params.userId,
      eventType: 'olusturuldu',
      toStatus: status,
      note:
        status === 'cozuldu'
          ? `Manuel kayıt açıldı ve kapatıldı. ${workDone}`
          : 'Personel tarafından manuel oluşturuldu',
    });

    if (workDone && status !== 'cozuldu') {
      await addEvent(client, {
        ticketId: ticket.id,
        actorId: params.userId,
        eventType: 'not',
        note: workDone,
      });
    }

    await client.query('COMMIT');
    return { ok: true as const, ticket };
  } catch (err) {
    await client.query('ROLLBACK');
    throw err;
  } finally {
    client.release();
  }
}

export async function claimTicket(ticketId: string, userId: string) {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const { rows } = await client.query(
      `UPDATE tickets
       SET assignee_id = $1,
           status = 'islemde',
           last_staff_action_at = NOW(),
           updated_at = NOW()
       WHERE id = $2
         AND assignee_id IS NULL
         AND status IN ('yeni', 'sorun_devam', 'beklemede')
         AND (
           assignee_group_id IS NULL
           OR EXISTS (
             SELECT 1 FROM user_group_members m
             WHERE m.group_id = tickets.assignee_group_id
               AND m.user_id = $1
           )
         )
       RETURNING *`,
      [userId, ticketId],
    );

    if (rows.length === 0) {
      await client.query('ROLLBACK');
      const current = await query(
        'SELECT assignee_id, assignee_group_id, status FROM tickets WHERE id = $1',
        [ticketId],
      );
      if (current.rows.length === 0) {
        return { ok: false as const, error: 'Kayıt bulunamadı.', code: 404 };
      }
      return {
        ok: false as const,
        error: 'Kayıt başka bir teknisyen tarafından üstlenilmiş veya üstlenilemez durumda.',
        code: 409,
      };
    }

    await addEvent(client, {
      ticketId,
      actorId: userId,
      eventType: 'ustlenildi',
      toStatus: 'islemde',
      note: 'Kayıt üstlenildi',
    });

    await client.query('COMMIT');
    const ticket = rows[0] as Record<string, unknown>;
    const claimant = await query<{ full_name: string }>(
      'SELECT full_name FROM users WHERE id = $1',
      [userId],
    );
    if (claimant.rows[0]?.full_name) {
      void notifySourceGroupAssigned({
        sourceType: ticket.source_type as string | null,
        waMessageId: ticket.wa_message_id as string | null,
        sourceGroupId: ticket.source_group_id as string | null,
        ticketNumber: String(ticket.ticket_number),
        assigneeName: claimant.rows[0].full_name,
      }).catch((err) =>
        console.error('[wa] panel üstlenme reply:', (err as Error).message),
      );
    }
    return { ok: true as const, ticket: rows[0] };
  } catch (err) {
    await client.query('ROLLBACK');
    throw err;
  } finally {
    client.release();
  }
}

export async function assignTicket(params: {
  ticketId: string;
  actorId: string;
  assigneeId?: string | null;
  groupId?: string | null;
}) {
  const { ticketId, actorId } = params;
  const hasUser = params.assigneeId !== undefined && params.assigneeId !== null && params.assigneeId !== '';
  const hasGroup = params.groupId !== undefined && params.groupId !== null && params.groupId !== '';

  if (hasUser && hasGroup) {
    return {
      ok: false as const,
      error: 'Talebi aynı anda hem kullanıcıya hem gruba atayamazsınız.',
      code: 400,
    };
  }

  let assigneeId: string | null = null;
  let groupId: string | null = null;
  let note = 'Atama kaldırıldı';

  let assigneeName: string | null = null;
  let groupName: string | null = null;
  if (hasUser) {
    const user = await query<{ id: string; full_name: string; is_active: boolean }>(
      'SELECT id, full_name, is_active FROM users WHERE id = $1',
      [params.assigneeId],
    );
    if (!user.rows[0] || !user.rows[0].is_active) {
      return { ok: false as const, error: 'Atanacak kullanıcı bulunamadı.', code: 404 };
    }
    assigneeId = user.rows[0].id;
    assigneeName = user.rows[0].full_name;
    note = `Kullanıcıya atandı: ${user.rows[0].full_name}`;
  } else if (hasGroup) {
    const group = await query<{ id: string; name: string }>(
      'SELECT id, name FROM user_groups WHERE id = $1',
      [params.groupId],
    );
    if (!group.rows[0]) {
      return { ok: false as const, error: 'Atanacak grup bulunamadı.', code: 404 };
    }
    groupId = group.rows[0].id;
    groupName = group.rows[0].name;
    note = `Gruba atandı: ${group.rows[0].name}`;
  }

  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const current = await client.query('SELECT id, status FROM tickets WHERE id = $1 FOR UPDATE', [
      ticketId,
    ]);
    if (!current.rows[0]) {
      await client.query('ROLLBACK');
      return { ok: false as const, error: 'Kayıt bulunamadı.', code: 404 };
    }

    const nextStatus =
      assigneeId && current.rows[0].status === 'yeni' ? 'islemde' : current.rows[0].status;

    const { rows } = await client.query(
      `UPDATE tickets
       SET assignee_id = $1,
           assignee_group_id = $2,
           status = $3::ticket_status,
           last_staff_action_at = NOW(),
           updated_at = NOW()
       WHERE id = $4
       RETURNING *`,
      [assigneeId, groupId, nextStatus, ticketId],
    );

    await addEvent(client, {
      ticketId,
      actorId,
      eventType: 'atandi',
      fromStatus: current.rows[0].status,
      toStatus: nextStatus,
      note,
    });

    await client.query('COMMIT');

    if (assigneeId && assigneeName) {
      const actor = await query<{ full_name: string }>(
        'SELECT full_name FROM users WHERE id = $1',
        [actorId],
      );
      void notifyAssigneeAssigned({
        ticketId,
        ticketNumber: String(rows[0].ticket_number),
        summary: String(rows[0].summary),
        assigneeId,
        actorName: actor.rows[0]?.full_name || null,
      }).catch((err) => console.error('[mail] atama bildirimi:', (err as Error).message));

      void notifySourceGroupAssigned({
        sourceType: rows[0].source_type as string | null,
        waMessageId: rows[0].wa_message_id as string | null,
        sourceGroupId: rows[0].source_group_id as string | null,
        ticketNumber: String(rows[0].ticket_number),
        assigneeName,
      }).catch((err) =>
        console.error('[wa] panel atama reply:', (err as Error).message),
      );
    } else if (groupId && groupName) {
      const actor = await query<{ full_name: string }>(
        'SELECT full_name FROM users WHERE id = $1',
        [actorId],
      );
      void notifyGroupAssigned({
        ticketId,
        ticketNumber: String(rows[0].ticket_number),
        summary: String(rows[0].summary),
        groupId,
        groupName,
        actorName: actor.rows[0]?.full_name || null,
      }).catch((err) =>
        console.error('[mail] grup atama bildirimi:', (err as Error).message),
      );

      void notifySourceGroupAssigned({
        sourceType: rows[0].source_type as string | null,
        waMessageId: rows[0].wa_message_id as string | null,
        sourceGroupId: rows[0].source_group_id as string | null,
        ticketNumber: String(rows[0].ticket_number),
        assigneeName: groupName,
      }).catch((err) =>
        console.error('[wa] panel grup atama reply:', (err as Error).message),
      );
    }

    return { ok: true as const, ticket: rows[0] };
  } catch (err) {
    await client.query('ROLLBACK');
    throw err;
  } finally {
    client.release();
  }
}

export async function updateTicketStatus(params: {
  ticketId: string;
  userId: string;
  status: TicketStatus;
  note?: string;
  workDone?: string;
  location?: TicketLocation;
  locationText?: string;
}) {
  const { ticketId, userId, status, note } = params;

  if (status === 'cozuldu' && (!note || !note.trim()) && !params.workDone?.trim()) {
    return { ok: false as const, error: 'Çözüldü durumu için çözüm notu zorunludur.', code: 400 };
  }

  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const current = await client.query('SELECT * FROM tickets WHERE id = $1 FOR UPDATE', [
      ticketId,
    ]);
    if (current.rows.length === 0) {
      await client.query('ROLLBACK');
      return { ok: false as const, error: 'Kayıt bulunamadı.', code: 404 };
    }

    const fromStatus = current.rows[0].status as TicketStatus;
    const resolvedAt = status === 'cozuldu' ? new Date() : null;
    const workDone = params.workDone?.trim() || null;
    const fromInput = params.locationText?.trim()
      ? parseLocationInput(params.locationText)
      : params.location
        ? { location: params.location, detail: params.location }
        : null;

    const { rows } = await client.query(
      `UPDATE tickets
       SET status = $1::ticket_status,
           resolved_at = CASE WHEN $1::ticket_status = 'cozuldu' THEN COALESCE($2, NOW()) ELSE resolved_at END,
           work_done = COALESCE($4, work_done),
           location = COALESCE($5::ticket_location, location),
           location_detail = COALESCE($6, location_detail),
           last_staff_action_at = NOW(),
           updated_at = NOW()
       WHERE id = $3
       RETURNING *`,
      [
        status,
        resolvedAt,
        ticketId,
        workDone,
        fromInput?.location ?? null,
        fromInput?.detail ?? null,
      ],
    );

    await addEvent(client, {
      ticketId,
      actorId: userId,
      eventType: status === 'sorun_devam' ? 'yeniden_acildi' : 'durum_degisti',
      fromStatus,
      toStatus: status,
      note: note?.trim() || workDone || null,
    });

    await client.query('COMMIT');
    return { ok: true as const, ticket: rows[0] };
  } catch (err) {
    await client.query('ROLLBACK');
    throw err;
  } finally {
    client.release();
  }
}

export async function addNote(
  ticketId: string,
  userId: string,
  note: string,
  locationText?: string,
) {
  if (!note.trim()) {
    return { ok: false as const, error: 'Not boş olamaz.', code: 400 };
  }
  const exists = await query('SELECT id FROM tickets WHERE id = $1', [ticketId]);
  if (exists.rows.length === 0) {
    return { ok: false as const, error: 'Kayıt bulunamadı.', code: 404 };
  }

  let noteBody = note.trim();
  if (locationText?.trim()) {
    const parsed = parseLocationInput(locationText.trim());
    await query(
      `UPDATE tickets
       SET location = $1::ticket_location,
           location_detail = $2,
           last_staff_action_at = NOW(),
           updated_at = NOW()
       WHERE id = $3`,
      [parsed.location, parsed.detail, ticketId],
    );
    const locLabel = parsed.detail || parsed.location;
    noteBody = `Lokasyon: ${locLabel}\n${noteBody}`;
  } else {
    await markStaffAction(ticketId);
  }

  await query(
    `INSERT INTO ticket_events (ticket_id, actor_id, event_type, note)
     VALUES ($1, $2, 'not', $3)`,
    [ticketId, userId, noteBody],
  );

  // Durum fark etmeksizin: notu başkası eklediyse atanmış kişiye / gruba e-posta
  void notifyAssigneesNoteAdded({
    ticketId,
    actorId: userId,
    note: noteBody,
  }).catch((err) =>
    console.error('[mail] not bildirimi:', (err as Error).message),
  );

  return { ok: true as const };
}

export async function deleteTicket(ticketId: string) {
  const { rows } = await query<{ id: string; ticket_number: string; attachment_path: string | null }>(
    `DELETE FROM tickets WHERE id = $1 RETURNING id, ticket_number, attachment_path`,
    [ticketId],
  );
  if (!rows[0]) {
    return { ok: false as const, error: 'Kayıt bulunamadı.', code: 404 };
  }
  return {
    ok: true as const,
    ticketNumber: rows[0].ticket_number,
    attachmentPath: rows[0].attachment_path,
  };
}

export async function updateTicketLocation(
  ticketId: string,
  userId: string,
  locationText: string,
) {
  const parsed = parseLocationInput(locationText);
  const { rows } = await query(
    `UPDATE tickets
     SET location = $1::ticket_location,
         location_detail = $2,
         last_staff_action_at = NOW(),
         updated_at = NOW()
     WHERE id = $3
     RETURNING *`,
    [parsed.location, parsed.detail, ticketId],
  );
  if (!rows[0]) {
    return { ok: false as const, error: 'Kayıt bulunamadı.', code: 404 };
  }
  await query(
    `INSERT INTO ticket_events (ticket_id, actor_id, event_type, note, meta)
     VALUES ($1, $2, 'lokasyon', $3, $4)`,
    [
      ticketId,
      userId,
      `Lokasyon güncellendi: ${parsed.detail || parsed.location}`,
      JSON.stringify({ location: parsed.location, detail: parsed.detail }),
    ],
  );
  return { ok: true as const, ticket: rows[0] };
}

async function addEvent(
  client: PoolClient,
  data: {
    ticketId: string;
    actorId: string;
    eventType: string;
    fromStatus?: TicketStatus;
    toStatus?: TicketStatus;
    note?: string | null;
  },
) {
  await client.query(
    `INSERT INTO ticket_events (ticket_id, actor_id, event_type, from_status, to_status, note)
     VALUES ($1, $2, $3, $4::ticket_status, $5::ticket_status, $6)`,
    [
      data.ticketId,
      data.actorId,
      data.eventType,
      data.fromStatus ?? null,
      data.toStatus ?? null,
      data.note ?? null,
    ],
  );
}

export async function listTickets(filters: {
  filter?: string;
  q?: string;
  userId?: string;
  location?: string;
  status?: string;
  agingHours?: number;
}) {
  const conditions: string[] = [];
  const params: unknown[] = [];

  const statusFilter = filters.status?.trim();
  const validStatuses = ['yeni', 'islemde', 'beklemede', 'cozuldu', 'sorun_devam'];

  if (statusFilter && validStatuses.includes(statusFilter)) {
    params.push(statusFilter);
    conditions.push(`t.status = $${params.length}::ticket_status`);
  } else if (filters.filter === 'acik') {
    conditions.push(`t.status IN ('yeni', 'islemde', 'beklemede', 'sorun_devam')`);
  } else if (filters.filter === 'bana') {
    params.push(filters.userId);
    const i = params.length;
    conditions.push(
      `(t.assignee_id = $${i} OR t.assignee_group_id IN (
         SELECT group_id FROM user_group_members WHERE user_id = $${i}
       ))`,
    );
  } else if (filters.filter === 'cozulenler') {
    conditions.push(`t.status = 'cozuldu'`);
  }

  if (filters.agingHours && filters.agingHours > 0) {
    params.push(filters.agingHours);
    conditions.push(`t.opened_at < NOW() - ($${params.length} * INTERVAL '1 hour')`);
    if (!statusFilter) {
      conditions.push(`t.status IN ('yeni', 'islemde')`);
    }
  }

  if (
    filters.location &&
    [
      'AS',
      'CR',
      'KONFERANS',
      'LAB',
      'CATALKOY',
      'SERINLI',
      'LIMAN',
      'SUNRAYS',
      'ALTINKAYA',
      'DIS_HEKIMLIGI',
      'OGRENCI_ISLERI',
      'GENEL_MUHASEBE',
      'OGRENCI_MUHASEBESI',
      'INTERNATIONAL_OFFICE',
      'DANISMA',
      'GENEL_SEKRETERLIK',
      'REKTORLUK',
      'DIGER',
    ].includes(filters.location)
  ) {
    params.push(filters.location);
    conditions.push(`t.location = $${params.length}::ticket_location`);
  }

  if (filters.q?.trim()) {
    params.push(`%${filters.q.trim()}%`);
    const i = params.length;
    conditions.push(
      `(t.ticket_number ILIKE $${i} OR t.summary ILIKE $${i} OR t.sender_name ILIKE $${i} OR COALESCE(t.work_done,'') ILIKE $${i})`,
    );
  }

  const where = conditions.length ? `WHERE ${conditions.join(' AND ')}` : '';
  const { rows } = await query(
    `SELECT t.*,
            u.full_name AS assignee_name,
            g.name AS assignee_group_name,
            EXTRACT(EPOCH FROM (NOW() - t.opened_at))::int AS wait_seconds
     FROM tickets t
     LEFT JOIN users u ON u.id = t.assignee_id
     LEFT JOIN user_groups g ON g.id = t.assignee_group_id
     ${where}
     ORDER BY
       CASE t.status
         WHEN 'yeni' THEN 0
         WHEN 'sorun_devam' THEN 1
         WHEN 'islemde' THEN 2
         WHEN 'beklemede' THEN 3
         ELSE 4
       END,
       t.opened_at DESC`,
    params,
  );

  // Eski kayıtlarda location_detail boşsa metinden tamamla (liste görünümü)
  return rows.map((row) => {
    if (row.location_detail) return row;
    const info = detectLocationInfo(`${row.summary || ''}\n${row.original_text || ''}`);
    return {
      ...row,
      location: row.location && row.location !== 'DIGER' ? row.location : info.location,
      location_detail:
        info.detail ||
        (row.location && row.location !== 'DIGER' ? String(row.location) : null),
    };
  });
}

export async function getTicketDetail(id: string): Promise<Record<string, unknown> | null> {
  const { rows } = await query(
    `SELECT t.*,
            u.full_name AS assignee_name,
            g.name AS assignee_group_name,
            EXTRACT(EPOCH FROM (NOW() - t.opened_at))::int AS wait_seconds
     FROM tickets t
     LEFT JOIN users u ON u.id = t.assignee_id
     LEFT JOIN user_groups g ON g.id = t.assignee_group_id
     WHERE t.id = $1`,
    [id],
  );
  if (!rows[0]) return null;

  const events = await query(
    `SELECT e.*, u.full_name AS actor_name
     FROM ticket_events e
     LEFT JOIN users u ON u.id = e.actor_id
     WHERE e.ticket_id = $1
     ORDER BY e.created_at ASC`,
    [id],
  );

  return { ...rows[0], events: events.rows };
}

export async function getAssignableTargets() {
  const [users, groups] = await Promise.all([
    query<{ id: string; fullName: string; role: string }>(
      `SELECT id, full_name AS "fullName", role
       FROM users
       WHERE is_active = TRUE
       ORDER BY full_name ASC`,
    ),
    query<{ id: string; name: string; memberCount: string }>(
      `SELECT g.id, g.name, COUNT(m.user_id)::text AS "memberCount"
       FROM user_groups g
       LEFT JOIN user_group_members m ON m.group_id = g.id
       GROUP BY g.id
       ORDER BY g.name ASC`,
    ),
  ]);

  return {
    users: users.rows,
    groups: groups.rows.map((g) => ({
      id: g.id,
      name: g.name,
      memberCount: Number(g.memberCount),
    })),
  };
}

export async function getDashboardStats() {
  const [{ rows }, aging] = await Promise.all([
    query<{ status: string; count: string }>(
      `SELECT status, COUNT(*)::text AS count
       FROM tickets
       GROUP BY status`,
    ),
    query<{ yeni_48h: string; islemde_48h: string }>(
      `SELECT
         COUNT(*) FILTER (
           WHERE status = 'yeni' AND opened_at < NOW() - INTERVAL '48 hours'
         )::text AS yeni_48h,
         COUNT(*) FILTER (
           WHERE status = 'islemde' AND opened_at < NOW() - INTERVAL '48 hours'
         )::text AS islemde_48h
       FROM tickets`,
    ),
  ]);
  const map: Record<string, number> = {
    yeni: 0,
    islemde: 0,
    beklemede: 0,
    cozuldu: 0,
    sorun_devam: 0,
  };
  for (const row of rows) {
    map[row.status] = Number(row.count);
  }
  return {
    yeni: map.yeni,
    islemde: map.islemde,
    beklemede: map.beklemede,
    sorunDevam: map.sorun_devam,
    cozuldu: map.cozuldu,
    acikToplam: map.yeni + map.islemde + map.beklemede + map.sorun_devam,
    yeni48h: Number(aging.rows[0]?.yeni_48h ?? 0),
    islemde48h: Number(aging.rows[0]?.islemde_48h ?? 0),
  };
}

export type ReportPeriod = 'week' | 'month' | 'all';

function resolveReportPeriod(raw?: string | null): ReportPeriod {
  if (raw === 'month' || raw === 'all') return raw;
  return 'week';
}

function reportPeriodDays(period: ReportPeriod): number | null {
  if (period === 'week') return 7;
  if (period === 'month') return 30;
  return null;
}

export async function getTicketReport(periodRaw?: string | null) {
  const period = resolveReportPeriod(periodRaw);
  const days = reportPeriodDays(period);

  // Dönem filtresi: açılış tarihi aralığında (açık işler için dönem dışı kalanlar da
  // "all" dışında period içinde açılanlarla sınırlı).
  const periodClause =
    days === null
      ? 'TRUE'
      : `opened_at >= (CURRENT_DATE - ($1::int - 1) * INTERVAL '1 day')`;
  const periodParams: unknown[] = days === null ? [] : [days];

  const [byLocation, byStatus, bySource, recent, topRooms, byUser] =
    await Promise.all([
      query<{ location: string; count: string; open_count: string }>(
        `SELECT location::text AS location,
                COUNT(*)::text AS count,
                COUNT(*) FILTER (
                  WHERE status IN ('yeni','islemde','beklemede','sorun_devam')
                )::text AS open_count
         FROM tickets
         WHERE ${periodClause}
         GROUP BY location
         ORDER BY COUNT(*) DESC, location::text ASC`,
        periodParams,
      ),
      query<{ status: string; count: string }>(
        `SELECT status::text AS status, COUNT(*)::text AS count
         FROM tickets
         WHERE ${periodClause}
         GROUP BY status`,
        periodParams,
      ),
      query<{ source_type: string; count: string }>(
        `SELECT source_type::text AS source_type, COUNT(*)::text AS count
         FROM tickets
         WHERE ${periodClause}
         GROUP BY source_type`,
        periodParams,
      ),
      query<{ day: string; opened: string; closed: string }>(
        days === null
          ? `SELECT to_char(d::date, 'YYYY-MM-DD') AS day,
                    COUNT(t.id) FILTER (WHERE t.opened_at::date = d::date)::text AS opened,
                    COUNT(t.id) FILTER (WHERE t.resolved_at::date = d::date)::text AS closed
             FROM generate_series(CURRENT_DATE - INTERVAL '29 days', CURRENT_DATE, INTERVAL '1 day') AS d
             LEFT JOIN tickets t
               ON t.opened_at::date = d::date OR t.resolved_at::date = d::date
             GROUP BY d
             ORDER BY d`
          : `SELECT to_char(d::date, 'YYYY-MM-DD') AS day,
                    COUNT(t.id) FILTER (WHERE t.opened_at::date = d::date)::text AS opened,
                    COUNT(t.id) FILTER (WHERE t.resolved_at::date = d::date)::text AS closed
             FROM generate_series(
               CURRENT_DATE - (($1::int - 1) * INTERVAL '1 day'),
               CURRENT_DATE,
               INTERVAL '1 day'
             ) AS d
             LEFT JOIN tickets t
               ON t.opened_at::date = d::date OR t.resolved_at::date = d::date
             GROUP BY d
             ORDER BY d`,
        days === null ? [] : [days],
      ),
      query<{ room: string; location: string; count: string }>(
        `SELECT
           CASE
             WHEN NULLIF(btrim(location_detail), '') IS NOT NULL THEN btrim(location_detail)
             WHEN location = 'AS' THEN 'AS'
             WHEN location = 'CR' THEN 'CR'
             WHEN location = 'KONFERANS' THEN 'Konferans'
             WHEN location = 'LAB' THEN 'Lab'
             WHEN location = 'CATALKOY' THEN 'Çatalköy Yerleşkesi'
             WHEN location = 'SERINLI' THEN 'Serinli Yerleşkesi'
             WHEN location = 'LIMAN' THEN 'Liman Yerleşkesi'
             WHEN location = 'SUNRAYS' THEN 'Sunrays Yerleşkesi'
             WHEN location = 'ALTINKAYA' THEN 'Altınkaya Yerleşkesi'
             WHEN location = 'DIS_HEKIMLIGI' THEN 'Diş Hekimliği Fakültesi'
             WHEN location = 'OGRENCI_ISLERI' THEN 'Öğrenci İşleri'
             WHEN location = 'GENEL_MUHASEBE' THEN 'Genel Muhasebe'
             WHEN location = 'OGRENCI_MUHASEBESI' THEN 'Öğrenci Muhasebesi'
             WHEN location = 'INTERNATIONAL_OFFICE' THEN 'Uluslararası Ofis'
             WHEN location = 'DANISMA' THEN 'Danışma'
             WHEN location = 'GENEL_SEKRETERLIK' THEN 'Genel Sekreterlik'
             WHEN location = 'REKTORLUK' THEN 'Rektörlük'
             WHEN location = 'DIGER' THEN 'Diğer'
             ELSE location::text
           END AS room,
           location::text AS location,
           COUNT(*)::text AS count
         FROM tickets
         WHERE ${periodClause}
         GROUP BY 1, 2
         ORDER BY COUNT(*) DESC
         LIMIT 8`,
        periodParams,
      ),
      query<{
        user_id: string | null;
        full_name: string;
        total: string;
        open_count: string;
        closed_count: string;
      }>(
        `SELECT u.id AS user_id,
                COALESCE(u.full_name, 'Atanmamış') AS full_name,
                COUNT(*)::text AS total,
                COUNT(*) FILTER (
                  WHERE t.status IN ('yeni','islemde','beklemede','sorun_devam')
                )::text AS open_count,
                COUNT(*) FILTER (WHERE t.status = 'cozuldu')::text AS closed_count
         FROM tickets t
         LEFT JOIN users u ON u.id = t.assignee_id
         WHERE ${periodClause}
         GROUP BY u.id, u.full_name
         ORDER BY COUNT(*) DESC, full_name ASC`,
        periodParams,
      ),
    ]);

  const statusMap: Record<string, number> = {
    yeni: 0,
    islemde: 0,
    beklemede: 0,
    cozuldu: 0,
    sorun_devam: 0,
  };
  for (const row of byStatus.rows) {
    statusMap[row.status] = Number(row.count);
  }

  const total = Object.values(statusMap).reduce((a, b) => a + b, 0);
  const open =
    statusMap.yeni + statusMap.islemde + statusMap.beklemede + statusMap.sorun_devam;

  // Tüm bilinen lokasyonları sabit sırada döndür (eksikler 0) — kampüs/blok listesi tam görünsün
  const locationCount = new Map(
    byLocation.rows.map((r) => [
      r.location,
      { total: Number(r.count), open: Number(r.open_count) },
    ]),
  );
  const byLocationOrdered: Array<{ location: string; total: number; open: number }> =
    ALL_TICKET_LOCATIONS.map((loc) => ({
      location: loc,
      total: locationCount.get(loc)?.total ?? 0,
      open: locationCount.get(loc)?.open ?? 0,
    }));
  // Bilinmeyen enum değerleri varsa ekle
  for (const row of byLocation.rows) {
    if (!ALL_TICKET_LOCATIONS.includes(row.location as TicketLocation)) {
      byLocationOrdered.push({
        location: row.location,
        total: Number(row.count),
        open: Number(row.open_count),
      });
    }
  }
  byLocationOrdered.sort((a, b) => {
    if (b.total !== a.total) return b.total - a.total;
    const ai = ALL_TICKET_LOCATIONS.indexOf(a.location as TicketLocation);
    const bi = ALL_TICKET_LOCATIONS.indexOf(b.location as TicketLocation);
    return (ai < 0 ? 999 : ai) - (bi < 0 ? 999 : bi);
  });

  // Dönemde kaydı olanlar önce; kayıt yoksa tüm bilinen lokasyonlar etiketleriyle listelenir
  const byLocationVisible =
    byLocationOrdered.some((r) => r.total > 0)
      ? byLocationOrdered.filter((r) => r.total > 0)
      : byLocationOrdered.filter((r) => r.location !== 'DIGER');

  return {
    period,
    days: days ?? 30,
    summary: {
      total,
      open,
      closed: statusMap.cozuldu,
      reopened: statusMap.sorun_devam,
    },
    byLocation: byLocationVisible,
    byStatus: statusMap,
    bySource: Object.fromEntries(
      bySource.rows.map((r) => [r.source_type, Number(r.count)]),
    ),
    byUser: byUser.rows.map((r) => ({
      userId: r.user_id,
      fullName: r.full_name,
      total: Number(r.total),
      open: Number(r.open_count),
      closed: Number(r.closed_count),
    })),
    timeline: recent.rows.map((r) => ({
      day: r.day,
      opened: Number(r.opened),
      closed: Number(r.closed),
    })),
    /** Geriye uyumluluk */
    last7Days: recent.rows.map((r) => ({
      day: r.day,
      opened: Number(r.opened),
      closed: Number(r.closed),
    })),
    topRooms: topRooms.rows.map((r) => ({
      room: r.room,
      location: r.location,
      count: Number(r.count),
    })),
  };
}
