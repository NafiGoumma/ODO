// Dönem yönetimi (Faz 10, Adım 43).
//   ensure(): içinde bulunulan ve bir sonraki dönemi config/terms.js kuralıyla oluşturur (varsa dokunmaz).
//   current(): etkin dönem (yoksa tarihe göre); termAt(date): bir anın ait olduğu dönem adı.
//   transition(): dönem geçişi — TEKRAR ÇALIŞTIRMAK GÜVENLİDİR: bitmiş etkin dönem kapanır, yeni dönem etkinleşir,
//     danışman görüşme saatleri yeni döneme kopyalanır (danışman sonra düzenler), öğrencilere bir kez bildirim gider.
//   Kapanmış dönemin görüşme kayıtları değiştirilemez (assertOpen).
const mongoose = require('mongoose');
const AppError = require('../utils/AppError');
const AcademicTerm = require('../models/AcademicTerm');
const User = require('../models/User');
const Notification = require('../models/Notification');
const AdvisorOfficeHours = require('../models/AdvisorOfficeHours');
const { currentTerm, reportPeriods, setActiveTerm } = require('../config/terms');

const T = mongoose.trusted;
const DAY = 86400000;
const dayStart = (ymd) => new Date(`${ymd}T00:00:00+03:00`);
const dayEnd = (ymd) => new Date(dayStart(ymd).getTime() + DAY - 1);
const ymdOf = (d) => new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Istanbul' }).format(d);
const TYPE = { Güz: 'guz', Bahar: 'bahar', Yaz: 'yaz' };
const firstWeekDays = () => Number(process.env.DOCUMENT_FIRST_WEEK_DAYS) || 7;

// Kurala göre dönem tanımı (verilen ana göre)
function planFor(date) {
  const p = reportPeriods(date).current;
  const name = currentTerm(date);
  const start = dayStart(p.from);
  return { name, type: TYPE[name.split(' ')[1]], start, end: dayEnd(p.to), firstWeekEnd: new Date(start.getTime() + firstWeekDays() * DAY - 1) };
}

async function upsertPlan(plan, status) {
  await AcademicTerm.updateOne({ name: plan.name }, { $setOnInsert: { ...plan, status, ...(status === 'active' ? { activatedAt: new Date() } : {}) } }, { upsert: true }).catch((e) => { if (e.code !== 11000) throw e; });
}

async function ensure(now = new Date()) {
  const cur = planFor(now);
  const hasActive = await AcademicTerm.exists({ status: 'active' });
  await upsertPlan(cur, hasActive ? 'planned' : 'active');
  await upsertPlan(planFor(new Date(cur.end.getTime() + DAY)), 'planned');
}

async function list() {
  await ensure();
  return AcademicTerm.find().sort({ start: -1 }).limit(40).lean();
}

async function current() {
  await ensure();
  const t = (await AcademicTerm.findOne({ status: 'active' }).lean()) || (await AcademicTerm.findOne({ name: currentTerm(new Date()) }).lean());
  if (t?.status === 'active') setActiveTerm(t.name);
  return t;
}

// Anın ait olduğu dönem: tanımlı dönemlerin tarihlerine göre; yoksa kurala göre
async function termAt(date) {
  const t = await AcademicTerm.findOne({ start: T({ $lte: date }), end: T({ $gte: date }), status: T({ $ne: 'cancelled' }) }).select('name').lean();
  return t?.name || currentTerm(date);
}

// Ders kayıt haftası (belge sistemi): etkin dönemin başlangıcı ve ilk hafta sonu
async function firstWeek() {
  const t = await current();
  return { from: t.start, to: t.firstWeekEnd, term: t.name };
}

// Kapanmış döneme ait kayıt değiştirilemez
async function assertOpen(date) {
  const closed = await AcademicTerm.findOne({ status: 'closed', start: T({ $lte: date }), end: T({ $gte: date }) }).select('name').lean();
  if (closed) throw new AppError(`${closed.name} dönemi kapandı; bu döneme ait kayıt değiştirilemez`, 409);
}

async function updateDates(id, { start, end, firstWeekEnd }, by) {
  const term = await AcademicTerm.findById(id);
  if (!term) throw new AppError('Dönem bulunamadı', 404);
  if (term.status === 'closed') throw new AppError('Kapanmış dönemin tarihleri değiştirilemez', 409);
  if (term.status === 'cancelled') throw new AppError('İptal edilmiş dönemin tarihleri değiştirilemez', 409);
  const s = start ? dayStart(start) : term.start;
  const e = end ? dayEnd(end) : term.end;
  const f = firstWeekEnd ? dayEnd(firstWeekEnd) : term.firstWeekEnd;
  if (!(s < f && f <= e)) throw new AppError('Tarihler sıralı olmalı: başlangıç ≤ ilk hafta sonu ≤ bitiş', 400);
  const overlap = await AcademicTerm.findOne({ _id: T({ $ne: term._id }), status: T({ $ne: 'cancelled' }), start: T({ $lte: e }), end: T({ $gte: s }) }).select('name').lean();
  if (overlap) throw new AppError(`Tarihler ${overlap.name} dönemiyle çakışıyor`, 409);
  Object.assign(term, { start: s, end: e, firstWeekEnd: f, updatedBy: by });
  await term.save();
  return term.toObject();
}

// Görüşme saatleri yeni döneme (yoksa) kopyalanır
async function copyOfficeHours(from, to) {
  const docs = await AdvisorOfficeHours.find({ term: from.name }).lean();
  let n = 0;
  for (const d of docs) {
    const r = await AdvisorOfficeHours.updateOne({ advisor: d.advisor, term: to.name }, { $setOnInsert: { advisor: d.advisor, term: to.name, slots: d.slots, note: d.note } }, { upsert: true }).catch((e) => { if (e.code !== 11000) throw e; return {}; });
    n += r.upsertedCount || 0;
  }
  return n;
}

const UNDO_DAYS = 7;
const earlyDays = (term, now = new Date()) => Math.max(0, Math.ceil((term.end.getTime() - now.getTime()) / DAY));

// force + from: bölüm başkanının elle geçişi (etkin dönem bitmemiş olsa da); yalnızca etkin dönem "from" ise kapanır
async function transition({ by, force = false, from, now = new Date() } = {}) {
  await ensure(now);
  const result = { closed: null, activated: null, officeHoursCopied: 0, studentsNotified: 0 };
  let active = await AcademicTerm.findOne({ status: 'active' });
  if (active && ((force && active.name === from) || active.end < now)) {
    const next = (await AcademicTerm.findOne({ start: T({ $gt: active.start }), status: 'planned' }).sort({ start: 1 })) || null;
    if (!next) {
      // Sıradaki dönem yoksa kurala göre oluşturulur; iptal edilmiş dönem (ör. Yaz) atlanır
      let d = new Date(active.end.getTime() + DAY);
      for (let i = 0; i < 3; i++) {
        const plan = planFor(d);
        const existing = await AcademicTerm.findOne({ name: plan.name }).select('status').lean();
        if (!existing) { await upsertPlan(plan, 'planned'); break; }
        if (existing.status === 'planned') break;
        d = new Date(plan.end.getTime() + DAY);
      }
    }
    const upcoming = next || (await AcademicTerm.findOne({ start: T({ $gt: active.start }), status: 'planned' }).sort({ start: 1 }));
    active.status = 'closed';
    active.closedAt = now;
    active.closedBy = by;
    active.earlyClosed = active.end > now;
    await active.save();
    upcoming.status = 'active';
    upcoming.activatedAt = now;
    await upcoming.save();
    result.closed = active.name;
    result.activated = upcoming.name;
    setActiveTerm(upcoming.name);
    active = upcoming;
  }
  if (active) {
    // Geçişin geri kalan adımları da tekrarlanabilir: yarıda kalmışsa tamamlanır, tamamsa bir şey yapılmaz
    const prev = await AcademicTerm.findOne({ status: 'closed', start: T({ $lt: active.start }) }).sort({ start: -1 }).lean();
    if (prev && !active.officeHoursCopiedAt) {
      result.officeHoursCopied = await copyOfficeHours(prev, active);
      active.officeHoursCopiedAt = now;
      await active.save();
    }
    if (prev && !active.studentsNotifiedAt) {
      const students = await User.find({ role: 'ogrenci', isActive: T({ $ne: false }) }).select('_id').lean();
      const message = `Yeni dönem başladı (${active.name}): Bilgi Formu'ndaki bilgilerinizi kontrol edin ve değişenleri güncelleyin.`;
      for (let i = 0; i < students.length; i += 1000) {
        await Notification.insertMany(students.slice(i, i + 1000).map((s) => ({ recipient: s._id, type: 'term_started', link: '/ogrenci/bilgi-formu', message })));
      }
      result.studentsNotified = students.length;
      active.studentsNotifiedAt = now;
      await active.save();
    }
  }
  return result;
}

// Adım 51: erken yapılmış geçişin geri alınması. Yalnızca son kapanan dönem, kapanışından sonraki 7 gün içinde ve bitiş
// tarihi henüz geçmemişse (yoksa günlük denetim hemen yeniden kapatırdı). Kapanan dönem yeniden etkin, yeni dönem planlı
// olur. Görüşme saatlerinin kopyası kalır (danışman düzenlemiş olabilir); "yeni dönem" bildirimi gerçek geçişte yeniden gider.
async function undoInfo(now = new Date()) {
  const active = await AcademicTerm.findOne({ status: 'active' }).lean();
  const last = await AcademicTerm.findOne({ status: 'closed' }).sort({ closedAt: -1, start: -1 }).lean();
  if (!active || !last || !last.closedAt || last.start > active.start) return null;
  const until = new Date(last.closedAt.getTime() + UNDO_DAYS * DAY);
  if (until < now || last.end < now) return null;
  return { term: last.name, activeTerm: active.name, until };
}

async function undoTransition({ by, term, now = new Date() }) {
  const info = await undoInfo(now);
  if (!info || info.term !== term) throw new AppError('Bu dönem geçişi geri alınamaz (yalnızca bitişinden önce kapatılan son dönem, 7 gün içinde)', 409);
  const reopened = await AcademicTerm.findOneAndUpdate({ name: info.term, status: 'closed' }, { $set: { status: 'active', reopenedAt: now, reopenedBy: by }, $unset: { closedAt: 1, closedBy: 1, earlyClosed: 1 } }, { new: true });
  await AcademicTerm.updateOne({ name: info.activeTerm, status: 'active' }, { $set: { status: 'planned' }, $unset: { activatedAt: 1, studentsNotifiedAt: 1 } });
  setActiveTerm(reopened.name);
  return { reopened: reopened.name, deactivated: info.activeTerm };
}

// Adım 55: bölüm başkanı yeni dönem ekler. Ad türden ve akademik yıldan oluşur ("2027-2028 Güz"). Henüz başlamamış
// olmalı; tarihler sıralı ve başka bir dönemle (iptal edilmişler hariç) çakışmamalı. Aynı adda iptal edilmiş dönem
// varsa o kayıt yeni tarihlerle yeniden planlanır (kayıt silinmez).
const TYPE_NAME = { guz: 'Güz', bahar: 'Bahar', yaz: 'Yaz' };
// Adım 56: akademik yıl başlangıç tarihinden bulunur (Güz o yılın; Bahar ve Yaz bir önceki yılın akademik yılı);
// başlangıç ayı türe uymalı (Güz Ağustos–Ekim, Bahar Ocak–Mart, Yaz Haziran–Ağustos)
const START_MONTHS = { guz: [8, 10, 'Ağustos–Ekim'], bahar: [1, 3, 'Ocak–Mart'], yaz: [6, 8, 'Haziran–Ağustos'] };
function nameFor(type, start) {
  const [y, m] = start.split('-').map(Number);
  const [from, to, label] = START_MONTHS[type];
  if (m < from || m > to) throw new AppError(`${TYPE_NAME[type]} dönemi ${label} arasında başlamalı`, 400);
  const year = type === 'guz' ? y : y - 1;
  return `${year}-${year + 1} ${TYPE_NAME[type]}`;
}

async function create({ type, start, firstWeekEnd, end }, by, now = new Date()) {
  const name = nameFor(type, start);
  const s = dayStart(start);
  const e = dayEnd(end);
  const f = dayEnd(firstWeekEnd);
  if (!(s < f && f <= e)) throw new AppError('Tarihler sıralı olmalı: başlangıç ≤ ders kayıt haftasının son günü ≤ bitiş', 400);
  if (s <= now) throw new AppError('Yeni dönemin başlangıcı bugünden sonra olmalı', 400);
  if (e.getTime() - s.getTime() > 200 * DAY) throw new AppError('Bir dönem en fazla 200 gün sürebilir', 400);
  const existing = await AcademicTerm.findOne({ name });
  if (existing && existing.status !== 'cancelled') throw new AppError(`${name} zaten var`, 409);
  const overlap = await AcademicTerm.findOne({ name: T({ $ne: name }), status: T({ $ne: 'cancelled' }), start: T({ $lte: e }), end: T({ $gte: s }) }).select('name').lean();
  if (overlap) throw new AppError(`Tarihler ${overlap.name} dönemiyle çakışıyor`, 409);
  const fields = { name, type, start: s, end: e, firstWeekEnd: f, status: 'planned', createdBy: by, updatedBy: by };
  if (existing) {
    existing.set({ ...fields, cancelledAt: undefined, cancelledBy: undefined, cancelReason: undefined });
    return (await existing.save()).toObject();
  }
  return (await AcademicTerm.create(fields)).toObject();
}

// Henüz başlamamış planlı dönemin iptali (silinmez; dönem geçişleri ve tarih denetimleri onu atlar)
async function cancel(id, { reason }, by, now = new Date()) {
  const term = await AcademicTerm.findById(id);
  if (!term) throw new AppError('Dönem bulunamadı', 404);
  if (term.status !== 'planned' || term.start <= now) throw new AppError('Yalnızca henüz başlamamış planlı dönem iptal edilebilir', 409);
  term.set({ status: 'cancelled', cancelledAt: now, cancelledBy: by, cancelReason: reason });
  await term.save();
  return term.toObject();
}

// Günlük denetim: etkin dönem bittiyse geçiş kendiliğinden yapılır (TERM_AUTO_TRANSITION=off ile kapatılır)
let timer = null;
function startScheduler() {
  if (timer || process.env.TERM_AUTO_TRANSITION === 'off') return;
  current().catch(() => {});
  const tick = () => transition().then((r) => { if (r.activated) console.log(`Dönem geçişi: ${r.closed} → ${r.activated}`); }).catch((e) => console.error('Dönem geçişi:', e.message));
  timer = setInterval(tick, 6 * 3600000);
  timer.unref?.();
  setTimeout(tick, 5000).unref?.();
}

module.exports = { ensure, list, current, termAt, firstWeek, assertOpen, updateDates, transition, startScheduler, planFor, ymdOf, earlyDays, undoInfo, undoTransition, UNDO_DAYS, create, cancel, nameFor };
