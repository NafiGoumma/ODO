// E-posta uçları (Faz 8). Aynı yönlendirici iki yerde bağlanır: /api/danisman/mail (danışman) ve /api/admin/mail
// (bölüm başkanı). Oturum ve rol üst yönlendiricide denetlenir; ayarlar ve şablon düzenleme yalnızca bölüm başkanında.
const router = require('express').Router();
const rateLimit = require('express-rate-limit');
const { z, validate, objectId, intString } = require('../validation');
const asyncHandler = require('../utils/asyncHandler');
const AppError = require('../utils/AppError');
const service = require('../services/mailService');
const { audit } = require('../services/auditService');

const headOnly = (req, _res, next) => next(req.user.role === 'admin' ? undefined : new AppError('Bu işlem için yetkiniz yok', 403));
const limiter = (max) => rateLimit({ windowMs: 60000, limit: max, standardHeaders: true, legacyHeaders: false, keyGenerator: (req) => String(req.user._id), message: { message: 'Çok fazla deneme. Bir dakika sonra tekrar deneyin.' } });
const sendLimiter = limiter(10);

const email = z.string().trim().toLowerCase().email('Geçerli bir e-posta adresi girin').max(200);
const host = z.string().trim().max(253).regex(/^[a-zA-Z0-9.-]*$/, 'Sunucu adı yalnızca harf, rakam, nokta ve tire içerebilir');
const settingsBody = z.object({
  host,
  port: z.number().int().min(1).max(65535),
  security: z.enum(['starttls', 'ssl', 'none']),
  user: z.string().trim().max(200).optional().default(''),
  password: z.string().max(200).optional(),
  fromName: z.string().trim().max(120).optional().default(''),
  fromAddress: z.union([z.literal(''), email]),
  replyTo: z.union([z.literal(''), email]).optional().default(''),
}).strict();
const templateBody = z.object({
  name: z.string().trim().min(2).max(80),
  subject: z.string().trim().min(2).max(200),
  body: z.string().trim().min(2).max(5000),
  audience: z.enum(['students', 'advisors']).optional().default('students'),
  active: z.boolean().optional(),
}).strict();
const audience = z.object({
  kind: z.enum(['selected', 'all', 'incomplete_form', 'filter', 'advisors', 'selected_advisors']),
  ids: z.array(objectId).max(500).optional(),
  filters: z.object({
    classYear: z.union([z.literal('none'), intString(1, 8)]).optional(),
    advisor: objectId.optional(),
    form: z.enum(['complete', 'incomplete']).optional(),
    adv: z.string().max(4000).optional(),
  }).strict().optional(),
}).strict();
const sendBody = z.object({
  templateId: objectId.optional(),
  subject: z.string().max(200).optional(),
  body: z.string().max(5000).optional(),
  audience,
  // Alıcıya özel not: { öğrenci kimliği: not }
  notes: z.record(objectId, z.string().trim().max(500)).optional(),
}).strict().refine((v) => !v.notes || Object.keys(v.notes).length <= 500, 'En çok 500 not');
const pageQuery = z.object({ page: intString(1, 10000).optional(), limit: z.enum(['10', '20', '50']).transform(Number).optional() }).strict();

/* Ayarlar (bölüm başkanı) */
router.get('/settings', headOnly, asyncHandler(async (req, res) => res.json(await service.getSettings(req.user))));
router.put('/settings', headOnly, validate(settingsBody), asyncHandler(async (req, res) => {
  const saved = await service.saveSettings(req.user, req.valid.body);
  await audit(req, 'mail.settings_update', 'User', req.user._id, { host: saved.host, port: saved.port, security: saved.security, passwordChanged: req.valid.body.password !== undefined });
  res.json(saved);
}));
router.post('/settings/test', headOnly, (_req, _res, next) => next(new AppError('ÖDO e-posta göndermez; Zimbra adresini "Zimbra\'da dene" ile deneyin.', 410)));

/* Şablonlar */
router.get('/templates', asyncHandler(async (req, res) => {
  res.json({ templates: await service.templates(req.user, { all: req.user.role === 'admin' }), variables: require('../services/mailRender').VARIABLES });
}));
router.post('/templates', headOnly, validate(templateBody), asyncHandler(async (req, res) => {
  const t = await service.createTemplate(req.user, req.valid.body);
  await audit(req, 'mail.template_create', 'MailTemplate', t._id);
  res.status(201).json({ template: t });
}));
router.put('/templates/:id', headOnly, validate(templateBody.partial().strict()), asyncHandler(async (req, res) => {
  if (!objectId.safeParse(req.params.id).success) throw new AppError('Geçersiz kimlik (ID)', 400);
  const t = await service.updateTemplate(req.user, req.params.id, req.valid.body);
  await audit(req, 'mail.template_update', 'MailTemplate', t._id);
  res.json({ template: t });
}));

// Adım 59: Zimbra adresi (yalnızca https)
const zimbraBody = z.object({
  zimbraUrl: z.string().trim().max(200).url('Geçerli bir adres girin').refine((u) => /^https:\/\/[a-z0-9.-]+(:\d+)?(\/[\w./-]*)?$/i.test(u), 'Adres https:// ile başlamalı (ör. https://eposta.selcuk.edu.tr)').transform((u) => u.replace(/\/$/, '')),
}).strict();
const resolveBody = z.object({ audience }).strict();

router.put('/settings/zimbra', headOnly, validate(zimbraBody), asyncHandler(async (req, res) => {
  const saved = await service.saveZimbra(req.user, req.valid.body);
  await audit(req, 'mail.zimbra_update', 'User', req.user._id, { zimbraUrl: saved.zimbraUrl });
  res.json(saved);
}));

/* Adım 59: alıcı seçimi ve Zimbra'da açma (ÖDO e-posta göndermez) */
router.get('/people', asyncHandler(async (req, res) => res.json(await service.people(req.user))));
router.get('/context', asyncHandler(async (req, res) => res.json(await service.context(req.user))));
router.post('/recipients', validate(resolveBody), asyncHandler(async (req, res) => res.json(await service.resolve(req.user, req.valid.body.audience))));
router.post('/zimbra', sendLimiter, validate(sendBody), asyncHandler(async (req, res) => {
  const r = await service.zimbra(req.user, req.valid.body);
  await audit(req, 'mail.zimbra_open', 'MailJob', r.job._id, { count: r.job.total, batches: r.batches.length, audience: req.valid.body.audience.kind });
  res.status(201).json(r);
}));

/* Önizleme ve gönderim */
router.post('/preview', validate(sendBody), asyncHandler(async (req, res) => res.json(await service.preview(req.user, req.valid.body))));
// Adım 59: ÖDO e-posta göndermez; iletiler Zimbra'da açılır ve oradan gönderilir
router.post('/send', (_req, _res, next) => next(new AppError('E-postalar Zimbra üzerinden gönderilir: "Zimbra\'da aç" düğmesini kullanın.', 410)));

/* Geçmiş */
router.get('/jobs', validate(pageQuery, 'query'), asyncHandler(async (req, res) => res.json(await service.jobs(req.user, req.valid.query))));
router.get('/jobs/:id', asyncHandler(async (req, res) => {
  if (!objectId.safeParse(req.params.id).success) throw new AppError('Geçersiz kimlik (ID)', 400);
  res.json(await service.job(req.user, req.params.id));
}));

module.exports = router;
