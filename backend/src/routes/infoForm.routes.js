// /api/students/me/form ve /api/students/me/documents — oturum ve öğrenci rolü üst yönlendiricide denetlenir.
const mongoose = require('mongoose');
const asyncHandler = require('../utils/asyncHandler');
const AppError = require('../utils/AppError');
const { uploadLimiter } = require('../middlewares/security');
const { audit } = require('../services/auditService');
const { PRIVACY_NOTICE } = require('../config/privacy');
const service = require('../services/infoFormService');
const myStudents = require('../services/myStudentsService');
const { studentForms } = require('../services/studentForm');
const User = require('../models/User');

const privacy = (user) => user.privacyNotice?.version === PRIVACY_NOTICE.version;
// Aydınlatma metni onaylanmadan form kaydedilmez (428)
function assertPrivacy(user) {
  if (privacy(user)) return;
  const err = new AppError('Kaydetmeden önce kişisel verilerin işlenmesine ilişkin aydınlatma metnini okuyup onaylamanız gerekiyor.', 428);
  err.code = 'PRIVACY_NOTICE_REQUIRED';
  err.version = PRIVACY_NOTICE.version;
  throw err;
}
const ctx = (req) => ({ privacy: privacy(req.user) });
const validId = (id) => {
  if (!mongoose.isValidObjectId(id)) throw new AppError('Geçersiz kimlik (ID)', 400);
};

const form = require('express').Router();
// Öğrencinin KENDİ resmî Bilgi Formu (danışmanınkiyle aynı belge). Kimlik oturumdan gelir; istekten alınmaz.
const ownForm = asyncHandler(async (req, res) => {
  const student = await myStudents.adminDetail(req.user._id, (await User.findById(req.user.danisman).select('name').lean())?.name);
  if (!student.profile?.form?.submittedAt) throw new AppError('PDF, formu tamamlayıp gönderdikten sonra indirilebilir', 409);
  await audit(req, 'form.view', 'User', req.user._id);
  const data = studentForms([student]);
  res.set({ 'Content-Type': 'application/pdf', 'Content-Disposition': `attachment; filename="bilgi-formu-${student.studentNo || 'ogrenci'}.pdf"`, 'Content-Length': data.length, 'Cache-Control': 'no-store', 'X-Form-Status': student.form });
  res.end(data);
});
form.get('/', asyncHandler(async (req, res) => res.json(await service.view(req.user, ctx(req)))));
form.put('/', asyncHandler(async (req, res) => {
  assertPrivacy(req.user);
  const out = await service.save(req.user, req.body, ctx(req));
  if (out.changedSections.length) await audit(req, 'profile.update', 'User', req.user._id, { fields: out.changedSections });
  res.json(out);
}));
form.post('/submit', asyncHandler(async (req, res) => {
  assertPrivacy(req.user);
  try {
    const out = await service.submit(req.user, req.body, ctx(req));
    await audit(req, 'profile.update', 'User', req.user._id, { fields: ['bilgi formu'] });
    res.json(out);
  } catch (e) {
    if (e.missing) return res.status(400).json({ message: e.message, missing: e.missing });
    throw e;
  }
}));

const documents = require('express').Router();
documents.get('/', asyncHandler(async (req, res) => res.json({ documents: await service.listDocuments(req.user._id) })));
documents.post('/', uploadLimiter, asyncHandler(async (req, res) => {
  assertPrivacy(req.user);
  res.status(201).json({ document: await service.addDocument(req.user, req.body) });
}));
documents.get('/:id/file', asyncHandler(async (req, res) => {
  validId(req.params.id);
  sendFile(res, await service.documentFile(req.user._id, req.params.id));
}));
documents.post('/:id/remove', asyncHandler(async (req, res) => {
  validId(req.params.id);
  await service.removeDocument(req.user, req.params.id);
  res.json({ ok: true });
}));

// Dosya adı başlıkta yalnızca ASCII; asıl ad filename* ile gönderilir
function sendFile(res, doc) {
  // lean() ile dosya MongoDB Binary olarak gelir
  const data = Buffer.isBuffer(doc.data) ? doc.data : Buffer.from(doc.data.buffer);
  res.set({
    'Content-Type': doc.mime,
    'Content-Length': data.length,
    'Content-Disposition': `inline; filename="belge"; filename*=UTF-8''${encodeURIComponent(doc.filename)}`,
    'Cache-Control': 'no-store',
    'X-Content-Type-Options': 'nosniff',
  });
  res.end(data);
}

module.exports = { form, documents, sendFile, ownForm };
