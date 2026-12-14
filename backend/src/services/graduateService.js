// Mezun Arşivi (Adım 47). Mezun olan öğrenciler üniversite API'sinden artık gelmez; bu yüzden mezuniyet anındaki
// bilgileri GraduateRecord'a dondurulur. Öğrencinin hesabı silinmez: pasifleşir, kayıt durumu "Mezun" olur; görüşmeler,
// belgeler ve Bilgi Formu yerinde kalır (öğrenci dosyasından görülür).
//
// Arşive giriş yolları:
//  - Üniversite eşitlemesi öğrencinin durumunu "mezun" olarak bildirir.
//  - Öğrenci art arda eşitlemelerde listede görünmez ve son kaydı mezuniyete işaret eder (mezun / mezuniyet aşamasında /
//    mezun olabilir). Diğerleri eskisi gibi "Arşiv"e alınır; bölüm başkanı bunları elle mezun arşivine taşıyabilir.
//  - Bölüm başkanı kendi bölümündeki bir öğrenciyi elle mezun olarak kaydeder.
// İptal: kayıt silinmez, "iptal" olur ve öğrencinin önceki durumu geri yüklenir. Üniversite listesinde mezun olmayan bir
// durumla yeniden görülen öğrencinin eşitlemeyle açılmış kaydı kendiliğinden iptal edilir.
const mongoose = require('mongoose');
const AppError = require('../utils/AppError');
const User = require('../models/User');
const AcademicSnapshot = require('../models/AcademicSnapshot');
const GraduateRecord = require('../models/GraduateRecord');
const AdvisingMeeting = require('../models/AdvisingMeeting');
const DocumentSubmission = require('../models/DocumentSubmission');
const termService = require('./termService');
const { scopeFilter, assertInScope } = require('../policies/scope');
const { fold, tokens } = require('../utils/fold');

const T = mongoose.trusted;
const REASON = 'Mezun oldu (Mezun Arşivi)';
const CANDIDATE_STATUS = ['graduated', 'graduating'];
const STATUS_TEXT = { active: 'Aktif', leave: 'İzinli', graduated: 'Mezun', withdrawn: 'Ayrıldı', suspended: 'Uzaklaştırma', graduating: 'Mezuniyet Aşamasında', passive: 'Pasif', frozen: 'Kayıt Dondurmuş', other: 'Bilinmiyor' };

const latestSnapshot = (studentId) => AcademicSnapshot.findOne({ student: studentId }).sort({ term: -1, syncedAt: -1 }).lean();

// Son akademik kayıt mezuniyete işaret ediyor mu (listeden çıkan öğrenci için)
const looksGraduated = (snap) => Boolean(snap && (CANDIDATE_STATUS.includes(snap.enrollmentStatus) || snap.graduationEligibility === 'eligible'));

async function frozen(student) {
  const u = await User.findById(student._id || student).select('name studentNo email department faculty danisman classYear educationType isActive lifecycle role')
    .populate('department', 'name').populate('faculty', 'name').populate('danisman', 'name').lean();
  const snap = await latestSnapshot(u._id);
  return {
    user: u,
    fields: {
      name: u.name, studentNo: u.studentNo, email: u.email,
      department: u.department?._id, departmentName: u.department?.name, faculty: u.faculty?._id, facultyName: u.faculty?.name,
      advisor: u.danisman?._id, advisorName: u.danisman?.name, classYear: u.classYear, educationType: u.educationType,
      program: snap?.program, gpa: snap?.gpa, ects: snap?.ectsCompleted, lastStatus: snap?.obsStatus || STATUS_TEXT[snap?.enrollmentStatus],
      searchText: `${fold(u.name || '')} ${u.studentNo || ''}`.slice(0, 400),
    },
  };
}

// Öğrenciyi mezun arşivine alır. Zaten arşivdeyse kayıt değişmez (iki kez çağrılması aynı sonucu verir).
async function archive(student, { source, by, graduatedAt, graduationTerm, note } = {}) {
  const existing = await GraduateRecord.findOne({ student: student._id || student });
  if (existing?.status === 'graduate') return { record: existing, created: false };
  const { user, fields } = await frozen(student);
  if (!user || user.role !== 'ogrenci') throw new AppError('Öğrenci bulunamadı', 404);
  const when = graduatedAt || new Date();
  const set = {
    ...fields, status: 'graduate', source, recordedAt: new Date(), recordedBy: by, graduatedAt: when,
    graduationTerm: graduationTerm || (await termService.termAt(when)),
    previous: { isActive: user.isActive !== false, status: user.lifecycle?.status || 'active', reason: user.lifecycle?.reason },
    ...(note ? { note } : {}),
  };
  let record;
  if (existing) {
    existing.set({ ...set, cancelledAt: undefined, cancelledBy: undefined, cancelReason: undefined });
    record = await existing.save();
  } else {
    record = await GraduateRecord.create({ student: user._id, ...set });
  }
  await User.updateOne({ _id: user._id }, { $set: { isActive: false, 'lifecycle.status': 'graduated', 'lifecycle.reason': REASON, 'lifecycle.changedAt': new Date(), ...(by ? { 'lifecycle.changedBy': by } : {}) } });
  return { record, created: true };
}

async function cancel(record, { by, reason }) {
  record.set({ status: 'cancelled', cancelledAt: new Date(), cancelledBy: by, cancelReason: reason });
  await record.save();
  const prev = record.previous || {};
  const status = prev.status && prev.status !== 'graduated' ? prev.status : 'active';
  await User.updateOne({ _id: record.student, 'lifecycle.status': 'graduated' }, {
    $set: { isActive: prev.isActive !== false && status === 'active', 'lifecycle.status': status, 'lifecycle.reason': `Mezun kaydı iptal edildi: ${reason}`.slice(0, 300), 'lifecycle.changedAt': new Date(), ...(by ? { 'lifecycle.changedBy': by } : {}) },
  });
  return record;
}

/* ───────── Üniversite eşitlemesi ───────── */

// Eşitleme öncesi: eşitlemeyle açılmış etkin kayıtların öğrencileri (yeniden görülürlerse iptal için)
async function syncedGraduates() {
  return new Set((await GraduateRecord.find({ status: 'graduate', source: 'university' }).distinct('student')).map(String));
}

// Listede görülen öğrenci: durum "mezun" ise arşive alınır; eşitlemeyle arşive alınmış ve artık mezun görünmüyorsa iptal
async function onSeen(user, status, known) {
  if (status === 'graduated') return (await archive(user, { source: 'university' })).created ? 'graduated' : null;
  if (status && known.has(String(user._id))) {
    const record = await GraduateRecord.findOne({ student: user._id, status: 'graduate', source: 'university' });
    if (record) {
      await cancel(record, { reason: 'Üniversite listesinde mezun olmayan bir durumla yeniden görüldü' });
      return 'returned';
    }
  }
  return null;
}

// Listeden çıkıp arşive alınacak öğrenciler: son kaydı mezuniyete işaret edenler mezun arşivine alınır
async function onMissing(ids) {
  let count = 0;
  for (const id of ids) {
    if (looksGraduated(await latestSnapshot(id)) && (await archive({ _id: id }, { source: 'university' })).created) count++;
  }
  return count;
}

/* ───────── Bölüm başkanı ───────── */

const row = (r) => ({
  _id: String(r._id), studentId: String(r.student), name: r.name, studentNo: r.studentNo || '', email: r.email || '',
  department: r.departmentName || '', faculty: r.facultyName || '', advisor: r.advisor ? { _id: String(r.advisor), name: r.advisorName || '' } : null,
  program: r.program || '', classYear: r.classYear ?? null, gpa: r.gpa ?? null, ects: r.ects ?? null, lastStatus: r.lastStatus || '',
  graduationTerm: r.graduationTerm || '', graduatedAt: r.graduatedAt || null, source: r.source, recordedAt: r.recordedAt, note: r.note || '',
});

function filterOf(admin, { q, year, advisor } = {}) {
  const and = [{ ...scopeFilter(admin), status: 'graduate' }];
  for (const word of tokens(q || '')) and.push({ searchText: new RegExp(word) });
  if (year) and.push({ graduatedAt: T({ $gte: new Date(`${year}-01-01T00:00:00+03:00`), $lt: new Date(`${year + 1}-01-01T00:00:00+03:00`) }) });
  if (advisor) and.push({ advisor });
  return T({ $and: and });
}

async function list(admin, { page = 1, limit = 20, ...f }) {
  const filter = filterOf(admin, f);
  const base = { ...scopeFilter(admin), status: 'graduate' };
  const match = { department: new mongoose.Types.ObjectId(String(base.department)), status: 'graduate' };
  const [total, matched, years, advisors] = await Promise.all([
    GraduateRecord.countDocuments(base),
    GraduateRecord.countDocuments(filter),
    GraduateRecord.aggregate([{ $match: { ...match, graduatedAt: { $type: 'date' } } }, { $group: { _id: { $year: { date: '$graduatedAt', timezone: 'Europe/Istanbul' } } } }, { $sort: { _id: -1 } }]),
    GraduateRecord.aggregate([{ $match: { ...match, advisor: { $ne: null } } }, { $group: { _id: '$advisor', name: { $last: '$advisorName' } } }, { $sort: { name: 1 } }]),
  ]);
  const pages = Math.max(1, Math.ceil(matched / limit));
  const current = Math.min(page, pages);
  const records = await GraduateRecord.find(filter).collation({ locale: 'tr' }).sort({ graduatedAt: -1, name: 1, _id: 1 }).skip((current - 1) * limit).limit(limit).lean();
  return {
    total, matched, page: current, pages, limit,
    years: years.map((y) => y._id).filter(Boolean),
    advisors: advisors.map((a) => ({ _id: String(a._id), name: a.name || '' })),
    graduates: records.map(row),
  };
}

async function find(admin, id) {
  const record = await GraduateRecord.findById(id);
  if (!record || String(record.department) !== String(scopeFilter(admin).department)) throw new AppError('Mezun kaydı bulunamadı', 404);
  return record;
}

async function detail(admin, id) {
  const record = await find(admin, id);
  const [meetings, documents] = await Promise.all([
    AdvisingMeeting.countDocuments({ studentIds: record.student }),
    DocumentSubmission.countDocuments({ student: record.student }),
  ]);
  return { ...row(record.toObject()), status: record.status, counts: { meetings, documents } };
}

async function update(admin, id, patch) {
  const record = await find(admin, id);
  if (record.status !== 'graduate') throw new AppError('İptal edilmiş kayıt düzenlenemez', 409);
  record.set(patch);
  await record.save();
  return record;
}

// Elle arşive alma: kendi bölümündeki öğrenci (etkin ya da otomatik arşivdeki)
async function addManual(admin, { studentId, graduatedAt, graduationTerm, note }) {
  const student = await User.findOne({ _id: studentId, role: 'ogrenci' }).select('department role').lean();
  assertInScope(admin, student, 'Öğrenci bulunamadı');
  const existing = await GraduateRecord.exists({ student: studentId, status: 'graduate' });
  if (existing) throw new AppError('Öğrenci zaten Mezun Arşivi\'nde', 409);
  return (await archive(student, { source: 'manual', by: admin._id, graduatedAt, graduationTerm, note })).record;
}

module.exports = { archive, cancel, looksGraduated, syncedGraduates, onSeen, onMissing, list, find, detail, update, addManual, row, REASON };
