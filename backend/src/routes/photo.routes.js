// /api/photos — profil fotoğrafları. Dosyalar herkese açık bir adreste değildir; her istek oturum ve yetki ister.
const express = require('express');
const { protect } = require('../middlewares/auth');
const { uploadLimiter } = require('../middlewares/security');
const asyncHandler = require('../utils/asyncHandler');
const AppError = require('../utils/AppError');
const { z, validate, objectId } = require('../validation');
const svc = require('../services/photoService');
const { audit } = require('../services/auditService');

const router = express.Router();
router.use(protect);
router.param('id', (req, _res, next, v) => next(/^[a-f0-9]{24}$/i.test(v) ? undefined : new AppError('Geçersiz kimlik (ID)', 400)));

const base64 = (max) => z.string().min(24).max(max).regex(/^[A-Za-z0-9+/]+={0,2}$/, 'geçersiz dosya verisi');
const upload = z.object({ sm: base64(90_000), md: base64(260_000), lg: base64(700_000) }).strict();
const versionsQuery = z.object({ ids: z.string().max(2600).transform((v) => v.split(',')).pipe(z.array(objectId).min(1).max(100)) }).strict();

router.get('/versions', validate(versionsQuery, 'query'), asyncHandler(async (req, res) => res.json({ photos: await svc.versions(req.user, req.valid.query.ids) })));

router.put('/me', uploadLimiter, validate(upload), asyncHandler(async (req, res) => {
  const out = await svc.save(req.user, req.valid.body);
  await audit(req, 'photo.update', 'User', req.user._id);
  res.json({ photo: out });
}));
router.post('/me/remove', asyncHandler(async (req, res) => {
  await svc.clear(req.user, req.user, 'Kullanıcı kaldırdı');
  await audit(req, 'photo.remove', 'User', req.user._id);
  res.json({ ok: true });
}));
router.get('/:id', validate(z.object({ size: z.enum(['sm', 'md', 'lg']).default('sm'), v: z.string().max(40).optional() }).strict(), 'query'), asyncHandler(async (req, res) => {
  const photo = await svc.read(req.user, req.params.id, req.valid.query.size);
  // Önbellek yalnızca tarayıcıda; paylaşılan ara sunucular saklamaz. Sürüm değişince adres de değişir.
  res.set({ 'Content-Type': photo.mime, 'Cache-Control': 'private, max-age=86400', Vary: 'Authorization', 'X-Content-Type-Options': 'nosniff', 'Content-Disposition': 'inline' });
  res.send(photo.data);
}));

module.exports = router;
