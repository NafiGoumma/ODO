// Gelişmiş öğrenci süzgeci (Faz 5, Adım 38): "alan + koşul + değer" satırları (ör. yaş > 20; GANO ≥ 3,5; doğum yeri = Ankara;
// burs puanı > 70). En çok 10 satır, hepsi birlikte (VE) uygulanır. Danışman kendi öğrencilerinde, bölüm başkanı kendi
// bölümünde kullanır; kapsam her zaman önce uygulanır, süzgeç yalnızca o kümeyi daraltır.
//
// Güvenlik: alanlar ve koşullar YALNIZCA aşağıdaki beyaz listeden gelir; istekteki hiçbir nesne veritabanı sorgusuna
// konmaz ($where, ham düzenli ifade yok). Değerler türüne göre doğrulanır; metin karşılaştırması harf katlamalı düz
// metindir. Değerlendirme sunucuda, kapsam içindeki öğrencilerin üzerinde yapılır.
//
// KVKK (Faz 4): Bilgi Formu cevaplarına dayanan alanlar yalnızca formun paylaşılmasına açık rıza vermiş öğrencide,
// özel nitelikli alanlar (sağlık, engel, şehit/gazi, devlet koruması) yalnızca ayrıca özel nitelikli veri rızası olanlarda
// eşleşir; cevabı bilinmeyen öğrenci hiçbir koşula uymaz ("boş" koşulu hariç). Özel nitelikli alan kullanımı denetim kaydına yazılır.
const mongoose = require('mongoose');
const AppError = require('../utils/AppError');
const StudentProfile = require('../models/StudentProfile');
const AcademicSnapshot = require('../models/AcademicSnapshot');
const F = require('../dictionary/infoForm');
const S = require('../dictionary/students');
const { academic } = require('../dictionary');
const { formComplete } = require('../dictionary/profile');
const { fold } = require('../utils/fold');
const consent = require('./consentService');
const { graduationAvailable } = require('../integration/universityProvider');

const T = mongoose.trusted;
const MAX_CONDITIONS = 10;
const cities = Object.fromEntries(F.CITIES.map((c) => [c, c]));
const YES_NO = { true: 'Evet', false: 'Hayır' };
const PRESENCE = { empty: 'boş (bilgi yok)', filled: 'dolu (bilgi var)' };

const OPS = {
  number: { gte: 'en az (≥)', gt: 'büyük (>)', lte: 'en çok (≤)', lt: 'küçük (<)', eq: 'eşit (=)', ne: 'eşit değil (≠)', ...PRESENCE },
  enum: { is: 'eşit (=)', is_not: 'eşit değil (≠)', ...PRESENCE },
  bool: { is: 'eşit (=)', ...PRESENCE },
  text: { is: 'eşit (=)', is_not: 'eşit değil (≠)', contains: 'içerir', ...PRESENCE },
};
const NO_VALUE = new Set(Object.keys(PRESENCE));

// key: alan; type: number | enum | bool | text; form: Bilgi Formu cevabı (paylaşım rızası gerekir);
// sensitive: özel nitelikli (ayrıca özel nitelikli veri rızası gerekir); admin: yalnızca bölüm başkanında
const FIELDS = [
  { key: 'age', label: 'Yaş', group: 'Kişisel', type: 'number', min: 10, max: 100, step: 1, form: true },
  { key: 'classYear', label: 'Sınıf', group: 'Akademik', type: 'number', min: 1, max: 8, step: 1 },
  { key: 'gpa', label: 'Not ortalaması (GANO)', group: 'Akademik', type: 'number', min: 0, max: 4, step: 0.01 },
  { key: 'ects', label: 'Tamamlanan AKTS', group: 'Akademik', type: 'number', min: 0, max: 600, step: 1 },
  { key: 'graduation', label: 'Mezun olabilir mi?', group: 'Akademik', type: 'enum', options: { yes: 'Evet', no: 'Hayır' }, only: graduationAvailable },
  { key: 'educationType', label: 'Öğretim türü', group: 'Akademik', type: 'enum', options: S.educationType },
  { key: 'schoolType', label: 'Okul türü', group: 'Akademik', type: 'enum', options: S.schoolType },
  { key: 'enrollment', label: 'Kayıt durumu', group: 'Akademik', type: 'enum', options: academic.enrollmentStatus },
  { key: 'nationality', label: 'Uyruk', group: 'Akademik', type: 'text' },
  { key: 'erasmus', label: 'Erasmus’ta', group: 'Akademik', type: 'bool' },
  { key: 'form', label: 'Bilgi Formu', group: 'Akademik', type: 'enum', options: S.formStatus },
  { key: 'advisor', label: 'Danışman', group: 'Akademik', type: 'enum', admin: true },
  { key: 'gender', label: 'Cinsiyet', group: 'Kişisel', type: 'enum', options: { female: 'Kadın', male: 'Erkek' } },
  { key: 'birthPlace', label: 'Doğum yeri (il)', group: 'Kişisel', type: 'enum', options: cities, form: true },
  { key: 'familyCity', label: 'Ailenin yaşadığı il', group: 'Kişisel', type: 'enum', options: cities, form: true },
  { key: 'bloodType', label: 'Kan grubu', group: 'Özel durumlar', type: 'enum', options: F.OPTIONS.bloodType, form: true, sensitive: true },
  { key: 'disability', label: 'Engel durumu', group: 'Özel durumlar', type: 'enum', options: { none: 'Engeli yok', with_report: 'Resmî engelli (raporlu)', without_report: 'Gayrı resmî engelli (raporsuz)' }, form: true, sensitive: true },
  { key: 'martyrVeteran', label: 'Şehit veya gazi yakını', group: 'Özel durumlar', type: 'bool', form: true, sensitive: true },
  { key: 'stateCare', label: 'Devlet koruması altında yetişti', group: 'Özel durumlar', type: 'bool', form: true, sensitive: true },
  { key: 'chronicIllness', label: 'Ailede kronik hastalığı olan birey', group: 'Özel durumlar', type: 'bool', form: true, sensitive: true },
  { key: 'score', label: 'Burs puanı', group: 'Burs', type: 'number', min: 0, max: 100, step: 1, form: true },
  { key: 'hasScholarship', label: 'Burs alıyor', group: 'Burs', type: 'bool', form: true },
  { key: 'scholarshipInstitution', label: 'Burs aldığı kurum', group: 'Burs', type: 'enum', options: F.OPTIONS.institution, form: true },
  { key: 'scholarshipTotal', label: 'Aylık toplam burs tutarı (TL)', group: 'Burs', type: 'number', min: 0, max: 1000000, step: 100, form: true },
  { key: 'incomeBand', label: 'Ailenin aylık net geliri', group: 'Maddi durum', type: 'enum', options: Object.fromEntries(Object.entries(F.dictionary.incomeBands)), form: true },
  { key: 'works', label: 'Çalışıyor', group: 'Maddi durum', type: 'bool', form: true },
  { key: 'housing', label: 'Konaklama türü', group: 'Maddi durum', type: 'enum', options: F.OPTIONS.studentHousing, form: true },
  { key: 'siblings', label: 'Kardeş sayısı', group: 'Aile', type: 'number', min: 0, max: 20, step: 1, form: true },
];
const BY_KEY = Object.fromEntries(FIELDS.map((f) => [f.key, f]));

// Kullanılabilir alanlar: rol ve kaynağa göre (Selçuk API mezuniyet göndermez; danışman alanı yalnızca bölüm başkanında)
const available = (actor) => FIELDS.filter((f) => (!f.only || f.only()) && (!f.admin || actor.role === 'admin'));

// Arayüze gönderilen alan listesi. advisors: bölüm başkanının danışman seçenekleri { _id: ad }
function describe(actor, { advisors } = {}) {
  return available(actor).map(({ key, label, group, type, options, min, max, step, sensitive, form }) => ({
    key, label, group, type, min, max, step,
    options: key === 'advisor' ? advisors || {} : options || null,
    sensitive: Boolean(sensitive), form: Boolean(form), ops: OPS[type], noValue: Object.keys(PRESENCE),
  }));
}

// İstekteki "adv" (JSON metni) → doğrulanmış koşul listesi. advisors: danışman alanının geçerli seçenekleri
function parse(raw, actor, { advisors } = {}) {
  if (raw === undefined || raw === null || raw === '') return [];
  let list;
  try {
    list = typeof raw === 'string' ? JSON.parse(raw) : raw;
  } catch {
    throw new AppError('Süzgeç okunamadı', 400);
  }
  if (!Array.isArray(list)) throw new AppError('Süzgeç geçersiz', 400);
  if (list.length > MAX_CONDITIONS) throw new AppError(`En çok ${MAX_CONDITIONS} koşul eklenebilir`, 400);
  const allowed = new Set(available(actor).map((f) => f.key));
  return list.map((c, i) => {
    const n = `${i + 1}. koşul`;
    if (!c || typeof c !== 'object' || Array.isArray(c)) throw new AppError(`${n}: geçersiz`, 400);
    const extra = Object.keys(c).filter((k) => !['field', 'op', 'value'].includes(k));
    if (extra.length) throw new AppError(`${n}: izin verilmeyen alan: ${extra.join(', ')}`, 400);
    const field = typeof c.field === 'string' && allowed.has(c.field) ? BY_KEY[c.field] : null;
    if (!field) throw new AppError(`${n}: bu alana göre süzülemez`, 400);
    if (typeof c.op !== 'string' || !Object.prototype.hasOwnProperty.call(OPS[field.type], c.op)) throw new AppError(`${n}: "${field.label}" için geçersiz koşul`, 400);
    if (NO_VALUE.has(c.op)) return { field: field.key, op: c.op };
    let value = c.value;
    if (value !== null && typeof value === 'object') throw new AppError(`${n}: değer düz bir sayı, seçenek ya da metin olmalı`, 400);
    if (field.type === 'number') {
      value = typeof value === 'string' && value.trim() !== '' ? Number(value.replace(',', '.')) : value;
      if (typeof value !== 'number' || !Number.isFinite(value) || value < field.min || value > field.max) throw new AppError(`${n}: "${field.label}" için ${field.min} ile ${field.max} arasında bir sayı girin`, 400);
    } else if (field.type === 'enum') {
      const options = field.key === 'advisor' ? advisors || {} : field.options;
      if (typeof value !== 'string' || !Object.prototype.hasOwnProperty.call(options, value)) throw new AppError(`${n}: "${field.label}" için geçerli bir seçenek seçin`, 400);
    } else if (field.type === 'bool') {
      value = value === 'true' ? true : value === 'false' ? false : value;
      if (typeof value !== 'boolean') throw new AppError(`${n}: Evet ya da Hayır seçin`, 400);
    } else if (typeof value !== 'string' || !value.trim() || value.length > 60) throw new AppError(`${n}: "${field.label}" için en çok 60 karakterlik bir değer yazın`, 400);
    return { field: field.key, op: c.op, value: field.type === 'text' ? value.trim() : value };
  });
}

const sensitiveFields = (conditions) => conditions.filter((c) => BY_KEY[c.field].sensitive).map((c) => c.field);
const blank = (v) => v === undefined || v === null || v === '' || (Array.isArray(v) && !v.length);

function test(value, field, { op, value: want }) {
  if (op === 'empty') return blank(value);
  if (op === 'filled') return !blank(value);
  if (blank(value)) return false;
  if (field.type === 'number') {
    const v = Number(value);
    return { gte: v >= want, gt: v > want, lte: v <= want, lt: v < want, eq: Math.abs(v - want) < 1e-9, ne: Math.abs(v - want) >= 1e-9 }[op];
  }
  if (field.type === 'enum') {
    const has = Array.isArray(value) ? value.includes(want) : value === want;
    return op === 'is' ? has : !has;
  }
  if (field.type === 'bool') return Boolean(value) === want;
  const a = fold(String(value));
  const b = fold(want);
  return op === 'is' ? a === b : op === 'is_not' ? a !== b : a.includes(b);
}

const matches = (facts, conditions) => conditions.every((c) => test(facts[c.field], BY_KEY[c.field], c));

// Kampüs takvimine göre tam yaş (doğum günü bugünse o yaşı doldurmuş sayılır)
const campusYmd = (d) => new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Istanbul' }).format(d).split('-').map(Number);
function ageOf(birthDate, now = new Date()) {
  if (!birthDate) return undefined;
  const b = new Date(birthDate);
  if (Number.isNaN(b.getTime())) return undefined;
  const [by, bm, bd] = campusYmd(b);
  const [ny, nm, nd] = campusYmd(now);
  return ny - by - (nm < bm || (nm === bm && nd < bd) ? 1 : 0);
}

// Öğrenci kümesi için süzgeç değerleri. users (lean): _id, classYear, educationType, schoolType, nationality, gender,
// danisman, department, consents. keys: yalnızca gereken alanlar yüklenir (pahalı olanlar atlanır).
async function buildFacts(users, keys, { now = new Date() } = {}) {
  const need = new Set(keys);
  const ids = users.map((u) => u._id);
  const wantProfile = [...need].some((k) => BY_KEY[k]?.form || k === 'form');
  const wantSnapshot = ['gpa', 'ects', 'graduation', 'enrollment', 'erasmus', 'score'].some((k) => need.has(k));
  const [profiles, snapshots] = await Promise.all([
    wantProfile ? StudentProfile.find({ student: T({ $in: ids }) }).lean() : [],
    wantSnapshot ? AcademicSnapshot.find({ student: T({ $in: ids }) }).sort({ term: 1, syncedAt: 1 }).lean() : [],
  ]);
  const profileOf = new Map(profiles.map((p) => [String(p.student), p]));
  const snapshotOf = new Map(snapshots.map((s) => [String(s.student), s])); // sıralı: en son kayıt kalır
  const gpaOf = new Map();
  for (const s of snapshots) if (typeof s.gpa === 'number') gpaOf.set(String(s.student), s.gpa);

  const scores = need.has('score') ? await require('./scholarshipService').scoresFor(users, profileOf, gpaOf) : new Map();

  const facts = new Map();
  for (const u of users) {
    const id = String(u._id);
    const own = profileOf.get(id);
    const snap = snapshotOf.get(id);
    // KVKK: form cevabı yalnızca paylaşım rızasıyla; özel nitelikli cevap yalnızca ayrıca o rızayla
    const shared = consent.sharing(u);
    const special = shared && consent.special(u);
    const form = shared && own?.form ? F.clean(own.form) : {};
    const p = form.personal || {};
    const fam = form.family || {};
    const m = form.financial || {};
    const rows = m.scholarships || [];
    facts.set(id, {
      age: ageOf(p.birthDate, now),
      classYear: u.classYear || undefined,
      gpa: gpaOf.get(id),
      ects: snap?.ectsCompleted,
      graduation: S.graduationSource[snap?.graduationEligibility],
      educationType: u.educationType || p.educationType,
      schoolType: u.schoolType,
      enrollment: snap?.enrollmentStatus,
      nationality: u.nationality,
      erasmus: Boolean(snap?.erasmus && (snap.erasmus.term || snap.erasmus.country)),
      form: formComplete(own) ? 'complete' : 'incomplete',
      advisor: u.danisman ? String(u.danisman._id || u.danisman) : undefined,
      gender: u.gender || p.gender,
      birthPlace: p.birthPlace,
      familyCity: fam.city,
      bloodType: special ? p.bloodType : undefined,
      disability: special ? p.disability : undefined,
      martyrVeteran: special ? form.special?.martyrVeteran : undefined,
      stateCare: special ? form.special?.stateCare : undefined,
      chronicIllness: special ? form.social?.chronicIllness : undefined,
      score: shared ? scores.get(id) : undefined,
      hasScholarship: m.hasScholarship,
      scholarshipInstitution: rows.map((r) => r.institution).filter(Boolean),
      scholarshipTotal: m.hasScholarship === false ? 0 : rows.length ? rows.reduce((n, r) => n + (r.amount || 0), 0) : undefined,
      incomeBand: m.incomeBand,
      works: m.works,
      housing: form.housing?.student,
      siblings: fam.siblings?.total,
    });
  }
  return facts;
}

// Süzgece uyan öğrencilerin kimlikleri (users: kapsam içindeki öğrenciler)
async function matchingIds(users, conditions) {
  if (!conditions.length) return new Set(users.map((u) => String(u._id)));
  const facts = await buildFacts(users, conditions.map((c) => c.field));
  return new Set(users.filter((u) => matches(facts.get(String(u._id)), conditions)).map((u) => String(u._id)));
}

// Gereken kullanıcı alanları (kapsam sorgusunda seçilir)
const USER_FIELDS = 'classYear educationType schoolType nationality gender danisman department consents';

module.exports = { FIELDS, MAX_CONDITIONS, OPS, describe, parse, matches, matchingIds, buildFacts, sensitiveFields, ageOf, USER_FIELDS };
