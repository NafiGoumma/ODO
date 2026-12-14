// /api/admin/office-hours — bölüm başkanı: bölümdeki danışmanların görüşme saatleri ve çıktısı (Faz 6).
// Oturum ve yönetici rolü üst yönlendiricide denetlenir; kapsam her zaman başkanın bölümüdür.
const router = require('express').Router();
const asyncHandler = require('../utils/asyncHandler');
const service = require('../services/officeHoursService');
const Department = require('../models/Department');
const { audit } = require('../services/auditService');

const file = (res, type, name, data) => {
  res.set({ 'Content-Type': type, 'Content-Disposition': `attachment; filename="${name}"`, 'Content-Length': data.length, 'Cache-Control': 'no-store' });
  res.end(data);
};
const slug = (term) => term.replace(/ü/g, 'u').replace(/[^0-9A-Za-z]+/g, '-');
const deptName = async (admin) => (await Department.findById(admin.department?._id || admin.department).select('name').lean())?.name || '';

router.get('/', asyncHandler(async (req, res) => res.json(await service.department(req.user))));

router.get('/export.pdf', asyncHandler(async (req, res) => {
  const table = await service.department(req.user);
  await audit(req, 'export.office_hours', 'User', req.user._id, { term: table.term, count: table.advisors.length, format: 'pdf' });
  file(res, 'application/pdf', `gorusme-saatleri-${slug(table.term)}.pdf`, service.pdf(table, { department: await deptName(req.user), generatedBy: req.user.name }));
}));

router.get('/export.xlsx', asyncHandler(async (req, res) => {
  const table = await service.department(req.user);
  await audit(req, 'export.office_hours', 'User', req.user._id, { term: table.term, count: table.advisors.length, format: 'xlsx' });
  file(res, 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', `gorusme-saatleri-${slug(table.term)}.xlsx`, service.spreadsheet(table));
}));

module.exports = router;
