// Belge sistemi (Faz 9, Adım 42): kategoriler, yükleme dönemleri, danışman talepleri, öğrenci gönderimleri ve inceleme.
// Kurallar (hepsi sunucuda, kampüs saatine göre):
//   - "student" kategorisi yalnızca kendi döneminde (her zaman / sabit aralık / dönemin ilk haftası) yüklenir.
//   - "advisor_request" kategorisi yalnızca danışmanın talebiyle, talepteki öğrencilere ve talebin tarih aralığında açılır.
//   - "both": dönem açıksa ya da öğrenci için açık bir talep varsa.
//   - Dosya türü içeriğin ilk baytlarından tanınır (uzantıya bakılmaz); boyut kategorinin sınırını aşamaz.
//   - Belgeyi yalnızca öğrenci ve gönderildiği danışman görür; her açma/indirme işlem kaydına yazılır. Silme yok.
const mongoose = require('mongoose');
const AppError = require('../utils/AppError');
const User = require('../models/User');
const Notification = require('../models/Notification');
const DocumentCategory = require('../models/DocumentCategory');
const DocumentRequest = require('../models/DocumentRequest');
const DocumentSubmission = require('../models/DocumentSubmission');
const { currentTerm, reportPeriods } = require('../config/terms');
const { campusDayStart } = require('../config/campusTime');
const terms = require('./termService');

const T = mongoose.trusted;
const DAY = 86400000;
const MAX_OPEN_PER_STUDENT = 100;
const deptOf = (u) => u.department?._id || u.department;
const dayStart = (ymd) => new Date(`${ymd}T00:00:00+03:00`);
const ymdOf = (d) => new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Istanbul' }).format(d);
const firstWeekDays = () => Number(process.env.DOCUMENT_FIRST_WEEK_DAYS) || 7;

const MIME = [['application/pdf', [0x25, 0x50, 0x44, 0x46, 0x2d]], ['image/png', [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]], ['image/jpeg', [0xff, 0xd8, 0xff]]];
const sniff = (buf) => MIME.find(([, sig]) => sig.every((b, i) => buf[i] === b))?.[0];
const TYPE_TEXT = { 'application/pdf': 'PDF', 'image/jpeg': 'JPG', 'image/png': 'PNG' };

// Hazır kategoriler (Q9.2)
const DEFAULTS = [
  { key: 'ders_kayit_formu', name: 'Ders Kayıt Formu', description: 'Dönemin ders kayıt formu. Yalnızca dönemin ilk haftasında yüklenebilir.', initiator: 'student', window: { type: 'term_first_week' }, fields: [] },
  { key: 'is_basvuru_formu', name: 'İş Başvuru Formu', description: 'Danışmanınız talep ettiğinde, talepteki tarih aralığında yüklenir.', initiator: 'advisor_request', window: { type: 'always' }, fields: [{ key: 'kurum', label: 'Başvurulan kurum', type: 'text', required: true }] },
  { key: 'dilekce', name: 'Dilekçe', description: 'Danışmanınıza iletmek istediğiniz dilekçe.', initiator: 'both', window: { type: 'always' }, fields: [{ key: 'konu', label: 'Dilekçe konusu', type: 'text', required: true }] },
  { key: 'diger', name: 'Diğer', description: 'Diğer belgeler.', initiator: 'student', window: { type: 'always' }, fields: [{ key: 'aciklama', label: 'Belgenin açıklaması', type: 'text', required: true }] },
];

async function ensureDefaults(department) {
  if (!department) return;
  for (const c of DEFAULTS) {
    await DocumentCategory.updateOne({ department, key: c.key }, { $setOnInsert: { ...c, department, system: true, active: true } }, { upsert: true }).catch((e) => { if (e.code !== 11000) throw e; });
  }
}

// Kategorinin kendi yükleme dönemi şu an açık mı? { open, from, to, text }
// firstWeek: etkin dönemin ders kayıt haftası (termService.firstWeek); verilmezse kurala göre hesaplanır
function windowOf(category, now = new Date(), firstWeek = null) {
  const w = category.window || { type: 'always' };
  if (w.type === 'always') return { open: true, text: 'Her zaman' };
  let from;
  let to;
  if (w.type === 'fixed') {
    from = w.from;
    to = w.to;
  } else if (firstWeek) {
    ({ from, to } = firstWeek);
  } else {
    from = dayStart(reportPeriods(now).current.from);
    to = new Date(from.getTime() + firstWeekDays() * DAY - 1);
  }
  const open = Boolean(from && to) && now >= from && now <= to;
  const text = w.type === 'term_first_week' ? `Dönemin ilk haftası (${ymdOf(from)} – ${ymdOf(to)})` : `${ymdOf(from)} – ${ymdOf(to)}`;
  return { open, from, to, text };
}

const categoryRow = (c, now, firstWeek) => {
  const w = windowOf(c, now, firstWeek);
  return {
    _id: c._id, key: c.key, name: c.name, description: c.description, initiator: c.initiator, window: { type: c.window?.type || 'always', from: c.window?.from || null, to: c.window?.to || null, open: w.open, text: w.text },
    fields: c.fields, allowedTypes: c.allowedTypes, maxSizeMB: c.maxSizeMB, active: c.active, system: c.system,
  };
};

/* ───────── Kategoriler (bölüm başkanı) ───────── */
async function categories(user, { all = false } = {}) {
  await ensureDefaults(deptOf(user));
  const list = await DocumentCategory.find({ department: deptOf(user), ...(all ? {} : { active: true }) }).collation({ locale: 'tr' }).sort({ system: -1, name: 1 }).lean();
  const now = new Date();
  const firstWeek = await terms.firstWeek();
  return list.map((c) => categoryRow(c, now, firstWeek));
}

function checkCategory(body) {
  const keys = new Set();
  for (const f of body.fields || []) {
    if (keys.has(f.key)) throw new AppError(`Alan kodu iki kez kullanılmış: ${f.key}`, 400);
    keys.add(f.key);
    if (f.type === 'select' && !(f.options || []).length) throw new AppError(`"${f.label}" seçim alanı için en az bir seçenek girin`, 400);
  }
  if (body.window?.type === 'fixed') {
    if (!body.window.from || !body.window.to) throw new AppError('Sabit aralık için başlangıç ve bitiş tarihi girin', 400);
    if (body.window.from > body.window.to) throw new AppError('Başlangıç tarihi bitişten sonra olamaz', 400);
  }
}
const windowDoc = (w) => (w ? { type: w.type, ...(w.type === 'fixed' ? { from: dayStart(w.from), to: new Date(dayStart(w.to).getTime() + DAY - 1) } : {}) } : undefined);

async function createCategory(admin, body) {
  checkCategory(body);
  const doc = await DocumentCategory.create({ ...body, window: windowDoc(body.window) || { type: 'always' }, department: deptOf(admin), system: false, updatedBy: admin._id });
  return categoryRow(doc.toObject());
}

async function updateCategory(admin, id, body) {
  const doc = await DocumentCategory.findOne({ _id: id, department: deptOf(admin) });
  if (!doc) throw new AppError('Kategori bulunamadı', 404);
  checkCategory({ fields: body.fields ?? doc.fields, window: body.window });
  Object.assign(doc, { ...body, ...(body.window ? { window: windowDoc(body.window) } : {}), updatedBy: admin._id });
  await doc.save();
  return categoryRow(doc.toObject());
}

/* ───────── Öğrenci ───────── */
async function openRequests(studentId, now = new Date()) {
  return DocumentRequest.find({ students: studentId, closedAt: null, from: T({ $lte: now }), to: T({ $gte: now }) }).populate('advisor', 'name').lean();
}

async function studentCenter(student) {
  const now = new Date();
  const [cats, requests, submissions] = await Promise.all([categories(student), openRequests(student._id, now), mySubmissions(student._id)]);
  return {
    hasAdvisor: Boolean(student.danisman),
    term: currentTerm(now),
    categories: cats.map((c) => {
      const reqs = requests.filter((r) => String(r.category) === String(c._id));
      const byWindow = c.initiator !== 'advisor_request' && c.window.open;
      return {
        ...c,
        open: Boolean(student.danisman) && (byWindow || (c.initiator !== 'student' && reqs.length > 0)),
        requests: c.initiator === 'student' ? [] : reqs.map((r) => ({ _id: r._id, from: r.from, to: r.to, note: r.note, advisor: r.advisor?.name || '' })),
      };
    }),
    submissions,
  };
}

const submissionRow = (s, { withStudent = false } = {}) => ({
  _id: s._id, category: s.category?._id ? { _id: s.category._id, name: s.category.name } : s.category, term: s.term, filename: s.filename, mime: s.mime, size: s.size,
  fieldValues: Object.fromEntries(s.fieldValues instanceof Map ? s.fieldValues : Object.entries(s.fieldValues || {})),
  status: s.status, reviewerNote: s.reviewerNote, createdAt: s.createdAt, removedAt: s.removedAt || null, request: s.request || null,
  history: (s.history || []).map((h) => ({ status: h.status, at: h.at, note: h.note || '' })),
  ...(withStudent && s.student ? { student: { _id: s.student._id, name: s.student.name, studentNo: s.student.studentNo } } : {}),
});

async function mySubmissions(studentId) {
  const list = await DocumentSubmission.find({ student: studentId }).sort({ createdAt: -1 }).limit(300).populate('category', 'name').lean();
  return list.map((s) => submissionRow(s));
}

function cleanFields(category, values = {}) {
  if (values === null || typeof values !== 'object' || Array.isArray(values)) throw new AppError('Alan değerleri geçersiz', 400);
  const allowed = new Map(category.fields.map((f) => [f.key, f]));
  const out = {};
  for (const [k, v] of Object.entries(values)) {
    const f = allowed.get(k);
    if (!f) throw new AppError(`Bu kategoride "${k}" alanı yok`, 400);
    if (typeof v !== 'string' || v.length > 300) throw new AppError(`"${f.label}" en çok 300 karakterlik metin olmalı`, 400);
    const value = v.trim();
    if (!value) continue;
    if (f.type === 'date' && !/^\d{4}-\d{2}-\d{2}$/.test(value)) throw new AppError(`"${f.label}" geçerli bir tarih olmalı`, 400);
    if (f.type === 'select' && !f.options.includes(value)) throw new AppError(`"${f.label}" için listeden bir seçenek seçin`, 400);
    out[k] = value;
  }
  for (const f of category.fields) if (f.required && !out[f.key]) throw new AppError(`"${f.label}" zorunludur`, 400);
  return out;
}

async function submit(student, { categoryId, requestId, fieldValues, filename, data }) {
  if (!student.danisman) throw new AppError('Size atanmış bir danışman yok; belge gönderilemez', 409);
  const category = await DocumentCategory.findOne({ _id: categoryId, department: deptOf(student), active: true }).lean();
  if (!category) throw new AppError('Belge kategorisi bulunamadı', 404);
  const now = new Date();
  let request = null;
  if (requestId) {
    request = await DocumentRequest.findOne({ _id: requestId, students: student._id, category: category._id }).lean();
    if (!request) throw new AppError('Belge talebi bulunamadı', 404);
    if (request.closedAt || now < request.from || now > request.to) throw new AppError(`Bu talebin yükleme süresi açık değil (${ymdOf(request.from)} – ${ymdOf(request.to)})`, 403);
  }
  if (category.initiator === 'advisor_request' && !request) throw new AppError('Bu belge yalnızca danışmanınızın talebiyle yüklenebilir', 403);
  if (!request && category.initiator !== 'advisor_request') {
    const w = windowOf(category, now, await terms.firstWeek());
    if (!w.open) throw new AppError(`"${category.name}" şu an yüklenemez. Yükleme dönemi: ${w.text}`, 403);
  }
  if (category.initiator === 'student' && request) throw new AppError('Bu kategori talep ile yüklenmez', 400);
  const values = cleanFields(category, fieldValues);
  if (typeof data !== 'string' || !data) throw new AppError('Dosya seçin', 400);
  if (data.length > Math.ceil((category.maxSizeMB * 1024 * 1024 * 4) / 3) + 8) throw new AppError(`Dosya en fazla ${category.maxSizeMB} MB olabilir`, 413);
  const buf = Buffer.from(data, 'base64');
  if (!buf.length) throw new AppError('Dosya okunamadı', 400);
  if (buf.length > category.maxSizeMB * 1024 * 1024) throw new AppError(`Dosya en fazla ${category.maxSizeMB} MB olabilir`, 413);
  const mime = sniff(buf);
  if (!mime || !category.allowedTypes.includes(mime)) throw new AppError(`Yalnızca ${category.allowedTypes.map((t) => TYPE_TEXT[t]).join(', ')} dosyası yüklenebilir (dosyanın içeriği denetlenir)`, 400);
  if ((await DocumentSubmission.countDocuments({ student: student._id, status: 'pending', removedAt: null })) >= MAX_OPEN_PER_STUDENT) throw new AppError('İncelenmeyi bekleyen çok fazla belgeniz var', 409);
  const name = String(filename || 'belge').replace(/[\\/:*?"<>|\u0000-\u001f]/g, '').trim().slice(0, 120) || 'belge';
  const doc = await DocumentSubmission.create({
    student: student._id, advisor: student.danisman?._id || student.danisman, department: deptOf(student), category: category._id, request: request?._id,
    term: currentTerm(now), fieldValues: values, filename: name, mime, size: buf.length, data: buf, history: [{ status: 'submitted', by: student._id, at: now }],
  });
  await Notification.create({
    recipient: doc.advisor, sender: student._id, type: 'doc_submitted', link: '/danisman/belgeler',
    message: `${student.name} "${category.name}" belgesi gönderdi.`,
  });
  return submissionRow({ ...doc.toObject(), category: { _id: category._id, name: category.name } });
}

async function withdraw(student, id) {
  const doc = await DocumentSubmission.findOneAndUpdate(
    { _id: id, student: student._id, removedAt: null, status: 'pending' },
    { $set: { removedAt: new Date() }, $push: { history: { status: 'withdrawn', by: student._id, at: new Date() } } },
    { new: true },
  );
  if (!doc) {
    if (await DocumentSubmission.exists({ _id: id, student: student._id })) throw new AppError('Yalnızca incelenmemiş belge geri çekilebilir', 409);
    throw new AppError('Belge bulunamadı', 404);
  }
}

async function ownFile(student, id) {
  const doc = await DocumentSubmission.findOne({ _id: id, student: student._id }).select('+data').lean();
  if (!doc) throw new AppError('Belge bulunamadı', 404);
  return doc;
}

/* ───────── Danışman ───────── */
async function advisorList(advisor, { category, term, status, page = 1, limit = 20 } = {}) {
  const filter = { advisor: advisor._id, removedAt: null, ...(category ? { category } : {}), ...(term ? { term } : {}), ...(status ? { status } : {}) };
  const [total, list, terms] = await Promise.all([
    DocumentSubmission.countDocuments(filter),
    DocumentSubmission.find(filter).sort({ createdAt: -1 }).skip((page - 1) * limit).limit(limit).populate('category', 'name').populate('student', 'name studentNo').lean(),
    DocumentSubmission.distinct('term', { advisor: advisor._id }),
  ]);
  return { total, page, pages: Math.max(1, Math.ceil(total / limit)), terms: terms.sort().reverse(), submissions: list.map((s) => submissionRow(s, { withStudent: true })) };
}

async function advisorFile(advisor, id) {
  const doc = await DocumentSubmission.findOne({ _id: id, advisor: advisor._id, removedAt: null }).select('+data').lean();
  if (!doc) throw new AppError('Belge bulunamadı', 404);
  return doc;
}

async function review(advisor, id, { status, note = '' }) {
  const doc = await DocumentSubmission.findOne({ _id: id, advisor: advisor._id, removedAt: null }).populate('category', 'name');
  if (!doc) throw new AppError('Belge bulunamadı', 404);
  doc.status = status;
  doc.reviewerNote = note;
  doc.history.push({ status, by: advisor._id, at: new Date(), note });
  await doc.save();
  const text = { reviewed: 'incelendi', approved: 'onaylandı', rejected: 'reddedildi' }[status];
  await Notification.create({
    recipient: doc.student, sender: advisor._id, type: 'doc_reviewed', link: '/ogrenci/belgelerim',
    message: `"${doc.category?.name || 'Belge'}" belgeniz ${text}.${note ? ` Not: ${note}` : ''}`.slice(0, 600),
  });
  return submissionRow(doc.toObject());
}

async function createRequest(advisor, { categoryId, studentIds, from, to, note = '' }) {
  const category = await DocumentCategory.findOne({ _id: categoryId, department: deptOf(advisor), active: true }).lean();
  if (!category) throw new AppError('Belge kategorisi bulunamadı', 404);
  if (category.initiator === 'student') throw new AppError(`"${category.name}" danışman talebiyle istenemez`, 400);
  if (from > to) throw new AppError('Başlangıç tarihi bitişten sonra olamaz', 400);
  if (dayStart(to).getTime() + DAY <= campusDayStart().getTime()) throw new AppError('Bitiş tarihi geçmişte olamaz', 400);
  const unique = [...new Set(studentIds.map(String))];
  const mine = await User.countDocuments({ _id: T({ $in: unique }), role: 'ogrenci', danisman: advisor._id, isActive: T({ $ne: false }) });
  if (mine !== unique.length) throw new AppError('Seçilen öğrencilerden biri size atanmamış', 403);
  const doc = await DocumentRequest.create({ department: deptOf(advisor), advisor: advisor._id, category: category._id, students: unique, from: dayStart(from), to: new Date(dayStart(to).getTime() + DAY - 1), note });
  await Notification.insertMany(unique.map((sid) => ({
    recipient: sid, sender: advisor._id, type: 'document_requested', link: '/ogrenci/belgelerim',
    message: `Danışmanınız ${advisor.name} "${category.name}" belgesi istiyor (${from} – ${to}).${note ? ` Not: ${note}` : ''}`.slice(0, 600),
  })));
  return doc;
}

async function requests(advisor) {
  const list = await DocumentRequest.find({ advisor: advisor._id }).sort({ createdAt: -1 }).limit(200).populate('category', 'name').lean();
  const counts = await DocumentSubmission.aggregate([{ $match: { request: { $in: list.map((r) => r._id) }, removedAt: null } }, { $group: { _id: '$request', n: { $addToSet: '$student' } } }]);
  const done = new Map(counts.map((c) => [String(c._id), c.n.length]));
  const now = new Date();
  return list.map((r) => ({
    _id: r._id, category: r.category ? { _id: r.category._id, name: r.category.name } : null, from: r.from, to: r.to, note: r.note,
    students: r.students.length, submitted: done.get(String(r._id)) || 0, open: !r.closedAt && now >= r.from && now <= r.to, closedAt: r.closedAt || null, createdAt: r.createdAt,
  }));
}

async function closeRequest(advisor, id) {
  const doc = await DocumentRequest.findOneAndUpdate({ _id: id, advisor: advisor._id, closedAt: null }, { $set: { closedAt: new Date() } }, { new: true });
  if (!doc) throw new AppError('Açık belge talebi bulunamadı', 404);
  return doc;
}

module.exports = { DEFAULTS, windowOf, categories, createCategory, updateCategory, studentCenter, submit, withdraw, ownFile, advisorList, advisorFile, review, createRequest, requests, closeRequest, sniff };
