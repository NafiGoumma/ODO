const jwt = require('jsonwebtoken');
const User = require('../models/User');
const AppError = require('../utils/AppError');
const asyncHandler = require('../utils/asyncHandler');
const { sessionUser } = require('../services/sessionRole');
const consent = require('../services/consentService');

// JWT doğrular ve req.user'ı yükler. Rol token'dan değil, her istekte veritabanından okunur.
const protect = asyncHandler(async (req, _res, next) => {
  const header = req.headers.authorization || '';
  const token = header.startsWith('Bearer ') ? header.slice(7) : null;
  if (!token) throw new AppError('Oturum açmanız gerekiyor', 401);

  let payload;
  try {
    payload = jwt.verify(token, process.env.JWT_SECRET, { algorithms: ['HS256'] });
  } catch {
    throw new AppError('Geçersiz veya süresi dolmuş oturum', 401);
  }

  const user = await User.findById(payload.id).select('+passwordChangedAt');
  if (!user) throw new AppError('Kullanıcı artık mevcut değil', 401);
  if (user.isActive === false) throw new AppError('Hesabınız pasifleştirilmiş', 401);

  // Şifre değiştirildiyse, değişiklikten önce verilen token'lar geçersizdir.
  if (user.passwordChangedAt && payload.iat < Math.floor(user.passwordChangedAt.getTime() / 1000)) {
    throw new AppError('Şifreniz değiştirildi, lütfen tekrar giriş yapın', 401);
  }

  // Yönetici oturumu bölüm başkanlığına bağlıdır; başkanlık üniversite sisteminde kalkınca erişim anında kesilir
  req.user = await sessionUser(user, payload.as);

  // KVKK giriş kapısı (Faz 4): kişinin kitlesindeki metinlere güncel sürümüyle karar vermesi ve zorunlu metinleri kabul
  // etmesi gerekir. Eksikse yalnızca oturum, onay ve meta uçları açıktır; diğerleri 428 CONSENT_REQUIRED.
  // Başka bir rolün alanına yapılan istekte önce rol denetimi (403) yapılır; kapı yalnızca kişinin girebileceği yerde
  const area = ROLE_AREAS.find(([prefix]) => req.originalUrl.startsWith(prefix));
  if (!CONSENT_OPEN.some((p) => req.originalUrl.startsWith(p)) && !(area && area[1] !== req.user.role)) {
    const waiting = consent.pending(req.user);
    if (waiting.length) {
      const err = new AppError('Devam etmeden önce KVKK metinlerini okuyup kararınızı vermeniz gerekiyor.', 428);
      err.code = 'CONSENT_REQUIRED';
      err.pending = waiting;
      throw err;
    }
  }
  next();
});
const CONSENT_OPEN = ['/api/auth/', '/api/consents', '/api/meta'];
const ROLE_AREAS = [['/api/admin', 'admin'], ['/api/danisman', 'danisman'], ['/api/students', 'ogrenci']];

// Belirtilen rollere erişim izni verir.
const authorize = (...roles) => (req, _res, next) => {
  if (!req.user || !roles.includes(req.user.role)) {
    return next(new AppError('Bu işlem için yetkiniz yok', 403));
  }
  next();
};

const adminOnly = authorize('admin');
const danismanOnly = authorize('danisman');
const ogrenciOnly = authorize('ogrenci');

module.exports = { protect, authorize, adminOnly, danismanOnly, ogrenciOnly };
