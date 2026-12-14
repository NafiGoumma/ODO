// /api/admin/advisor-directory — "Danışmanlar" (salt okunur). Oturum ve yönetici rolü admin.routes.js'te denetlenir.
const router = require('express').Router();
const { z, validate, objectId, intString } = require('../validation');
const asyncHandler = require('../utils/asyncHandler');
const AppError = require('../utils/AppError');
const service = require('../services/adminAdvisorsService');

const listQuery = z.object({ q: z.string().trim().max(100).optional(), page: intString(1, 100000).optional() }).strict();

router.get('/', validate(listQuery, 'query'), asyncHandler(async (req, res) => res.json(await service.list(req.user, req.valid.query))));
router.get('/:id', asyncHandler(async (req, res) => {
  if (!objectId.safeParse(req.params.id).success) throw new AppError('Geçersiz kimlik (ID)', 400);
  res.json(await service.detail(req.user, req.params.id));
}));

module.exports = router;
