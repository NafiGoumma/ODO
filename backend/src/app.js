const express = require('express');
const cors = require('cors');
const { notFound, errorHandler } = require('./middlewares/error');
const { securityHeaders, rejectOperators, apiLimiter } = require('./middlewares/security');

const app = express();

app.disable('x-powered-by');
app.use(securityHeaders);
app.use(cors({ origin: process.env.CLIENT_URL || 'http://localhost:5173' }));
// Aşağıdaki yollar dışında tüm uçlar 100 KB ile sınırlıdır
// Profil fotoğrafı: üç boyut birlikte gönderilir
app.use('/api/photos/me', express.json({ limit: '1100kb' }));
// Bilgi formu belgeleri: en fazla 2 MB dosya (base64 ile ≈2,7 MB)
app.use('/api/students/me/documents', express.json({ limit: '3mb' }));
// Belge sistemi (Faz 9): en çok 5 MB dosya, base64 ile ~6,7 MB
app.use('/api/students/me/submissions', express.json({ limit: '7mb' }));
// Toplu seçimde binlerce öğrenci kimliği gönderilebilir (üst sınır uçta denetlenir)
app.use('/api/admin/directory', express.json({ limit: '200kb' }));
app.use(express.json({ limit: '100kb' }));
app.use('/api', apiLimiter);
app.use(rejectOperators);
// Kalıcı silme API düzeyinde kapalıdır: hiçbir rol, hiçbir yolda DELETE kullanamaz
app.use('/api', (req, res, next) => {
  if (req.method !== 'DELETE') return next();
  res.status(405).json({ code: 'DELETE_DISABLED', message: require('./utils/preserve').MESSAGE });
});

app.get('/api/health', (_req, res) => res.json({ status: 'ok' }));
app.get('/api/meta', (_req, res) => res.json({ version: require('../package.json').version }));
// Kodlu alanların Türkçe etiketleri (arayüz tek kaynaktan okur)
app.get('/api/meta/privacy-notice', (_req, res) => res.json(require('./config/privacy').PRIVACY_NOTICE));
app.get('/api/meta/dictionary', (_req, res) => res.json(require('./dictionary')));
// KVKK metinleri (herkese açık; giriş sayfası ve alt bilgi bağlantısı)
app.get('/api/meta/consents', (_req, res) => res.json(require('./routes/consent.routes').publicTexts()));

app.use('/api/auth', require('./routes/auth.routes'));
app.use('/api/students', require('./routes/student.routes'));
app.use('/api/danisman', require('./routes/danisman.routes'));
app.use('/api/admin', require('./routes/admin.routes'));
app.use('/api/notifications', require('./routes/notification.routes'));
app.use('/api/advising', require('./routes/advising.routes'));
app.use('/api/photos', require('./routes/photo.routes'));
app.use('/api/consents', require('./routes/consent.routes'));

app.use(notFound);
app.use(errorHandler);

module.exports = app;
