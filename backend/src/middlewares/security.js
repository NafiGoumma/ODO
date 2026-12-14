const helmet = require('helmet');
const { rateLimit, ipKeyGenerator } = require('express-rate-limit');

// API yalnızca JSON döndürür: en kısıtlayıcı CSP + diğer güvenlik başlıkları
const securityHeaders = helmet({
  contentSecurityPolicy: { directives: { defaultSrc: ["'none'"], frameAncestors: ["'none'"] } },
  crossOriginResourcePolicy: { policy: 'same-site' },
});

// MongoDB operatör enjeksiyonu: gövde/parametrelerde "$" ile başlayan veya "." içeren
// anahtarlar ve nesne/dizi içinde operatör taşıyan değerler reddedilir.
function hasOperator(value, depth = 0) {
  if (depth > 10) return true;
  if (Array.isArray(value)) return value.some((v) => hasOperator(v, depth + 1));
  if (value && typeof value === 'object') {
    return Object.entries(value).some(([k, v]) => k.startsWith('$') || k.includes('.') || hasOperator(v, depth + 1));
  }
  return false;
}

function rejectOperators(req, res, next) {
  if (hasOperator(req.body) || hasOperator(req.params) || hasOperator(req.query)) {
    return res.status(400).json({ message: 'Geçersiz istek içeriği' });
  }
  next();
}

const tooMany = (message) => (_req, res) => res.status(429).json({ message });

// Kaba kuvvet: aynı IP + e-posta için 15 dakikada 10 hatalı giriş
const loginLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 10,
  skipSuccessfulRequests: true,
  standardHeaders: 'draft-7',
  legacyHeaders: false,
  keyGenerator: (req) => `${ipKeyGenerator(req.ip)}|${String(req.body?.email || '').trim().toLowerCase()}`,
  handler: tooMany('Çok fazla hatalı giriş denemesi. Lütfen 15 dakika sonra tekrar deneyin.'),
});

// Aynı IP'den farklı hesaplara yayılan denemeler (credential stuffing)
const loginIpLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 50,
  skipSuccessfulRequests: true,
  standardHeaders: 'draft-7',
  legacyHeaders: false,
  handler: tooMany('Bu ağdan çok fazla hatalı giriş denemesi yapıldı. Lütfen daha sonra tekrar deneyin.'),
});

// Bildirim üreten işlemler: kullanıcı başına saatte 20
const notifyLimiter = rateLimit({
  windowMs: 60 * 60 * 1000,
  limit: 20,
  standardHeaders: 'draft-7',
  legacyHeaders: false,
  keyGenerator: (req) => String(req.user?._id || ipKeyGenerator(req.ip)),
  handler: tooMany('Çok fazla istek gönderdiniz. Lütfen bir süre sonra tekrar deneyin.'),
});

// Görüşme oluşturma: danışman başına saatte 100 (geçmiş görüşmeler topluca girilebilsin; 30.11.2026 kararı)
const meetingLimiter = rateLimit({
  windowMs: 60 * 60 * 1000,
  limit: 100,
  standardHeaders: 'draft-7',
  legacyHeaders: false,
  keyGenerator: (req) => String(req.user?._id || ipKeyGenerator(req.ip)),
  handler: tooMany('Çok fazla istek gönderdiniz. Lütfen bir süre sonra tekrar deneyin.'),
});

// Üniversite bağlantı ayarı: test ve kaydetme, kullanıcı başına dakikada 10 (her biri dış sunucuya istek gönderir)
const settingsTestLimiter = rateLimit({
  windowMs: 60 * 1000,
  limit: 10,
  standardHeaders: 'draft-7',
  legacyHeaders: false,
  keyGenerator: (req) => String(req.user?._id || ipKeyGenerator(req.ip)),
  handler: tooMany('Çok fazla bağlantı denemesi. Bir dakika sonra yeniden deneyin.'),
});

// Fotoğraf yükleme: kullanıcı başına saatte 40
const uploadLimiter = rateLimit({
  windowMs: 60 * 60 * 1000,
  limit: 40,
  standardHeaders: 'draft-7',
  legacyHeaders: false,
  keyGenerator: (req) => String(req.user?._id || ipKeyGenerator(req.ip)),
  handler: tooMany('Çok fazla dosya yüklediniz. Lütfen daha sonra tekrar deneyin.'),
});

// Genel API sınırı: oturum açmış kullanıcı başına dakikada 300 istek; anonim / geçersiz token için IP başına.
// Kampüs ağlarında çok sayıda kullanıcı tek bir dış IP'yi (NAT) paylaşır; IP'ye göre sınır herkesi birlikte engellerdi.
// Anahtar yalnızca İMZASI DOĞRULANMIŞ token'dan alınır: rastgele sahte token üreterek sınırı aşmak mümkün değildir.
const jwt = require('jsonwebtoken');
function apiKey(req) {
  const h = req.headers.authorization || '';
  if (h.startsWith('Bearer ')) {
    try {
      const { id } = jwt.verify(h.slice(7), process.env.JWT_SECRET, { algorithms: ['HS256'] });
      if (id) return `u:${id}`;
    } catch {
      /* geçersiz token → IP anahtarı */
    }
  }
  return `ip:${ipKeyGenerator(req.ip)}`;
}
const apiLimiter = rateLimit({
  windowMs: 60 * 1000,
  limit: 300,
  keyGenerator: apiKey,
  standardHeaders: 'draft-7',
  legacyHeaders: false,
  handler: tooMany('Çok fazla istek. Lütfen biraz bekleyin.'),
});

module.exports = { securityHeaders, settingsTestLimiter, rejectOperators, loginLimiter, loginIpLimiter, notifyLimiter, meetingLimiter, uploadLimiter, apiLimiter };
