// /api/admin/graduates — Mezun Arşivi (Adım 47). Oturum ve yönetici rolü üst yönlendiricide (admin.routes.js) denetlenir;
// bölüm kapsamı serviste (scopeFilter / assertInScope). Kayıt silinmez: iptal edilir. Bütün değişiklikler denetim kaydına.
const router = require('express').Router();
const { z, validate, objectId, intString } = require('../validation');
const asyncHandler = require('../utils/asyncHandler');
const AppError = require('../utils/AppError');
const graduates = require('../services/graduateService');
const { audit } = require('../services/auditService');

const ymd = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'tarih YYYY-AA-GG biçiminde olmalı').refine((v) => !Number.isNaN(Date.parse(v)), 'geçersiz tarih')
  .refine((v) => v >= '1950-01-01' && new Date(`${v}T12:00:00+03:00`) <= new Date(Date.now() + 366 * 86400000), 'tarih aralık dışında')
  .transform((v) => new Date(`${v}T12:00:00+03:00`));
const term = z.string().trim().min(3).max(40);
const note = z.string().trim().max(2000);

const listQuery = z.object({
  q: z.string().trim().max(100).optional(),
  year: intString(1950, 2200).optional(),
  advisor: objectId.optional(),
  page: intString(1, 100000).optional(),
  limit: z.enum(['20', '50']).transform(Number).optional(),
}).strict();
const addBody = z.object({ studentId: objectId, graduatedAt: ymd.optional(), graduationTerm: term.optional(), note: note.optional() }).strict();
const updateBody = z.object({ graduatedAt: ymd.optional(), graduationTerm: term.optional(), note: note.optional() }).strict()
  .refine((b) => Object.keys(b).length > 0, 'en az bir alan gönderin');
const cancelBody = z.object({ reason: z.string().trim().min(5, 'iptal nedenini yazın (en az 5 karakter)').max(300) }).strict();

const checkId = (id) => { if (!objectId.safeParse(id).success) throw new AppError('Geçersiz kimlik (ID)', 400); };

router.get('/', validate(listQuery, 'query'), asyncHandler(async (req, res) => res.json(await graduates.list(req.user, req.valid.query))));

router.post('/', validate(addBody), asyncHandler(async (req, res) => {
  const record = await graduates.addManual(req.user, req.valid.body);
  await audit(req, 'graduate.add', 'User', record.student, { kind: 'manual' });
  res.status(201).json({ graduate: graduates.row(record.toObject()) });
}));

router.get('/:id', asyncHandler(async (req, res) => {
  checkId(req.params.id);
  const graduate = await graduates.detail(req.user, req.params.id);
  await audit(req, 'graduate.view', 'User', graduate.studentId);
  res.json({ graduate });
}));

router.put('/:id', validate(updateBody), asyncHandler(async (req, res) => {
  checkId(req.params.id);
  const record = await graduates.update(req.user, req.params.id, req.valid.body);
  await audit(req, 'graduate.update', 'User', record.student, { fields: Object.keys(req.valid.body) });
  res.json({ graduate: graduates.row(record.toObject()) });
}));

router.post('/:id/cancel', validate(cancelBody), asyncHandler(async (req, res) => {
  checkId(req.params.id);
  const record = await graduates.find(req.user, req.params.id);
  if (record.status !== 'graduate') throw new AppError('Kayıt zaten iptal edilmiş', 409);
  await graduates.cancel(record, { by: req.user._id, reason: req.valid.body.reason });
  await audit(req, 'graduate.cancel', 'User', record.student, { reason: req.valid.body.reason });
  res.json({ ok: true });
}));

module.exports = router;
