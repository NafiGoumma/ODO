// Yönetici "Tüm Öğrenciler" sayfası: arama, beş süzgeç, sayfalama, toplu seçim ve Excel. Danışman burada değiştirilmez:
// öğrenci–danışman eşleşmesi üniversite sisteminden gelir (services/universitySync.js).
// Süzme sunucuda yapılır ve her sorgu yöneticinin yetki alanıyla sınırlıdır. Hiçbir kayıt silinmez.
const mongoose = require('mongoose');
const AppError = require('../utils/AppError');
const User = require('../models/User');
const Department = require('../models/Department');
const AcademicSnapshot = require('../models/AcademicSnapshot');
const StudentProfile = require('../models/StudentProfile');
const ProfileChange = require('../models/ProfileChange');
const F = require('../dictionary/infoForm');
const { formComplete } = require('../dictionary/profile');
const { scopeFilter, assertInScope } = require('../policies/scope');
const advisors = require('./advisorService');
const { DISABILITY } = require('./healthFilter');
const { tokens } = require('../utils/fold');
const { xlsx } = require('../utils/xlsx');

const T = mongoose.trusted;
const { LIFECYCLE } = User;
const FORM_STATUS = { complete: 'Tamamlandı', incomplete: 'Eksik' };
const MAX_SELECTION = 5000;
const SELECT = 'name studentNo email classYear department faculty danisman isActive lifecycle nationality';
// Bilgi Formu'nda üniversiteden gelen alanlar (yalnızca öğrenci dosyasında)
const FORM_ACCOUNT = 'gender educationType';

// Kayıt durumu: yaşam döngüsü alanı etkinlik bayrağıyla tutarlıysa o, değilse bayrak esas alınır
function statusOf(u) {
  const status = u.lifecycle?.status;
  if (u.isActive === false) return status && status !== 'active' ? status : 'inactive';
  return 'active';
}
const STATUS_FILTER = {
  active: () => ({ isActive: T({ $ne: false }) }),
  inactive: () => ({ isActive: false, 'lifecycle.status': T({ $nin: ['graduated', 'transferred', 'archived'] }) }),
  graduated: () => ({ isActive: false, 'lifecycle.status': 'graduated' }),
  transferred: () => ({ isActive: false, 'lifecycle.status': 'transferred' }),
  archived: () => ({ isActive: false, 'lifecycle.status': 'archived' }),
};

const submittedIds = () => StudentProfile.distinct('student', { 'form.submittedAt': T({ $ne: null }) });

async function mongoFilter(admin, f = {}) {
  const and = [{ role: 'ogrenci' }, scopeFilter(admin)];
  if (f.department) and.push({ department: f.department === 'none' ? null : f.department });
  if (f.classYear !== undefined) and.push({ classYear: f.classYear === 'none' ? null : f.classYear });
  if (f.advisor) and.push({ danisman: f.advisor });
  if (f.status) and.push(STATUS_FILTER[f.status]());
  // Faz 10: arşivdeki öğrenciler varsayılan listede görünmez; "Kayıt Durumu: Arşiv" süzgeciyle görülür.
  // Adım 47: mezunlar da varsayılan listede yok (Mezun Arşivi'nde; "Kayıt Durumu: Mezun" süzgeciyle de görülür).
  else and.push({ 'lifecycle.status': T({ $nin: ['archived', 'graduated'] }) });
  if (f.form) {
    const done = await submittedIds();
    and.push({ _id: T({ [f.form === 'complete' ? '$in' : '$nin']: done }) });
  }
  const health = [];
  if (f.disability) health.push({ 'form.personal.disability': T({ $in: DISABILITY[f.disability] }) });
  if (f.bloodType) health.push({ 'form.personal.bloodType': f.bloodType });
  for (const condition of health) and.push({ _id: T({ $in: await StudentProfile.distinct('student', condition) }) });
  // KVKK (Faz 4): sağlık süzgeçleri yalnızca formun paylaşılmasına ve özel nitelikli veriye açık rıza vermiş öğrencilerde eşleşir
  if (health.length) and.push({ 'consents.acik_riza_danismanlik.granted': true, 'consents.acik_riza_ozel_nitelikli.granted': true });
  // Ad, soyad veya numara: yazılan her sözcük adın içinde ya da numaranın içinde geçmelidir (sözcükler yalnızca a-z0-9)
  for (const word of tokens(f.q || '')) and.push({ $or: [{ 'search.nameTokens': new RegExp(word) }, { studentNo: new RegExp(word) }] });
  // Gelişmiş süzgeç (Faz 5): koşullar (rotada doğrulanmış) diğer süzgeçlerden geçen öğrenciler üzerinde değerlendirilir
  if (f.adv?.length) {
    const scoped = await User.find(T({ $and: and })).select(studentFilter.USER_FIELDS).lean();
    and.push({ _id: T({ $in: [...(await studentFilter.matchingIds(scoped, f.adv))] }) });
  }
  return T({ $and: and });
}

const find = (filter) => User.find(filter).select(SELECT).populate('department', 'name').populate('faculty', 'name').populate('danisman', 'name').collation({ locale: 'tr' }).sort({ name: 1, _id: 1 });

async function rows(users) {
  const profiles = await StudentProfile.find({ student: T({ $in: users.map((u) => u._id) }) }).select('student form.submittedAt').lean();
  const done = new Set(profiles.filter(formComplete).map((p) => String(p.student)));
  // GANO ve toplam AKTS: öğrencinin en son akademik kaydından (üniversite eşitlemesi)
  const snaps = await AcademicSnapshot.find({ student: T({ $in: users.map((u) => u._id) }) }).sort({ term: 1, syncedAt: 1 }).select('student gpa ectsCompleted').lean();
  const gpaOf = new Map(snaps.filter((s) => typeof s.gpa === 'number').map((s) => [String(s.student), s.gpa]));
  const ectsOf = new Map(snaps.filter((s) => typeof s.ectsCompleted === 'number').map((s) => [String(s.student), s.ectsCompleted]));
  return users.map((u) => ({
    _id: String(u._id), name: u.name, studentNo: u.studentNo || '', classYear: u.classYear || null,
    department: u.department ? { _id: String(u.department._id), name: u.department.name } : null,
    faculty: u.faculty?.name || '',
    advisor: u.danisman ? { _id: String(u.danisman._id), name: u.danisman.name } : null,
    form: done.has(String(u._id)) ? 'complete' : 'incomplete',
    status: statusOf(u),
    gpa: gpaOf.get(String(u._id)) ?? null,
    ects: ectsOf.get(String(u._id)) ?? null,
    nationality: u.nationality || '',
  }));
}

async function list(admin, { page = 1, limit = 10, ...filters }) {
  const filter = await mongoFilter(admin, filters);
  const [total, matched] = await Promise.all([User.countDocuments(await mongoFilter(admin)), User.countDocuments(filter)]);
  const pages = Math.max(1, Math.ceil(matched / limit));
  const current = Math.min(page, pages);
  const users = await find(filter).skip((current - 1) * limit).limit(limit).lean();
  return { total, matched, page: current, pages, limit, students: await rows(users) };
}

// Süzgeç listeleri: yalnızca kapsamdaki öğrencilerde bulunan bölüm ve sınıflar
async function options(admin) {
  const scope = await mongoFilter(admin);
  const [departmentIds, classYears, advisorList] = await Promise.all([
    User.distinct('department', scope),
    User.distinct('classYear', scope),
    User.find({ role: 'danisman', ...scopeFilter(admin) }).select('name department isActive').collation({ locale: 'tr' }).sort({ name: 1 }).lean(),
  ]);
  const departments = await Department.find({ _id: T({ $in: departmentIds.filter(Boolean) }) }).select('name').collation({ locale: 'tr' }).sort({ name: 1 }).lean();
  return {
    departments: departments.map((d) => ({ _id: String(d._id), name: d.name })),
    classYears: classYears.filter(Boolean).sort((a, b) => a - b),
    advisors: advisorList.map((a) => ({ _id: String(a._id), name: a.name, department: a.department ? String(a.department) : null, active: a.isActive !== false })),
    statuses: LIFECYCLE,
  };
}

// Gelişmiş süzgecin "Danışman" alanı için bölümün danışmanları { kimlik: ad }
async function advisorOptions(admin) {
  const list = await User.find({ role: 'danisman', ...scopeFilter(admin) }).select('name').collation({ locale: 'tr' }).sort({ name: 1 }).lean();
  return Object.fromEntries(list.map((a) => [String(a._id), a.name]));
}

// "Filtrelenen tüm öğrencileri seç": bütün sayfalar
async function selection(admin, filters) {
  const filter = await mongoFilter(admin, filters);
  if ((await User.countDocuments(filter)) > MAX_SELECTION) throw new AppError(`Bir seferde en fazla ${MAX_SELECTION} öğrenci seçilebilir; filtreyi daraltın`, 409);
  return rows(await find(filter).lean());
}

// Seçilen kimliklerin tamamı kapsamdaki öğrenciler olmalıdır; biri bile değilse işlem yapılmaz
async function chosen(admin, ids) {
  const unique = [...new Set(ids.map(String))];
  const filter = T({ $and: [{ role: 'ogrenci' }, scopeFilter(admin), { _id: T({ $in: unique }) }] });
  if ((await User.countDocuments(filter)) !== unique.length) throw new AppError('Seçilen öğrencilerden biri bulunamadı', 404);
  return filter;
}

const COLUMNS = {
  name: ['Öğrenci Adı', (s) => s.name],
  studentNo: ['Öğrenci No', (s) => s.studentNo],
  department: ['Bölüm', (s) => s.department?.name || ''],
  classYear: ['Sınıf', (s) => s.classYear || ''],
  gpa: ['GANO', (s) => s.gpa ?? ''],
  ects: ['AKTS', (s) => s.ects ?? ''],
  nationality: ['Uyruk', (s) => s.nationality || ''],
  advisor: ['Danışman', (s) => s.advisor?.name || ''],
  form: ['Bilgi Formu', (s) => FORM_STATUS[s.form]],
  status: ['Kayıt Durumu', (s) => LIFECYCLE[s.status]],
};

// scope: selected (kimlikler) | filtered (süzgeçler) | all (kapsamdaki herkes)
async function exportList(admin, { scope, ids, filters, columns }) {
  if (scope === 'selected' && !ids?.length) throw new AppError('Önce öğrenci seçin', 400);
  const filter = scope === 'selected' ? await chosen(admin, ids) : await mongoFilter(admin, scope === 'filtered' ? filters : {});
  const list = await rows(await find(filter).lean());
  if (!list.length) throw new AppError('Aktarılacak öğrenci yok', 409);
  // Sütun sırası seçim sırasından bağımsız, tablodakiyle aynıdır
  const used = Object.keys(COLUMNS).filter((k) => columns.includes(k));
  const table = [used.map((k) => COLUMNS[k][0]), ...list.map((s) => used.map((k) => COLUMNS[k][1](s)))];
  return { data: xlsx(table, { sheet: 'Öğrenciler' }), count: list.length };
}

// Öğrenci dosyası. Bölüm başkanı kendi bölümündeki öğrencinin Bilgi Formu cevaplarını görür (görüntüleme kaydedilir).
async function detail(admin, id) {
  const student = await User.findOne({ _id: id, role: 'ogrenci' })
    .select(`${SELECT} ${FORM_ACCOUNT} phone photo consents`).populate('department', 'name').populate('faculty', 'name').populate('danisman', 'name email').lean();
  assertInScope(admin, student, 'Öğrenci bulunamadı');
  const [profile, assignments, changes] = await Promise.all([
    StudentProfile.findOne({ student: student._id }).lean(),
    advisors.history(student._id),
    ProfileChange.find({ student: student._id }).sort('-createdAt').limit(1).select('createdAt').lean(),
  ]);
  // KVKK (Faz 4): cevaplar yalnızca öğrencinin açık rızası ölçüsünde; durum ve eksik listesi her zaman
  const shared = consent.sharing(student);
  const own = profile?.form ? F.withAccount(F.clean(profile.form), student) : {};
  const saved = consent.special(student) ? own : consent.stripSensitive(own);
  const submitted = formComplete(profile);
  const missing = submitted ? [] : F.missing(own, { hasPhoto: Boolean(student.photo?.version), special: consent.special(student) });
  const [row] = await rows([student]);
  return {
    statusLabel: LIFECYCLE[row.status],
    student: { ...row, email: student.email, advisor: student.danisman ? { _id: String(student.danisman._id), name: student.danisman.name, email: student.danisman.email } : null },
    assignments: assignments.map((a) => ({ _id: String(a._id), advisor: a.advisorId?.name || '', from: a.validFrom, to: a.validTo, reason: a.assignmentReason || '' })),
    form: {
      status: row.form,
      started: Boolean(profile?.form && F.filled(profile.form)),
      submittedAt: profile?.form?.submittedAt || null,
      savedAt: profile?.form?.savedAt || changes[0]?.createdAt || null,
      missing: missing.map(({ step, label }) => ({ step, label })),
      // Form hiç doldurulmadıysa cevap gönderilmez
      answers: shared && profile?.form && F.filled(profile.form) ? (consent.forStaff({ form: saved }, student)?.form || null) : null,
    },
    consent: consent.flags(student),
  };
}

const consent = require('./consentService');
const studentFilter = require('./studentFilter');

module.exports = { advisorOptions, list, options, selection, exportList, detail, statusOf, COLUMNS, MAX_SELECTION };
