import dotenv from 'dotenv';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const projectRoot = path.resolve(__dirname, '../..');
dotenv.config({ path: path.resolve(projectRoot, '.env') });
dotenv.config();

function resolveFromRoot(value: string | undefined, fallback: string) {
  const raw = value || fallback;
  return path.isAbsolute(raw) ? raw : path.resolve(projectRoot, raw);
}

export const config = {
  PORT: Number(process.env.WHATSAPP_PORT ?? 3002),
  SESSION_PATH: resolveFromRoot(
    process.env.WHATSAPP_SESSION_PATH,
    'whatsapp-service/session',
  ),
  API_INTERNAL_URL: process.env.API_INTERNAL_URL ?? 'http://127.0.0.1:3001',
  INTERNAL_SECRET:
    process.env.WHATSAPP_INTERNAL_SECRET ?? 'whatsapp_dahili_gizli_anahtar_degistirin',
  UPLOAD_DIR: resolveFromRoot(process.env.UPLOAD_DIR, 'uploads'),
  CORS_ORIGIN: process.env.CORS_ORIGIN ?? 'http://localhost:5173,http://127.0.0.1:5173',
};
