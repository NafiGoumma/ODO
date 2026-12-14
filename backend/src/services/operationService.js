// İşlem Geçmişi: liste ve ayrıntı (salt okunur). İşlem kayıtları değiştirilmez.
// 02.12.2026: Danışman ataması üniversite sisteminden geldiği için ÖDO'da danışman değiştirme ve geri alma kaldırıldı;
// o tarihten önceki danışman ve geri alma kayıtları tarihçe olarak okunur ("Geri Alındı" durumu bağlı kayıtlardan hesaplanır).
const mongoose = require('mongoose');
const AppError = require('../utils/AppError');
const Operation = require('../models/Operation');
const User = require('../models/User');
const { scopeFilter } = require('../policies/scope');
const { campusDayStart } = require('../config/campusTime');
const { fold } = require('../utils/fold');

const T = mongoose.trusted;
const TYPE = {
  advisor_change: 'Danışman Değişikliği',
  advisor_bulk: 'Toplu Danışman Atama',
  export: 'Excel Dışa Aktarma',
  undo: 'İşlem Geri Alma',
  redo: 'Geri Alma İşlemini Geri Alma',
  settings: 'Puanlama Ayarı Değişikliği',
};
const STATUS = { success: 'Başarılı', failed: 'Başarısız', reversed: 'Geri Alındı' };
const sid = (v) => (v ? String(v) : '');
const dayOf = (ymd, offset = 0) => campusDayStart(new Date(`${ymd}T12:00:00+03:00`), offset);

// report: { name, rows, filters: [{ label, value }] } — öğrenci verisinin kopyası saklanmaz
async function recordExport(actor, report) {
  return Operation.create({ type: 'export', actor: actor._id, actorName: actor.name, actorRole: actor.role, department: actor.department, report });
}

// Genel Ayarlar değişikliği: kaydedilen yeni değerler
async function recordSettings(actor, values) {
  return Operation.create({ type: 'settings', actor: actor._id, actorName: actor.name, actorRole: actor.role, department: actor.department, report: { name: 'Burs Puanlama Ayarları', filters: values } });
}

// Uygulama denemesine ulaşıp başarısız olan işlem; kayıt yazılamazsa asıl hata yine döner
async function recordFailure(actor, entry) {
  try {
    await Operation.create({ ...entry, status: 'failed', actor: actor._id, actorName: actor.name, actorRole: actor.role, department: actor.department });
  } catch (e) {
    console.error('Başarısız işlem kaydedilemedi:', e.message);
  }
}

// Geri alma zinciri: üst işlem → onu geri alan başarılı işlem
async function chains() {
  const links = await Operation.find({ status: 'success', relatedId: T({ $exists: true }) }).select('relatedId').lean();
  const child = new Map(links.map((l) => [sid(l.relatedId), sid(l._id)]));
  // Bir işlem, onu geri alan adım kendisi geri alınmamışsa "geri alınmış" sayılır
  const reversed = (id) => child.has(id) && !reversed(child.get(id));
  return { child, reversed };
}

function statusOf(op, { reversed }) {
  if (op.status === 'failed') return 'failed';
  return reversed(sid(op._id)) ? 'reversed' : 'success';
}

const affected = (op) => {
  if (op.type === 'settings') return op.report?.name || 'Ayarlar';
  if (op.type === 'export') return `${op.report?.name || 'Rapor'} · ${op.report?.rows ?? 0} kayıt`;
  const list = op.students || [];
  if (list.length === 1) return `${list[0].name}${list[0].studentNo ? ` · ${list[0].studentNo}` : ''}`;
  return `${list.length} öğrenci`;
};
const row = (op, chain) => {
  const status = statusOf(op, chain);
  return { _id: sid(op._id), type: op.type, typeLabel: TYPE[op.type], actorName: op.actorName, at: op.at, affected: affected(op), status, statusLabel: STATUS[status] };
};

// Türkçe harf farkı gözetmeyen arama kalıbı
const CLASS = { i: '[iıİI]', c: '[cçCÇ]', g: '[gğGĞ]', o: '[oöOÖ]', s: '[sşSŞ]', u: '[uüUÜ]' };
const pattern = (q) => new RegExp(fold(q).split('').map((ch) => CLASS[ch] || ch.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join(''), 'i');

// Bölümün kayıtları: bölümde yapılan işlemler, yöneticinin kendi işlemleri ve bölüm öğrencilerini ilgilendirenler.
// Başka bölümden öğrenci ve danışman adları ayrıntıdan çıkarılır.
async function departmentView(admin) {
  const members = await User.find(scopeFilter(admin)).select('role').lean();
  const students = members.filter((m) => m.role === 'ogrenci').map((m) => m._id);
  const staff = new Set(members.filter((m) => m.role !== 'ogrenci').map((m) => sid(m._id)));
  const own = new Set(students.map(sid));
  return {
    filter: { $or: [{ department: scopeFilter(admin).department }, { actor: admin._id }, { 'students.studentId': T({ $in: students }) }] },
    trim: (op) => ({ ...op, students: (op.students || []).filter((s) => own.has(sid(s.studentId))), advisorTotals: (op.advisorTotals || []).filter((a) => staff.has(sid(a.advisorId))) }),
  };
}

async function list(admin, { q, type, actor, from, to, status, page = 1, limit = 10 }) {
  const chain = await chains();
  const view = await departmentView(admin);
  const and = [view.filter];
  if (type) and.push({ type });
  if (actor) and.push({ actor });
  if (from) and.push({ at: T({ $gte: dayOf(from) }) });
  if (to) and.push({ at: T({ $lt: dayOf(to, 1) }) });
  if (q && fold(q)) {
    const re = pattern(q);
    const types = Object.keys(TYPE).filter((k) => fold(TYPE[k]).includes(fold(q)));
    and.push({ $or: [{ type: T({ $in: types }) }, { actorName: re }, { 'students.name': re }, { 'students.studentNo': re }, { 'report.name': re }] });
  }
  if (status) {
    const reversedIds = [...chain.child.keys()].filter((id) => chain.reversed(id));
    if (status === 'failed') and.push({ status: 'failed' });
    else if (status === 'reversed') and.push({ _id: T({ $in: reversedIds }) });
    else and.push({ status: 'success' }, { _id: T({ $nin: reversedIds }) });
  }
  const filter = T({ $and: and });
  const scoped = T(view.filter);
  const [total, today, matched, actors] = await Promise.all([
    Operation.countDocuments(scoped),
    Operation.countDocuments(T({ $and: [view.filter, { at: T({ $gte: campusDayStart() }) }] })),
    Operation.countDocuments(filter),
    Operation.aggregate([{ $match: view.filter }, { $group: { _id: '$actor', name: { $last: '$actorName' } } }, { $sort: { name: 1 } }]),
  ]);
  const pages = Math.max(1, Math.ceil(matched / limit));
  const current = Math.min(page, pages);
  const rows = await Operation.find(filter).sort({ at: -1, _id: -1 }).skip((current - 1) * limit).limit(limit).lean();
  return {
    stats: { total, today }, matched, page: current, pages, limit,
    operations: rows.map((op) => row(view.trim(op), chain)),
    actors: actors.map((a) => ({ _id: sid(a._id), name: a.name })),
    types: TYPE, statuses: STATUS,
  };
}

async function find(id) {
  const op = await Operation.findById(id).lean();
  if (!op) throw new AppError('İşlem bulunamadı', 404);
  return op;
}

async function detail(admin, id) {
  const view = await departmentView(admin);
  if (!(await Operation.exists(T({ $and: [view.filter, { _id: id }] })))) throw new AppError('İşlem bulunamadı', 404);
  const op = view.trim(await find(id));
  const chain = await chains();
  // İlişkili işlemler: zincirin başından sonuna
  let root = op;
  while (root.relatedId) root = await find(root.relatedId);
  const related = [];
  for (let next = root; next;) {
    related.push(next);
    const childId = chain.child.get(sid(next._id));
    next = childId ? await find(childId) : null;
  }
  if (!related.some((x) => sid(x._id) === sid(op._id))) related.push(op); // başarısız deneme zincirde yer almaz
  return {
    operation: {
      ...row(op, chain),
      relatedId: sid(op.relatedId) || null,
      failureReason: op.failureReason || '',
      students: (op.students || []).map((s) => ({ studentId: sid(s.studentId), name: s.name, studentNo: s.studentNo || '', from: s.fromName || '', to: s.toName || '' })),
      advisorTotals: (op.advisorTotals || []).map((a) => ({ name: a.name, after: a.after })),
      report: ['export', 'settings'].includes(op.type) ? op.report : null,
    },
    related: related.map((x) => row(view.trim(x), chain)),
  };
}

module.exports = { recordExport, recordSettings, recordFailure, list, detail, TYPE, STATUS };
