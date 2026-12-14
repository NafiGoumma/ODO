const notFound = (req, res) => {
  res.status(404).json({ message: `Bulunamadı: ${req.originalUrl}` });
};

// eslint-disable-next-line no-unused-vars
const errorHandler = (err, _req, res, _next) => {
  let status = err.statusCode || 500;
  let message = err.message || 'Sunucu hatası';

  if (err.name === 'ValidationError') {
    status = 400;
    message = Object.values(err.errors).map((e) => e.message).join(', ');
  } else if (err.name === 'CastError') {
    status = 400;
    message = 'Geçersiz kimlik (ID)';
  } else if (err.code === 11000) {
    status = 409;
    const labels = { name: 'ad', email: 'e-posta', faculty: 'fakülte', student: 'öğrenci', code: 'birim kodu', studentNo: 'öğrenci numarası', parentUnitId: 'üst birim' };
    const fields = Object.keys(err.keyValue || {}).map((k) => labels[k] || k);
    message = `Bu ${fields.join(' / ') || 'kayıt'} zaten kullanılıyor`;
  } else if (err.type === 'entity.parse.failed') {
    status = 400;
    message = 'Geçersiz JSON gövdesi';
  }

  if (status === 500) console.error(err);
  // Makinece okunabilir hata kodu (örn. LAST_UNIVERSITY_ADMIN, PRIVACY_NOTICE_REQUIRED) arayüze iletilir
  const code = status !== 500 && typeof err.code === 'string' ? { code: err.code } : {};
  // KVKK kapısı: karar bekleyen metinler
  if (status === 428 && Array.isArray(err.pending)) code.pending = err.pending;
  res.status(status).json({ message: status === 500 ? 'Sunucu hatası' : message, ...code });
};

module.exports = { notFound, errorHandler };
