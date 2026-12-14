// /api/consents — KVKK metinleri ve kişinin kendi kararları (Faz 4). Oturum gerekir; KVKK kapısı bu uçlarda uygulanmaz
// (karar burada verilir). Öğrenci: aydınlatma + üç açık rıza; personel: gizlilik taahhüdü. Kararlar yalnızca eklenir.
const router = require('express').Router();
const { z, validate } = require('../validation');
const asyncHandler = require('../utils/asyncHandler');
const { protect } = require('../middlewares/auth');
const { audit } = require('../services/auditService');
const consent = require('../services/consentService');
const User = require('../models/User');
const { CONSENTS, DRAFT, BUNDLE, forAudience, audienceOf } = require('../config/consents');

const text = (type) => {
  const c = CONSENTS[type];
  return { type, title: c.title, short: c.short, action: c.action, sections: c.sections, required: c.required, version: c.version, draft: DRAFT };
};

async function view(userId, role) {
  const user = await User.findById(userId).select('consents role');
  user.role = role; // yönetici oturumundaki bölüm başkanı personel metnini görür
  const states = Object.fromEntries(consent.state(user).map((s) => [s.type, s]));
  return {
    audience: audienceOf(role),
    // Adım 45: öğrenci için tek onay metni (bütün metinler tek kararla)
    bundle: BUNDLE[audienceOf(role)] || null,
    items: forAudience(audienceOf(role)).map((type) => ({ ...text(type), state: states[type] })),
    pending: consent.pending(user),
    history: await consent.history(userId),
  };
}

router.use(protect);

router.get('/me', asyncHandler(async (req, res) => res.json(await view(req.user._id, req.user.role))));

const body = z.object({ decisions: z.record(z.string().max(40), z.boolean()) }).strict();
router.post('/me', validate(body), asyncHandler(async (req, res) => {
  const result = await consent.record(req, req.valid.body.decisions);
  if (result.written.length) {
    await audit(req, 'consent.update', 'User', req.user._id, { fields: result.written.map((w) => `${w.type}:${w.granted ? 'evet' : 'hayır'}`), kind: result.cleared ? 'special_cleared' : undefined });
  }
  res.json({ ...(await view(req.user._id, req.user.role)), cleared: result.cleared });
}));

module.exports = router;
module.exports.publicTexts = () => ({ draft: DRAFT, bundle: BUNDLE.student, items: Object.keys(CONSENTS).map(text) });
