const mongoose = require('mongoose');
const StudentProfile = require('../models/StudentProfile');
const ProfileChange = require('../models/ProfileChange');
const ProfileReview = require('../models/ProfileReview');
const User = require('../models/User');
const AcademicSnapshot = require('../models/AcademicSnapshot');
const advisorService = require('../services/advisorService');
const Notification = require('../models/Notification');
const AppError = require('../utils/AppError');
const asyncHandler = require('../utils/asyncHandler');
const pick = require('../utils/pick');
const { normalizeProfileInput, normalizeProfileOutput, formComplete } = require('../dictionary/profile');
const AdvisingMeeting = require('../models/AdvisingMeeting');
const { subjectOf } = require('../services/meetingRecords');
const { currentTerm } = require('../config/terms');

// Öğrencinin yazabileceği alanlar (lastReviewedAt, student vb. yalnızca sunucuda yazılır)
const PROFILE_FIELDS = [
  // Profil fotoğrafı bu uçtan yazılmaz: dosya yükleme /api/photos üzerinden yapılır
  'phone', 'address', 'housingType', 'familyHouseStatus', 'emergencyContact', 'parentInfo',
  'family', 'economic', 'workingStatus', 'interests', 'hobbies', 'experiences', 'skills', 'specialStatus', 'scholarship',
];
const NESTED = {
  parentInfo: ['fatherName', 'fatherJob', 'fatherPhone', 'fatherEmployment', 'fatherEducation', 'motherName', 'motherJob', 'motherPhone', 'motherEmployment', 'motherEducation', 'familyIncome'],
  emergencyContact: ['name', 'relation', 'phone'],
  family: ['size', 'siblings', 'dependents'],
  economic: ['monthlyExpenses', 'incomeMeasuredAt', 'otherSupport'],
  interests: ['sports', 'sportsOther', 'cultural', 'tech', 'activities', 'otherRequested'],
  skills: ['languages', 'technical'],
  specialStatus: ['codes', 'consent', 'unitConsent'],
  scholarship: ['familyStatus', 'universitySiblings', 'schoolSiblings', 'dormType', 'incomeStatus'],
};

// Değişikliği danışmana okunur biçimde anlatmak için alan adları
const FIELD_LABELS = {
  phone: 'telefon',
  photoUrl: 'fotoğraf',
  address: 'adres',
  housingType: 'barınma türü',
  familyHouseStatus: 'aile evi durumu',
  emergencyContact: 'acil durum kişisi',
  hobbies: 'hobiler',
  interests: 'ilgi alanları',
  workingStatus: 'çalışma durumu',
  'parentInfo.fatherName': 'baba adı',
  'parentInfo.fatherJob': 'baba mesleği',
  'parentInfo.fatherPhone': 'baba telefonu',
  'parentInfo.fatherEmployment': 'baba çalışma durumu',
  'parentInfo.fatherEducation': 'baba eğitim durumu',
  'parentInfo.motherName': 'anne adı',
  'parentInfo.motherJob': 'anne mesleği',
  'parentInfo.motherPhone': 'anne telefonu',
  'parentInfo.motherEmployment': 'anne çalışma durumu',
  'parentInfo.motherEducation': 'anne eğitim durumu',
  'parentInfo.familyIncome': 'aile geliri',
  'family.size': 'hane büyüklüğü',
  'family.siblings': 'kardeş sayısı',
  'family.dependents': 'bakmakla yükümlü kişi',
  'economic.monthlyExpenses': 'aylık harcama',
  'economic.otherSupport': 'başka burs/destek',
  scholarship: 'burs değerlendirme bilgileri',
  experiences: 'deneyimler',
  skills: 'beceriler',
  'specialStatus.codes': 'özel durum beyanı',
  'specialStatus.unitConsent': 'özel durum beyanı',
};

// Özel durum beyanı: değişiyorsa açık rıza zorunlu; boş liste beyanı tamamen siler (rızanın geri alınması).
// unitConsent ayrı ve isteğe bağlı rızadır: yetkili üniversite destek birimlerinin de görmesine izin verir.
function applyConsent(data, before) {
  if (data.specialStatus === undefined) return;
  const codes = Array.isArray(data.specialStatus.codes) ? [...new Set(data.specialStatus.codes)] : [];
  if (!codes.length) {
    data.specialStatus = undefined;
    return;
  }
  const old = before?.specialStatus;
  const same = old?.consentAt && JSON.stringify([...(old.codes || [])].sort()) === JSON.stringify([...codes].sort());
  if (!same && data.specialStatus.consent !== true) throw new AppError('Özel durum beyanını kaydetmek için açık rıza kutusunu işaretlemeniz gerekir.', 400);
  // Gönderilmediyse önceki paylaşım rızası korunur; yeni beyanda varsayılan "paylaşma"dır
  const unitConsent = data.specialStatus.unitConsent === undefined ? Boolean(same && old.unitConsent) : data.specialStatus.unitConsent === true;
  data.specialStatus = { codes, consentAt: same ? old.consentAt : new Date(), unitConsent };
}

const read = (obj, path) => path.split('.').reduce((o, k) => (o == null ? undefined : o[k]), obj);
const isEmpty = (v) =>
  v === undefined || v === null || v === '' || (Array.isArray(v) && !v.length) ||
  (v && typeof v === 'object' && !Array.isArray(v) && !(v instanceof Date) && Object.values(v).every(isEmpty));
const norm = (v) => (isEmpty(v) ? null : JSON.stringify(v));

// Değişen alanlar: okunur ad + yol + eski ve yeni değer. Özel durum beyanının değeri saklanmaz.
function changedDetails(before, after) {
  return Object.keys(FIELD_LABELS)
    .filter((path) => norm(read(before, path)) !== norm(read(after, path)))
    .map((path) => {
      const secret = path.startsWith('specialStatus');
      const value = (v) => (secret || isEmpty(v) ? null : JSON.parse(JSON.stringify(v)));
      return { field: FIELD_LABELS[path], path, from: value(read(before, path)), to: value(read(after, path)) };
    });
}

const isObj = (v) => v && typeof v === 'object' && !Array.isArray(v);
// Boş metin, sayı/tarih/seçim alanlarında "değer yok" demektir
const blankToUndef = (o) => {
  for (const k of Object.keys(o)) if (o[k] === '' || o[k] === null) o[k] = undefined;
  return o;
};

// İstek gövdesini izinli alanlara indirger; bilinmeyen anahtarlar sessizce atılır
function sanitize(body) {
  const data = pick(body, PROFILE_FIELDS);
  for (const [key, allowed] of Object.entries(NESTED)) {
    if (data[key] === undefined) continue;
    if (!isObj(data[key])) {
      delete data[key];
      continue;
    }
    data[key] = pick(data[key], allowed);
  }
  if (data.parentInfo) {
    const pi = data.parentInfo;
    for (const k of ['familyIncome', 'fatherEmployment', 'motherEmployment', 'fatherEducation', 'motherEducation']) if (pi[k] === '' || pi[k] === null) delete pi[k];
  }
  if (data.family) blankToUndef(data.family);
  if (data.scholarship) blankToUndef(data.scholarship);
  if (data.economic) {
    blankToUndef(data.economic);
    if (data.economic.otherSupport !== undefined) {
      data.economic.otherSupport = isObj(data.economic.otherSupport) ? blankToUndef(pick(data.economic.otherSupport, ['has', 'supportType', 'provider', 'until'])) : undefined;
    }
  }
  if (data.experiences !== undefined) {
    data.experiences = Array.isArray(data.experiences)
      ? data.experiences.filter(isObj).map((e) => blankToUndef(pick(e, ['type', 'title', 'organization', 'startDate', 'endDate'])))
      : undefined;
  }
  if (data.skills?.languages !== undefined) {
    data.skills.languages = Array.isArray(data.skills.languages) ? data.skills.languages.filter(isObj).map((l) => blankToUndef(pick(l, ['language', 'level']))) : undefined;
  }
  if (typeof data.hobbies === 'string') {
    data.hobbies = data.hobbies.split(',').map((h) => h.trim()).filter(Boolean);
  }
  if (data.emergencyContact) blankToUndef(data.emergencyContact);
  for (const k of ['housingType', 'familyHouseStatus']) if (data[k] === '' || data[k] === null) data[k] = undefined;
  return normalizeProfileInput(data);
}

const { PRIVACY_NOTICE } = require('../config/privacy');
const { audit } = require('../services/auditService');
const privacyAccepted = (user) => user.privacyNotice?.version === PRIVACY_NOTICE.version;

// Aydınlatma metni onaylanmadan profil kaydedilmez (428 Precondition Required)
function assertPrivacyAccepted(user) {
  if (privacyAccepted(user)) return;
  const err = new AppError('Kaydetmeden önce kişisel verilerin işlenmesine ilişkin aydınlatma metnini okuyup onaylamanız gerekiyor.', 428);
  err.code = 'PRIVACY_NOTICE_REQUIRED';
  err.version = PRIVACY_NOTICE.version;
  throw err;
}

// GET /api/students/me/profile
exports.getMyProfile = asyncHandler(async (req, res) => {
  const profile = await StudentProfile.findOne({ student: req.user._id });
  res.json({
    profile: normalizeProfileOutput(profile) || null,
    currentTerm: currentTerm(),
    privacy: { required: !privacyAccepted(req.user), version: PRIVACY_NOTICE.version, acceptedAt: req.user.privacyNotice?.acceptedAt || null },
  });
});

// GET /api/students/me/identity — öğrencinin kimlik kartı: akademik bağlılık, kendi akademik kayıtları ve danışmanı
exports.getMyIdentity = asyncHandler(async (req, res) => {
  const me = await User.findById(req.user._id)
    .populate('faculty', 'name').populate('department', 'name').populate('programUnit', 'name')
    .populate({ path: 'danisman', select: 'name email faculty department isActive role', populate: [{ path: 'faculty', select: 'name' }, { path: 'department', select: 'name' }] });
  const [academic, assignments] = await Promise.all([
    AcademicSnapshot.find({ student: me._id }).sort({ term: -1, syncedAt: -1 }).limit(8).select('term program enrollmentStatus gpa ectsCompleted ectsTerm sourceSystem syncedAt -_id').lean(),
    advisorService.history(me._id),
  ]);
  // Yalnızca öğrencinin güncel ve etkin danışmanı gösterilir
  const adv = me.danisman && me.danisman.isActive !== false && me.danisman.role === 'danisman' ? me.danisman : null;
  const current = adv && assignments.find((a) => a.status === 'active' && String(a.advisorId?._id) === String(adv._id));
  res.json({
    student: { _id: me._id, name: me.name, email: me.email, studentNo: me.studentNo, faculty: me.faculty?.name, department: me.department?.name, program: me.programUnit?.name, classYear: me.classYear, status: me.lifecycle?.status || 'active' },
    academic,
    advisor: adv ? { _id: adv._id, name: adv.name, email: adv.email, faculty: adv.faculty?.name, department: adv.department?.name, since: current?.validFrom } : null,
    assignments: assignments.map((a) => ({ _id: a._id, advisor: a.advisorId ? { _id: a.advisorId._id, name: a.advisorId.name } : null, status: a.status, validFrom: a.validFrom, validTo: a.validTo })),
  });
});

// GET /api/students/me/home — Ana Sayfa: kimlik, bilgi formu durumu, güncel danışman ve en yakın üç randevu.
// Ana sayfaya ait ayrı veri yoktur; iptal edilen ya da zamanı geçen görüşme kendiliğinden listeden çıkar.
const HOME_UPCOMING = 3;
exports.getMyHome = asyncHandler(async (req, res) => {
  const me = await User.findById(req.user._id)
    .populate('faculty', 'name').populate('department', 'name')
    .populate({ path: 'danisman', select: 'name email phone faculty department isActive role', populate: [{ path: 'faculty', select: 'name' }, { path: 'department', select: 'name' }] });
  const filter = { studentIds: me._id, status: 'scheduled', scheduledAt: mongoose.trusted({ $gte: new Date() }) };
  const [profile, meetings, upcomingTotal, academic] = await Promise.all([
    StudentProfile.findOne({ student: me._id }).lean(),
    // Danışmanın özel notu ve grup görüşmesindeki diğer öğrenciler hiç okunmaz
    AdvisingMeeting.find(filter).sort({ scheduledAt: 1, _id: 1 }).limit(HOME_UPCOMING).select('scheduledAt topic title advisorId').populate('advisorId', 'name').lean(),
    AdvisingMeeting.countDocuments(filter),
    // Adım 49: öğrencinin kendi GANO ve toplam AKTS'si (üniversitenin son eşitlemesi)
    AcademicSnapshot.findOne({ student: me._id }).sort({ term: -1, syncedAt: -1 }).select('gpa ectsCompleted').lean(),
  ]);
  const adv = me.danisman && me.danisman.isActive !== false && me.danisman.role === 'danisman' ? me.danisman : null;
  let status = 'not_started';
  if (formComplete(profile)) status = 'complete';
  else if (profile?.form && require('../dictionary/infoForm').filled(profile.form)) status = 'incomplete';
  res.json({
    student: { _id: me._id, name: me.name, studentNo: me.studentNo, faculty: me.faculty?.name, department: me.department?.name, classYear: me.classYear, gpa: academic?.gpa ?? null, ects: academic?.ectsCompleted ?? null, nationality: me.nationality || '' },
    form: { status },
    advisor: adv ? { _id: adv._id, name: adv.name, email: adv.email, phone: adv.phone || '', faculty: adv.faculty?.name, department: adv.department?.name } : null,
    upcoming: meetings.map((m) => ({ _id: m._id, scheduledAt: m.scheduledAt, subject: subjectOf(m), advisor: m.advisorId ? { _id: m.advisorId._id, name: m.advisorId.name } : null })),
    upcomingTotal,
  });
});

// POST /api/students/me/privacy-notice  { version } — aydınlatma metninin okunduğunu kaydeder
exports.acceptPrivacyNotice = asyncHandler(async (req, res) => {
  if (req.body?.version !== PRIVACY_NOTICE.version) throw new AppError('Aydınlatma metninin güncel sürümünü onaylayın', 400);
  const acceptedAt = new Date();
  // Faz 4: onay kaydına da eklenir (aynı metin, aynı sürüm)
  await require('../services/consentService').record(req, { aydinlatma: true });
  await req.user.constructor.updateOne({ _id: req.user._id }, { $set: { privacyNotice: { version: PRIVACY_NOTICE.version, acceptedAt } } });
  await audit(req, 'privacy.accept', 'User', req.user._id, { kind: PRIVACY_NOTICE.version });
  res.json({ privacy: { required: false, version: PRIVACY_NOTICE.version, acceptedAt } });
});

// PUT /api/students/me/profile — profili günceller, değişen alanları kaydeder ve danışmana bildirir.
exports.updateMyProfile = asyncHandler(async (req, res) => {
  assertPrivacyAccepted(req.user);
  const data = sanitize(req.body);
  const before = normalizeProfileOutput(await StudentProfile.findOne({ student: req.user._id }).lean());
  applyConsent(data, before);
  const set = {};
  const unset = {};
  for (const [k, v] of Object.entries(data)) (v === undefined ? (unset[k] = 1) : (set[k] = v));

  const update = { $set: { ...set, student: req.user._id } };
  if (Object.keys(unset).length) update.$unset = unset;
  const profile = await StudentProfile.findOneAndUpdate({ student: req.user._id }, update, {
    new: true, upsert: true, runValidators: true, setDefaultsOnInsert: true,
  });

  const after = normalizeProfileOutput(profile);
  if (profile.completion !== after.completion) {
    await StudentProfile.updateOne({ _id: profile._id }, { $set: { completion: after.completion } }, { timestamps: false });
    profile.completion = after.completion;
  }
  const details = changedDetails(before, after);
  const fields = [...new Set(details.map((d) => d.field))];
  let notified = false;
  if (fields.length) {
    // Profil kaydedildi; geçmiş veya bildirim yazılamazsa öğrenciye hata gösterilmez.
    try {
      await ProfileChange.create({ student: req.user._id, fields, changes: details });
      if (req.user.danisman) {
        await Notification.create({
          recipient: req.user.danisman,
          sender: req.user._id,
          type: 'profile_updated',
          message: `${req.user.name} profil bilgilerini güncelledi: ${fields.join(', ')}.`,
        });
        notified = true;
      }
    } catch (err) {
      console.error('Değişiklik kaydı yazılamadı:', err.message);
    }
  }

  if (fields.length) await audit(req, 'profile.update', 'User', req.user._id, { fields });
  res.json({ profile: normalizeProfileOutput(profile), notified, changedFields: fields });
});

// POST /api/students/me/review — "bilgilerim güncel" onayı (değişiklik olmasa da dönem için kaydedilir)
exports.reviewMyProfile = asyncHandler(async (req, res) => {
  assertPrivacyAccepted(req.user);
  const profile = await StudentProfile.findOne({ student: req.user._id });
  if (!profile) throw new AppError('Önce profil bilgilerinizi kaydedin', 400);
  const term = currentTerm();
  const since = profile.lastReviewedAt || new Date(0);
  const changes = await ProfileChange.find({ student: req.user._id, createdAt: mongoose.trusted({ $gt: since }) }).lean();
  const changed = [...new Set(changes.flatMap((c) => c.fields))];
  const review = await ProfileReview.create({
    student: req.user._id, term, submittedBy: req.user._id, changedFields: changed, confirmedNoChange: changed.length === 0,
  });
  // Onay bilgi değişikliği değildir: updatedAt (son güncelleme) korunur
  await StudentProfile.updateOne(
    { _id: profile._id },
    { $set: { lastReviewedAt: review.submittedAt, lastReviewTerm: term, contactVerifiedAt: review.submittedAt } },
    { timestamps: false }
  );
  const fresh = await StudentProfile.findById(profile._id);
  await audit(req, 'profile.review', 'User', req.user._id, { fields: changed });
  res.status(201).json({ review, profile: normalizeProfileOutput(fresh) });
});

// GET /api/students/me/history — öğrencinin kendi değişiklik ve onay geçmişi
exports.getMyHistory = asyncHandler(async (req, res) => {
  const [changes, reviews] = await Promise.all([
    ProfileChange.find({ student: req.user._id }).sort('-createdAt').limit(50).lean(),
    ProfileReview.find({ student: req.user._id }).sort('-submittedAt').limit(30).lean(),
  ]);
  res.json({ changes, reviews, currentTerm: currentTerm() });
});
