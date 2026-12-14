// Yönetici "Raporlar": beş Excel raporu. Her sorgu yöneticinin yetki alanıyla sınırlıdır; dosya sunucuda üretilir.
// Sağlık, mali ve oturum bilgisi hiçbir rapora yazılmaz; görüşme özeti, açıklaması ve özel not da yazılmaz.
const mongoose = require('mongoose');
const AppError = require('../utils/AppError');
const User = require('../models/User');
const Department = require('../models/Department');
const StudentProfile = require('../models/StudentProfile');
const AdvisorAssignment = require('../models/AdvisorAssignment');
const AdvisingMeeting = require('../models/AdvisingMeeting');
const MeetingRequest = require('../models/MeetingRequest');
const D = require('../dictionary/advising');
const { formComplete } = require('../dictionary/profile');
const { scopeFilter, assertInScope } = require('../policies/scope');
const { statusOf } = require('./adminStudentsService');
const { campusDayStart } = require('../config/campusTime');
const { reportPeriods } = require('../config/terms');
const { xlsx } = require('../utils/xlsx');

const T = mongoose.trusted;
const { LIFECYCLE } = User;
const LIMIT = 20000;
const FORM = { complete: 'Tamamlandı', incomplete: 'Eksik' };
// Görüşme raporundaki durumlar: talepler ve görüşmeler birlikte
const MEETING_STATUS = {
  pending: 'Bekliyor', approved: 'Onaylandı', done: 'Yapıldı', cancelled: 'İptal Edildi',
  rejected: 'Reddedildi', awaiting: 'Sonuç Bekliyor', no_show: 'Öğrenci Gelmedi',
};

const sid = (v) => String(v?._id || v || '');
const byName = (a, b) => a.name.localeCompare(b.name, 'tr');
const date = (v) => (v ? new Date(v).toLocaleDateString('tr-TR', { timeZone: 'Europe/Istanbul', day: '2-digit', month: '2-digit', year: 'numeric' }) : '');
const time = (v) => (v ? new Date(v).toLocaleTimeString('tr-TR', { timeZone: 'Europe/Istanbul', hour: '2-digit', minute: '2-digit' }) : '');
const dayOf = (ymd, offset = 0) => campusDayStart(new Date(`${ymd}T12:00:00+03:00`), offset);

/* ───────── Akademik yıl: 1 Eylül – 31 Ağustos ───────── */
const currentYear = () => reportPeriods().year.label.split(' ')[0];
const yearRange = (year) => {
  const [first] = year.split('-').map(Number);
  return { from: dayOf(`${first}-09-01`), to: dayOf(`${first + 1}-09-01`) };
};
async function academicYears() {
  const [meeting, assignment] = await Promise.all([
    AdvisingMeeting.findOne().sort({ scheduledAt: 1 }).select('scheduledAt').lean(),
    AdvisorAssignment.findOne().sort({ validFrom: 1 }).select('validFrom').lean(),
  ]);
  const startOf = (v) => { const [y, m] = new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Istanbul' }).format(v).split('-').map(Number); return m >= 9 ? y : y - 1; };
  const now = Number(currentYear().split('-')[0]);
  const first = Math.min(now, ...[meeting?.scheduledAt, assignment?.validFrom].filter(Boolean).map(startOf));
  return Array.from({ length: now - first + 1 }, (_, i) => `${now - i}-${now - i + 1}`);
}

/* ───────── Ortak veri ───────── */
// Yetki alanı süzgeçlerle birlikte uygulanır: kapsam dışı bölüm istenirse sonuç boş kalır
function scopedStudents(admin, { department, classYear, advisor } = {}) {
  const and = [{ role: 'ogrenci' }, scopeFilter(admin)];
  if (department) and.push({ department });
  if (classYear !== undefined) and.push({ classYear });
  if (advisor) and.push({ danisman: advisor });
  return T({ $and: and });
}

async function students(filter) {
  const list = await User.find(filter).select('name studentNo classYear department danisman isActive lifecycle')
    .populate('department', 'name').populate('danisman', 'name').lean();
  if (list.length > LIMIT) throw new AppError(`Rapor ${LIMIT} kaydı aşıyor; süzgeçleri daraltın`, 409);
  const profiles = await StudentProfile.find({ student: T({ $in: list.map((s) => s._id) }) }).select('student form.submittedAt form.savedAt').lean();
  const of = new Map(profiles.map((p) => [sid(p.student), p]));
  return list.sort(byName).map((s) => {
    const p = of.get(sid(s._id));
    return {
      _id: sid(s._id), studentNo: s.studentNo || '', name: s.name, department: s.department?.name || '', departmentId: sid(s.department),
      classYear: s.classYear || '', advisor: s.danisman?.name || '', advisorId: sid(s.danisman), status: LIFECYCLE[statusOf(s)],
      form: formComplete(p) ? 'complete' : 'incomplete', updatedAt: p?.form?.savedAt || p?.form?.submittedAt || null,
    };
  });
}

async function advisorInScope(admin, id) {
  const advisor = await User.findOne({ _id: id, role: 'danisman' }).select('name role faculty department').lean();
  assertInScope(admin, advisor, 'Danışman bulunamadı');
  return advisor;
}

// Süzgeçlerin İşlem Geçmişi'nde okunacak hâli
async function describe(filters) {
  const out = [];
  if (filters.department) out.push({ label: 'Bölüm', value: (await Department.findById(filters.department).select('name').lean())?.name || '—' });
  if (filters.classYear !== undefined) out.push({ label: 'Sınıf', value: `${filters.classYear}. Sınıf` });
  if (filters.advisor) out.push({ label: 'Danışman', value: (await User.findById(filters.advisor).select('name').lean())?.name || '—' });
  if (filters.form) out.push({ label: 'Form Durumu', value: FORM[filters.form] });
  if (filters.year) out.push({ label: 'Akademik Yıl', value: filters.year });
  if (filters.from) out.push({ label: 'Başlangıç', value: filters.from.split('-').reverse().join('.') });
  if (filters.to) out.push({ label: 'Bitiş', value: filters.to.split('-').reverse().join('.') });
  if (filters.status) out.push({ label: 'Görüşme Durumu', value: MEETING_STATUS[filters.status] });
  return out;
}

/* ───────── Raporlar: her biri { table, count, file } döndürür ───────── */
async function allStudents(admin, f) {
  if (f.advisor) await advisorInScope(admin, f.advisor);
  const list = await students(scopedStudents(admin, f));
  return {
    count: list.length, file: `Tum_Ogrenciler_${currentYear()}.xlsx`,
    table: [['Öğrenci No', 'Ad Soyad', 'Bölüm', 'Sınıf', 'Danışman', 'Kayıt Durumu', 'Bilgi Formu'],
      ...list.map((s) => [s.studentNo, s.name, s.department, s.classYear, s.advisor, s.status, FORM[s.form]])],
  };
}

// Seçilen akademik yılda herhangi bir süre bu danışmana bağlı olan öğrenciler
async function advisorStudents(admin, f) {
  await advisorInScope(admin, f.advisor);
  const { from, to } = yearRange(f.year || currentYear());
  const ids = await AdvisorAssignment.find({ advisorId: f.advisor, validFrom: T({ $lt: to }), $or: [{ validTo: null }, { validTo: T({ $gte: from }) }] }).distinct('studentId');
  const filter = scopedStudents(admin, { department: f.department });
  filter.$and.push({ _id: T({ $in: ids }) });
  const list = await students(filter);
  return {
    count: list.length, file: 'Danisman_Ogrenci_Listesi.xlsx',
    table: [['Öğrenci No', 'Ad Soyad', 'Bölüm', 'Sınıf', 'Kayıt Durumu', 'Bilgi Formu'],
      ...list.map((s) => [s.studentNo, s.name, s.department, s.classYear, s.status, FORM[s.form]])],
  };
}

// Yalnızca form durumu: formdaki cevaplar yazılmaz
async function formStatus(admin, f) {
  if (f.advisor) await advisorInScope(admin, f.advisor);
  let list = await students(scopedStudents(admin, f));
  if (f.form) list = list.filter((s) => s.form === f.form);
  return {
    count: list.length, file: 'Bilgi_Formu_Durumu.xlsx',
    table: [['Öğrenci No', 'Ad Soyad', 'Bölüm', 'Danışman', 'Form Durumu', 'Son Güncelleme Tarihi'],
      ...list.map((s) => [s.studentNo, s.name, s.department, s.advisor, FORM[s.form], date(s.updatedAt)])],
  };
}

async function meetings(admin, f) {
  if (f.advisor) await advisorInScope(admin, f.advisor);
  if (f.from && f.to && f.from > f.to) throw new AppError('Başlangıç tarihi bitiş tarihinden sonra olamaz', 400);
  const range = { ...(f.from ? { $gte: dayOf(f.from) } : {}), ...(f.to ? { $lt: dayOf(f.to, 1) } : {}) };
  const inRange = (at) => (!range.$gte || at >= range.$gte) && (!range.$lt || at < range.$lt);
  // Yetki alanındaki öğrencilerin kayıtları
  const people = await User.find(scopedStudents(admin)).select('name studentNo').lean();
  const person = new Map(people.map((s) => [sid(s._id), s]));
  const ids = people.map((s) => s._id);
  const by = f.advisor ? { advisorId: f.advisor } : {};
  const [held, asked] = await Promise.all([
    AdvisingMeeting.find({ ...by, studentIds: T({ $in: ids }) }).select('advisorId studentIds scheduledAt topic title status').lean(),
    // Onaylanan talep görüşme olarak listelenir
    MeetingRequest.find({ ...by, studentId: T({ $in: ids }), status: T({ $in: ['pending', 'rejected', 'cancelled'] }) }).select('advisorId studentId proposedAt createdAt topic subject status').lean(),
  ]);
  const now = new Date();
  const stateOf = (m) => (m.status === 'scheduled' ? (m.scheduledAt >= now ? 'approved' : 'awaiting') : m.status);
  const rows = [
    ...held.flatMap((m) => m.studentIds.filter((s) => person.has(sid(s))).map((s) => ({ student: person.get(sid(s)), advisorId: sid(m.advisorId), at: m.scheduledAt, subject: m.title || D.meetingTopic[m.topic] || '', state: stateOf(m) }))),
    ...asked.map((r) => ({ student: person.get(sid(r.studentId)), advisorId: sid(r.advisorId), at: r.proposedAt || r.createdAt, subject: r.subject || D.meetingTopic[r.topic] || '', state: r.status })),
  ].filter((r) => inRange(r.at) && (!f.status || r.state === f.status)).sort((a, b) => b.at - a.at || byName(a.student, b.student));
  if (rows.length > LIMIT) throw new AppError(`Rapor ${LIMIT} kaydı aşıyor; süzgeçleri daraltın`, 409);
  const names = new Map((await User.find({ _id: T({ $in: [...new Set(rows.map((r) => r.advisorId))] }) }).select('name').lean()).map((a) => [sid(a._id), a.name]));
  return {
    count: rows.length, file: 'Gorusme_Listesi.xlsx',
    table: [['Öğrenci', 'Öğrenci No', 'Danışman', 'Tarih', 'Saat', 'Konu', 'Durum'],
      ...rows.map((r) => [r.student.name, r.student.studentNo || '', names.get(r.advisorId) || '', date(r.at), time(r.at), r.subject, MEETING_STATUS[r.state]])],
  };
}

// Genel özet. Öğrenci, danışman ve dağılım sayıları rapor tarihindeki kayıtlardır (sistem yıllık kayıt görüntüsü
// tutmaz); görüşme sayıları seçilen akademik yıla aittir.
async function academicYear(admin, f) {
  const year = f.year || currentYear();
  const { from, to } = yearRange(year);
  const list = await students(scopedStudents(admin, { department: f.department }));
  const active = (await User.find({ ...scopeFilter(admin), role: 'danisman', isActive: T({ $ne: false }), ...(f.department ? { department: f.department } : {}) }).select('name').lean()).sort(byName);
  const ids = list.map((s) => new mongoose.Types.ObjectId(s._id));
  const held = await AdvisingMeeting.find({ studentIds: T({ $in: ids }), scheduledAt: T({ $gte: from, $lt: to }) }).select('status').lean();
  const tally = (key, label) => [...list.reduce((m, s) => m.set(label(s[key]), (m.get(label(s[key])) || 0) + 1), new Map())].sort((a, b) => a[0].localeCompare(b[0], 'tr'));
  const complete = list.filter((s) => s.form === 'complete').length;
  const perAdvisor = list.reduce((m, s) => m.set(s.advisorId, (m.get(s.advisorId) || 0) + 1), new Map());
  const table = [
    ['Başlık', 'Gösterge', 'Sayı'],
    ['Genel', 'Akademik Yıl', year],
    ['Genel', 'Toplam öğrenci', list.length],
    ['Genel', 'Danışman sayısı', active.length],
    ['Bilgi Formu', 'Formu tamamlayan', complete],
    ['Bilgi Formu', 'Formu tamamlamayan', list.length - complete],
    ['Görüşmeler', 'Akademik yıldaki toplam görüşme (iptaller hariç)', held.filter((m) => m.status !== 'cancelled').length],
    ['Görüşmeler', 'Yapılan görüşme', held.filter((m) => m.status === 'done').length],
    ...tally('department', (v) => v || 'Bölümsüz').map(([name, n]) => ['Bölümlere göre öğrenci', name, n]),
    ...tally('classYear', (v) => (v ? `${v}. Sınıf` : 'Belirtilmemiş')).map(([name, n]) => ['Sınıflara göre öğrenci', name, n]),
    ...active.map((a) => ['Danışman başına öğrenci', a.name, perAdvisor.get(sid(a._id)) || 0]),
    ['Not', 'Öğrenci, danışman ve dağılım sayıları rapor tarihindeki kayıtlardır', ''],
  ];
  return { count: list.length, file: 'Akademik_Yil_Raporu.xlsx', table };
}

const REPORTS = {
  students: { name: 'Tüm Öğrenciler', build: allStudents },
  advisor: { name: 'Danışman Öğrenci Listesi', build: advisorStudents },
  forms: { name: 'Bilgi Formu Durumu', build: formStatus },
  meetings: { name: 'Görüşme Listesi', build: meetings },
  year: { name: 'Akademik Yıl Raporu', build: academicYear },
};

async function build(admin, key, filters) {
  const report = REPORTS[key];
  const withYear = key === 'advisor' || key === 'year' ? { ...filters, year: filters.year || currentYear() } : filters;
  const result = await report.build(admin, withYear);
  if (!result.count) throw new AppError('Rapor için kayıt bulunamadı', 404);
  return { name: report.name, count: result.count, file: result.file, data: xlsx(result.table, { sheet: report.name.slice(0, 31) }), filters: await describe(withYear) };
}

async function options(admin) {
  const [departmentIds, classYears, advisorList, years] = await Promise.all([
    User.find(scopedStudents(admin)).distinct('department'),
    User.find(scopedStudents(admin)).distinct('classYear'),
    User.find({ ...scopeFilter(admin), role: 'danisman' }).select('name department isActive').lean(),
    academicYears(),
  ]);
  const departments = await Department.find({ _id: T({ $in: [...new Set([...departmentIds, ...advisorList.map((a) => a.department)].filter(Boolean).map(String))] }) }).select('name').lean();
  return {
    departments: departments.sort(byName).map((d) => ({ _id: sid(d._id), name: d.name })),
    classYears: classYears.filter(Boolean).sort((a, b) => a - b),
    advisors: advisorList.sort(byName).map((a) => ({ _id: sid(a._id), name: a.name, active: a.isActive !== false })),
    years, currentYear: currentYear(), meetingStatuses: MEETING_STATUS, formStatuses: FORM,
  };
}

module.exports = { build, options, REPORTS, MEETING_STATUS };
