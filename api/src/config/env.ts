import dotenv from 'dotenv';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
dotenv.config({ path: path.resolve(__dirname, '../../../.env') });
dotenv.config();

function required(name: string, fallback?: string): string {
  const value = process.env[name] ?? fallback;
  if (!value) {
    throw new Error(`Eksik ortam değişkeni: ${name}`);
  }
  return value;
}

export const env = {
  NODE_ENV: process.env.NODE_ENV ?? 'development',
  API_PORT: Number(process.env.API_PORT ?? 3001),
  API_HOST: process.env.API_HOST ?? '0.0.0.0',
  DATABASE_URL: required(
    'DATABASE_URL',
    'postgresql://itdestek:itdestek_sifre_degistir@localhost:5432/itdestek',
  ),
  JWT_SECRET: required('JWT_SECRET', 'dev_jwt_secret_degistirin'),
  JWT_EXPIRES_IN: process.env.JWT_EXPIRES_IN ?? '8h',
  CORS_ORIGIN: process.env.CORS_ORIGIN ?? 'http://localhost:5173',
  WHATSAPP_INTERNAL_SECRET: required(
    'WHATSAPP_INTERNAL_SECRET',
    'whatsapp_dahili_gizli_anahtar_degistirin',
  ),
  WHATSAPP_SERVICE_URL: process.env.WHATSAPP_SERVICE_URL ?? 'http://127.0.0.1:3002',
  APP_PUBLIC_URL: process.env.APP_PUBLIC_URL ?? 'http://localhost:5173',
  TICKET_PREFIX: process.env.TICKET_PREFIX ?? 'IT',
  UPLOAD_DIR: process.env.UPLOAD_DIR ?? path.resolve(__dirname, '../../../uploads'),

  SMTP_HOST: process.env.SMTP_HOST ?? '',
  SMTP_PORT: Number(process.env.SMTP_PORT ?? 465),
  SMTP_SECURE: String(process.env.SMTP_SECURE ?? 'true').toLowerCase() !== 'false',
  SMTP_USER: process.env.SMTP_USER ?? '',
  SMTP_PASS: process.env.SMTP_PASS ?? '',
  SMTP_FROM: process.env.SMTP_FROM ?? process.env.SMTP_USER ?? '',
  ESCALATION_EMAIL: process.env.ESCALATION_EMAIL ?? 'btdestek@final.edu.tr',
  STALE_TICKET_HOURS: Number(process.env.STALE_TICKET_HOURS ?? 12),
  TEAM_REMIND_MINUTES: Number(process.env.TEAM_REMIND_MINUTES ?? 2),
};
