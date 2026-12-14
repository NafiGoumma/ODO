// /api/admin/settings — "Genel Ayarlar": bölüm başkanı YALNIZCA kendi bölümünün burs puanlama ağırlıklarını ve net asgari
// ücreti değiştirir (bölüm istekten alınmaz, oturumdan gelir). Oturum ve yönetici rolü admin.routes.js'te denetlenir.
const router = require('express').Router();
const { z, validate } = require('../validation');
const asyncHandler = require('../utils/asyncHandler');
const Department = require('../models/Department');
const { scopeFilter } = require('../policies/scope');
const { notifyLimiter } = require('../middlewares/security');
const { audit } = require('../services/auditService');
const operations = require('../services/operationService');
const settings = require('../services/scoringSettings');
const { CRITERIA, CRITERIA_LABEL, WAGE_LIMITS } = require('../config/scholarship');

const weight = z.number().int('Ağırlıklar tam sayı olmalı').min(0, 'Ağırlık 0 ile 100 arasında olmalı').max(100, 'Ağırlık 0 ile 100 arasında olmalı');
const body = z.object({
  netWage: z.number().min(WAGE_LIMITS.min, 'Net asgari ücret 1.000 ile 1.000.000 TL arasında olmalı').max(WAGE_LIMITS.max, 'Net asgari ücret 1.000 ile 1.000.000 TL arasında olmalı'),
  weights: z.object(Object.fromEntries(CRITERIA.map((c) => [c, weight]))).strict()
    .refine((w) => CRITERIA.reduce((n, c) => n + w[c], 0) === 100, 'Ağırlıkların toplamı 100 olmalı'),
}).strict();

async function page(req, extra = {}) {
  const { department } = scopeFilter(req.user);
  const dep = await Department.findById(department).select('name').lean();
  return {
    department: dep?.name || '',
    ...(await settings.of(department)),
    defaults: settings.defaults(),
    criteria: CRITERIA.map((key) => ({ key, label: CRITERIA_LABEL[key] })),
    wageLimits: WAGE_LIMITS,
    ...extra,
  };
}

router.get('/', asyncHandler(async (req, res) => res.json(await page(req))));

router.put('/', notifyLimiter, validate(body), asyncHandler(async (req, res) => {
  const { department } = scopeFilter(req.user);
  const saved = await settings.save(req.user, department, req.valid.body);
  await audit(req, 'settings.update', 'ScoringSetting', saved._id, { fields: ['ağırlıklar', 'net asgari ücret'] });
  await operations.recordSettings(req.user, [
    ...CRITERIA.map((c) => ({ label: CRITERIA_LABEL[c], value: String(req.valid.body.weights[c]) })),
    { label: 'Net asgari ücret (TL)', value: req.valid.body.netWage.toLocaleString('tr-TR') },
  ]);
  res.json(await page(req, { message: 'Ayarlar kaydedildi' }));
}));

module.exports = router;
