import nodemailer, { type Transporter } from 'nodemailer';
import { env } from '../config/env.js';

let transporter: Transporter | null = null;

function getTransporter() {
  if (!env.SMTP_HOST || !env.SMTP_USER || !env.SMTP_PASS) {
    return null;
  }
  if (!transporter) {
    transporter = nodemailer.createTransport({
      host: env.SMTP_HOST,
      port: env.SMTP_PORT,
      secure: env.SMTP_SECURE,
      auth: {
        user: env.SMTP_USER,
        pass: env.SMTP_PASS,
      },
    });
  }
  return transporter;
}

export function isEmailConfigured() {
  return Boolean(env.SMTP_HOST && env.SMTP_USER && env.SMTP_PASS);
}

export async function sendMail(params: {
  to: string | string[];
  subject: string;
  text: string;
  html?: string;
}) {
  const tx = getTransporter();
  if (!tx) {
    console.warn('[mail] SMTP yapılandırılmadı; e-posta atlandı:', params.subject);
    return { ok: false as const, skipped: true as const };
  }

  const recipients = Array.isArray(params.to)
    ? [...new Set(params.to.filter(Boolean))]
    : [params.to].filter(Boolean);

  if (!recipients.length) {
    return { ok: false as const, skipped: true as const, reason: 'no_recipients' as const };
  }

  try {
    await tx.sendMail({
      from: env.SMTP_FROM || env.SMTP_USER,
      to: recipients.join(', '),
      subject: params.subject,
      text: params.text,
      html: params.html,
    });
    console.log(`[mail] gönderildi → ${recipients.join(', ')} | ${params.subject}`);
    return { ok: true as const };
  } catch (err) {
    console.error('[mail] gönderilemedi:', (err as Error).message);
    return { ok: false as const, error: (err as Error).message };
  }
}
