// Dönem özeti ve Dönem Arşivi (Adım 52–53). Kapsam her zaman bölüm başkanının bölümüdür (bölümün öğrencileri;
// pasif ve mezun olanlar dahil).
//  - Görüşmeler (Adım 57, 13.12.2026 isteği): bölüm başkanı görüşmenin TAMAMINI görür — başlık, açıklama, özet, kararlar,
//    yapılacaklar ve danışman notu. Danışman formunda notun bölüm başkanınca görülebileceği yazar; KVKK metni de bunu
//    söyler. Her açılış denetim kaydına yazılır.
//  - Belgeler: belgeleri yalnızca danışman görür; burada yalnızca belge türüne göre sayılar vardır (öğrenci adı yok).
//  - Mezunlar: Mezun Arşivi kayıtları (mezuniyet dönemi bu dönem olanlar).
const mongoose = require('mongoose');
const AppError = require('../utils/AppError');
const AcademicTerm = require('../models/AcademicTerm');
const AdvisingMeeting = require('../models/AdvisingMeeting');
const DocumentSubmission = require('../models/DocumentSubmission');
const DocumentCategory = require('../models/DocumentCategory');
const GraduateRecord = require('../models/GraduateRecord');
const StudentProfile = require('../models/StudentProfile');
const User = require('../models/User');
const D = require('../dictionary/advising');
const { xlsx } = require('../utils/xlsx');
const { assertInScope } = require('../policies/scope');

const T = mongoose.trusted;
const deptOf = (admin) => new mongoose.Types.ObjectId(String(admin.department?._id || admin.department));
const DOC_STATUS = { pending: 'Bekliyor', reviewed: 'İncelendi', approved: 'Onaylandı', rejected: 'Reddedildi' };
const ymd = (d) => (d ? new Intl.DateTimeFormat('tr-TR', { timeZone: 'Europe/Istanbul', day: '2-digit', month: '2-digit', year: 'numeric' }).format(d) : '');
const hm = (d) => (d ? new Intl.DateTimeFormat('tr-TR', { timeZone: 'Europe/Istanbul', hour: '2-digit', minute: '2-digit' }).format(d) : '');

// Dönemi yazılı olmayan eski görüşmeler (npm run migrate:terms çalıştırılmamışsa) tarihlerine göre sayılır
const inTerm = (term) => T({ $or: [{ term: term.name }, { term: T({ $exists: false }), scheduledAt: T({ $gte: term.start, $lte: term.end }) }] });

async function studentIds(admin) {
  return User.find({ role: 'ogrenci', department: deptOf(admin) }).distinct('_id');
}

// Bir dönemin sayıları (bölüm kapsamında)
async function counts(term, ids, dept) {
  const meetingMatch = { ...inTerm(term), studentIds: T({ $in: ids }) };
  const [meetings, done, forms, documents, graduates] = await Promise.all([
    AdvisingMeeting.countDocuments(T({ ...meetingMatch, status: T({ $ne: 'cancelled' }) })),
    AdvisingMeeting.countDocuments(T({ ...meetingMatch, status: 'done' })),
    StudentProfile.countDocuments(T({ student: T({ $in: ids }), 'form.submittedAt': T({ $gte: term.start, $lte: term.end }) })),
    DocumentSubmission.countDocuments(T({ term: term.name, student: T({ $in: ids }), removedAt: T({ $exists: false }) })),
    GraduateRecord.countDocuments({ department: dept, status: 'graduate', graduationTerm: term.name }),
  ]);
  return { meetings, meetingsDone: done, forms, documents, graduates };
}

async function summaries(admin, terms) {
  const ids = await studentIds(admin);
  const dept = deptOf(admin);
  const out = {};
  for (const t of terms) if (!['planned', 'cancelled'].includes(t.status)) out[String(t._id)] = await counts(t, ids, dept);
  return out;
}

async function findTerm(id) {
  const term = await AcademicTerm.findById(id).lean();
  if (!term || ['planned', 'cancelled'].includes(term.status)) throw new AppError('Dönem bulunamadı', 404);
  return term;
}

// Görüşmeler: içerik yok, yalnızca üst bilgiler
async function meetings(admin, term, { page = 1, limit = 50, all = false } = {}) {
  const ids = await studentIds(admin);
  const filter = T({ ...inTerm(term), studentIds: T({ $in: ids }) });
  const total = await AdvisingMeeting.countDocuments(filter);
  const q = AdvisingMeeting.find(filter).sort({ scheduledAt: -1, _id: -1 }).select(all ? FULL : 'scheduledAt advisorId studentIds topic channel status title')
    .populate('advisorId', 'name').populate({ path: 'studentIds', select: 'name studentNo department', match: { department: deptOf(admin) } }).lean();
  if (!all) q.skip((page - 1) * limit).limit(limit);
  const rows = (await q).map((m) => ({
    _id: String(m._id), at: m.scheduledAt, advisor: m.advisorId?.name || '',
    students: (m.studentIds || []).filter(Boolean).map((s) => ({ name: s.name, studentNo: s.studentNo || '' })),
    topic: D.meetingTopic[m.topic] || m.topic, channel: D.meetingChannel[m.channel] || '', status: D.meetingStatus[m.status] || m.status,
    title: m.title || '', ...(all ? content(m) : {}),
  }));
  return { total, page, pages: Math.max(1, Math.ceil(total / limit)), rows };
}

const FULL = 'scheduledAt durationMin advisorId studentIds topic channel status title description summary decisions actions privateNote nextMeetingAt shared';
const content = (m) => ({
  description: m.description || '', summary: m.summary || '', decisions: m.decisions || '', privateNote: m.privateNote || '',
  actions: (m.actions || []).map((a) => ({ task: a.task, owner: D.actionOwner[a.owner] || a.owner, due: a.due || null })),
  nextMeetingAt: m.nextMeetingAt || null, shared: m.shared !== false, durationMin: m.durationMin || null,
});

// Adım 57: bir görüşmenin tamamı (bölümünden en az bir öğrencinin katıldığı görüşme)
async function fullMeeting(admin, id) {
  const m = await AdvisingMeeting.findById(id).select(FULL).populate('advisorId', 'name')
    .populate({ path: 'studentIds', select: 'name studentNo department' }).lean();
  const mine = (m?.studentIds || []).filter((s) => s && String(s.department) === String(deptOf(admin)));
  if (!m || !mine.length) throw new AppError('Görüşme bulunamadı', 404);
  return {
    _id: String(m._id), at: m.scheduledAt, advisor: m.advisorId?.name || '', students: mine.map((s) => ({ _id: String(s._id), name: s.name, studentNo: s.studentNo || '' })),
    topic: D.meetingTopic[m.topic] || m.topic, channel: D.meetingChannel[m.channel] || '', status: D.meetingStatus[m.status] || m.status, title: m.title || '', ...content(m),
  };
}

// Adım 57: öğrenci dosyasında öğrencinin bütün görüşmeleri (üst bilgiler; tamamı tıklayınca)
async function studentMeetings(admin, studentId) {
  const student = await User.findOne({ _id: studentId, role: 'ogrenci' }).select('department').lean();
  assertInScope(admin, student, 'Öğrenci bulunamadı');
  const rows = await AdvisingMeeting.find({ studentIds: student._id }).sort({ scheduledAt: -1, _id: -1 }).limit(200)
    .select('scheduledAt advisorId topic channel status title term').populate('advisorId', 'name').lean();
  return rows.map((m) => ({ _id: String(m._id), at: m.scheduledAt, advisor: m.advisorId?.name || '', title: m.title || '', term: m.term || '', topic: D.meetingTopic[m.topic] || m.topic, channel: D.meetingChannel[m.channel] || '', status: D.meetingStatus[m.status] || m.status }));
}

// Belgeler: belge türüne ve duruma göre sayılar (öğrenci adı yok)
async function documents(admin, term) {
  const ids = await studentIds(admin);
  const groups = await DocumentSubmission.aggregate([
    { $match: { term: term.name, student: { $in: ids }, removedAt: { $exists: false } } },
    { $group: { _id: { category: '$category', status: '$status' }, n: { $sum: 1 } } },
  ]);
  const cats = await DocumentCategory.find(T({ _id: T({ $in: [...new Set(groups.map((g) => String(g._id.category)))] }) })).select('name').lean();
  const nameOf = Object.fromEntries(cats.map((c) => [String(c._id), c.name]));
  const by = {};
  for (const g of groups) {
    const k = String(g._id.category);
    by[k] ||= { category: nameOf[k] || 'Silinmiş tür', total: 0, pending: 0, reviewed: 0, approved: 0, rejected: 0 };
    by[k][g._id.status] += g.n;
    by[k].total += g.n;
  }
  return { rows: Object.values(by).sort((a, b) => a.category.localeCompare(b.category, 'tr')) };
}

async function graduates(admin, term) {
  const rows = await GraduateRecord.find({ department: deptOf(admin), status: 'graduate', graduationTerm: term.name }).collation({ locale: 'tr' }).sort({ name: 1 }).lean();
  return { rows: rows.map((g) => ({ _id: String(g._id), name: g.name, studentNo: g.studentNo || '', advisor: g.advisorName || '', gpa: g.gpa ?? null, ects: g.ects ?? null, graduatedAt: g.graduatedAt || null })) };
}

const TABS = ['meetings', 'documents', 'graduates'];

async function archive(admin, id, tab, opts) {
  const term = await findTerm(id);
  const ids = await studentIds(admin);
  const summary = await counts(term, ids, deptOf(admin));
  const data = tab === 'documents' ? await documents(admin, term) : tab === 'graduates' ? await graduates(admin, term) : await meetings(admin, term, opts);
  return { term, summary, tab, ...data };
}

async function spreadsheet(admin, id, tab) {
  const term = await findTerm(id);
  if (tab === 'documents') {
    const { rows } = await documents(admin, term);
    return { term, count: rows.length, data: xlsx([['Belge türü', 'Toplam', 'Bekliyor', 'İncelendi', 'Onaylandı', 'Reddedildi'], ...rows.map((r) => [r.category, r.total, r.pending, r.reviewed, r.approved, r.rejected])], { sheet: 'Belgeler' }) };
  }
  if (tab === 'graduates') {
    const { rows } = await graduates(admin, term);
    return { term, count: rows.length, data: xlsx([['Ad Soyad', 'Öğrenci No', 'Danışman', 'GANO', 'AKTS', 'Mezuniyet tarihi'], ...rows.map((r) => [r.name, r.studentNo, r.advisor, r.gpa ?? '', r.ects ?? '', ymd(r.graduatedAt)])], { sheet: 'Mezunlar' }) };
  }
  const { rows } = await meetings(admin, term, { all: true });
  const head = ['Tarih', 'Saat', 'Danışman', 'Öğrenciler', 'Konu', 'Görüşme şekli', 'Durum', 'Başlık', 'Açıklama', 'Görüşülen konular (özet)', 'Kararlar', 'Yapılacaklar', 'Danışman notu', 'Sonraki görüşme'];
  return { term, count: rows.length, data: xlsx([head, ...rows.map((r) => [ymd(r.at), hm(r.at), r.advisor, r.students.map((s) => `${s.name} (${s.studentNo})`).join(', '), r.topic, r.channel, r.status,
    r.title, r.description, r.summary, r.decisions, r.actions.map((a) => `${a.task} (${a.owner}${a.due ? `, ${ymd(a.due)}` : ''})`).join('; '), r.privateNote, ymd(r.nextMeetingAt)])], { sheet: 'Görüşmeler' }) };
}

module.exports = { summaries, archive, spreadsheet, fullMeeting, studentMeetings, TABS, DOC_STATUS };
