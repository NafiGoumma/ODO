// /api/danisman/my-students — oturum ve danışman rolü üst yönlendiricide (danisman.routes.js) denetlenir.
const router = require('express').Router();
const { z, validate, objectId, intString } = require('../validation');
const asyncHandler = require('../utils/asyncHandler');
const AppError = require('../utils/AppError');
const service = require('../services/myStudentsService');
const { studentForms } = require('../services/studentForm');
const { audit } = require('../services/auditService');
const S = require('../dictionary/students');
const { DISABILITY_KEYS, BLOOD_KEYS } = require('../services/healthFilter');
const { academic } = require('../dictionary');
const studentFilter = require('../services/studentFilter');

const MAX_BULK = 1000;
const filters = {
  q: z.string().trim().max(100).optional(),
  classYear: intString(1, 8).optional(),
  educationType: z.enum([...Object.keys(S.educationType), 'unknown']).optional(),
  schoolType: z.enum([...Object.keys(S.schoolType), 'unknown']).optional(),
  enrollment: z.enum([...Object.keys(academic.enrollmentStatus), 'unknown']).optional(),
  form: z.enum(Object.keys(S.formStatus)).optional(),
  disability: z.enum(DISABILITY_KEYS).optional(),
  bloodType: z.enum(BLOOD_KEYS).optional(),
  // Gelişmiş süzgeç (Faz 5): JSON metni; içeriği studentFilter.parse beyaz listeyle doğrular
  adv: z.string().max(4000).optional(),
};
const listQuery = z.object({ ...filters, page: intString(1, 100000).optional(), limit: intString(1, 50).optional() }).strict();
const selectionQuery = z.object(filters).strict();
const bulkBody = z.object({ ids: z.array(objectId).min(1, 'Önce öğrenci seçin').max(MAX_BULK, `Bir seferde en fazla ${MAX_BULK} öğrenci seçilebilir`) }).strict();
const formQuery = z.object({ mode: z.enum(['view', 'print']).optional() }).strict();

const stamp = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Istanbul' }).format(new Date());
const file = (res, type, name, data, disposition = 'attachment') => {
  res.set({ 'Content-Type': type, 'Content-Disposition': `${disposition}; filename="${name}"`, 'Content-Length': data.length, 'Cache-Control': 'no-store' });
  res.end(data);
};

// Gelişmiş süzgeç koşulları: doğrulanır; özel nitelikli alan kullanımı denetim kaydına (yalnızca alan adları)
async function advanced(req) {
  const conditions = studentFilter.parse(req.valid.query.adv, req.user);
  const sensitive = studentFilter.sensitiveFields(conditions);
  if (sensitive.length) await audit(req, 'filter.sensitive', 'User', req.user._id, { fields: sensitive });
  return { ...req.valid.query, adv: conditions };
}

router.get('/filter-fields', (req, res) => res.json({ fields: studentFilter.describe(req.user), max: studentFilter.MAX_CONDITIONS }));

router.get('/', validate(listQuery, 'query'), asyncHandler(async (req, res) => {
  res.json(await service.list(req.user._id, await advanced(req)));
}));

router.get('/selection', validate(selectionQuery, 'query'), asyncHandler(async (req, res) => {
  res.json({ students: await service.selection(req.user._id, await advanced(req)) });
}));

// Tek öğrencinin formu. Eksik form da yazdırılabilir (03.12.2026): arayüz önce uyarır, kâğıtta "eksiktir" yazar.
router.get('/:id/form.pdf', validate(formQuery, 'query'), asyncHandler(async (req, res) => {
  if (!objectId.safeParse(req.params.id).success) throw new AppError('Geçersiz kimlik (ID)', 400);
  const mode = req.valid.query.mode || 'view';
  const [student] = await service.details(req.user, [req.params.id], { withPhoto: true });
  await audit(req, mode === 'print' ? 'form.print' : 'form.view', 'User', student._id);
  res.set('X-Form-Status', student.form);
  file(res, 'application/pdf', `ogrenci-formu-${student.studentNo || student._id}.pdf`, studentForms([student]), 'inline');
}));

router.post('/export.xlsx', validate(bulkBody), asyncHandler(async (req, res) => {
  const students = await service.details(req.user, req.valid.body.ids);
  await audit(req, 'export.students', 'User', req.user._id, { count: students.length, format: 'xlsx' });
  file(res, 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', `ogrencilerim-${stamp()}.xlsx`, service.spreadsheet(students));
}));

// Toplu PDF: seçilen bütün formlar; eksik olanlar da eklenir (üzerlerinde "eksiktir" yazar) ve sayıları bildirilir
router.post('/forms.pdf', validate(bulkBody), asyncHandler(async (req, res) => {
  const students = await service.details(req.user, req.valid.body.ids, { withPhoto: true });
  const incomplete = students.filter((s) => s.form !== 'complete').length;
  await audit(req, 'export.forms', 'User', req.user._id, { count: students.length, format: 'pdf' });
  res.set({ 'X-Forms-Included': students.length, 'X-Forms-Incomplete': incomplete });
  file(res, 'application/pdf', `ogrenci-formlari-${stamp()}.pdf`, studentForms(students));
}));

module.exports = router;
