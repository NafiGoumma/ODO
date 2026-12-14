// Arama özeti: öğrenci profilinden süzülebilen alanlar User.search içine kopyalanır. Böylece ≈64.000 öğrencide
// süzme, sıralama, sayma ve sayfalama TEK koleksiyonda, dizinlerle yapılır.
//
// Kaynak her zaman StudentProfile / AcademicSnapshot'tır; User.search türetilmiş veridir.
// Mongoose üzerinden yapılan yazmalar kendiliğinden eşitlenir (modellerdeki kancalar). Yerel sürücüyle toplu
// yazan betikler `rebuild()` çağırır (npm run search:rebuild).
const mongoose = require('mongoose');
const { fold, tokens } = require('../utils/fold');
const { completion, toCode } = require('../dictionary/profile');

const db = () => mongoose.connection.db;
const list = (v) => (Array.isArray(v) && v.length ? v : undefined);
const num = (v) => (typeof v === 'number' ? v : undefined);
const clean = (o) => Object.fromEntries(Object.entries(o).filter(([, v]) => v !== undefined && v !== null));

// Profil özetini hesaplar (saf işlev; testler ve toplu üretim de kullanır)
function summarize(user, profile, { snapshot } = {}) {
  const p = profile || {};
  const pi = p.parentInfo || {};
  const it = p.interests || {};
  const sp = p.specialStatus || {};
  const interests = ['cultural', 'tech', 'activities'].flatMap((g) => (it[g] || []).map((c) => `${g}:${c}`));
  const experience = [...new Set((p.experiences || []).map((e) => e.type))];
  return clean({
    nameTokens: tokens(user.name),
    hasProfile: Boolean(profile),
    completion: profile ? p.completion ?? completion(p) : 0,
    updatedAt: p.updatedAt,
    reviewTerm: p.lastReviewTerm,
    housing: toCode('housingType', p.housingType) || undefined,
    familyHouse: toCode('familyHouseStatus', p.familyHouseStatus) || undefined,
    working: p.workingStatus === true,
    fatherEmployment: pi.fatherEmployment,
    motherEmployment: pi.motherEmployment,
    familyEmployment: list([...new Set([pi.fatherEmployment, pi.motherEmployment].filter(Boolean))]),
    income: num(pi.familyIncome),
    familySize: num(p.family?.size),
    dependents: num(p.family?.dependents),
    otherSupport: p.economic?.otherSupport?.has === true,
    support: p.economic?.otherSupport?.has === true,
    sports: list(it.sports),
    sportsOther: it.sportsOther || undefined,
    interests: list(interests),
    languages: list([...new Set((p.skills?.languages || []).map((l) => fold(l.language)))]),
    skills: list([...new Set((p.skills?.technical || []).map(fold))]),
    experience: list(experience),
    // Özel durum beyanı: danışman tümünü, yetkili birimler yalnızca rızası bunu kapsayanları görebilir
    special: list(sp.codes),
    specialShared: sp.codes?.length ? sp.unitConsent === true : undefined,
    enrollment: snapshot?.enrollmentStatus,
    gpa: num(snapshot?.gpa),
  });
}

async function build(users) {
  const ids = users.map((u) => u._id);
  const [profiles, snapshots] = await Promise.all([
    db().collection('studentprofiles').find({ student: { $in: ids } }).toArray(),
    db().collection('academicsnapshots').find({ student: { $in: ids } }).sort({ term: 1, syncedAt: 1 }).toArray(),
  ]);
  const byStudent = new Map(profiles.map((p) => [String(p.student), p]));
  const latest = new Map(snapshots.map((s) => [String(s.student), s])); // sıralı: sonuncusu kalır
  return users.map((u) => ({
    updateOne: {
      filter: { _id: u._id },
      update: { $set: { search: summarize(u, byStudent.get(String(u._id)), { snapshot: latest.get(String(u._id)) }) } },
    },
  }));
}

// Belirli öğrencilerin özetini yeniler
async function refresh(studentIds) {
  const ids = [...new Set([studentIds].flat().filter(Boolean).map((x) => String(x._id || x)))];
  if (!ids.length) return 0;
  const users = await db().collection('users')
    .find({ _id: { $in: ids.map((i) => new mongoose.Types.ObjectId(i)) }, role: 'ogrenci' }, { projection: { name: 1 } })
    .toArray();
  if (!users.length) return 0;
  await db().collection('users').bulkWrite(await build(users), { ordered: false });
  return users.length;
}

// Tüm öğrenciler (onlyMissing: yalnızca özeti olmayanlar — eski veritabanları için)
async function rebuild({ onlyMissing = false, batch = 1000, log } = {}) {
  const users = db().collection('users');
  const filter = { role: 'ogrenci', ...(onlyMissing ? { 'search.nameTokens': { $exists: false } } : {}) };
  let done = 0;
  let last = null;
  for (;;) {
    const page = await users.find(last ? { ...filter, _id: { $gt: last } } : filter, { projection: { name: 1 } }).sort({ _id: 1 }).limit(batch).toArray();
    if (!page.length) break;
    last = page[page.length - 1]._id;
    await users.bulkWrite(await build(page), { ordered: false });
    done += page.length;
    log?.(done);
  }
  return done;
}

// Eşitleme hatası asıl kaydı bozmaz; günlükte görünür ve `search:rebuild` ile onarılır
async function safeRefresh(ids) {
  try {
    await refresh(ids);
  } catch (e) {
    console.error('Arama özeti güncellenemedi:', e.message);
  }
}

module.exports = { summarize, refresh, safeRefresh, rebuild };
