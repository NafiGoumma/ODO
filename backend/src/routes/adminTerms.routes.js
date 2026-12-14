// /api/admin/terms — akademik dönemler (Faz 10). Oturum ve yönetici rolü üst yönlendiricide denetlenir.
// Dönemler üniversite geneli içindir; tarih düzeltme ve elle geçiş işlem kaydına yazılır.
const router = require('express').Router();
const { z, validate, objectId, intString } = require('../validation');
const asyncHandler = require('../utils/asyncHandler');
const AppError = require('../utils/AppError');
const terms = require('../services/termService');
const archive = require('../services/termArchiveService');
const { audit } = require('../services/auditService');

const ymd = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'tarih YYYY-AA-GG biçiminde olmalı').refine((v) => !Number.isNaN(Date.parse(v)), 'geçersiz tarih');
const datesBody = z.object({ start: ymd.optional(), end: ymd.optional(), firstWeekEnd: ymd.optional() }).strict();
// from: kapatılacak etkin dönemin adı. Aynı istek iki kez gönderilirse ikincisinde etkin dönem farklı olduğundan bir şey kapanmaz.
// Adım 51: dönem bitmeden yapılan (erken) geçişte dönem adı ayrıca yazılmalıdır (typedName = from)
const transitionBody = z.object({ confirm: z.literal(true, { errorMap: () => ({ message: 'Dönem geçişini onaylayın' }) }), from: z.string().trim().min(3).max(40), typedName: z.string().trim().max(40).optional() }).strict();
// Adım 55: yeni dönem ve iptal
const createBody = z.object({ type: z.enum(['guz', 'bahar', 'yaz']), start: ymd, firstWeekEnd: ymd, end: ymd }).strict();
const cancelBody = z.object({ reason: z.string().trim().min(5, 'iptal nedenini yazın (en az 5 karakter)').max(300) }).strict();
const undoBody = z.object({ confirm: z.literal(true, { errorMap: () => ({ message: 'Geri almayı onaylayın' }) }), term: z.string().trim().min(3).max(40) }).strict();
const archiveQuery = z.object({ tab: z.enum(archive.TABS).optional(), page: intString(1, 100000).optional() }).strict();
const exportQuery = z.object({ tab: z.enum(archive.TABS) }).strict();
const checkId = (id) => { if (!objectId.safeParse(id).success) throw new AppError('Geçersiz kimlik (ID)', 400); };
const slug = (name) => name.replace(/ü/g, 'u').replace(/[^0-9A-Za-z]+/g, '-');
const TAB_FILE = { meetings: 'gorusmeler', documents: 'belgeler', graduates: 'mezunlar' };

const row = (t) => ({
  _id: t._id, name: t.name, type: t.type, status: t.status,
  start: terms.ymdOf(t.start), end: terms.ymdOf(t.end), firstWeekEnd: terms.ymdOf(t.firstWeekEnd),
  activatedAt: t.activatedAt || null, closedAt: t.closedAt || null, studentsNotifiedAt: t.studentsNotifiedAt || null, officeHoursCopiedAt: t.officeHoursCopiedAt || null,
  earlyClosed: Boolean(t.earlyClosed), reopenedAt: t.reopenedAt || null,
  manual: Boolean(t.createdBy), cancelledAt: t.cancelledAt || null, cancelReason: t.cancelReason || '',
});

// Liste: dönemler, her dönemin bölüm özeti (Adım 52) ve geri alınabilir geçiş (Adım 51)
router.get('/', asyncHandler(async (req, res) => {
  const list = await terms.list();
  const [summaries, undo] = await Promise.all([archive.summaries(req.user, list), terms.undoInfo()]);
  res.json({ terms: list.map((t) => ({ ...row(t), summary: summaries[String(t._id)] || null })), undo, undoDays: terms.UNDO_DAYS });
}));

// Dönem Arşivi (Adım 53): salt okunur; görüşme içeriği ve belge içerikleri yok
router.get('/:id/archive', validate(archiveQuery, 'query'), asyncHandler(async (req, res) => {
  checkId(req.params.id);
  const tab = req.valid.query.tab || 'meetings';
  const r = await archive.archive(req.user, req.params.id, tab, { page: req.valid.query.page || 1 });
  await audit(req, 'term.archive_view', 'AcademicTerm', r.term._id, { tab });
  res.json({ ...r, term: row(r.term) });
}));

router.get('/:id/archive.xlsx', validate(exportQuery, 'query'), asyncHandler(async (req, res) => {
  checkId(req.params.id);
  const { term, count, data } = await archive.spreadsheet(req.user, req.params.id, req.valid.query.tab);
  await audit(req, 'export.term_archive', 'AcademicTerm', term._id, { tab: req.valid.query.tab, count, format: 'xlsx' });
  res.set({ 'Content-Type': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', 'Content-Disposition': `attachment; filename="donem-${slug(term.name)}-${TAB_FILE[req.valid.query.tab]}.xlsx"`, 'Content-Length': data.length, 'Cache-Control': 'no-store', 'X-Row-Count': String(count) });
  res.end(data);
}));

router.put('/:id', validate(datesBody), asyncHandler(async (req, res) => {
  if (!objectId.safeParse(req.params.id).success) throw new AppError('Geçersiz kimlik (ID)', 400);
  const t = await terms.updateDates(req.params.id, req.valid.body, req.user._id);
  await audit(req, 'term.update', 'AcademicTerm', t._id, req.valid.body);
  res.json({ term: row(t) });
}));

// Elle dönem geçişi: etkin dönem kapanır, sıradaki etkinleşir. Tekrar çağrılırsa yalnızca eksik adımlar tamamlanır.
router.post('/transition', validate(transitionBody), asyncHandler(async (req, res) => {
  const current = await terms.current();
  if (current?.name === req.valid.body.from && current.end > new Date() && req.valid.body.typedName !== current.name) {
    throw new AppError(`${current.name} henüz bitmedi (${terms.earlyDays(current)} gün var). Erken geçiş için dönem adını aynen yazın.`, 400);
  }
  const result = await terms.transition({ by: req.user._id, force: true, from: req.valid.body.from });
  await audit(req, 'term.transition', 'User', req.user._id, result);
  res.json(result);
}));

router.post('/', validate(createBody), asyncHandler(async (req, res) => {
  const term = await terms.create(req.valid.body, req.user._id);
  await audit(req, 'term.create', 'AcademicTerm', term._id, { name: term.name, start: terms.ymdOf(term.start), end: terms.ymdOf(term.end) });
  res.status(201).json({ term: row(term) });
}));

router.post('/:id/cancel', validate(cancelBody), asyncHandler(async (req, res) => {
  checkId(req.params.id);
  const term = await terms.cancel(req.params.id, req.valid.body, req.user._id);
  await audit(req, 'term.cancel', 'AcademicTerm', term._id, { name: term.name, reason: req.valid.body.reason });
  res.json({ term: row(term) });
}));

// Adım 51: erken geçişi geri alma (7 gün içinde)
router.post('/undo', validate(undoBody), asyncHandler(async (req, res) => {
  const result = await terms.undoTransition({ by: req.user._id, term: req.valid.body.term });
  await audit(req, 'term.undo', 'User', req.user._id, result);
  res.json(result);
}));

module.exports = router;
