// Öğrenci Bilgi Formu: taslak kaydı, gönderme, belgeler. Form kaydedilince eski profil alanları da güncellenir
// (Öğrencilerim, burs puanı ve arama bu alanları okur). Aile geliri dilim olduğu için eski "tutar" alanına yazılmaz.
const mongoose = require('mongoose');
const StudentProfile = require('../models/StudentProfile');
const ProfileChange = require('../models/ProfileChange');
const Notification = require('../models/Notification');
const FormDocument = require('../models/FormDocument');
const AppError = require('../utils/AppError');
const F = require('../dictionary/infoForm');
const consent = require('./consentService');
const { studentFills } = require('../integration/universityProvider');
const { completion } = require('../dictionary/profile');

const SECTIONS = ['personal', 'family', 'housing', 'financial', 'social', 'special'];
const MAX_DOCUMENT = 2 * 1024 * 1024;
const MAX_DOCUMENTS = 10;
const plain = (doc) => (doc && typeof doc.toObject === 'function' ? doc.toObject() : doc);

// Yeni formun ilk açılışında hesaptan ve eski profilden bilinen değerler önerilir (kaydedilmez)
function prefill(user, profile) {
  const p = profile || {};
  const pi = p.parentInfo || {};
  return F.clean({
    personal: { phone: p.phone, address: p.address },
    family: {
      mother: { name: pi.motherName, phone: pi.motherPhone, occupation: pi.motherJob },
      father: { name: pi.fatherName, phone: pi.fatherPhone, occupation: pi.fatherJob },
      siblings: { total: p.family?.siblings },
      supported: p.family?.size,
    },
  });
}

const documentRow = (d) => ({ _id: d._id, kind: d.kind, filename: d.filename, mime: d.mime, size: d.size, createdAt: d.createdAt });
const listDocuments = async (studentId) => (await FormDocument.find({ student: studentId, removedAt: null }).sort('createdAt').lean()).map(documentRow);

async function view(user, { privacy }) {
  const profile = await StudentProfile.findOne({ student: user._id }).lean();
  const saved = profile?.form;
  const me = await require('../models/User').findById(user._id).select('name studentNo classYear faculty department photo gender educationType email consents').populate('faculty', 'name').populate('department', 'name').lean();
  // KVKK (Faz 4): özel nitelikli veri rızası yoksa o sorular sorulmaz ve formda tutulmaz
  const special = consent.special(me);
  const full = F.withAccount(saved ? F.clean(saved) : prefill(user, profile), me);
  const form = special ? full : consent.stripSensitive(full);
  return {
    consents: consent.flags(me),
    // Hesaptan gelen, formda değiştirilemeyen bilgiler
    account: { name: me.name, studentNo: me.studentNo || '', faculty: me.faculty?.name || '', department: me.department?.name || '', classYear: me.classYear || null },
    studentFills: studentFills(),
    hasPhoto: Boolean(me.photo?.version),
    privacy,
    form,
    status: saved?.submittedAt ? 'submitted' : saved && F.filled(saved) ? 'draft' : 'new',
    savedAt: saved?.savedAt || null,
    submittedAt: saved?.submittedAt || null,
    missing: F.missing(form, { hasPhoto: Boolean(me.photo?.version), privacy, special }),
    documents: await listDocuments(user._id),
  };
}

// Eski profil alanları: tanımsız gelen değer o alanı temizler (cevap değiştiyse eski değer kalmasın)
function applyLegacy(profile, form) {
  const legacy = F.legacyFields(form);
  const put = (path, value) => profile.set(path, value === undefined ? undefined : value);
  put('phone', legacy.phone);
  put('address', legacy.address);
  put('housingType', legacy.housingType);
  put('familyHouseStatus', legacy.familyHouseStatus);
  for (const [k, v] of Object.entries(legacy.parentInfo)) {
    if (/Employment$/.test(k)) {
      if (v) put(`parentInfo.${k}`, v);
      else if (profile.get(`parentInfo.${k}`) === 'deceased') put(`parentInfo.${k}`, undefined);
    } else put(`parentInfo.${k}`, v);
  }
  // Yeni formda dilim seçildiyse eski sayısal gelir artık güncel değildir
  if (form.financial?.incomeBand) put('parentInfo.familyIncome', undefined);
  put('family.size', legacy.family.size);
  put('family.siblings', legacy.family.siblings);
  if (legacy.workingStatus !== undefined) put('workingStatus', legacy.workingStatus);
  put('economic.monthlyExpenses', legacy.economic.monthlyExpenses);
  if (legacy.economic.otherSupport) put('economic.otherSupport.has', legacy.economic.otherSupport.has);
  put('scholarship', JSON.parse(JSON.stringify(legacy.scholarship)));
}

const SECTION_LABEL = { personal: 'öğrenci bilgisi', family: 'aile bilgisi', housing: 'barınma bilgisi', financial: 'maddi durum', social: 'sosyal durum', special: 'özel durumlar' };
// Karşılaştırmada tarih yalnızca gün olarak alınır (kayıtta Date, istekte metin gelir)
const comparable = (form, k) => {
  const out = F.clean({ [k]: form[k] });
  if (out.personal?.birthDate) out.personal.birthDate = new Date(out.personal.birthDate).toISOString().slice(0, 10);
  return JSON.stringify(out);
};
const changedSections = (before = {}, after = {}) => SECTIONS.filter((k) => comparable(before, k) !== comparable(after, k));

// Gönderilmiş formda değişiklik danışmana bildirilir ve geçmişe yazılır (değerler değil, bölüm adları)
async function report(user, sections, text) {
  if (!sections.length && !text) return false;
  const fields = sections.map((k) => `bilgi formu: ${SECTION_LABEL[k]}`).slice(0, 6);
  try {
    if (fields.length) await ProfileChange.create({ student: user._id, fields, changes: [] });
    if (!user.danisman) return false;
    const prefix = `${user.name} bilgi formunu güncelledi: `;
    const names = sections.map((k) => SECTION_LABEL[k]);
    // Okunmamış son güncelleme bildirimi varsa yenisi eklenmez, bölümler onun içine yazılır
    if (!text) {
      const since = mongoose.trusted({ $gte: new Date(Date.now() - 86400000) });
      const open = await Notification.findOne({ recipient: user.danisman, sender: user._id, type: 'profile_updated', read: false, createdAt: since }).sort('-createdAt');
      if (open?.message.startsWith(prefix)) {
        const before = open.message.slice(prefix.length).replace(/\.$/, '').split(', ');
        open.message = `${prefix}${[...new Set([...before, ...names])].join(', ')}.`;
        await open.save();
        return true;
      }
    }
    await Notification.create({
      recipient: user.danisman, sender: user._id, type: 'profile_updated',
      message: text || `${prefix}${names.join(', ')}.`,
    });
    return true;
  } catch (e) {
    console.error('Bilgi formu bildirimi yazılamadı:', e.message);
    return false;
  }
}

// Üniversiteden gelen alanlar için güncel hesap bilgisi
const accountOf = (user) => require('../models/User').findById(user._id).select('gender educationType email photo consents').lean();
// Özel nitelikli rıza yoksa o cevaplar istekten de atılır (kaydedilmez)
const allowed = (form, account) => (consent.special(account) ? form : consent.stripSensitive(form));

async function load(user) {
  return (await StudentProfile.findOne({ student: user._id })) || new StudentProfile({ student: user._id });
}

async function store(profile, form, meta) {
  profile.form = { ...form, ...meta, savedAt: new Date() };
  applyLegacy(profile, form);
  profile.completion = completion(profile.toObject());
  try {
    await profile.save();
  } catch (e) {
    if (e.name === 'ValidationError') throw new AppError(Object.values(e.errors)[0].message, 400);
    throw e;
  }
}

async function save(user, body, ctx) {
  const account = await accountOf(user);
  const special = consent.special(account);
  const form = allowed(F.withAccount(F.clean(body?.form), account), account);
  const issues = F.problems(form);
  if (issues.length) throw new AppError(issues[0], 400);
  const profile = await load(user);
  const before = plain(profile.form) || {};
  if (before.submittedAt) {
    const already = new Set(F.missing(F.withAccount(F.clean(before), account), { special }).map((g) => g.label));
    const gaps = F.missing(form, { special }).filter((g) => !already.has(g.label));
    if (gaps.length) throw new AppError(`Gönderilmiş formda zorunlu alanlar boş bırakılamaz: ${gaps.slice(0, 3).map((g) => g.label).join(', ')}`, 400);
  }
  await store(profile, form, { declaredAt: before.declaredAt, submittedAt: before.submittedAt });
  // Üniversiteden gelen alanlardaki fark öğrencinin değişikliği sayılmaz
  const sections = before.submittedAt ? changedSections(F.withAccount(before, account), form) : [];
  const notified = await report(user, sections);
  return { ...(await view(user, ctx)), notified, changedSections: sections };
}

async function submit(user, body, ctx) {
  const fresh = await accountOf(user);
  const form = allowed(F.withAccount(F.clean(body?.form), fresh), fresh);
  const issues = F.problems(form);
  if (issues.length) throw new AppError(issues[0], 400);
  const gaps = F.missing(form, { hasPhoto: Boolean(fresh?.photo?.version), privacy: ctx.privacy, declared: body?.declaration === true, special: consent.special(fresh) });
  if (gaps.length) {
    const err = new AppError(`Formu tamamlamak için eksik bilgiler var: ${gaps.slice(0, 3).map((g) => g.label).join(', ')}${gaps.length > 3 ? ` ve ${gaps.length - 3} alan daha` : ''}`, 400);
    err.missing = gaps;
    throw err;
  }
  const profile = await load(user);
  const before = plain(profile.form) || {};
  const now = new Date();
  await store(profile, form, { declaredAt: now, submittedAt: before.submittedAt || now });
  const notified = before.submittedAt
    ? await report(user, changedSections(F.withAccount(before, fresh), form))
    : await report(user, [], `${user.name} öğrenci bilgi formunu tamamladı.`);
  return { ...(await view(user, ctx)), notified };
}

/* ───────── Belgeler ───────── */
const MIME = [['application/pdf', [0x25, 0x50, 0x44, 0x46]], ['image/png', [0x89, 0x50, 0x4e, 0x47]], ['image/jpeg', [0xff, 0xd8, 0xff]]];
const sniff = (buf) => MIME.find(([, sig]) => sig.every((b, i) => buf[i] === b))?.[0];

async function addDocument(user, { kind, filename, data } = {}) {
  if (!F.OPTIONS.documentKind[kind]) throw new AppError('Belge türünü seçin', 400);
  if (typeof data !== 'string' || !data) throw new AppError('Dosya seçin', 400);
  const buf = Buffer.from(data, 'base64');
  if (!buf.length) throw new AppError('Dosya okunamadı', 400);
  if (buf.length > MAX_DOCUMENT) throw new AppError('Dosya en fazla 2 MB olabilir', 413);
  const mime = sniff(buf);
  if (!mime) throw new AppError('Yalnızca PDF, JPG veya PNG dosyası yüklenebilir', 400);
  if ((await FormDocument.countDocuments({ student: user._id, removedAt: null })) >= MAX_DOCUMENTS) throw new AppError(`En fazla ${MAX_DOCUMENTS} belge yüklenebilir`, 409);
  const name = String(filename || 'belge').replace(/[\\/:*?"<>|\u0000-\u001f]/g, '').trim().slice(0, 120) || 'belge';
  const doc = await FormDocument.create({ student: user._id, kind, filename: name, mime, size: buf.length, data: buf });
  return documentRow(doc);
}

async function removeDocument(user, id) {
  // Kayıt silinmez (kim, ne zaman, hangi tür); dosyanın kendisi KVKK veri azaltma gereği saklanmaz
  const doc = await FormDocument.findOneAndUpdate({ _id: id, student: user._id, removedAt: null }, { $set: { removedAt: new Date() }, $unset: { data: 1 } });
  if (!doc) throw new AppError('Belge bulunamadı', 404);
}

async function documentFile(studentId, id) {
  const doc = await FormDocument.findOne({ _id: id, student: studentId, removedAt: null }).select('+data').lean();
  if (!doc) throw new AppError('Belge bulunamadı', 404);
  return doc;
}

module.exports = { view, save, submit, addDocument, removeDocument, documentFile, listDocuments, MAX_DOCUMENT };
