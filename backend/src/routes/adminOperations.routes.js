// /api/admin/operations — "İşlem Geçmişi". Bölüm başkanı yalnızca kendi bölümünün kayıtlarını görür. Salt okunur: kayıtları değiştiren, silen ya da
// geri alan uç yoktur (danışman değişiklikleri üniversite sisteminde yapılır).
const router = require('express').Router();
const { z, validate, objectId, intString } = require('../validation');
const asyncHandler = require('../utils/asyncHandler');
const AppError = require('../utils/AppError');
const service = require('../services/operationService');

const day = z.string().regex(/^\d{4}-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/, 'geçersiz tarih');
const listQuery = z.object({
  q: z.string().trim().max(100).optional(),
  type: z.enum(Object.keys(service.TYPE)).optional(),
  actor: objectId.optional(),
  from: day.optional(),
  to: day.optional(),
  status: z.enum(Object.keys(service.STATUS)).optional(),
  page: intString(1, 100000).optional(),
  limit: z.enum(['10', '20', '50']).transform(Number).optional(),
}).strict();
const id = (req) => {
  if (!objectId.safeParse(req.params.id).success) throw new AppError('Geçersiz kimlik (ID)', 400);
  return req.params.id;
};

router.get('/', validate(listQuery, 'query'), asyncHandler(async (req, res) => res.json(await service.list(req.user, req.valid.query))));
router.get('/:id', asyncHandler(async (req, res) => res.json(await service.detail(req.user, id(req)))));

module.exports = router;
