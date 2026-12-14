// /api/danisman/reports — oturum ve danışman rolü üst yönlendiricide (danisman.routes.js) denetlenir.
const router = require('express').Router();
const { z, validate } = require('../validation');
const asyncHandler = require('../utils/asyncHandler');
const AppError = require('../utils/AppError');
const service = require('../services/advisorReportService');
const { audit } = require('../services/auditService');

const ymd = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'tarih YYYY-AA-GG biçiminde olmalı').refine((v) => !Number.isNaN(Date.parse(v)), 'geçersiz tarih');
const rangeQuery = z.object({ from: ymd.optional(), to: ymd.optional() }).strict();

const file = (res, type, name, data) => {
  res.set({ 'Content-Type': type, 'Content-Disposition': `attachment; filename="${name}"`, 'Content-Length': data.length, 'Cache-Control': 'no-store' });
  res.end(data);
};

router.get('/summary', validate(rangeQuery, 'query'), asyncHandler(async (req, res) => {
  res.json(await service.summary(req.user._id, req.valid.query));
}));

router.get('/summary.pdf', validate(rangeQuery, 'query'), asyncHandler(async (req, res) => {
  const data = await service.summary(req.user._id, req.valid.query);
  await audit(req, 'export.term_report', 'User', req.user._id, { ...data.range, format: 'pdf' });
  file(res, 'application/pdf', `danismanlik-raporu-${data.range.from}_${data.range.to}.pdf`, service.pdf(data, req.user.name));
}));

router.get('/meetings.xlsx', validate(rangeQuery, 'query'), asyncHandler(async (req, res) => {
  const { range, count, data } = await service.meetingList(req.user._id, req.valid.query);
  if (!count) throw new AppError('Seçilen tarih aralığında görüşme kaydı yok', 400);
  await audit(req, 'export.meetings', 'User', req.user._id, { ...range, count, format: 'xlsx' });
  file(res, 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', `gorusme-listesi-${range.from}_${range.to}.xlsx`, data);
}));

module.exports = router;
