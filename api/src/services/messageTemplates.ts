import { env } from '../config/env.js';

export function ticketLink(ticketId: string) {
  return `${env.APP_PUBLIC_URL}/tickets/${ticketId}`;
}

export function tasksLink() {
  return `${env.APP_PUBLIC_URL}/tasks`;
}

export function formatSourceAssignedAckMessage(params: {
  assigneeName: string;
  ticketNumber?: string;
}) {
  const name = params.assigneeName.trim() || '—';
  return [
    `Talebiniz işleme alınmıştır (işlemde) / Your request is being processed (in progress)`,
    `Atanan personel / Assigned staff: ${name}`,
    params.ticketNumber
      ? `Talep no / Ticket no: ${params.ticketNumber}`
      : null,
  ]
    .filter((line): line is string => Boolean(line))
    .join('\n');
}

export function formatTeamNotifyMessage(params: {
  ticketNumber: string;
  summary: string;
  senderName: string;
  location?: string | null;
  ticketId: string;
}) {
  const link = ticketLink(params.ticketId);

  return [
    `🛠️ Yeni destek kaydı / New support ticket: ${params.ticketNumber}`,
    `Özet / Summary: ${params.summary}`,
    params.location ? `Lokasyon / Location: ${params.location}` : null,
    `Gönderen / Sender: ${params.senderName}`,
    `Panel: ${link}`,
    '',
    'Üstlenmek için bu mesaja 👍 koyun / React with 👍 on this message to claim it.',
  ]
    .filter((line) => line !== null && line !== undefined)
    .join('\n');
}

export function formatTeamRemindMessage(params: {
  ticketNumber: string;
  summary: string;
  ticketId: string;
}) {
  const link = ticketLink(params.ticketId);
  return [
    `⏰ Hatırlatma / Reminder: ${params.ticketNumber}`,
    `Bu talep hâlâ üstlenilmedi. Lütfen 👍 koyarak üstlenin / This ticket is still unclaimed. Please react with 👍 to claim it.`,
    `Özet / Summary: ${params.summary}`,
    `Panel: ${link}`,
  ].join('\n');
}

export function formatAssignmentEmail(params: {
  ticketNumber: string;
  summary: string;
  ticketId: string;
  assigneeName: string;
  actorName?: string | null;
}) {
  const link = ticketLink(params.ticketId);
  const subject = `[IT] Size atandı / Assigned to you: ${params.ticketNumber}`;
  const text = [
    `Merhaba / Hello ${params.assigneeName},`,
    '',
    `Size bir destek talebi atandı / A support ticket has been assigned to you.`,
    '',
    `Talep no / Ticket no: ${params.ticketNumber}`,
    `Özet / Summary: ${params.summary}`,
    params.actorName ? `Atayan / Assigned by: ${params.actorName}` : null,
    `Panel: ${link}`,
    '',
    'IT Destek / IT Support',
  ]
    .filter((line) => line !== null)
    .join('\n');

  const html = `
    <p>Merhaba / Hello <strong>${escapeHtml(params.assigneeName)}</strong>,</p>
    <p>Size bir destek talebi atandı / A support ticket has been assigned to you.</p>
    <p>
      <strong>Talep no / Ticket no:</strong> ${escapeHtml(params.ticketNumber)}<br/>
      <strong>Özet / Summary:</strong> ${escapeHtml(params.summary)}
      ${
        params.actorName
          ? `<br/><strong>Atayan / Assigned by:</strong> ${escapeHtml(params.actorName)}`
          : ''
      }
    </p>
    <p><a href="${escapeHtml(link)}">Panel</a></p>
  `;

  return { subject, text, html };
}

export function formatGroupAssignmentEmail(params: {
  ticketNumber: string;
  summary: string;
  ticketId: string;
  groupName: string;
  actorName?: string | null;
}) {
  const link = ticketLink(params.ticketId);
  const subject = `[IT] Grubunuza atandı / Assigned to your group: ${params.ticketNumber}`;
  const text = [
    `Merhaba / Hello,`,
    '',
    `"${params.groupName}" grubuna bir destek talebi atandı / A support ticket was assigned to the "${params.groupName}" group.`,
    '',
    `Talep no / Ticket no: ${params.ticketNumber}`,
    `Özet / Summary: ${params.summary}`,
    `Grup / Group: ${params.groupName}`,
    params.actorName ? `Atayan / Assigned by: ${params.actorName}` : null,
    `Panel: ${link}`,
    '',
    'IT Destek / IT Support',
  ]
    .filter((line) => line !== null)
    .join('\n');

  const html = `
    <p>Merhaba / Hello,</p>
    <p><strong>${escapeHtml(params.groupName)}</strong> grubuna bir destek talebi atandı /
    A support ticket was assigned to the <strong>${escapeHtml(params.groupName)}</strong> group.</p>
    <p>
      <strong>Talep no / Ticket no:</strong> ${escapeHtml(params.ticketNumber)}<br/>
      <strong>Özet / Summary:</strong> ${escapeHtml(params.summary)}<br/>
      <strong>Grup / Group:</strong> ${escapeHtml(params.groupName)}
      ${
        params.actorName
          ? `<br/><strong>Atayan / Assigned by:</strong> ${escapeHtml(params.actorName)}`
          : ''
      }
    </p>
    <p><a href="${escapeHtml(link)}">Panel</a></p>
  `;

  return { subject, text, html };
}

export function formatWhatsappDisconnectEmail(params: {
  reason?: string | null;
  connectedPhone?: string | null;
  panelUrl?: string;
}) {
  const when = new Date().toLocaleString('tr-TR', { timeZone: 'Europe/Nicosia' });
  const reason = (params.reason || '').trim() || 'bilinmiyor / unknown';
  const phone = params.connectedPhone?.trim() || '—';
  const panel = params.panelUrl || env.APP_PUBLIC_URL;
  const subject = `[IT] WhatsApp bağlantısı koptu / WhatsApp disconnected`;
  const text = [
    `WhatsApp bağlantısı koptu / WhatsApp connection dropped`,
    '',
    `Zaman / Time: ${when}`,
    `Telefon / Phone: ${phone}`,
    `Neden / Reason: ${reason}`,
    `Panel: ${panel}/whatsapp`,
    '',
    'Sistem otomatik yeniden bağlanmayı deniyor (IP/failover sonrası).',
    'The system will try to reconnect automatically after IP/failover.',
    'Gerekirse panelden Bağlan / If needed, use Connect in the panel.',
    '',
    'IT Destek / IT Support',
  ].join('\n');

  const html = `
    <p><strong>WhatsApp bağlantısı koptu / WhatsApp connection dropped</strong></p>
    <p>
      <strong>Zaman / Time:</strong> ${escapeHtml(when)}<br/>
      <strong>Telefon / Phone:</strong> ${escapeHtml(phone)}<br/>
      <strong>Neden / Reason:</strong> ${escapeHtml(reason)}
    </p>
    <p>Sistem otomatik yeniden bağlanmayı deniyor (IP/failover sonrası).<br/>
    The system will try to reconnect automatically after IP/failover.</p>
    <p><a href="${escapeHtml(`${panel}/whatsapp`)}">WhatsApp paneli / WhatsApp panel</a></p>
  `;

  return { subject, text, html };
}

export function formatTaskAssignmentEmail(params: {
  title: string;
  description?: string | null;
  assigneeName: string;
  actorName?: string | null;
  priority?: string | null;
}) {
  const link = tasksLink();
  const subject = `[IT] Size görev atandı / Task assigned to you: ${params.title}`;
  const desc = (params.description || '').trim();
  const descPreview =
    desc.length > 500 ? `${desc.slice(0, 500)}…` : desc;
  const text = [
    `Merhaba / Hello ${params.assigneeName},`,
    '',
    `Size yeni bir görev atandı / A new task has been assigned to you.`,
    '',
    `Görev / Task: ${params.title}`,
    params.priority ? `Öncelik / Priority: ${params.priority}` : null,
    params.actorName ? `Atayan / Assigned by: ${params.actorName}` : null,
    descPreview ? `Açıklama / Description: ${descPreview}` : null,
    `Panel: ${link}`,
    '',
    'IT Destek / IT Support',
  ]
    .filter((line) => line !== null)
    .join('\n');

  const html = `
    <p>Merhaba / Hello <strong>${escapeHtml(params.assigneeName)}</strong>,</p>
    <p>Size yeni bir görev atandı / A new task has been assigned to you.</p>
    <p>
      <strong>Görev / Task:</strong> ${escapeHtml(params.title)}
      ${
        params.priority
          ? `<br/><strong>Öncelik / Priority:</strong> ${escapeHtml(params.priority)}`
          : ''
      }
      ${
        params.actorName
          ? `<br/><strong>Atayan / Assigned by:</strong> ${escapeHtml(params.actorName)}`
          : ''
      }
    </p>
    ${
      descPreview
        ? `<p><strong>Açıklama / Description:</strong><br/>${escapeHtml(descPreview).replace(/\n/g, '<br/>')}</p>`
        : ''
    }
    <p><a href="${escapeHtml(link)}">Yapılacaklar / To-do list</a></p>
  `;

  return { subject, text, html };
}

export function formatNoteAddedEmail(params: {
  ticketNumber: string;
  summary: string;
  ticketId: string;
  note: string;
  actorName?: string | null;
  status?: string | null;
}) {
  const link = ticketLink(params.ticketId);
  const subject = `[IT] Yeni not / New note: ${params.ticketNumber}`;
  const notePreview =
    params.note.length > 500 ? `${params.note.slice(0, 500)}…` : params.note;
  const text = [
    `Atandığınız talebe yeni bir not eklendi / A new note was added to a ticket assigned to you.`,
    '',
    `Talep no / Ticket no: ${params.ticketNumber}`,
    `Özet / Summary: ${params.summary}`,
    params.status ? `Durum / Status: ${params.status}` : null,
    params.actorName ? `Notu ekleyen / Added by: ${params.actorName}` : null,
    '',
    `Not / Note:`,
    notePreview,
    '',
    `Panel: ${link}`,
    '',
    'IT Destek / IT Support',
  ]
    .filter((line) => line !== null)
    .join('\n');

  const html = `
    <p>Atandığınız talebe yeni bir not eklendi / A new note was added to a ticket assigned to you.</p>
    <p>
      <strong>Talep no / Ticket no:</strong> ${escapeHtml(params.ticketNumber)}<br/>
      <strong>Özet / Summary:</strong> ${escapeHtml(params.summary)}
      ${
        params.status
          ? `<br/><strong>Durum / Status:</strong> ${escapeHtml(params.status)}`
          : ''
      }
      ${
        params.actorName
          ? `<br/><strong>Notu ekleyen / Added by:</strong> ${escapeHtml(params.actorName)}`
          : ''
      }
    </p>
    <p><strong>Not / Note:</strong><br/>${escapeHtml(notePreview).replace(/\n/g, '<br/>')}</p>
    <p><a href="${escapeHtml(link)}">Panel</a></p>
  `;

  return { subject, text, html };
}

export function formatStaleTicketEmail(params: {
  ticketNumber: string;
  summary: string;
  ticketId: string;
  status: string;
  assigneeName?: string | null;
  hours: number;
}) {
  const link = ticketLink(params.ticketId);
  const subject = `[IT] ${params.hours}s işlem yok / No action ${params.hours}h: ${params.ticketNumber}`;
  const text = [
    `Açık destek talebinde ${params.hours} saattir personel işlemi yok / No staff action on this open ticket for ${params.hours} hours.`,
    '',
    `Talep no / Ticket no: ${params.ticketNumber}`,
    `Durum / Status: ${params.status}`,
    `Özet / Summary: ${params.summary}`,
    `Sorumlu / Assignee: ${params.assigneeName || 'Atanmadı / Unassigned'}`,
    `Panel: ${link}`,
    '',
    'IT Destek / IT Support',
  ].join('\n');

  const html = `
    <p>Açık destek talebinde ${params.hours} saattir personel işlemi yok / No staff action on this open ticket for ${params.hours} hours.</p>
    <p>
      <strong>Talep no / Ticket no:</strong> ${escapeHtml(params.ticketNumber)}<br/>
      <strong>Durum / Status:</strong> ${escapeHtml(params.status)}<br/>
      <strong>Özet / Summary:</strong> ${escapeHtml(params.summary)}<br/>
      <strong>Sorumlu / Assignee:</strong> ${escapeHtml(
        params.assigneeName || 'Atanmadı / Unassigned',
      )}
    </p>
    <p><a href="${escapeHtml(link)}">Panel</a></p>
  `;

  return { subject, text, html };
}

function escapeHtml(value: string) {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}
