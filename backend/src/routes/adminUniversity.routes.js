// /api/admin/university — "Üniversite Bağlantısı": eşitleme durumu ve geçmişi (bölüm başkanının kendi bölümü için) ve
// bağlantı ayarları (Faz 2). Eşitleme sunucu açılışında ve her gece kendiliğinden yapılır; elle başlatma uygulamada yoktur.
//
// Bağlantı ayarları üniversite genelidir (bütün bölümleri etkiler); her bölüm başkanı değiştirebilir (hocaya soru S8).
// Kaydetmeden önce sunucu bağlantıyı aday değerlerle kendisi dener; deneme başarısızsa hiçbir şey kaydedilmez.
// API anahtarı hiçbir cevapta ve denetim kaydında görünmez (yalnızca "ayarlı / ayarlı değil").
const router = require('express').Router();
const { z, validate, objectId } = require('../validation');
const asyncHandler = require('../utils/asyncHandler');
const AppError = require('../utils/AppError');
const sync = require('../services/universitySync');
const settings = require('../services/settingsService');
const config = require('../integration/universityConfig');
const uni = require('../integration/universityClient');
const { audit } = require('../services/auditService');
const { settingsTestLimiter } = require('../middlewares/security');

router.get('/', asyncHandler(async (req, res) => res.json(await sync.status(req.user))));
router.get('/runs/:id', asyncHandler(async (req, res) => {
  if (!objectId.safeParse(req.params.id).success) throw new AppError('Geçersiz kimlik (ID)', 400);
  res.json(await sync.detail(req.user, req.params.id));
}));

/* ───────── Bağlantı ayarları ───────── */

const body = z.object({
  baseUrl: z.string().trim().min(1, 'Adres zorunludur').max(300, 'Adres en fazla 300 karakter olabilir'),
  // verilmezse mevcut anahtar kalır; null ya da boş: panel anahtarı kaldırılır (.env'deki kullanılır)
  apiKey: z.union([z.string().max(500, 'Anahtar en fazla 500 karakter olabilir'), z.null()]).optional(),
  timeoutMs: z.number().int('Zaman aşımı tam sayı olmalı').min(config.TIMEOUT.min, 'Zaman aşımı 1 ile 30 saniye arasında olmalı').max(config.TIMEOUT.max, 'Zaman aşımı 1 ile 30 saniye arasında olmalı'),
  syncHour: z.union([z.literal('off'), z.number().int().min(0, 'Saat 0 ile 23 arasında olmalı').max(23, 'Saat 0 ile 23 arasında olmalı')]),
}).strict();

// Arayüze giden görünüm: anahtarın kendisi asla gönderilmez
function view() {
  const c = config.current();
  return {
    provider: c.provider,
    baseUrl: c.baseUrl,
    timeoutMs: c.timeoutMs,
    syncHour: c.syncHour,
    apiKeySet: Boolean(c.apiKey),
    source: c.source,
    allowedHosts: config.allowedHosts(),
    secretsEnabled: settings.secretsEnabled(),
    production: process.env.NODE_ENV === 'production',
    lastChange: settings.meta(config.KEY),
  };
}

// Denetim kaydı ve geçmiş için: anahtar yalnızca durumuyla
const summary = (c, keyState) => ({ baseUrl: c.baseUrl, timeoutMs: c.timeoutMs, syncHour: c.syncHour, apiKey: keyState });

// İstekteki değerlerden aday ayar: doğrulanır, anahtar verilmediyse mevcut anahtar kullanılır
async function candidate(input) {
  const cur = config.current();
  const baseUrl = await config.normalizeBaseUrl(input.baseUrl);
  if (typeof input.apiKey === 'string' && input.apiKey && !settings.secretsEnabled()) {
    throw new AppError('API anahtarı kaydedilemiyor: sunucuda SETTINGS_SECRET tanımlı değil. Anahtarsız kaydedebilir ya da sistem yöneticisine bildirebilirsiniz.', 400);
  }
  const apiKey = input.apiKey === undefined ? cur.apiKey : input.apiKey || config.fromEnv().apiKey;
  return { ...cur, baseUrl, apiKey, timeoutMs: input.timeoutMs, syncHour: input.syncHour };
}

async function tryConnection(cfg) {
  try {
    return await uni.test(cfg);
  } catch (e) {
    throw new AppError(`Bağlantı testi başarısız: ${e.message}`, 422);
  }
}

router.get('/settings', (req, res) => res.json(view()));

router.post('/settings/test', settingsTestLimiter, validate(body), asyncHandler(async (req, res) => {
  const result = await tryConnection(await candidate(req.valid.body));
  await audit(req, 'university.settings.test', 'SystemSetting', undefined, { status: 'ok' });
  res.json({ ok: true, ...result });
}));

router.put('/settings', settingsTestLimiter, validate(body), asyncHandler(async (req, res) => {
  const input = req.valid.body;
  const before = config.current();
  const next = await candidate(input);
  const result = await tryConnection(next);
  const keyState = input.apiKey === undefined ? (before.apiKey ? 'ayarlı' : 'yok') : input.apiKey ? 'değişti' : 'kaldırıldı';
  const saved = settings.value(config.KEY);
  const fromEnv = config.fromEnv();
  // Yalnızca .env'den farklı olan değerler panel değeri olarak yazılır; aynıysa .env geçerli kalır
  const value = {
    ...(next.baseUrl !== fromEnv.baseUrl || saved.baseUrl ? { baseUrl: next.baseUrl } : {}),
    ...(next.timeoutMs !== fromEnv.timeoutMs || saved.timeoutMs !== undefined ? { timeoutMs: next.timeoutMs } : {}),
    ...(next.syncHour !== fromEnv.syncHour || saved.syncHour !== undefined ? { syncHour: next.syncHour } : {}),
  };
  const entry = { action: 'update', before: summary(before, before.apiKey ? 'ayarlı' : 'yok'), after: summary(next, keyState) };
  const doc = await settings.set(config.KEY, { value, secrets: { apiKey: input.apiKey } }, req.user, entry);
  await audit(req, 'university.settings.update', 'SystemSetting', doc._id, { before: entry.before, after: entry.after });
  const nextRun = sync.reschedule();
  res.json({ ...view(), test: result, nextRun });
}));

// Varsayılana dön: panel değerleri (adres, anahtar, zaman aşımı, saat) kaldırılır, .env değerleri geçerli olur
router.post('/settings/reset', asyncHandler(async (req, res) => {
  const before = config.current();
  const env = config.fromEnv();
  const entry = { action: 'reset', before: summary(before, before.apiKey ? 'ayarlı' : 'yok'), after: summary(env, env.apiKey ? 'ayarlı' : 'yok') };
  const doc = await settings.set(config.KEY, { value: {}, secrets: { apiKey: null } }, req.user, entry);
  await audit(req, 'university.settings.reset', 'SystemSetting', doc._id, { before: entry.before, after: entry.after });
  const nextRun = sync.reschedule();
  res.json({ ...view(), nextRun });
}));

module.exports = router;
