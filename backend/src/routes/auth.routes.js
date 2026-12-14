const router = require('express').Router();
const { login, me, switchRole } = require('../controllers/authController');
const { protect } = require('../middlewares/auth');
const { loginLimiter, loginIpLimiter } = require('../middlewares/security');

// Uygulamadan hesap açılmaz ve ŞİFRE DEĞİŞTİRİLMEZ: şifreler üniversitenin ana sisteminde yönetilir.
router.post('/login', loginIpLimiter, loginLimiter, login);
router.get('/me', protect, me);
// Bölüm başkanı: Danışman Paneli ↔ Yönetici Paneli (şifre sorulmaz, başkanlık veritabanından denetlenir)
router.post('/switch-role', protect, switchRole);

module.exports = router;
