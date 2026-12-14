const mongoose = require('mongoose');
const User = require('../models/User');
const StudentProfile = require('../models/StudentProfile');
const ProfileChange = require('../models/ProfileChange');
const AppError = require('../utils/AppError');
const asyncHandler = require('../utils/asyncHandler');
const { assertId } = require('../utils/validate');
const { normalizeProfileOutput } = require('../dictionary/profile');
const advisorService = require('../services/advisorService');
const { audit } = require('../services/auditService');
const AcademicSnapshot = require('../models/AcademicSnapshot');
const infoForm = require('../services/infoFormService');
const AdvisingMeeting = require('../models/AdvisingMeeting');

// Öğrencinin bu danışmana atanmış olduğunu doğrular.
async function findOwnStudent(danismanId, studentId) {
  assertId(studentId, 'Öğrenci');
  const student = await User.findOne({ _id: studentId, role: 'ogrenci', danisman: danismanId, isActive: mongoose.trusted({ $ne: false }) })
    .populate('faculty', 'name')
    .populate('department', 'name')
    .populate('programUnit', 'name');
  if (!student) throw new AppError('Öğrenci bulunamadı veya size atanmamış', 404);
  return student;
}

// GET /api/danisman/students/:id
exports.getStudent = asyncHandler(async (req, res) => {
  const student = await findOwnStudent(req.user._id, req.params.id);
  const [profile, changes] = await Promise.all([
    StudentProfile.findOne({ student: student._id }),
    ProfileChange.find({ student: student._id }).sort('-createdAt').limit(10),
  ]);
  await audit(req, 'profile.view', 'User', student._id);
  // Akademik durum (P8): resmî kaynaktan içe aktarılan dönem kayıtları — yalnızca danışmana, bilgi amaçlı
  const academic = await AcademicSnapshot.find({ student: student._id }).sort({ term: -1, syncedAt: -1 }).limit(12).select('-importJobId -__v').lean();
  const own = normalizeProfileOutput(profile);
  if (own?.form) own.form = require('../dictionary/infoForm').withAccount(own.form, student);
  // KVKK (Faz 4): form, belgeler ve değişiklik geçmişi yalnızca öğrencinin açık rızası ölçüsünde
  const consent = require('../services/consentService');
  const shared = consent.sharing(student);
  const { consents: _c, ...studentView } = student.toJSON();
  res.json({
    student: studentView,
    profile: consent.forStaff(own, student) || null,
    changes: shared ? changes : [],
    assignments: await advisorService.history(student._id),
    academic,
    documents: shared ? await infoForm.listDocuments(student._id) : [],
    consent: consent.flags(student),
  });
});

// GET /api/danisman/students/:id/notes — öğrencinin bütün danışmanlarının görüşme kayıtları ve notları (salt okunur).
// Danışman değişince yeni danışman ÖNCEKİ danışmanların notlarını (özel notlar dâhil) yazanın adıyla görür; kimse başkasının
// notunu değiştiremez (bu uç yalnızca okur). Yalnızca öğrencinin ŞU ANKİ danışmanı açabilir; her görüntüleme denetim kaydına yazılır.
exports.getStudentNotes = asyncHandler(async (req, res) => {
  const student = await findOwnStudent(req.user._id, req.params.id);
  const meetings = await AdvisingMeeting.find({ studentIds: student._id })
    .sort({ scheduledAt: -1, _id: 1 }).limit(300)
    .select('advisorId scheduledAt topic title status summary decisions privateNote description channel')
    .populate('advisorId', 'name').lean();
  await audit(req, 'notes.view', 'User', student._id, { count: meetings.length });
  res.json({
    notes: meetings.map((m) => ({
      _id: m._id, scheduledAt: m.scheduledAt, topic: m.topic, title: m.title || '', status: m.status, channel: m.channel,
      summary: m.summary || '', decisions: m.decisions || '', privateNote: m.privateNote || '',
      author: { _id: m.advisorId?._id || null, name: m.advisorId?.name || 'Silinmiş hesap' },
      own: String(m.advisorId?._id) === String(req.user._id),
    })),
  });
});

// GET /api/danisman/students/:id/documents/:docId — bilgi formuna eklenmiş belge (yalnızca öğrencinin danışmanı)
exports.getStudentDocument = asyncHandler(async (req, res) => {
  const student = await findOwnStudent(req.user._id, req.params.id);
  if (!require('../services/consentService').sharing(student)) throw new AppError('Öğrenci, Bilgi Formu ve belgelerinin paylaşılmasına açık rıza vermedi', 403);
  assertId(req.params.docId, 'Belge');
  const doc = await infoForm.documentFile(student._id, req.params.docId);
  await audit(req, 'document.view', 'User', student._id);
  require('../routes/infoForm.routes').sendFile(res, doc);
});

