// /api/admin/meetings — Adım 57: bölüm başkanı görüşmenin tamamını görür (Dönem Arşivi ve öğrenci dosyasından).
// Oturum ve yönetici rolü üst yönlendiricide; bölüm kapsamı serviste. Her açılış denetim kaydına yazılır. Salt okunur.
const router = require('express').Router();
const { objectId } = require('../validation');
const asyncHandler = require('../utils/asyncHandler');
const AppError = require('../utils/AppError');
const archive = require('../services/termArchiveService');
const { audit } = require('../services/auditService');

router.get('/:id', asyncHandler(async (req, res) => {
  if (!objectId.safeParse(req.params.id).success) throw new AppError('Geçersiz kimlik (ID)', 400);
  const meeting = await archive.fullMeeting(req.user, req.params.id);
  await audit(req, 'meeting.admin_view', 'AdvisingMeeting', meeting._id);
  res.json({ meeting });
}));

module.exports = router;
