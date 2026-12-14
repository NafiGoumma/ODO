// Belge sistemi uçları (Faz 9). Üç yönlendirici; oturum ve rol üst yönlendiricilerde denetlenir:
//   student  → /api/students/me/submissions   (Belgelerim)
//   advisor  → /api/danisman/documents        (gelen belgeler, inceleme, belge talepleri)
//   admin    → /api/admin/document-categories (kategoriler; başkan belge içeriklerini görmez — Q9.3)
const express = require('express');
const rateLimit = require('express-rate-limit');
const { z, validate, objectId, intString } = require('../validation');
const asyncHandler = require('../utils/asyncHandler');
const AppError = require('../utils/AppError');
const service = require('../services/documentService');
const { audit } = require('../services/auditService');

const validId = (id) => { if (!objectId.safeParse(id).success) throw new AppError('Geçersiz kimlik (ID)', 400); };
const ymd = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'tarih YYYY-AA-GG biçiminde olmalı').refine((v) => !Number.isNaN(Date.parse(v)), 'geçersiz tarih');
const uploadLimiter = rateLimit({ windowMs: 60000, limit: 10, skipFailedRequests: true, standardHeaders: true, legacyHeaders: false, keyGenerator: (req) => String(req.user._id), message: { message: 'Çok fazla yükleme. Bir dakika sonra tekrar deneyin.' } });

// Dosya her zaman ek olarak (attachment) ve türü sabit gönderilir; tarayıcı içeriği tahmin etmez
function sendFile(res, doc) {
  const data = Buffer.isBuffer(doc.data) ? doc.data : Buffer.from(doc.data.buffer);
  res.set({
    'Content-Type': doc.mime,
    'Content-Length': data.length,
    'Content-Disposition': `attachment; filename="belge"; filename*=UTF-8''${encodeURIComponent(doc.filename)}`,
    'Cache-Control': 'no-store',
    'X-Content-Type-Options': 'nosniff',
  });
  res.end(data);
}

/* ───────── Öğrenci ───────── */
const student = express.Router();
const submitBody = z.object({
  categoryId: objectId,
  requestId: objectId.optional(),
  fieldValues: z.record(z.string().regex(/^[a-z][a-z0-9_]{0,29}$/), z.string().max(300)).optional().default({}),
  filename: z.string().max(200).optional(),
  data: z.string().max(7_200_000),
}).strict();
student.get('/', asyncHandler(async (req, res) => res.json(await service.studentCenter(req.user))));
student.post('/', uploadLimiter, validate(submitBody), asyncHandler(async (req, res) => {
  const doc = await service.submit(req.user, req.valid.body);
  await audit(req, 'document.submit', 'DocumentSubmission', doc._id, { category: String(doc.category?._id || doc.category), size: doc.size });
  res.status(201).json({ submission: doc });
}));
student.get('/:id/file', asyncHandler(async (req, res) => {
  validId(req.params.id);
  sendFile(res, await service.ownFile(req.user, req.params.id));
}));
student.post('/:id/withdraw', asyncHandler(async (req, res) => {
  validId(req.params.id);
  await service.withdraw(req.user, req.params.id);
  await audit(req, 'document.withdraw', 'DocumentSubmission', req.params.id);
  res.json({ ok: true });
}));

/* ───────── Danışman ───────── */
const advisor = express.Router();
const listQuery = z.object({
  category: objectId.optional(), term: z.string().max(40).optional(), status: z.enum(['pending', 'reviewed', 'approved', 'rejected']).optional(),
  page: intString(1, 10000).optional(), limit: z.enum(['10', '20', '50']).transform(Number).optional(),
}).strict();
const reviewBody = z.object({ status: z.enum(['reviewed', 'approved', 'rejected']), note: z.string().trim().max(1000).optional().default('') }).strict()
  .refine((v) => v.status !== 'rejected' || v.note, { message: 'Reddederken nedenini yazın', path: ['note'] });
const requestBody = z.object({ categoryId: objectId, studentIds: z.array(objectId).min(1).max(500), from: ymd, to: ymd, note: z.string().trim().max(500).optional().default('') }).strict();

advisor.get('/categories', asyncHandler(async (req, res) => res.json({ categories: await service.categories(req.user) })));
advisor.get('/', validate(listQuery, 'query'), asyncHandler(async (req, res) => res.json(await service.advisorList(req.user, req.valid.query))));
advisor.get('/requests', asyncHandler(async (req, res) => res.json({ requests: await service.requests(req.user) })));
advisor.post('/requests', validate(requestBody), asyncHandler(async (req, res) => {
  const r = await service.createRequest(req.user, req.valid.body);
  await audit(req, 'document.request', 'DocumentRequest', r._id, { count: r.students.length });
  res.status(201).json({ request: { _id: r._id } });
}));
advisor.post('/requests/:id/close', asyncHandler(async (req, res) => {
  validId(req.params.id);
  await service.closeRequest(req.user, req.params.id);
  res.json({ ok: true });
}));
advisor.get('/:id/file', asyncHandler(async (req, res) => {
  validId(req.params.id);
  const doc = await service.advisorFile(req.user, req.params.id);
  await audit(req, 'document.download', 'DocumentSubmission', doc._id, { student: String(doc.student) });
  sendFile(res, doc);
}));
advisor.post('/:id/review', validate(reviewBody), asyncHandler(async (req, res) => {
  validId(req.params.id);
  const doc = await service.review(req.user, req.params.id, req.valid.body);
  await audit(req, 'document.review', 'DocumentSubmission', doc._id, { status: doc.status });
  res.json({ submission: doc });
}));

/* ───────── Bölüm başkanı: kategoriler ───────── */
const admin = express.Router();
const field = z.object({
  key: z.string().regex(/^[a-z][a-z0-9_]{0,29}$/, 'Alan kodu küçük harfle başlamalı (a-z, 0-9, _)'),
  label: z.string().trim().min(1).max(80),
  type: z.enum(['text', 'date', 'select']),
  required: z.boolean().optional().default(false),
  options: z.array(z.string().trim().min(1).max(80)).max(30).optional().default([]),
}).strict();
const categoryBody = z.object({
  name: z.string().trim().min(2).max(80),
  description: z.string().trim().max(500).optional().default(''),
  initiator: z.enum(['student', 'advisor_request', 'both']),
  window: z.object({ type: z.enum(['always', 'fixed', 'term_first_week']), from: ymd.optional(), to: ymd.optional() }).strict(),
  fields: z.array(field).max(10).optional().default([]),
  allowedTypes: z.array(z.enum(['application/pdf', 'image/jpeg', 'image/png'])).min(1).max(3).optional(),
  maxSizeMB: z.number().int().min(1).max(5).optional(),
  active: z.boolean().optional(),
}).strict();
admin.get('/', asyncHandler(async (req, res) => res.json({ categories: await service.categories(req.user, { all: true }) })));
admin.post('/', validate(categoryBody), asyncHandler(async (req, res) => {
  const c = await service.createCategory(req.user, req.valid.body);
  await audit(req, 'document.category_create', 'DocumentCategory', c._id);
  res.status(201).json({ category: c });
}));
admin.put('/:id', validate(categoryBody.partial().strict()), asyncHandler(async (req, res) => {
  validId(req.params.id);
  const c = await service.updateCategory(req.user, req.params.id, req.valid.body);
  await audit(req, 'document.category_update', 'DocumentCategory', c._id);
  res.json({ category: c });
}));

module.exports = { student, advisor, admin };
