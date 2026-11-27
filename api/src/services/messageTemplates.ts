import { env } from '../config/env.js';

export function ticketLink(ticketId: string) {
  return `${env.APP_PUBLIC_URL}/tickets/${ticketId}`;
}

export function formatSourceAckMessage(params: { ticketNumber: string }) {
  return [
    `TR: Talebiniz alınmıştır. Talep no: ${params.ticketNumber}`,
    `EN: Your request has been received. Ticket no: ${params.ticketNumber}`,
  ].join('\n');
}

export function formatSourceAssignedAckMessage(params: {
  assigneeName: string;
  ticketNumber?: string;
}) {
  const name = params.assigneeName.trim() || '—';
  const ticketLine = params.ticketNumber
    ? [`TR Talep no / EN Ticket no: ${params.ticketNumber}`]
    : [];
  return [
    `TR: Talebiniz işleme alınmıştır. Atanan personel: "${name}"`,
    `EN: Your request is being processed. Assigned staff: "${name}"`,
    ...ticketLine,
  ].join('\n');
}

export function formatTeamNotifyMessage(params: {
  ticketNumber: string;
  summary: string;
  senderName: string;
  location?: string | null;
  ticketId: string;
}) {
  const link = ticketLink(params.ticketId);
  const locTr = params.location ? `Lokasyon: ${params.location}` : null;
  const locEn = params.location ? `Location: ${params.location}` : null;

  return [
    `🛠️ Yeni destek kaydı / New support ticket: ${params.ticketNumber}`,
    `TR Özet: ${params.summary}`,
    `EN Summary: ${params.summary}`,
    locTr,
    locEn,
    `TR Gönderen: ${params.senderName}`,
    `EN Sender: ${params.senderName}`,
    `Panel: ${link}`,
    '',
    'TR: Üstlenmek için bu mesaja başparmak (👍) koyun.',
    'EN: React with a thumbs up (👍) on this message to claim it.',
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
    `TR: Bu talep hâlâ üstlenilmedi. Lütfen 👍 koyarak üstlenin.`,
    `EN: This ticket is still unclaimed. Please react with 👍 to claim it.`,
    `TR Özet / EN Summary: ${params.summary}`,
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
    `Merhaba ${params.assigneeName},`,
    '',
    `TR: Size bir destek talebi atandı.`,
    `EN: A support ticket has been assigned to you.`,
    '',
    `Ticket: ${params.ticketNumber}`,
    `TR Özet / EN Summary: ${params.summary}`,
    params.actorName
      ? `TR Atayan / EN Assigned by: ${params.actorName}`
      : null,
    `Panel: ${link}`,
    '',
    'IT Destek / IT Support',
  ]
    .filter((line) => line !== null)
    .join('\n');

  const html = `
    <p>Merhaba <strong>${escapeHtml(params.assigneeName)}</strong>,</p>
    <p><strong>TR:</strong> Size bir destek talebi atandı.<br/>
    <strong>EN:</strong> A support ticket has been assigned to you.</p>
    <p>
      <strong>Ticket:</strong> ${escapeHtml(params.ticketNumber)}<br/>
      <strong>TR Özet / EN Summary:</strong> ${escapeHtml(params.summary)}
      ${
        params.actorName
          ? `<br/><strong>TR Atayan / EN Assigned by:</strong> ${escapeHtml(params.actorName)}`
          : ''
      }
    </p>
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
    `TR: Açık destek talebinde ${params.hours} saattir personel işlemi yok.`,
    `EN: No staff action on this open ticket for ${params.hours} hours.`,
    '',
    `Ticket: ${params.ticketNumber}`,
    `TR Durum / EN Status: ${params.status}`,
    `TR Özet / EN Summary: ${params.summary}`,
    `TR Sorumlu / EN Assignee: ${params.assigneeName || 'Atanmadı / Unassigned'}`,
    `Panel: ${link}`,
    '',
    'IT Destek / IT Support',
  ].join('\n');

  const html = `
    <p><strong>TR:</strong> Açık destek talebinde ${params.hours} saattir personel işlemi yok.<br/>
    <strong>EN:</strong> No staff action on this open ticket for ${params.hours} hours.</p>
    <p>
      <strong>Ticket:</strong> ${escapeHtml(params.ticketNumber)}<br/>
      <strong>TR Durum / EN Status:</strong> ${escapeHtml(params.status)}<br/>
      <strong>TR Özet / EN Summary:</strong> ${escapeHtml(params.summary)}<br/>
      <strong>TR Sorumlu / EN Assignee:</strong> ${escapeHtml(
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
