// Burs Talebi: ihtiyaç puanı (100 üzerinden) ve sıralama. Puan her istekte güncel kayıtlardan hesaplanır.
//   A. Kişi başı gelir / net asgari ücret ...... 40
//   B. Anne-baba durumu ........................ 20
//   C. Barınma (aile evi 6 + öğrenci 9) ........ 15
//   D. Okuyan kardeşler ........................ 10
//   E. Burs ve çalışma durumu .................. 10
//   F. Not ortalaması ..........................  5
// Formu tamamlamayan öğrenciler de eldeki bilgilerle puanlanır (30.11.2026 kararı): eksik ölçüt 0 puan sayılır
// ve öğrencinin yanında eksik bilgiler yazılır.
// Ağırlıklar ve net asgari ücret danışmanın bölümünün "Genel Ayarlar" kaydından gelir (kayıt yoksa varsayılan).
// Öncelikli gruplar (şehit/gazi yakını, engelli, millî sporcu, afetzede): her biri +30, toplam en çok 100.
// Ön eleme kuralları (disiplin, süre aşımı, mal varlığı) üniversite verisi gelene kadar uygulanmaz.
const mongoose = require('mongoose');
const User = require('../models/User');
const StudentProfile = require('../models/StudentProfile');
const AcademicSnapshot = require('../models/AcademicSnapshot');
const { DEFAULT_SCORING, CRITERIA, DEFAULT_WEIGHTS, PRIORITY_POINTS, MAX_SCORE } = require('../config/scholarship');
const consent = require('./consentService');
const scoringSettings = require('./scoringSettings');
const { toCode, formComplete } = require('../dictionary/profile');
const F = require('../dictionary/infoForm');
const { xlsx } = require('../utils/xlsx');
const myStudents = require('./myStudentsService');

const T = mongoose.trusted;
const PAGE = 14;
const DEFAULT_COUNT = 12;
const has = (v) => v !== undefined && v !== null && v !== '';

// Saf hesap: { score, perCapita, gpa, missing } — missing boşsa değerlendirme tamdır
// Formdan eski alan biçimine: gelir, seçilen dilimin temsil değeridir (kapalı dilimde orta nokta, en üstte alt sınır)
function fromForm(form) {
  const legacy = F.legacyFields(form);
  return { ...legacy, parentInfo: { ...legacy.parentInfo, familyIncome: F.incomeValue(form.financial?.incomeBand) } };
}

// Öncelikli grup sayısı (Bilgi Formu'ndaki beyanlardan)
const priorityGroups = (form = {}) => [
  form.special?.martyrVeteran === true,
  Boolean(form.personal?.disability && form.personal.disability !== 'none'),
  form.special?.nationalAthlete === true,
  form.special?.disaster === true,
].filter(Boolean).length;

// settings: { netWage, weights }. Her ölçütün puanı, ağırlığının varsayılana oranıyla ölçeklenir.
function evaluate({ classYear }, stored, gpa, settings = {}) {
  const cfg = DEFAULT_SCORING;
  const wage = settings.netWage || cfg.netWage;
  const weights = settings.weights || DEFAULT_WEIGHTS;
  const on = (c) => weights[c] > 0;
  const cap = (c, v) => Math.min(cfg[c].max, v) * (weights[c] / DEFAULT_WEIGHTS[c]);
  const total = (parts, form) => Math.min(MAX_SCORE, Math.round(parts.reduce((a, b) => a + b, 0)) + priorityGroups(form) * PRIORITY_POINTS);
  const gradeOf = (g) => (has(g) ? (cfg.grade.bands.find((b) => g >= b.min)?.points ?? 0) : classYear === 1 ? cfg.grade.firstYear : undefined);
  if (!stored) {
    // Form yok: yalnızca not ortalaması ölçütü değerlendirilebilir
    const grade = Math.round(cap('grade', gradeOf(gpa) ?? 0));
    return { score: grade, perCapita: undefined, gpa: gpa ?? null, missing: ['Bilgi formu', ...(on('grade') && !has(gpa) && classYear !== 1 ? ['Not ortalaması'] : [])] };
  }
  const profile = stored.form && F.filled(stored.form) ? fromForm(stored.form) : stored;
  const pi = profile.parentInfo || {};
  const family = profile.family || {};
  const s = profile.scholarship || {};
  const missing = [];
  // Kapalı ölçütün eksik bilgisi sorulmaz ve puanı 0'dır
  const need = (value, name, criterion) => {
    if (value === undefined && (!criterion || on(criterion))) missing.push(name);
    return value || 0;
  };

  let perCapita;
  if (has(pi.familyIncome) && family.size >= 1) perCapita = pi.familyIncome / family.size;
  if (on('income') && !has(pi.familyIncome)) missing.push('Aile geliri');
  if (on('income') && !(family.size >= 1)) missing.push('Hane büyüklüğü');
  const ratio = perCapita / wage;
  const I = cfg.income;
  const income = perCapita === undefined ? 0 : ratio < I.below.percent / 100 ? I.below.points : (I.bands.find((b) => ratio <= b.percent / 100)?.points ?? 0);

  // Formdaki "vefat etti" bilgisi, ayrıca seçilen durumdan düşük puan verilmesini engeller
  const FAMILY = cfg.parents.points;
  const dead = [pi.fatherEmployment, pi.motherEmployment].filter((x) => x === 'deceased').length;
  const fromJobs = dead === 2 ? FAMILY.both_deceased : dead === 1 ? FAMILY.one_deceased : undefined;
  const chosen = FAMILY[s.familyStatus];
  const parents = need(chosen === undefined ? fromJobs : Math.max(chosen, fromJobs || 0), 'Anne-baba durumu', 'parents');

  const H = cfg.housing;
  const familyHouse = toCode('familyHouseStatus', profile.familyHouseStatus);
  const house = need(familyHouse ? (familyHouse === 'rented' ? H.familyRented : 0) : undefined, 'Aile evi durumu', 'housing');
  const housing = toCode('housingType', profile.housingType);
  let living = 0;
  if (!housing) { if (on('housing')) missing.push('Barınma türü'); }
  else if (housing === 'dormitory') living = need({ state: H.stateDorm, private: H.privateDorm }[s.dormType], 'Yurt türü', 'housing');
  else living = ['rented', 'with_friends'].includes(housing) ? H.rented : 0;

  const K = cfg.siblings;
  let siblings = 0;
  if (family.siblings !== 0) {
    if (has(s.universitySiblings) && has(s.schoolSiblings)) siblings = Math.min(K.universityMax, s.universitySiblings * K.universityEach) + Math.min(K.schoolMax, s.schoolSiblings * K.schoolEach);
    else if (on('siblings')) missing.push('Okuyan kardeş sayısı');
  }

  const noSupport = profile.economic?.otherSupport?.has === false && profile.workingStatus === false;
  const SUPPORT = cfg.support.points;
  const support = need(SUPPORT[s.incomeStatus] ?? (noSupport ? SUPPORT.none : undefined), 'Burs ve çalışma durumu', 'support');

  const academic = need(gradeOf(gpa), 'Not ortalaması', 'grade');

  const raw = { income, parents, housing: house + living, siblings, support, grade: academic };
  const score = total(CRITERIA.map((c) => cap(c, raw[c])), stored.form);
  return { score, perCapita, gpa: gpa ?? null, missing };
}

// Eşit puanda: kişi başı geliri düşük olan (geliri bilinmeyen sonda), sonra not ortalaması yüksek olan, sonra ad sırası
const perCapitaOf = (x) => (x.perCapita === undefined ? Infinity : x.perCapita);
const order = (a, b) => b.score - a.score || (perCapitaOf(a) === perCapitaOf(b) ? 0 : perCapitaOf(a) - perCapitaOf(b)) || (b.gpa ?? 0) - (a.gpa ?? 0) || a.name.localeCompare(b.name, 'tr');

async function evaluateAll(advisorId) {
  const advisor = await User.findById(advisorId).select('department').lean();
  const settings = await scoringSettings.of(advisor?.department);
  const users = await User.find({ role: 'ogrenci', danisman: advisorId, isActive: T({ $ne: false }) })
    .select('name studentNo classYear department consents').populate('department', 'name').lean();
  // KVKK (Faz 4): Bilgi Formu'nun paylaşılmasına açık rıza vermeyen öğrenci sıralamaya alınmaz (yalnızca sayılır);
  // özel nitelikli veri rızası yoksa o ölçütler (ör. şehit/gazi yakınlığı) puanda sayılmaz
  const consenting = users.filter(consent.sharing);
  const ids = consenting.map((u) => u._id);
  const [profiles, snapshots] = await Promise.all([
    StudentProfile.find({ student: T({ $in: ids }) }).lean(),
    AcademicSnapshot.find({ student: T({ $in: ids }) }).sort({ term: 1, syncedAt: 1 }).select('student gpa').lean(),
  ]);
  const profileOf = new Map(profiles.map((p) => [String(p.student), p]));
  const gpaOf = new Map(snapshots.filter((s) => has(s.gpa)).map((s) => [String(s.student), s.gpa])); // sonuncusu kalır
  const all = consenting.map((u) => {
    const profile = consent.forStaff(profileOf.get(String(u._id)), u);
    return {
      _id: String(u._id), name: u.name, studentNo: u.studentNo || '', department: u.department?.name || '', classYear: u.classYear || null,
      formComplete: formComplete(profileOf.get(String(u._id))),
      ...evaluate(u, profile, gpaOf.get(String(u._id)), settings),
    };
  });
  return {
    total: all.length,
    withoutConsent: users.length - consenting.length,
    // Herkes sıralanır; incomplete: bilgisi eksik öğrenci sayısı
    incomplete: all.filter((s) => s.missing.length).length,
    ranking: all.sort(order).map((s, i) => ({ ...s, rank: i + 1 })),
  };
}

const clamp = (count, max) => Math.max(0, Math.min(max, count ?? Math.min(DEFAULT_COUNT, max)));

async function list(advisorId, { count, page = 1 }) {
  const { total, ranking, incomplete, withoutConsent } = await evaluateAll(advisorId);
  const selected = clamp(count, ranking.length);
  const pages = Math.max(1, Math.ceil(ranking.length / PAGE));
  const current = Math.min(page, pages);
  // Seçilenlerden kaçının basılı formu eksik: toplu PDF'den önce danışman uyarılır
  const forms = new Map((await myStudents.selection(advisorId, {})).map((s) => [s._id, s.form]));
  return {
    selectedIncomplete: ranking.slice(0, selected).filter((s) => forms.get(s._id) !== 'complete').length,
    total,
    evaluated: ranking.length,
    incomplete,
    // KVKK: Bilgi Formu paylaşımına açık rıza vermediği için sıralamaya alınmayan öğrenci sayısı
    withoutConsent,
    count: selected,
    page: current,
    pages,
    limit: PAGE,
    // Tarayıcıya yalnızca sıra, kimlik ve toplam puan gider; gelir ve aile bilgisi gitmez
    ranking: ranking.slice((current - 1) * PAGE, current * PAGE).map(({ rank, _id, name, studentNo, score, missing, formComplete: done }) => ({ rank, _id, name, studentNo, score, missing, formComplete: done, selected: rank <= selected })),
  };
}

// Excel: yalnızca sistemin seçtiği ilk N öğrenci
async function spreadsheet(advisorId, count) {
  const { ranking } = await evaluateAll(advisorId);
  const chosen = ranking.slice(0, clamp(count, ranking.length));
  const rows = [['Sıra', 'Ad Soyad', 'Öğrenci No', 'Bölüm', 'Sınıf', 'Toplam Puan', 'Eksik Bilgi']];
  chosen.forEach((s) => rows.push([s.rank, s.name, s.studentNo, s.department, s.classYear || '', s.score, s.missing.join(', ')]));
  return { data: xlsx(rows, { sheet: 'Burs Listesi' }), count: chosen.length };
}

// Sistemin seçtiği ilk N öğrencinin kimlikleri (sıra numarasıyla aynı düzende)
async function chosenIds(advisorId, count) {
  const { ranking } = await evaluateAll(advisorId);
  return ranking.slice(0, clamp(count, ranking.length)).map((s) => s._id);
}

// Gelişmiş süzgeç (Faz 5): öğrenci kümesi için burs puanı. users: department ve consents içeren kayıtlar (lean);
// profileOf / gpaOf: süzgecin zaten yüklediği haritalar. Puan, öğrencinin bölümünün puanlama ayarıyla ve yalnızca açık
// rızası ölçüsünde (forStaff) hesaplanır; paylaşım rızası olmayana puan verilmez.
async function scoresFor(users, profileOf, gpaOf) {
  const settingsOf = new Map();
  const out = new Map();
  for (const u of users) {
    if (!consent.sharing(u)) continue;
    const dept = String(u.department?._id || u.department || '');
    if (!settingsOf.has(dept)) settingsOf.set(dept, await scoringSettings.of(u.department?._id || u.department));
    const profile = consent.forStaff(profileOf.get(String(u._id)), u);
    out.set(String(u._id), evaluate(u, profile, gpaOf.get(String(u._id)), settingsOf.get(dept)).score);
  }
  return out;
}

module.exports = { evaluate, priorityGroups, list, spreadsheet, chosenIds, scoresFor, PAGE };
