const bcrypt = require('bcryptjs');
const User = require('../models/User');
const AppError = require('../utils/AppError');
const asyncHandler = require('../utils/asyncHandler');
const signToken = require('../utils/token');
const { sessionUser, isHead } = require('../services/sessionRole');
const uni = require('../integration/universityClient');
const { audit } = require('../services/auditService');
const consent = require('../services/consentService');
// consentPending: KVKK kapısında karar bekleyen metinler (Faz 4); consents özeti arayüze gönderilmez
const withAssignment = (user) => {
  const { consents: _c, ...rest } = user.toJSON();
  return { ...rest, assignment: user.$locals.assignment, canSwitch: Boolean(user.$locals.canSwitch), consentPending: consent.pending(user) };
};

// Kullanıcı bulunamadığında da bcrypt karşılaştırması yapılır; böylece yanıt süresinden
// e-postanın kayıtlı olup olmadığı anlaşılamaz (zamanlama ile kullanıcı keşfi).
const DUMMY_HASH = bcrypt.hashSync('zamanlama-koruma-1', 12);

// POST /api/auth/login
// İsteğe bağlı "role": giriş sayfasında seçilen kullanıcı türü. Yetki VERMEZ; yalnızca hesabın kayıtlı rolüyle
// karşılaştırılır, uyuşmazsa oturum açılmaz. "admin" yalnızca üniversitenin bölüm başkanı olarak bildirdiği
// personel hesabında açılır. Rol ve yetkiler her zaman veritabanındaki hesaptan gelir.
exports.login = asyncHandler(async (req, res) => {
  const { email, password, role } = req.body;
  if (typeof email !== 'string' || typeof password !== 'string' || !email || !password) {
    throw new AppError('E-posta ve şifre zorunludur', 400);
  }
  if (role !== undefined && !User.ROLES.includes(role)) throw new AppError('Geçersiz kullanıcı türü', 400);

  // Mobil klavyeler sonda boşluk ekleyebilir; e-postayı normalize et.
  const user = await User.findOne({ email: email.trim().toLowerCase() }).select('+password');
  // Üniversite bağlantısı varsa BÜTÜN girişler (yönetici dâhil) üniversitenin doğrulama servisiyle yapılır.
  // Servise ulaşılamazsa giriş yapılamaz (yerel şifreyle yedek yol yoktur); açık oturumlar etkilenmez.
  // Bağlantı ayarlanmamışsa (geliştirme/test) hesaptaki şifre karması kullanılır.
  let ok;
  if (uni.configured()) {
    try {
      ok = await uni.verify(email.trim().toLowerCase(), password);
    } catch {
      throw new AppError('Üniversite sistemine şu anda ulaşılamıyor. Biraz sonra yeniden deneyin.', 503);
    }
  } else {
    ok = await bcrypt.compare(password, user ? user.password : DUMMY_HASH);
  }
  if (!user || !ok) throw new AppError('E-posta veya şifre hatalı', 401);
  if (user.isActive === false) throw new AppError('Hesabınız pasifleştirilmiş. Sistem yöneticinize başvurun.', 401);
  // Yalnızca şifre doğrulandıktan sonra: hesabın rolü hakkında kimliği doğrulanmamış kişiye bilgi verilmez.
  if (user.role !== 'admin' && role !== undefined && role !== user.role && !(role === 'admin' && isHead(user))) {
    throw new AppError('Bu hesap seçtiğiniz kullanıcı türüne ait değil. Geri dönüp doğru kullanıcı türünü seçin.', 403);
  }
  await sessionUser(user, role);

  res.json({ token: signToken(user), user: withAssignment(user) });
});

// GET /api/auth/me
exports.me = asyncHandler(async (req, res) => {
  const user = await sessionUser(await User.findById(req.user._id), req.user.role === 'admin' ? 'admin' : undefined);
  await user.populate([{ path: 'faculty', select: 'name' }, { path: 'department', select: 'name' }, { path: 'danisman', select: 'name email' }]);
  res.json({ user: withAssignment(user) });
});

// POST /api/auth/switch-role { as: 'admin' | 'danisman' } — bölüm başkanı paneller arasında geçer (Faz 3).
// Şifre yeniden sorulmaz; başkanlık o anda VERİTABANINDAN denetlenir (üniversite sisteminde kalkmışsa 403).
// Aynı süre politikasıyla yeni oturum anahtarı verilir; geçiş denetim kaydına yazılır.
exports.switchRole = asyncHandler(async (req, res) => {
  const { as } = req.body || {};
  if (!['admin', 'danisman'].includes(as)) throw new AppError('Geçersiz istek (as): admin ya da danisman olmalı', 400);
  const fresh = await User.findById(req.user._id);
  if (!fresh || fresh.isActive === false || !isHead(fresh)) throw new AppError('Panel geçişi yalnızca bölüm başkanlarına açıktır', 403);
  const from = req.user.role;
  const user = await sessionUser(fresh, as === 'admin' ? 'admin' : undefined);
  await audit(req, 'auth.switch_role', 'User', user._id, { from, to: as });
  res.json({ token: signToken(user), user: withAssignment(user) });
});
