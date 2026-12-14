// /api/admin/directory — "Tüm Öğrenciler". Oturum ve yönetici rolü üst yönlendiricide (admin.routes.js) denetlenir.
const router = require('express').Router();
const { z, validate, objectId, intString } = require('../validation');
const asyncHandler = require('../utils/asyncHandler');
const AppError = require('../utils/AppError');
const service = require('../services/adminStudentsService');
const { DISABILITY_KEYS, BLOOD_KEYS } = require('../services/healthFilter');
const operations = require('../services/operationService');
const { audit } = require('../services/auditService');
const User = require('../models/User');
const { assertInScope } = require('../policies/scope');
const myStudents = require('../services/myStudentsService');
const { studentForms } = require('../services/studentForm');
const studentFilter = require('../services/studentFilter');

const orNone = (schema) => z.union([z.literal('none'), schema]);
const filters = {
  q: z.string().trim().max(100).optional(),
  department: orNone(objectId).optional(),
  classYear: orNone(intString(1, 8)).optional(),
  advisor: objectId.optional(),
  form: z.enum(['complete', 'incomplete']).optional(),
  status: z.enum(['active', 'inactive', 'graduated', 'transferred', 'archived']).optional(),
  disability: z.enum(DISABILITY_KEYS).optional(),
  bloodType: z.enum(BLOOD_KEYS).optional(),
  // Gelişmiş süzgeç (Faz 5): JSON metni; içeriği studentFilter.parse beyaz listeyle doğrular
  adv: z.string().max(4000).optional(),
};

// Gelişmiş süzgeç koşulları doğrulanır; özel nitelikli alan kullanımı denetim kaydına (yalnızca alan adları)
async function advanced(req, query = {}) {
  if (!query.adv) return query;
  const conditions = studentFilter.parse(query.adv, req.user, { advisors: await service.advisorOptions(req.user) });
  const sensitive = studentFilter.sensitiveFields(conditions);
  if (sensitive.length) await audit(req, 'filter.sensitive', 'User', req.user._id, { fields: sensitive });
  return { ...query, adv: conditions };
}
const listQuery = z.object({ ...filters, page: intString(1, 100000).optional(), limit: z.enum(['10', '20', '50']).transform(Number).optional() }).strict();
const ids = z.array(objectId).max(service.MAX_SELECTION, `Bir seferde en fazla ${service.MAX_SELECTION} öğrenci seçilebilir`);
const exportBody = z.object({
  scope: z.enum(['selected', 'filtered', 'all']),
  ids: ids.optional(),
  filters: z.object(filters).strict().optional(),
  columns: z.array(z.enum(Object.keys(service.COLUMNS))).min(1, 'En az bir sütun seçin').max(20),
}).strict();

router.get('/filter-fields', asyncHandler(async (req, res) => res.json({ fields: studentFilter.describe(req.user, { advisors: await service.advisorOptions(req.user) }), max: studentFilter.MAX_CONDITIONS })));
router.get('/', validate(listQuery, 'query'), asyncHandler(async (req, res) => res.json(await service.list(req.user, await advanced(req, req.valid.query)))));
router.get('/options', asyncHandler(async (req, res) => res.json(await service.options(req.user))));
router.get('/selection', validate(z.object(filters).strict(), 'query'), asyncHandler(async (req, res) => {
  res.json({ students: await service.selection(req.user, await advanced(req, req.valid.query)) });
}));

router.post('/export.xlsx', validate(exportBody), asyncHandler(async (req, res) => {
  const body = req.valid.body.filters ? { ...req.valid.body, filters: await advanced(req, req.valid.body.filters) } : req.valid.body;
  const { data, count } = await service.exportList(req.user, body);
  const SCOPE = { selected: 'Seçilen öğrenciler', filtered: 'Filtrelenen öğrenciler', all: 'Tüm öğrenciler' };
  await operations.recordExport(req.user, { name: 'Öğrenci Listesi', rows: count, filters: [{ label: 'Kapsam', value: SCOPE[req.valid.body.scope] }] });
  await audit(req, 'export.students', 'User', req.user._id, { count, format: 'xlsx', kind: req.valid.body.scope });
  const day = new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Istanbul' }).format(new Date());
  res.set({ 'Content-Type': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', 'Content-Disposition': `attachment; filename="ogrenciler-${day}.xlsx"`, 'Content-Length': data.length, 'Cache-Control': 'no-store', 'X-Row-Count': count });
  res.end(data);
}));

// Resmî Bilgi Formu (danışmanınkiyle AYNI belge). Bölüm başkanı kendi bölümünün öğrencisi için her zaman görür
// (03.12.2026 kararı). Her görüntüleme ve yazdırma denetim kaydına yazılır.
router.get('/:id/form.pdf', validate(z.object({ mode: z.enum(['view', 'print']).optional() }).strict(), 'query'), asyncHandler(async (req, res) => {
  if (!objectId.safeParse(req.params.id).success) throw new AppError('Geçersiz kimlik (ID)', 400);
  const target = await User.findOne({ _id: req.params.id, role: 'ogrenci' }).select('department faculty role danisman').populate('danisman', 'name').lean();
  assertInScope(req.user, target, 'Öğrenci bulunamadı');
  const mode = req.valid.query.mode || 'view';
  const student = await myStudents.adminDetail(target._id, target.danisman?.name);
  await audit(req, mode === 'print' ? 'form.print' : 'form.view', 'User', student._id);
  const data = studentForms([student]);
  res.set({ 'Content-Type': 'application/pdf', 'Content-Disposition': `inline; filename="ogrenci-formu-${student.studentNo || student._id}.pdf"`, 'Content-Length': data.length, 'Cache-Control': 'no-store', 'X-Form-Status': student.form });
  res.end(data);
}));

// Adım 57: öğrencinin bütün görüşmeleri (üst bilgiler; tamamı /admin/meetings/:id)
router.get('/:id/meetings', asyncHandler(async (req, res) => {
  if (!require('../validation').objectId.safeParse(req.params.id).success) throw new (require('../utils/AppError'))('Geçersiz kimlik (ID)', 400);
  const meetings = await require('../services/termArchiveService').studentMeetings(req.user, req.params.id);
  await require('../services/auditService').audit(req, 'meeting.admin_list', 'User', req.params.id, { count: meetings.length });
  res.json({ meetings });
}));

router.get('/:id', asyncHandler(async (req, res) => {
  if (!objectId.safeParse(req.params.id).success) throw new AppError('Geçersiz kimlik (ID)', 400);
  const data = await service.detail(req.user, req.params.id);
  await audit(req, 'profile.view', 'User', req.params.id);
  if (data.form.answers) await audit(req, 'form.view', 'User', req.params.id);
  res.json(data);
}));

module.exports = router;
