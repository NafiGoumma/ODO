// Üniversite API eşitlemesi. Öğrencinin temel bilgileri (ad soyad, numara, e-posta, cinsiyet, fakülte, bölüm, sınıf, öğretim türü, uyruk),
// akademik durumu (GANO, öğrenci durumu, mezun olabilir mi, Erasmus), personel ve öğrenci–danışman eşleşmesi
// ÜNİVERSİTEDEN gelir; ÖDO bunları ekranda değiştirmez. ÖDO'nun kendi verisi (Bilgi Formu, görüşmeler, randevular,
// notlar) bu işlemden etkilenmez.
//
// Akış: birimler → her bölümün personeli → her personelin danışmanı olduğu öğrenciler → Erasmus listesi.
// Danışman değişikliği mevcut atama tarihçesine (advisorService.assign) yazılır: eski atama tarihle kapanır,
// eski danışmana gönderilmiş bekleyen talepler iptal edilir. Her eşitleme UniversitySync kaydı bırakır.
const crypto = require('crypto');
const mongoose = require('mongoose');
const AppError = require('../utils/AppError');
const uni = require('../integration/universityClient');
const config = require('../integration/universityConfig');
const User = require('../models/User');
const Faculty = require('../models/Faculty');
const Department = require('../models/Department');
const AcademicSnapshot = require('../models/AcademicSnapshot');
const UniversitySync = require('../models/UniversitySync');
const advisorService = require('./advisorService');
const searchIndex = require('./searchIndex');
const { currentTerm } = require('../config/terms');
const graduates = require('./graduateService');
const { campusDayStart } = require('../config/campusTime');
const { scopeFilter } = require('../policies/scope');

const T = mongoose.trusted;
const SOURCE = 'Üniversite API';
// Öğrenim durumu: kaynağın yazısı (küçük harfe çevrilerek) -> ÖDO kodu. İlk satır deneme servisi ve eski API'nin,
// ikinci satır Selçuk OBS'nin (test API v2.1) değerleridir. OBS listesi açıktır: bilinmeyen bir değer eşitlemeyi
// durdurmaz; durum "other" (Bilinmiyor) olur, uyarı yazılır. Kaynağın yazısı her zaman obsStatus'ta saklanır.
const STATUS = {
  aktif: 'active', izinli: 'leave', mezun: 'graduated', 'ayrıldı': 'withdrawn', 'uzaklaştırma': 'suspended', 'mezuniyet aşamasında': 'graduating', pasif: 'passive', 'kayıt dondurmuş': 'frozen',
  okuyor: 'active', 'aktif-beklemeli': 'active', 'kayıt dondurma': 'frozen', 'erasmus(giden)': 'active', 'öğrencilik hakkı yok': 'passive',
};
const SCHOOL_TYPES = ['GOK', 'MTOK'];
const MAX_CHANGES = 500;
const MAX_PROBLEMS = 50;

// ÖDO'da kimsenin bilmediği bir şifre: bu hesaplar üniversite doğrulamasıyla giriş yapar
const lockedPassword = () => `${crypto.randomBytes(24).toString('base64url')}a1`;
const sid = (v) => (v ? String(v) : '');
const text = (v, max = 160) => (typeof v === 'string' && v.trim() ? v.trim().slice(0, max) : undefined);
const email = (v) => (typeof v === 'string' && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v.trim()) ? v.trim().toLowerCase() : undefined);

let running = null;

const ARCHIVE_REASON = 'Üniversite listesinde art arda görünmedi (otomatik arşiv)';

async function runSync(log) {
  const term = currentTerm();
  let incomplete = false; // bir liste okunamadıysa arşivleme yapılmaz (eksik veriyle öğrenci arşive alınmaz)
  const problem = (msg, departmentId) => {
    if (log.problems.length >= MAX_PROBLEMS) return;
    const message = String(msg).slice(0, 300);
    log.problems.push(message);
    if (departmentId) log.departmentProblems.push({ departmentId, message });
  };
  const touched = new Set();
  const knownGraduates = await graduates.syncedGraduates();

  /* 1) Birimler: fakülteler, sonra bölümler (kodla, yoksa adla eşleşir; yoksa oluşturulur) */
  const units = await uni.units();
  const facultyByCode = new Map();
  const departmentByCode = new Map();
  for (const u of units.filter((x) => x.tur === 'fakulte')) {
    const name = text(u.birimAdi);
    const code = text(u.birimKod, 30);
    if (!name || !code) { problem(`Geçersiz fakülte kaydı: ${JSON.stringify(u).slice(0, 80)}`); continue; }
    let f = (await Faculty.findOne({ code })) || (await Faculty.findOne({ name }));
    if (!f) f = await Faculty.create({ name, code });
    else {
      if (f.code !== code) f.code = code;
      if (f.name !== name && !(await Faculty.exists({ name, _id: T({ $ne: f._id }) }))) f.name = name;
      if (f.isModified()) await f.save();
    }
    facultyByCode.set(code, f);
  }
  for (const u of units.filter((x) => x.tur === 'bolum')) {
    const name = text(u.birimAdi);
    const code = text(u.birimKod, 30);
    const faculty = facultyByCode.get(u.ustBirimKod);
    if (!name || !code || !faculty) { problem(`Bölüm eşleştirilemedi: ${code || '?'} ${name || ''}`); continue; }
    let d = (await Department.findOne({ code })) || (await Department.findOne({ name, faculty: faculty._id }));
    if (!d) d = await Department.create({ name, code, faculty: faculty._id });
    else {
      if (d.code !== code) d.code = code;
      if (String(d.faculty) !== String(faculty._id)) d.faculty = faculty._id;
      if (d.isModified()) await d.save();
    }
    departmentByCode.set(code, d);
  }
  log.counts.units = facultyByCode.size + departmentByCode.size;

  /* 2) Personel (danışmanlar): sicil no, yoksa e-posta ile eşleşir. Selçuk API'sinde sicil no yoktur; anahtar e-postadır.
        Aynı danışman birden çok bölümün listesinde görünebilir: tek hesabı olur (bölümü 3. adımdan sonra belirlenir). */
  const staffById = new Map(); // kullanıcı kimliği -> { user, key, departments: [bölüm], fetch }
  for (const [code, dept] of departmentByCode) {
    const heads = [];
    let headsKnown = false;
    let list;
    try {
      list = await uni.unitStaff(code);
    } catch (e) {
      // Bu bölümün danışmanları okunamadı: bölümdeki kayıtlara dokunulmaz, eşitleme diğer bölümlerle sürer
      problem(`${dept.name}: danışman listesi alınamadı — ${e.message}`, dept._id);
      incomplete = true;
      continue;
    }
    for (const p of list) {
      const staffNo = text(p.sicilNo, 20);
      const name = text(p.adSoyad, 100);
      const mail = email(p.eposta);
      const who = staffNo ? `${staffNo} sicil numaralı personel` : name || 'Adı olmayan personel';
      if (!name) { problem(`Geçersiz personel kaydı (${code})`, dept._id); continue; }
      if (!staffNo && !mail) {
        const count = Number.isInteger(p.ogrenciSayisi) ? `; ${p.ogrenciSayisi} öğrencisi eşitlenemedi` : '';
        problem(`${name}: üniversite sisteminde e-postası yok, hesap açılamadı${count}`, dept._id);
        continue;
      }
      if (typeof p.bolumBaskani === 'boolean') headsKnown = true;
      let user = (staffNo ? await User.findOne({ staffNo }) : null) || (mail ? await User.findOne({ email: mail }) : null);
      if (user && user.role === 'ogrenci') { problem(`${who} bir öğrenci hesabıyla çakışıyor`, dept._id); continue; }
      if (user && user.role !== 'danisman') { problem(`${who} kullanımdan kaldırılmış bir hesapla çakışıyor`, dept._id); continue; }
      const seenBefore = user && staffById.get(sid(user._id));
      if (seenBefore) {
        seenBefore.departments.push(dept);
      } else if (!user) {
        if (!mail) { problem(`${who}: e-postası yok; hesap açılamadı`, dept._id); continue; }
        user = await User.create({ name, email: mail, password: lockedPassword(), role: 'danisman', ...(staffNo ? { staffNo } : {}), faculty: dept.faculty, department: dept._id, universitySyncedAt: new Date() });
        log.counts.created++;
      } else {
        if (staffNo) user.staffNo = staffNo;
        if (user.name !== name) user.name = name;
        if (mail && user.email !== mail && !(await User.exists({ email: mail, _id: T({ $ne: user._id }) }))) user.email = mail;
        const changed = user.isModified();
        user.universitySyncedAt = new Date();
        await user.save();
        if (changed) log.counts.updated++;
      }
      if (!seenBefore) staffById.set(sid(user._id), { user, key: staffNo || mail, departments: [dept], fetch: p.ogrenciSayisi !== 0 });
      else if (p.ogrenciSayisi !== 0) seenBefore.fetch = true;
      if (p.bolumBaskani === true) heads.push(user);
    }
    // Bölüm başkanlığı üniversiteden gelir. Servis bu bilgiyi hiç göndermiyorsa mevcut durum değiştirilmez.
    if (headsKnown) {
      await User.updateMany({ headOfDepartment: dept._id, _id: T({ $nin: heads.map((h) => h._id) }) }, { $unset: { headOfDepartment: '' } });
      for (const head of heads) await User.updateOne({ _id: head._id }, { $set: { headOfDepartment: dept._id } });
    }
  }
  const staff = [...staffById.values()];
  log.counts.staff = staff.length;

  /* 3) Öğrenciler: her personelin danışmanı olduğu öğrenciler. Bir danışmanın listesi alınamazsa onun öğrencilerine
        dokunulmaz (eşitleme "kısmen" biter). */
  const seen = new Set();
  const studentDepts = new Map(); // danışman kimliği -> { bölüm kimliği: öğrenci sayısı }
  const unread = new Set(); // öğrenci listesi alınamayan danışmanlar
  for (const { user: advisor, key, departments, fetch } of staff) {
    if (!fetch) continue;
    let list;
    try {
      list = await uni.advisorStudents(key);
    } catch (e) {
      problem(`${advisor.name}: öğrenci listesi alınamadı — ${e.message}`, departments[0]._id);
      incomplete = true;
      unread.add(sid(advisor._id));
      continue;
    }
    for (const o of list) {
      const studentNo = text(o.ogrenciNo, 20);
      const name = text(o.adSoyad, 100);
      if (!studentNo || !/^[0-9]+$/.test(studentNo) || !name) { problem(`Geçersiz öğrenci kaydı (danışman ${advisor.name})`, departments[0]._id); continue; }
      if (seen.has(studentNo)) { problem(`${studentNo} birden çok danışmanın listesinde; ilki kullanıldı`); continue; }
      seen.add(studentNo);
      // Öğrenci kendi birim koduna göre bölümüne bağlanır; kod gelmezse danışmanın listelendiği ilk bölüm kullanılır
      const dept = o.bolumKod ? departmentByCode.get(o.bolumKod) : departments.length === 1 ? departments[0] : undefined;
      const mail = email(o.eposta);
      const fields = {
        name,
        gender: o.cinsiyet === 'K' ? 'female' : o.cinsiyet === 'E' ? 'male' : undefined,
        classYear: Number.isInteger(o.sinif) && o.sinif >= 1 && o.sinif <= 8 ? o.sinif : undefined,
        educationType: o.ogretimTuru === 'İÖ' ? 'second' : o.ogretimTuru === 'NÖ' ? 'normal' : undefined,
        schoolType: SCHOOL_TYPES.includes(o.okulTuru) ? o.okulTuru : undefined,
        nationality: text(o.uyruk, 60),
        ...(dept ? { department: dept._id, faculty: dept.faculty } : {}),
      };
      if (dept) {
        const counts = studentDepts.get(sid(advisor._id)) || {};
        counts[sid(dept._id)] = (counts[sid(dept._id)] || 0) + 1;
        studentDepts.set(sid(advisor._id), counts);
      }
      if (!dept && o.bolumKod) problem(`${studentNo}: ${o.bolumKod} kodlu bölüm bulunamadı`, departments[0]._id);
      let user = await User.findOne({ studentNo });
      if (!user && mail && (await User.exists({ email: mail }))) { problem(`${studentNo}: e-posta başka bir hesapta kayıtlı`, dept?._id); continue; }
      if (!user) {
        if (!mail) { problem(`${studentNo}: e-posta yok; hesap açılamadı`, dept?._id); continue; }
        user = new User({ ...fields, studentNo, email: mail, password: lockedPassword(), role: 'ogrenci' });
        log.counts.created++;
      } else {
        for (const [k, v] of Object.entries(fields)) if (v !== undefined && sid(user[k]) !== sid(v)) user[k] = v;
        if (mail && user.email !== mail && !(await User.exists({ email: mail, _id: T({ $ne: user._id }) }))) user.email = mail;
        if (user.isModified()) { log.counts.updated++; touched.add(sid(user._id)); }
      }
      user.universitySyncedAt = new Date();
      const before = user.isNew ? null : user.danisman;
      await user.save();
      touched.add(sid(user._id));

      // Danışman üniversitede değiştiyse tarihçeli atama
      if (sid(before) !== sid(advisor._id) || !user.danisman) {
        const from = before ? await User.findById(before).select('name').lean() : null;
        await advisorService.assign(user, advisor._id, { reason: 'Üniversite sisteminden eşitlendi' });
        if (before) {
          log.counts.advisorChanged++;
          if (log.changes.length < MAX_CHANGES) log.changes.push({ studentId: user._id, name: user.name, studentNo, fromId: before, fromName: from?.name, toId: advisor._id, toName: advisor.name });
        }
      }

      // Akademik durum: bu dönemin üniversite kaydı
      const set = { program: text(o.bolumAdi), syncedAt: new Date() };
      const unset = {};
      if (typeof o.gano === 'number' && o.gano >= 0 && o.gano <= 4) set.gpa = o.gano; else unset.gpa = '';
      if (typeof o.mezunOlabilir === 'boolean') set.graduationEligibility = o.mezunOlabilir ? 'eligible' : 'not_eligible'; else unset.graduationEligibility = '';
      if (typeof o.akts === 'number' && o.akts >= 0 && o.akts <= 600) set.ectsCompleted = o.akts; else unset.ectsCompleted = '';
      if (typeof o.aktsDonem === 'number' && o.aktsDonem >= 0 && o.aktsDonem <= 120) set.ectsTerm = o.aktsDonem; else unset.ectsTerm = '';
      const raw = text(o.ogrenciDurumu, 80);
      const status = raw ? STATUS[raw.toLocaleLowerCase('tr')] || 'other' : undefined;
      if (status === 'other') problem(`${studentNo}: tanınmayan öğrenim durumu "${raw}" (Bilinmiyor olarak kaydedildi)`, dept?._id || departments[0]._id);
      if (status) set.enrollmentStatus = status; else unset.enrollmentStatus = '';
      if (raw) set.obsStatus = raw; else unset.obsStatus = '';
      await AcademicSnapshot.updateOne({ student: user._id, term, sourceSystem: SOURCE }, { $set: set, ...(Object.keys(unset).length ? { $unset: unset } : {}) }, { upsert: true });
      // Adım 47: "mezun" durumundaki öğrenci Mezun Arşivi'ne alınır (bilgileri dondurulur); eşitlemeyle arşive alınmış
      // öğrenci mezun olmayan bir durumla yeniden görülürse kayıt iptal edilir
      const g = await graduates.onSeen(user, status, knownGraduates);
      if (g === 'graduated') log.counts.graduated++;
      if (g === 'returned') log.counts.graduateReturned++;
    }
  }
  log.counts.students = seen.size;

  // Danışmanın bölümü: listelendiği bölüm; birden çok bölümde görünüyorsa öğrencilerinin çoğunun bulunduğu bölüm
  // (eşitlikte listede ilk görünen). Yalnızca değişirse yazılır.
  for (const { user, departments } of staff) {
    // Öğrencileri okunamayan iki bölümlü danışmanın bölümü bu eşitlemede değiştirilmez
    if (departments.length > 1 && unread.has(sid(user._id))) continue;
    const counts = studentDepts.get(sid(user._id)) || {};
    const best = departments.reduce((a, b) => ((counts[sid(b._id)] || 0) > (counts[sid(a._id)] || 0) ? b : a));
    if (String(user.department) !== String(best._id)) {
      await User.updateOne({ _id: user._id }, { $set: { department: best._id, faculty: best.faculty } });
      log.counts.updated++;
    }
  }

  /* 4) Erasmus listesi */
  const erasmus = await uni.erasmus();
  const onErasmus = [];
  for (const e of erasmus) {
    const user = await User.findOne({ studentNo: String(e.ogrenciNo || '') }).select('_id').lean();
    if (!user) { problem(`Erasmus: ${e.ogrenciNo} numaralı öğrenci bulunamadı`); continue; }
    onErasmus.push(user._id);
    await AcademicSnapshot.updateOne({ student: user._id, term, sourceSystem: SOURCE },
      { $set: { erasmus: { term: text(e.donem, 40), country: text(e.ulke, 80), university: text(e.universite) }, syncedAt: new Date() } }, { upsert: true });
  }
  await AcademicSnapshot.updateMany({ term, sourceSystem: SOURCE, student: T({ $nin: onErasmus }), erasmus: T({ $exists: true }) }, { $unset: { erasmus: '' } });
  log.counts.erasmus = onErasmus.length;

  /* 5) ÖDO'da olup üniversite listesinde görünmeyen etkin öğrenciler (değiştirilmez, yalnızca sayılır) */
  const ids = (await User.find({ studentNo: T({ $in: [...seen] }) }).select('_id').lean()).map((u) => u._id);
  log.counts.notInSource = await User.countDocuments({ role: 'ogrenci', isActive: true, studentNo: T({ $exists: true }), _id: T({ $nin: ids }) });
  /* 6) Arşiv (Faz 10): yalnızca üniversiteden gelmiş öğrenciler; eşitleme eksiksizse sayılır. Art arda ARCHIVE_AFTER_MISSES
        (varsayılan 3) eşitlemede listede olmayan öğrenci arşive alınır (silinmez); listede yeniden görülen arşivden çıkar. */
  if (!incomplete) {
    const now = new Date();
    const N = Number(process.env.ARCHIVE_AFTER_MISSES) || 3;
    const fromUni = { role: 'ogrenci', universitySyncedAt: T({ $exists: true }) };
    await User.updateMany({ ...fromUni, _id: T({ $in: ids }), syncMisses: T({ $gt: 0 }) }, { $set: { syncMisses: 0 } });
    const back = await User.updateMany({ ...fromUni, _id: T({ $in: ids }), 'lifecycle.status': 'archived', 'lifecycle.reason': ARCHIVE_REASON },
      { $set: { isActive: true, 'lifecycle.status': 'active', 'lifecycle.reason': 'Üniversite listesinde yeniden görüldü', 'lifecycle.changedAt': now } });
    await User.updateMany({ ...fromUni, isActive: true, _id: T({ $nin: ids }) }, { $inc: { syncMisses: 1 } });
    // Adım 47: listeden çıkan öğrencinin son kaydı mezuniyete işaret ediyorsa Arşiv yerine Mezun Arşivi'ne alınır
    const leaving = await User.find({ ...fromUni, isActive: true, _id: T({ $nin: ids }), syncMisses: T({ $gte: N }) }).distinct('_id');
    log.counts.graduated += await graduates.onMissing(leaving);
    const gone = await User.updateMany({ ...fromUni, isActive: true, _id: T({ $nin: ids }), syncMisses: T({ $gte: N }) },
      { $set: { isActive: false, 'lifecycle.status': 'archived', 'lifecycle.reason': ARCHIVE_REASON, 'lifecycle.changedAt': now } });
    log.counts.archived = gone.modifiedCount;
    log.counts.unarchived = back.modifiedCount;
  }
  await searchIndex.safeRefresh([...touched]);
}

// trigger: auto | manual | startup; actor: elle başlatan yönetici
async function run({ trigger = 'manual', actor } = {}) {
  if (!uni.configured()) throw new AppError('Üniversite sistemi bağlantısı ayarlanmamış (Üniversite Bağlantısı → Bağlantı Ayarları ya da UNIVERSITY_API_URL)', 503);
  if (running) throw new AppError('Eşitleme zaten sürüyor; bitince yeniden deneyin', 409);
  const log = await UniversitySync.create({ trigger, actor: actor?._id, actorName: actor?.name });
  running = (async () => {
    try {
      await runSync(log);
      log.status = log.problems.length ? 'partial' : 'success';
    } catch (e) {
      log.status = 'failed';
      log.problems.push(String(e.message || e).slice(0, 300));
    } finally {
      log.finishedAt = new Date();
      await log.save();
    }
    return log;
  })();
  try {
    return await running;
  } finally {
    running = null;
  }
}

// Bölüm başkanının görünümü: yalnızca kendi bölümünün öğrencilerindeki değişiklikler ve bölümüyle ilgili uyarılar.
// Eşitleme genel olarak başarısız olduysa bu herkese bildirilir; ayrıntı yalnızca üniversite bağlantısına aitse yazılır.
async function view(admin) {
  const { department } = scopeFilter(admin);
  const students = new Set((await User.find({ role: 'ogrenci', department }).distinct('_id')).map(sid));
  return (r) => {
    const changes = (r.changes || []).filter((c) => students.has(sid(c.studentId)));
    const problems = (r.departmentProblems || []).filter((p) => sid(p.departmentId) === sid(department)).map((p) => p.message);
    if (r.status === 'failed') {
      const last = r.problems?.[r.problems.length - 1] || '';
      problems.push(last.startsWith('Üniversite sistemi') ? last : 'Eşitleme tamamlanamadı; sistem yöneticisine bildirin.');
    }
    const status = r.status === 'partial' && !problems.length ? 'success' : r.status;
    return {
      summary: { _id: r._id, trigger: r.trigger, startedAt: r.startedAt, finishedAt: r.finishedAt, status, advisorChanged: changes.length, problemCount: problems.length },
      changes,
      problems,
    };
  };
}

// Her gece çalışma saati (kampüs saati, 0–23; panelden ya da UNIVERSITY_SYNC_HOUR; "off" = kendiliğinden eşitleme kapalı)
const syncHour = () => {
  const hour = config.current().syncHour;
  return Number.isInteger(hour) ? hour : null;
};

async function status(admin) {
  let host = '';
  try { host = new URL(config.current().baseUrl).host; } catch { /* ayarlanmamış */ }
  const [runs, of] = await Promise.all([UniversitySync.find().sort({ startedAt: -1 }).limit(20).lean(), view(admin)]);
  return {
    configured: uni.configured(),
    mock: process.env.UNIVERSITY_MOCK === '1',
    host,
    syncHour: uni.configured() ? syncHour() : null,
    running: Boolean(running),
    runs: runs.map((r) => of(r).summary),
  };
}

async function detail(admin, id) {
  const r = await UniversitySync.findById(id).lean();
  if (!r) throw new AppError('Eşitleme kaydı bulunamadı', 404);
  const { summary, changes, problems } = (await view(admin))(r);
  return { ...summary, changes, problems };
}

// Kendiliğinden eşitleme: sunucu açılışından kısa süre sonra bir kez ve her gece syncHour'da.
// Saat ya da adres panelden değişince reschedule() gece zamanlayıcısını yeniden kurar (yeniden başlatma gerekmez).
let nightlyTimer = null;
const tick = (trigger) => run({ trigger }).then(
  (r) => console.log(`Üniversite eşitlemesi (${trigger}): ${r.status}; ${r.counts.students} öğrenci, ${r.counts.advisorChanged} danışman değişikliği`),
  (e) => console.error('Üniversite eşitlemesi başarısız:', e.message),
);
function reschedule() {
  clearTimeout(nightlyTimer);
  nightlyTimer = null;
  const hour = syncHour();
  if (!uni.configured() || hour === null) return null;
  let at = campusDayStart().getTime() + hour * 3600000;
  if (at <= Date.now()) at = campusDayStart(new Date(), 1).getTime() + hour * 3600000;
  nightlyTimer = setTimeout(() => tick('auto').finally(reschedule), at - Date.now());
  nightlyTimer.unref();
  return new Date(at);
}

function startScheduler() {
  if (uni.configured() && syncHour() !== null) setTimeout(() => tick('startup'), 5000).unref();
  reschedule();
}

module.exports = { run, status, detail, startScheduler, reschedule, SOURCE };
