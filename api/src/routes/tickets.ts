import { Router } from 'express';
import path from 'node:path';
import fs from 'node:fs';
import { z } from 'zod';
import { requireAuth, requireRole } from '../middleware/auth.js';
import {
  addNote,
  assignTicket,
  claimTicket,
  createManualTicket,
  deleteTicket,
  getAssignableTargets,
  getDashboardStats,
  getTicketDetail,
  getTicketReport,
  listTickets,
  updateTicketLocation,
  updateTicketStatus,
} from '../services/ticketService.js';
import type { TicketStatus } from '../types.js';
import { env } from '../config/env.js';
import {
  ALL_TICKET_LOCATIONS,
  CAMPUS_DEFS,
  KNOWN_LOCATION_LABELS,
  OFFICE_DEFS,
  type TicketLocation,
} from '../utils/itMatcher.js';

const locationEnum = z.enum([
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
]);

const router = Router();
router.use(requireAuth);

router.get('/stats', async (_req, res) => {
  const stats = await getDashboardStats();
  res.json(stats);
});

router.get('/report', requireRole('admin'), async (req, res) => {
  const period =
    typeof req.query.period === 'string' ? req.query.period : undefined;
  const report = await getTicketReport(period);
  res.json(report);
});

router.get('/locations', async (_req, res) => {
  res.json({
    locations: KNOWN_LOCATION_LABELS,
    campuses: CAMPUS_DEFS.map((c) => ({
      id: c.id,
      labelTr: c.labelTr,
      labelEn: c.labelEn,
    })),
    offices: OFFICE_DEFS.map((c) => ({
      id: c.id,
      labelTr: c.labelTr,
      labelEn: c.labelEn,
    })),
    all: ALL_TICKET_LOCATIONS,
  });
});

router.get('/assignables', async (_req, res) => {
  const targets = await getAssignableTargets();
  res.json(targets);
});

router.get('/', async (req, res) => {
  const filter = typeof req.query.filter === 'string' ? req.query.filter : undefined;
  const q = typeof req.query.q === 'string' ? req.query.q : undefined;
  const location = typeof req.query.location === 'string' ? req.query.location : undefined;
  const status = typeof req.query.status === 'string' ? req.query.status : undefined;
  const agingRaw = typeof req.query.agingHours === 'string' ? Number(req.query.agingHours) : undefined;
  const agingHours =
    agingRaw && Number.isFinite(agingRaw) && agingRaw > 0 ? Math.floor(agingRaw) : undefined;
  const tickets = await listTickets({
    filter,
    q,
    location,
    status,
    agingHours,
    userId: req.user!.id,
  });
  res.json({ tickets });
});

const createSchema = z.object({
  summary: z.string().max(200).optional().default(''),
  detail: z.string().min(3),
  location: locationEnum.optional().default('DIGER'),
  locationText: z.string().optional(),
  workDone: z.string().optional(),
  status: z.enum(['yeni', 'islemde', 'cozuldu']).optional(),
});

router.post('/', async (req, res) => {
  const parsed = createSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ error: 'Geçersiz kayıt bilgileri.' });
  }
  const result = await createManualTicket({
    userId: req.user!.id,
    userName: req.user!.fullName,
    summary: parsed.data.summary,
    detail: parsed.data.detail,
    location: parsed.data.location as TicketLocation,
    locationText: parsed.data.locationText,
    workDone: parsed.data.workDone,
    status: parsed.data.status,
  });
  if (!result.ok) return res.status(result.code).json({ error: result.error });
  res.status(201).json({ ticket: result.ticket });
});

router.get('/:id', async (req, res) => {
  const ticket = await getTicketDetail(req.params.id);
  if (!ticket) return res.status(404).json({ error: 'Kayıt bulunamadı.' });
  res.json({ ticket });
});

router.post('/:id/claim', async (req, res) => {
  const result = await claimTicket(req.params.id, req.user!.id);
  if (!result.ok) return res.status(result.code).json({ error: result.error });
  res.json({ ticket: result.ticket });
});

const assignSchema = z.object({
  assigneeId: z.string().uuid().nullable().optional(),
  groupId: z.string().uuid().nullable().optional(),
});

router.post('/:id/assign', async (req, res) => {
  const parsed = assignSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ error: 'Geçersiz atama bilgisi.' });
  }
  const result = await assignTicket({
    ticketId: req.params.id,
    actorId: req.user!.id,
    assigneeId: parsed.data.assigneeId,
    groupId: parsed.data.groupId,
  });
  if (!result.ok) return res.status(result.code).json({ error: result.error });
  const ticket = await getTicketDetail(req.params.id);
  res.json({ ticket });
});

const statusSchema = z.object({
  status: z.enum(['yeni', 'islemde', 'beklemede', 'cozuldu', 'sorun_devam']),
  note: z.string().optional(),
  workDone: z.string().optional(),
  location: locationEnum.optional(),
  locationText: z.string().optional(),
});

router.patch('/:id/status', async (req, res) => {
  const parsed = statusSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ error: 'Geçersiz durum.' });
  }
  const result = await updateTicketStatus({
    ticketId: req.params.id,
    userId: req.user!.id,
    status: parsed.data.status as TicketStatus,
    note: parsed.data.note,
    workDone: parsed.data.workDone,
    location: parsed.data.location as TicketLocation | undefined,
    locationText: parsed.data.locationText,
  });
  if (!result.ok) return res.status(result.code).json({ error: result.error });
  res.json({ ticket: result.ticket });
});

const locationSchema = z.object({
  locationText: z.string().min(1),
});

router.patch('/:id/location', async (req, res) => {
  const parsed = locationSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ error: 'Lokasyon yazın (ör. AS 120, CR120).' });
  }
  const result = await updateTicketLocation(
    req.params.id,
    req.user!.id,
    parsed.data.locationText,
  );
  if (!result.ok) return res.status(result.code).json({ error: result.error });
  res.json({ ticket: result.ticket });
});

const noteSchema = z.object({
  note: z.string().min(1),
  locationText: z.string().optional(),
});

router.post('/:id/notes', async (req, res) => {
  const parsed = noteSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ error: 'Not gerekli.' });
  }
  const result = await addNote(
    req.params.id,
    req.user!.id,
    parsed.data.note,
    parsed.data.locationText,
  );
  if (!result.ok) return res.status(result.code).json({ error: result.error });
  res.json({ ok: true });
});

router.get('/:id/attachment', async (req, res) => {
  const ticket = await getTicketDetail(req.params.id);
  if (!ticket) return res.status(404).json({ error: 'Kayıt bulunamadı.' });
  const attachmentStatus = String(ticket.attachment_status ?? '');
  const attachmentPath = ticket.attachment_path ? String(ticket.attachment_path) : '';
  if (attachmentStatus !== 'hazir' || !attachmentPath) {
    return res.status(404).json({ error: 'Ek bulunamadı veya indirilemedi.' });
  }

  const filePath = path.isAbsolute(attachmentPath)
    ? attachmentPath
    : path.join(env.UPLOAD_DIR, attachmentPath);

  if (!fs.existsSync(filePath)) {
    return res.status(404).json({ error: 'Ek dosyası sunucuda yok.' });
  }

  res.download(filePath, String(ticket.attachment_filename || 'ek'));
});

router.delete('/:id', requireRole('admin'), async (req, res) => {
  const result = await deleteTicket(req.params.id);
  if (!result.ok) return res.status(result.code).json({ error: result.error });

  if (result.attachmentPath) {
    const filePath = path.isAbsolute(result.attachmentPath)
      ? result.attachmentPath
      : path.join(env.UPLOAD_DIR, result.attachmentPath);
    try {
      if (fs.existsSync(filePath)) fs.unlinkSync(filePath);
    } catch {
      // Dosya silinemese de kayıt silindi
    }
  }

  res.json({ ok: true, ticketNumber: result.ticketNumber });
});

export default router;
