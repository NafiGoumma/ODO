// /api/danisman/office-hours — "Görüşme Saatlerim" (Faz 6). Oturum ve danışman rolü üst yönlendiricide denetlenir.
const router = require('express').Router();
const { z, validate } = require('../validation');
const asyncHandler = require('../utils/asyncHandler');
const service = require('../services/officeHoursService');
const { audit } = require('../services/auditService');

const time = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, 'saat SS:DD biçiminde olmalı');
const slot = z.object({
  day: z.number().int().min(1).max(5),
  from: time,
  to: time,
  mode: z.enum(Object.keys(service.MODES)),
  location: z.string().trim().max(120).optional().default(''),
}).strict();
const body = z.object({
  slots: z.array(slot).max(service.MAX_SLOTS, `En çok ${service.MAX_SLOTS} saat aralığı eklenebilir`),
  note: z.string().max(500).optional().default(''),
}).strict();

router.get('/', asyncHandler(async (req, res) => {
  res.json({ ...(await service.of(req.user._id)), limits: { earliest: service.EARLIEST, latest: service.LATEST, max: service.MAX_SLOTS }, days: service.DAYS, modes: service.MODES });
}));

router.put('/', validate(body), asyncHandler(async (req, res) => {
  const before = await service.of(req.user._id);
  const saved = await service.save(req.user._id, req.valid.body, req.user._id);
  await audit(req, 'office_hours.update', 'User', req.user._id, { term: saved.term, before: before.slots.length, after: saved.slots.length });
  res.json(saved);
}));

module.exports = router;
