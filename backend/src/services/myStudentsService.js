// Danışmanın "Öğrencilerim" sayfası: arama, süzme, sayfalama, toplu seçim ve dışa aktarım verisi.
// Süzme sunucuda yapılır; tarayıcıya yalnızca istenen sayfa gider. Her işlem danışmanın kendi etkin öğrencileriyle sınırlıdır.
const mongoose = require('mongoose');
const AppError = require('../utils/AppError');
const User = require('../models/User');
const StudentProfile = require('../models/StudentProfile');
const AcademicSnapshot = require('../models/AcademicSnapshot');
const { PROFILE, formComplete, normalizeProfileOutput } = require('../dictionary/profile');
const S = require('../dictionary/students');
const { DISABILITY } = require('./healthFilter');
const { academic } = require('../dictionary');
const { tokens } = require('../utils/fold');
const { xlsx } = require('../utils/xlsx');
const F = require('../dictionary/infoForm');
const UserPhoto = require('../models/UserPhoto');
const { readJpeg } = require('../utils/pdf');
const { graduationAvailable } = require('../integration/universityProvider');

// Tamamlanmış sayılması için: form gönderilmiş VE basılı formun istediği bütün alanlar dolu
// special: öğrencinin özel nitelikli veri rızası (yoksa o sorular eksik sayılmaz)
const complete = (profile, special = true) => formComplete(profile) && !F.missing(F.clean(profile.form), { special }).length;
const consent = require('./consentService');
const studentFilter = require('./studentFilter');

const T = mongoose.trusted;
const byName = (a, b) => a.name.localeCompare(b.name, 'tr') || String(a.studentNo).localeCompare(String(b.studentNo));

// Danışmanın tüm etkin öğrencileri: tabloda gösterilen alanlarla
const load = (advisorId, extra = {}) => loadWhere({ role: 'ogrenci', danisman: advisorId, isActive: T({ $ne: false }), ...extra });

async function loadWhere(query) {
  const users = await User.find(query)
    .select('name studentNo email classYear educationType schoolType gender faculty department nationality consents')
    .populate('faculty', 'name').populate('department', 'name').lean();
  const ids = users.map((u) => u._id);
  const [profiles, snapshots] = await Promise.all([
    StudentProfile.find({ student: T({ $in: ids }) }).lean(),
    AcademicSnapshot.find({ student: T({ $in: ids }) }).sort({ term: 1, syncedAt: 1 }).select('student enrollmentStatus graduationEligibility gpa ectsCompleted').lean(),
  ]);
  const profileOf = new Map(profiles.map((p) => [String(p.student), p]));
  const latest = new Map(snapshots.map((s) => [String(s.student), s])); // sıralı: sonuncusu kalır
  const gpaOf = new Map(snapshots.filter((s) => typeof s.gpa === 'number').map((s) => [String(s.student), s.gpa]));
  // Toplam AKTS (üniversiteden; Selçuk API'sinde "akts")
  const ectsOf = new Map(snapshots.filter((s) => typeof s.ectsCompleted === 'number').map((s) => [String(s.student), s.ectsCompleted]));
  return users.map((u) => {
    const own = profileOf.get(String(u._id));
    if (own?.form) own.form = F.withAccount(own.form, u);
    // KVKK (Faz 4): form durumu sayılır, ama içerik yalnızca öğrencinin açık rızası ölçüsünde personele gider
    const shared = consent.sharing(u);
    const formStatus = own && complete(own, consent.special(u)) ? 'complete' : 'incomplete';
    const profile = consent.forStaff(own, u) || undefined;
    const snapshot = latest.get(String(u._id));
    return {
      _id: String(u._id), name: u.name, studentNo: u.studentNo || '', email: u.email, classYear: u.classYear || null,
      faculty: u.faculty?.name || '', department: u.department?.name || '',
      educationType: u.educationType || profile?.form?.personal?.educationType || 'unknown',
      enrollment: snapshot?.enrollmentStatus || 'unknown',
      schoolType: u.schoolType || 'unknown',
      form: formStatus,
      shared,
      nationality: u.nationality || '',
      gpa: gpaOf.get(String(u._id)),
      ects: ectsOf.get(String(u._id)),
      graduation: S.graduationSource[snapshot?.graduationEligibility] || 'unknown',
      profile,
    };
  }).sort(byName);
}

// Adım 54: uyruk (üniversiteden)
const row = ({ _id, name, studentNo, classYear, educationType, schoolType, enrollment, form, graduation, shared, gpa, ects, nationality }) => ({ _id, name, studentNo, classYear, educationType, schoolType, enrollment, form, graduation, shared, gpa: gpa ?? null, ects: ects ?? null, nationality: nationality || '' });

// Ad, soyad veya öğrenci numarası: yazılan her sözcük adın bir sözcüğünün başında ya da numaranın içinde geçmelidir
function matcher({ q, classYear, educationType, schoolType, enrollment, form, disability, bloodType }) {
  const words = tokens(q || '');
  return (s) => {
    const names = tokens(s.name);
    return words.every((w) => names.some((n) => n.startsWith(w)) || s.studentNo.includes(w))
      && (classYear === undefined || s.classYear === classYear)
      && (!educationType || s.educationType === educationType)
      && (!schoolType || s.schoolType === schoolType)
      && (!enrollment || s.enrollment === enrollment)
      && (!form || s.form === form)
      && (!disability || DISABILITY[disability].includes(s.profile?.form?.personal?.disability))
      && (!bloodType || s.profile?.form?.personal?.bloodType === bloodType);
  };
}

// Gelişmiş süzgeç (Faz 5): koşullara uyan öğrenci kimlikleri (koşul yoksa null)
async function advancedIds(all, conditions) {
  if (!conditions?.length) return null;
  const users = await User.find({ _id: T({ $in: all.map((s) => s._id) }) }).select(studentFilter.USER_FIELDS).lean();
  return studentFilter.matchingIds(users, conditions);
}
const withAdvanced = (list, ids) => (ids ? list.filter((s) => ids.has(s._id)) : list);

async function list(advisorId, { page = 1, limit = 10, adv, ...filters }) {
  const all = await load(advisorId);
  const matched = withAdvanced(all.filter(matcher(filters)), await advancedIds(all, adv));
  const pages = Math.max(1, Math.ceil(matched.length / limit));
  const current = Math.min(page, pages);
  const present = (key) => [...new Set(all.map((s) => s[key]))].filter((v) => v !== null).sort();
  return {
    total: all.length,
    matched: matched.length,
    page: current,
    pages,
    limit,
    students: matched.slice((current - 1) * limit, current * limit).map(row),
    // Süzgeç listeleri yalnızca bu danışmanın öğrencilerinde bulunan değerleri gösterir
    options: { classYear: present('classYear'), educationType: present('educationType'), schoolType: present('schoolType'), enrollment: present('enrollment') },
    // Selçuk API'si mezuniyet kararı göndermez: sütun gösterilmez
    graduationAvailable: graduationAvailable(),
  };
}

// Toplu seçim: süzgece uyan (süzgeç yoksa tüm) öğrenciler, tüm sayfalar
async function selection(advisorId, { adv, ...filters }) {
  const all = await load(advisorId);
  return withAdvanced(all.filter(matcher(filters)), await advancedIds(all, adv)).map(({ _id, name, studentNo, form }) => ({ _id, name, studentNo, form }));
}

// Basılı formun FOTO kutusu için profil fotoğrafı (yalnızca JPEG gömülür; arayüz fotoğrafları JPEG olarak yükler)
async function photos(ids) {
  const docs = await UserPhoto.find({ user: T({ $in: ids }), removedAt: null }).select('user mime +md');
  return new Map(docs.map((d) => [String(d.user), d.mime === 'image/jpeg' && d.md ? readJpeg(Buffer.from(d.md)) : null]));
}

// İstenen öğrencilerin ayrıntısı; listede danışmana ait olmayan biri varsa işlemin tamamı reddedilir
async function details(advisor, ids, { withPhoto = false } = {}) {
  const unique = [...new Set(ids.map(String))];
  const found = await load(advisor._id, { _id: T({ $in: unique }) });
  if (found.length !== unique.length) throw new AppError('Seçilen öğrencilerden biri bulunamadı veya size atanmamış', 404);
  const pictures = withPhoto ? await photos(found.map((s) => s._id)) : new Map();
  return found.map((s) => ({
    ...s,
    photo: pictures.get(s._id) || null,
    profile: s.profile ? normalizeProfileOutput(s.profile) : null,
    advisor: advisor.name,
    educationTypeLabel: S.educationType[s.educationType] || '',
    enrollmentLabel: academic.enrollmentStatus[s.enrollment] || '',
  }));
}

// Tek öğrencinin basım verisi (yönetici için; yetki alanı çağıran tarafından denetlenmiş olmalıdır)
async function adminDetail(studentId, advisorName) {
  const [s] = await loadWhere({ _id: studentId, role: 'ogrenci' });
  if (!s) throw new AppError('Öğrenci bulunamadı', 404);
  const pictures = await photos([s._id]);
  return {
    ...s,
    photo: pictures.get(s._id) || null,
    profile: s.profile ? normalizeProfileOutput(s.profile) : null,
    advisor: advisorName || '',
    educationTypeLabel: S.educationType[s.educationType] || '',
    enrollmentLabel: academic.enrollmentStatus[s.enrollment] || '',
  };
}

// Excel: iletişim ve tablo bilgileri. Aile geliri, veli bilgileri ve özel durum beyanı dosyaya yazılmaz.
// "Mezun Olabilir mi?" sütunu yalnızca üniversite kaynağı bu bilgiyi gönderiyorsa yazılır.
function spreadsheet(students) {
  const grad = graduationAvailable();
  const pick = (cells) => cells.filter((_c, i) => grad || i !== GRADUATION_COLUMN);
  const rows = [pick(['Öğrenci No', 'Ad Soyad', 'E-posta', 'Telefon', 'Fakülte / Birim', 'Bölüm', 'Sınıf', 'Öğretim Türü', 'Kayıt Durumu', 'GANO', 'AKTS', 'Uyruk', 'Bilgi Formu', 'Mezun Olabilir mi?', 'Barınma', 'Form Son Güncelleme'])];
  for (const s of students) {
    rows.push(pick([
      s.studentNo, s.name, s.email, s.profile?.phone || '', s.faculty, s.department, s.classYear || '',
      s.educationTypeLabel || 'Belirtilmemiş', s.enrollmentLabel || 'Belirtilmemiş', s.gpa ?? '', s.ects ?? '', s.nationality || '', S.formStatus[s.form], S.graduation[s.graduation],
      PROFILE.housingType[s.profile?.housingType] || '',
      s.profile?.updatedAt ? new Date(s.profile.updatedAt).toLocaleDateString('tr-TR', { timeZone: 'Europe/Istanbul' }) : '',
    ]));
  }
  return xlsx(rows, { sheet: 'Öğrencilerim' });
}
const GRADUATION_COLUMN = 13;

module.exports = { list, selection, details, adminDetail, spreadsheet };
