// /api/danisman/scholarship — oturum ve danışman rolü üst yönlendiricide (danisman.routes.js) denetlenir.
const router = require('express').Router();
const { z, validate, intString } = require('../validation');
const asyncHandler = require('../utils/asyncHandler');
const AppError = require('../utils/AppError');
const service = require('../services/scholarshipService');
const myStudents = require('../services/myStudentsService');
const { studentForms } = require('../services/studentForm');
const MAX_FORMS = 1000;
const { audit } = require('../services/auditService');

const listQuery = z.object({ count: intString(0, 100000).optional(), page: intString(1, 100000).optional() }).strict();
const exportQuery = z.object({ count: intString(1, 100000) }).strict();

router.get('/', validate(listQuery, 'query'), asyncHandler(async (req, res) => {
  res.json(await service.list(req.user._id, req.valid.query));
}));

router.get('/export.xlsx', validate(exportQuery, 'query'), asyncHandler(async (req, res) => {
  const { data, count } = await service.spreadsheet(req.user._id, req.valid.query.count);
  if (!count) throw new AppError('Aktarılacak değerlendirilmiş öğrenci yok', 400);
  await audit(req, 'export.scholarship', 'User', req.user._id, { count, format: 'xlsx' });
  const day = new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Istanbul' }).format(new Date());
  res.set({ 'Content-Type': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', 'Content-Disposition': `attachment; filename="burs-listesi-${day}.xlsx"`, 'Cache-Control': 'no-store' });
  res.end(data);
}));

// Seçilen ilk N öğrencinin resmî Bilgi Formları tek PDF'te, sıralama düzeninde
router.get('/forms.pdf', validate(exportQuery, 'query'), asyncHandler(async (req, res) => {
  const ids = await service.chosenIds(req.user._id, req.valid.query.count);
  if (!ids.length) throw new AppError('Aktarılacak değerlendirilmiş öğrenci yok', 400);
  if (ids.length > MAX_FORMS) throw new AppError(`Bir seferde en fazla ${MAX_FORMS} form alınabilir`, 400);
  const found = new Map((await myStudents.details(req.user, ids, { withPhoto: true })).map((s) => [s._id, s]));
  const students = ids.map((id) => found.get(id));
  const incomplete = students.filter((s) => s.form !== 'complete').length;
  await audit(req, 'export.forms', 'User', req.user._id, { count: students.length, format: 'pdf' });
  const data = studentForms(students);
  const day = new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Istanbul' }).format(new Date());
  res.set({ 'Content-Type': 'application/pdf', 'Content-Disposition': `attachment; filename="burs-formlari-${day}.pdf"`, 'Content-Length': data.length, 'Cache-Control': 'no-store', 'X-Forms-Included': students.length, 'X-Forms-Incomplete': incomplete });
  res.end(data);
}));

module.exports = router;
