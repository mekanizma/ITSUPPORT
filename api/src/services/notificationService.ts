import { query } from '../db/pool.js';
import { env } from '../config/env.js';
import { sendMail, isEmailConfigured } from './emailService.js';
import {
  formatAssignmentEmail,
  formatGroupAssignmentEmail,
  formatNoteAddedEmail,
  formatSourceAssignedAckMessage,
  formatStaleTicketEmail,
  formatTaskAssignmentEmail,
  formatTeamRemindMessage,
  formatWhatsappDisconnectEmail,
} from './messageTemplates.js';

async function waFetch(path: string, init?: RequestInit) {
  const res = await fetch(`${env.WHATSAPP_SERVICE_URL}${path}`, {
    ...init,
    headers: {
      'Content-Type': 'application/json',
      'x-internal-secret': env.WHATSAPP_INTERNAL_SECRET,
      ...(init?.headers ?? {}),
    },
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error((data as { error?: string }).error || `WhatsApp ${res.status}`);
  }
  return data;
}

export async function markStaffAction(ticketId: string) {
  await query(
    `UPDATE tickets
     SET last_staff_action_at = NOW(),
         updated_at = NOW()
     WHERE id = $1`,
    [ticketId],
  );
}

export async function notifyAssigneeAssigned(params: {
  ticketId: string;
  ticketNumber: string;
  summary: string;
  assigneeId: string;
  actorName?: string | null;
}) {
  const user = await query<{ email: string; full_name: string }>(
    `SELECT email, full_name FROM users WHERE id = $1 AND is_active = TRUE`,
    [params.assigneeId],
  );
  if (!user.rows[0]?.email) return;

  const mail = formatAssignmentEmail({
    ticketNumber: params.ticketNumber,
    summary: params.summary,
    ticketId: params.ticketId,
    assigneeName: user.rows[0].full_name,
    actorName: params.actorName,
  });

  await sendMail({
    to: user.rows[0].email,
    subject: mail.subject,
    text: mail.text,
    html: mail.html,
  });
}

/** Panelden gruba atanınca gruptaki tüm aktif üyelere e-posta. */
export async function notifyGroupAssigned(params: {
  ticketId: string;
  ticketNumber: string;
  summary: string;
  groupId: string;
  groupName: string;
  actorName?: string | null;
}) {
  if (!isEmailConfigured()) {
    console.warn('[mail] SMTP yok; grup atama e-postası atlandı');
    return { sent: 0 };
  }

  const members = await query<{ email: string; full_name: string }>(
    `SELECT u.email, u.full_name
     FROM user_group_members m
     JOIN users u ON u.id = m.user_id
     WHERE m.group_id = $1
       AND u.is_active = TRUE
       AND u.email IS NOT NULL
       AND btrim(u.email) <> ''`,
    [params.groupId],
  );

  const emails = [
    ...new Set(members.rows.map((m) => m.email.trim()).filter(Boolean)),
  ];
  if (!emails.length) {
    console.warn(
      `[mail] grup atama: üyede e-posta yok group=${params.groupName}`,
    );
    return { sent: 0 };
  }

  const mail = formatGroupAssignmentEmail({
    ticketNumber: params.ticketNumber,
    summary: params.summary,
    ticketId: params.ticketId,
    groupName: params.groupName,
    actorName: params.actorName,
  });

  const result = await sendMail({
    to: emails,
    subject: mail.subject,
    text: mail.text,
    html: mail.html,
  });

  return { sent: result.ok ? emails.length : 0 };
}

/** Yapılacaklar: görevi başkasına atayınca e-posta. */
export async function notifyTaskAssigned(params: {
  taskId: string;
  title: string;
  description?: string | null;
  priority?: string | null;
  assigneeId: string;
  actorId: string;
  actorName?: string | null;
}) {
  if (params.assigneeId === params.actorId) return { sent: false as const };
  if (!isEmailConfigured()) {
    console.warn('[mail] SMTP yok; görev atama e-postası atlandı');
    return { sent: false as const };
  }

  const user = await query<{ email: string; full_name: string }>(
    `SELECT email, full_name FROM users
     WHERE id = $1 AND is_active = TRUE
       AND email IS NOT NULL AND btrim(email) <> ''`,
    [params.assigneeId],
  );
  if (!user.rows[0]?.email) {
    console.warn(`[mail] görev atama: e-posta yok user=${params.assigneeId}`);
    return { sent: false as const };
  }

  const mail = formatTaskAssignmentEmail({
    title: params.title,
    description: params.description,
    priority: params.priority,
    assigneeName: user.rows[0].full_name,
    actorName: params.actorName,
  });

  const result = await sendMail({
    to: user.rows[0].email,
    subject: mail.subject,
    text: mail.text,
    html: mail.html,
  });

  return { sent: Boolean(result.ok) };
}

/**
 * Talebe başkası not ekleyince atanmış kullanıcıya veya gruba e-posta.
 * Durum fark etmeksizin (çözülmüş dahil) çalışır; notu ekleyen kişiye gitmez.
 */
export async function notifyAssigneesNoteAdded(params: {
  ticketId: string;
  actorId: string;
  note: string;
}) {
  if (!isEmailConfigured()) {
    console.warn('[mail] SMTP yok; not bildirimi atlandı');
    return { sent: 0 };
  }

  const ticket = await query<{
    ticket_number: string;
    summary: string;
    status: string;
    assignee_id: string | null;
    assignee_group_id: string | null;
  }>(
    `SELECT ticket_number, summary, status::text AS status,
            assignee_id, assignee_group_id
     FROM tickets WHERE id = $1`,
    [params.ticketId],
  );
  const row = ticket.rows[0];
  if (!row) return { sent: 0 };
  if (!row.assignee_id && !row.assignee_group_id) return { sent: 0 };

  const actor = await query<{ full_name: string }>(
    `SELECT full_name FROM users WHERE id = $1`,
    [params.actorId],
  );
  const actorName = actor.rows[0]?.full_name || null;

  let recipients: Array<{ email: string }> = [];
  if (row.assignee_id) {
    // Notu atanmış kişi kendisi eklediyse bildirim yok
    if (row.assignee_id === params.actorId) return { sent: 0 };
    const user = await query<{ email: string }>(
      `SELECT email FROM users
       WHERE id = $1 AND is_active = TRUE
         AND email IS NOT NULL AND btrim(email) <> ''`,
      [row.assignee_id],
    );
    recipients = user.rows;
  } else if (row.assignee_group_id) {
    const members = await query<{ email: string }>(
      `SELECT u.email
       FROM user_group_members m
       JOIN users u ON u.id = m.user_id
       WHERE m.group_id = $1
         AND u.id <> $2
         AND u.is_active = TRUE
         AND u.email IS NOT NULL
         AND btrim(u.email) <> ''`,
      [row.assignee_group_id, params.actorId],
    );
    recipients = members.rows;
  }

  const emails = [
    ...new Set(recipients.map((r) => r.email.trim()).filter(Boolean)),
  ];
  if (!emails.length) return { sent: 0 };

  const mail = formatNoteAddedEmail({
    ticketNumber: row.ticket_number,
    summary: row.summary,
    ticketId: params.ticketId,
    note: params.note,
    actorName,
    status: row.status,
  });

  const result = await sendMail({
    to: emails,
    subject: mail.subject,
    text: mail.text,
    html: mail.html,
  });

  return { sent: result.ok ? emails.length : 0 };
}

/** Aynı failover sırasında spam olmasın diye kısa debounce. */
let lastDisconnectEmailAt = 0;
const DISCONNECT_EMAIL_COOLDOWN_MS = Number(
  process.env.WA_DISCONNECT_EMAIL_COOLDOWN_MS ?? 10 * 60_000,
);

/** WhatsApp oturumu beklenmedik şekilde kopunca e-posta. */
export async function notifyWhatsappDisconnected(params: {
  reason?: string | null;
  connectedPhone?: string | null;
}) {
  if (!isEmailConfigured()) {
    console.warn('[mail] SMTP yok; WhatsApp kopma e-postası atlandı');
    return { sent: false as const };
  }

  const now = Date.now();
  if (now - lastDisconnectEmailAt < DISCONNECT_EMAIL_COOLDOWN_MS) {
    console.log('[mail] WhatsApp kopma e-postası debounce; atlandı');
    return { sent: false as const, skipped: true as const };
  }

  const admins = await query<{ email: string }>(
    `SELECT email FROM users
     WHERE role = 'admin' AND is_active = TRUE
       AND email IS NOT NULL AND btrim(email) <> ''`,
  );
  // Kopma bildirimi her durumda btdestek@final.edu.tr adresine gider.
  const emails = [
    ...new Set(
      [
        'btdestek@final.edu.tr',
        env.ESCALATION_EMAIL,
        ...admins.rows.map((a) => a.email.trim()),
      ].filter(Boolean),
    ),
  ];
  if (!emails.length) return { sent: false as const };

  const mail = formatWhatsappDisconnectEmail({
    reason: params.reason,
    connectedPhone: params.connectedPhone,
  });

  const result = await sendMail({
    to: emails,
    subject: mail.subject,
    text: mail.text,
    html: mail.html,
  });

  if (result.ok) lastDisconnectEmailAt = now;
  return { sent: Boolean(result.ok) };
}

/** WhatsApp kaynaklı talep panelden atanınca dinlenen gruba reply. */
export async function notifySourceGroupAssigned(params: {
  sourceType?: string | null;
  waMessageId?: string | null;
  sourceGroupId?: string | null;
  ticketNumber: string;
  assigneeName: string;
}) {
  const fromWhatsapp =
    params.sourceType === 'whatsapp' || Boolean(params.waMessageId);
  if (!fromWhatsapp || !params.sourceGroupId) return { sent: false as const };

  const text = formatSourceAssignedAckMessage({
    assigneeName: params.assigneeName,
    ticketNumber: params.ticketNumber,
  });

  await waFetch('/reply-to-message', {
    method: 'POST',
    body: JSON.stringify({
      groupId: params.sourceGroupId,
      quotedMessageId: params.waMessageId || null,
      text,
    }),
  });

  console.log(
    `[notify] kaynak gruba panel atama reply: ${params.ticketNumber} → ${params.assigneeName}`,
  );
  return { sent: true as const };
}

export async function processStaleTicketEmails() {
  if (!isEmailConfigured()) return { checked: 0, sent: 0 };

  const hours = env.STALE_TICKET_HOURS;
  const { rows } = await query<{
    id: string;
    ticket_number: string;
    summary: string;
    status: string;
    assignee_id: string | null;
    assignee_email: string | null;
    assignee_name: string | null;
  }>(
    `SELECT t.id, t.ticket_number, t.summary, t.status::text AS status,
            t.assignee_id,
            u.email AS assignee_email,
            u.full_name AS assignee_name
     FROM tickets t
     LEFT JOIN users u ON u.id = t.assignee_id
     WHERE t.status <> 'cozuldu'
       AND COALESCE(t.last_staff_action_at, t.opened_at) < NOW() - ($1 * INTERVAL '1 hour')
       AND (
         t.stale_reminder_sent_at IS NULL
         OR t.stale_reminder_sent_at < COALESCE(t.last_staff_action_at, t.opened_at)
       )
     ORDER BY COALESCE(t.last_staff_action_at, t.opened_at) ASC
     LIMIT 30`,
    [hours],
  );

  let sent = 0;
  for (const ticket of rows) {
    const mail = formatStaleTicketEmail({
      ticketNumber: ticket.ticket_number,
      summary: ticket.summary,
      ticketId: ticket.id,
      status: ticket.status,
      assigneeName: ticket.assignee_name,
      hours,
    });

    const to = [env.ESCALATION_EMAIL, ticket.assignee_email].filter(
      (v): v is string => Boolean(v),
    );

    const result = await sendMail({
      to,
      subject: mail.subject,
      text: mail.text,
      html: mail.html,
    });

    if (result.ok || result.skipped) {
      await query(
        `UPDATE tickets SET stale_reminder_sent_at = NOW(), updated_at = NOW() WHERE id = $1`,
        [ticket.id],
      );
      if (result.ok) sent += 1;
    }
  }

  return { checked: rows.length, sent };
}

export async function processTeamReminders() {
  const minutes = env.TEAM_REMIND_MINUTES;
  const { rows } = await query<{
    id: string;
    ticket_number: string;
    summary: string;
    team_group_id: string | null;
  }>(
    `SELECT t.id, t.ticket_number, t.summary, s.team_group_id
     FROM tickets t
     CROSS JOIN whatsapp_settings s
     WHERE s.id = 1
       AND s.team_group_enabled = TRUE
       AND s.team_group_id IS NOT NULL
       AND t.team_notify_wa_message_id IS NOT NULL
       AND t.team_notify_at IS NOT NULL
       AND t.assignee_id IS NULL
       AND t.status <> 'cozuldu'
       AND t.team_remind_sent_at IS NULL
       AND t.team_notify_at < NOW() - ($1 * INTERVAL '1 minute')
     ORDER BY t.team_notify_at ASC
     LIMIT 20`,
    [minutes],
  );

  let sent = 0;
  for (const ticket of rows) {
    if (!ticket.team_group_id) continue;
    const text = formatTeamRemindMessage({
      ticketNumber: ticket.ticket_number,
      summary: ticket.summary,
      ticketId: ticket.id,
    });

    try {
      const sentMsg = (await waFetch('/send-group-message', {
        method: 'POST',
        body: JSON.stringify({
          groupId: ticket.team_group_id,
          text,
        }),
      })) as { waMessageId?: string | null };

      // Hatırlatma mesajına 👍 konunca eski talep bulunsun diye notify msg id'yi güncelle.
      // (Eski SQL LIKE eşlemesi yeni talebi seçtiriyordu; id güncellemesi de şart.)
      const remindMsgId = sentMsg.waMessageId?.trim() || null;
      if (remindMsgId) {
        await query(
          `UPDATE tickets
           SET team_notify_wa_message_id = $1,
               team_remind_sent_at = NOW(),
               updated_at = NOW()
           WHERE id = $2
             AND assignee_id IS NULL
             AND status <> 'cozuldu'`,
          [remindMsgId, ticket.id],
        );
      } else {
        await query(
          `UPDATE tickets
           SET team_remind_sent_at = NOW(), updated_at = NOW()
           WHERE id = $1`,
          [ticket.id],
        );
      }
      sent += 1;
      console.log(
        `[notify] WA hatırlatma gönderildi ${ticket.ticket_number} msg=${remindMsgId || '-'}`,
      );
    } catch (err) {
      console.error(
        `[notify] WA hatırlatma başarısız ${ticket.ticket_number}:`,
        (err as Error).message,
      );
    }
  }

  return { checked: rows.length, sent };
}

export async function runNotificationJobs() {
  const { processWhatsappWatchdog } = await import('./whatsappWatchdogService.js');
  const [stale, remind, waWatch] = await Promise.all([
    processStaleTicketEmails().catch((err) => {
      console.error('[notify] stale job:', (err as Error).message);
      return { checked: 0, sent: 0 };
    }),
    processTeamReminders().catch((err) => {
      console.error('[notify] remind job:', (err as Error).message);
      return { checked: 0, sent: 0 };
    }),
    processWhatsappWatchdog().catch((err) => {
      console.error('[notify] wa-watchdog:', (err as Error).message);
      return { ok: false as const, action: 'error' as const };
    }),
  ]);
  return { stale, remind, waWatch };
}
