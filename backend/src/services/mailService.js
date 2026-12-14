// E-posta (Faz 8, Adım 41): ayarlar, şablonlar, alıcı kitlesi, önizleme, gönderim ve gönderim geçmişi.
// Kurallar:
//   - Danışman yalnızca KENDİ öğrencilerine yazar (seçilen / hepsi / Bilgi Formu eksik olanlar); başka öğrenci → 403.
//   - Bölüm başkanı yalnızca KENDİ bölümünün öğrencilerine (hepsi / süzgeçle / seçilen) ya da danışmanlarına yazar.
//   - Alıcı adresi her zaman üniversite e-postasıdır (kullanıcı kaydındaki e-posta); kişisel adres kullanılmaz.
//   - Her alıcıya ayrı ileti; bir gönderimde en çok MAIL_MAX_RECIPIENTS (varsayılan 500) alıcı.
//   - SMTP parolası hiçbir cevapta yer almaz.
const mongoose = require('mongoose');
const AppError = require('../utils/AppError');
const { seal } = require('../utils/secretBox');
const User = require('../models/User');
const Department = require('../models/Department');
const MailSettings = require('../models/MailSettings');
const MailTemplate = require('../models/MailTemplate');
const MailJob = require('../models/MailJob');
const MailMessage = require('../models/MailMessage');
const Notification = require('../models/Notification');
const render = require('./mailRender');
const transport = require('./mailTransport');
const { currentTerm } = require('../config/terms');
const myStudents = require('./myStudentsService');
const adminStudents = require('./adminStudentsService');
const studentFilter = require('./studentFilter');
const { scopeFilter } = require('../policies/scope');

const T = mongoose.trusted;
const maxRecipients = () => Number(process.env.MAIL_MAX_RECIPIENTS) || 500;
const deptOf = (user) => user.department?._id || user.department;

/* ───────── Ayarlar ───────── */
const DEFAULT_ZIMBRA = () => (process.env.ZIMBRA_URL || 'https://eposta.selcuk.edu.tr').replace(/\/$/, '');
const publicSettings = (s) => ({
  zimbraUrl: s?.zimbraUrl || DEFAULT_ZIMBRA(), zimbraDefault: DEFAULT_ZIMBRA(),
  host: s?.host || '', port: s?.port || 587, security: s?.security || 'starttls', user: s?.user || '',
  hasPassword: Boolean(s?.passwordSealed), fromName: s?.fromName || '', fromAddress: s?.fromAddress || '', replyTo: s?.replyTo || '',
  updatedAt: s?.updatedAt || null, transport: transport.mode(), ready: transport.ready(s),
});

async function getSettings(admin) {
  return publicSettings(await MailSettings.findOne({ department: deptOf(admin) }).lean());
}

// password: undefined → değişmez; '' → silinir; metin → şifrelenip saklanır
async function saveSettings(admin, body) {
  const { password, ...rest } = body;
  const set = { ...rest, updatedBy: admin._id };
  if (password !== undefined) set.passwordSealed = password ? seal(password) : '';
  const doc = await MailSettings.findOneAndUpdate({ department: deptOf(admin) }, { $set: set }, { upsert: true, new: true, runValidators: true, setDefaultsOnInsert: true }).lean();
  return publicSettings(doc);
}

// Deneme iletisi: yalnızca başkanın kendi adresine, kuyruğa girmeden hemen gönderilir
async function sendTest(admin) {
  const settings = await MailSettings.findOne({ department: deptOf(admin) }).lean();
  const { subject, text } = render.render({ subject: 'ÖDO deneme e-postası', body: 'Bu ileti, ÖDO e-posta ayarlarını denemek için gönderildi. İletiyi aldıysanız ayarlar çalışıyor.' }, {});
  try {
    await transport.send(settings, { to: admin.email, subject, text, html: render.toHtml(text) });
  } catch (e) {
    if (e instanceof AppError) throw e;
    throw new AppError(`Deneme e-postası gönderilemedi: ${String(e.message).slice(0, 200)}`, 502);
  }
  return { to: admin.email, transport: transport.mode() };
}

async function saveZimbra(admin, { zimbraUrl }) {
  const doc = await MailSettings.findOneAndUpdate({ department: deptOf(admin) }, { $set: { zimbraUrl, updatedBy: admin._id } }, { upsert: true, new: true, runValidators: true, setDefaultsOnInsert: true }).lean();
  return publicSettings(doc);
}

/* ───────── Şablonlar ───────── */
async function ensureDefaults(department) {
  for (const t of render.DEFAULTS) {
    await MailTemplate.updateOne({ department, key: t.key }, { $setOnInsert: { ...t, department, system: true, active: true } }, { upsert: true }).catch((e) => { if (e.code !== 11000) throw e; });
  }
}

async function templates(user, { all = false } = {}) {
  const department = deptOf(user);
  if (!department) return [];
  await ensureDefaults(department);
  const list = await MailTemplate.find({ department, ...(all ? {} : { active: true }) }).collation({ locale: 'tr' }).sort({ system: -1, name: 1 }).lean();
  return list.map(({ _id, key, name, subject, body, audience, system, active, updatedAt }) => ({ _id, key, name, subject, body, audience, system, active, updatedAt }));
}

function checkTemplate({ subject, body, audience }) {
  render.check(subject, audience, 'Konu');
  render.check(body, audience, 'Metin');
}

async function createTemplate(admin, body) {
  checkTemplate(body);
  return MailTemplate.create({ ...body, department: deptOf(admin), system: false, updatedBy: admin._id });
}

async function updateTemplate(admin, id, body) {
  const doc = await MailTemplate.findOne({ _id: id, department: deptOf(admin) });
  if (!doc) throw new AppError('Şablon bulunamadı', 404);
  checkTemplate({ subject: body.subject ?? doc.subject, body: body.body ?? doc.body, audience: body.audience ?? doc.audience });
  Object.assign(doc, body, { updatedBy: admin._id });
  return doc.save();
}

/* ───────── Alıcılar ───────── */
const formLink = () => `${(process.env.CLIENT_URL || 'http://localhost:5173').replace(/\/$/, '')}/ogrenci/bilgi-formu`;

// audience: { kind, ids?, filters? } → { kind, people: [{ _id, name, email, studentNo, advisorName }] }
async function recipients(user, audience) {
  const role = user.role;
  const { kind } = audience;
  let ids;
  let advisors = false;
  if (role === 'danisman') {
    if (kind === 'selected') {
      const mine = new Set((await myStudents.selection(user._id, {})).map((s) => String(s._id)));
      if (!audience.ids?.length) throw new AppError('Önce öğrenci seçin', 400);
      if (!audience.ids.every((id) => mine.has(String(id)))) throw new AppError('Seçilen öğrencilerden biri size atanmamış', 403);
      ids = [...new Set(audience.ids.map(String))];
    } else if (kind === 'all') ids = (await myStudents.selection(user._id, audience.filters?.classYear ? { classYear: audience.filters.classYear } : {})).map((s) => String(s._id));
    else if (kind === 'incomplete_form') ids = (await myStudents.selection(user._id, { form: 'incomplete' })).map((s) => String(s._id));
    else throw new AppError('Bu alıcı türü danışman için kullanılamaz', 403);
  } else if (role === 'admin') {
    if (kind === 'advisors' || kind === 'selected_advisors') {
      advisors = true;
      ids = (await User.find({ ...scopeFilter(user), role: 'danisman', isActive: T({ $ne: false }) }).select('_id').lean()).map((u) => String(u._id));
      if (kind === 'selected_advisors') {
        const mine = new Set(ids);
        if (!audience.ids?.length) throw new AppError('Önce danışman seçin', 400);
        if (!audience.ids.every((id) => mine.has(String(id)))) throw new AppError('Seçilen danışmanlardan biri bölümünüzde değil', 403);
        ids = [...new Set(audience.ids.map(String))];
      }
    } else if (kind === 'selected') {
      if (!audience.ids?.length) throw new AppError('Önce öğrenci seçin', 400);
      const unique = [...new Set(audience.ids.map(String))];
      const found = await User.countDocuments({ ...scopeFilter(user), role: 'ogrenci', _id: T({ $in: unique }) });
      if (found !== unique.length) throw new AppError('Seçilen öğrencilerden biri bölümünüzde değil', 403);
      ids = unique;
    } else if (kind === 'all' || kind === 'filter' || kind === 'incomplete_form') {
      const filters = kind === 'all' ? {} : kind === 'incomplete_form' ? { form: 'incomplete' } : { ...(audience.filters || {}) };
      if (filters.adv) filters.adv = studentFilter.parse(filters.adv, user, { advisors: await adminStudents.advisorOptions(user) });
      ids = (await adminStudents.selection(user, { status: 'active', ...filters })).map((s) => String(s._id));
    } else throw new AppError('Geçersiz alıcı türü', 400);
  } else throw new AppError('Bu işlem için yetkiniz yok', 403);

  if (ids.length > maxRecipients()) throw new AppError(`Bir gönderimde en çok ${maxRecipients()} alıcı olabilir (${ids.length} seçildi); filtreyi daraltın`, 409);
  const people = await User.find({ _id: T({ $in: ids }), isActive: T({ $ne: false }) })
    .select('name email studentNo danisman').populate('danisman', 'name').collation({ locale: 'tr' }).sort({ name: 1 }).lean();
  return {
    kind,
    advisors,
    people: people.filter((p) => p.email).map((p) => ({ _id: String(p._id), name: p.name, email: p.email, studentNo: p.studentNo || '', advisorName: advisors ? p.name : p.danisman?.name || '' })),
  };
}

async function valuesFor(user) {
  const dept = await Department.findById(deptOf(user)).select('name').lean();
  return { bolum: dept?.name || '', donem: currentTerm(), formBaglantisi: formLink() };
}
const personValues = (base, p, sender) => ({
  ...base, ogrenciAdi: p.name, ogrenciNo: p.studentNo, danismanAdi: sender.role === 'danisman' ? sender.name : p.advisorName || sender.name,
});

async function compose(user, { templateId, subject, body }) {
  let t = null;
  if (templateId) {
    t = await MailTemplate.findOne({ _id: templateId, department: deptOf(user), active: true }).lean();
    if (!t) throw new AppError('Şablon bulunamadı', 404);
  }
  const msg = { subject: subject ?? t?.subject, body: body ?? t?.body };
  if (!msg.subject?.trim() || !msg.body?.trim()) throw new AppError('Konu ve metin zorunludur', 400);
  return { template: t, ...msg };
}

// Önizleme: ilk alıcı için işlenmiş ileti ve alıcı sayısı (gönderim yapılmaz)
async function preview(user, input) {
  const { template, subject, body } = await compose(user, input);
  const list = await recipients(user, input.audience);
  const audience = list.advisors ? 'advisors' : 'students';
  render.check(subject, audience, 'Konu');
  render.check(body, audience, 'Metin');
  const base = await valuesFor(user);
  const first = list.people[0];
  const many = list.people.length > 1;
  const sample = first ? (many
    ? render.render({ subject: render.generic(subject, audience), body: render.generic(body, audience) }, { ...base, danismanAdi: user.name })
    : render.render({ subject, body }, personValues(base, first, user), input.notes?.[first._id])) : null;
  return {
    count: list.people.length,
    template: template ? { _id: template._id, name: template.name } : null,
    sample: sample && { to: many ? user.email : first.email, name: many ? '' : first.name, many, ...sample },
    recipients: list.people.map(({ _id, name, studentNo }) => ({ _id, name, studentNo })),
  };
}

/* ───────── Adım 59: Zimbra'da açma ─────────
   ÖDO e-posta göndermez. İleti danışmanın (ya da bölüm başkanının) Zimbra'sında "yeni ileti" olarak açılır: Kime
   alanında yalnızca seçilen alıcıların adresleri (Adım 61; alıcılar birbirini görür). Adres satırı uzunluğu sınırlı olduğundan
   alıcılar parçalara bölünür. Tek alıcıda kişiye özel değişkenler doldurulur; çok alıcıda {{ogrenciAdi}}, {{ogrenciNo}}
   kullanılamaz. Kayıt: "Zimbra'da açıldı" (gönderildiğini ÖDO bilemez). */
const MAX_URL = 7000;
const enc = encodeURIComponent;

// Adım 61: alıcılar Zimbra'nın "Kime" alanına (Zimbra adres satırındaki Gizli/BCC bilgisini almıyor; istek üzerine Kime)
function zimbraLinks(base, { to, subject, body }) {
  const list = to.join(',');
  const q = `to=${enc(list)}&subject=${enc(subject)}&body=${enc(body)}`;
  return { url: `${base}/?view=compose&${q}`, mailto: `mailto:${enc(list).replace(/%40/g, '@').replace(/%2C/g, ',')}?subject=${enc(subject)}&body=${enc(body)}` };
}

async function zimbra(user, input) {
  const { template, subject, body } = await compose(user, input);
  const list = await recipients(user, input.audience);
  if (!list.people.length) throw new AppError('Alıcı yok', 409);
  const audience = list.advisors ? 'advisors' : 'students';
  render.check(subject, audience, 'Konu');
  const used = render.check(body, audience, 'Metin');
  void used;
  const single = list.people.length === 1;
  const base = await valuesFor(user);
  // Adım 60: çok alıcıda kişiye özel değişkenler genel ifadeye çevrilir
  const values = single ? personValues(base, list.people[0], user) : { ...base, danismanAdi: user.name };
  const out = single ? render.render({ subject, body }, values) : render.render({ subject: render.generic(subject, audience), body: render.generic(body, audience) }, values);
  const settings = await MailSettings.findOne({ department: deptOf(user) }).select('zimbraUrl').lean();
  const zimbraUrl = settings?.zimbraUrl || DEFAULT_ZIMBRA();
  const emails = list.people.map((p) => p.email);
  const link = (to) => zimbraLinks(zimbraUrl, { to, subject: out.subject, body: out.text });
  if (link([emails[0]]).url.length > MAX_URL) throw new AppError('Metin Zimbra\'da açılamayacak kadar uzun; kısaltın.', 400);
  // Adres satırı sınırı: alıcılar parçalara bölünür
  const batches = [];
  let cur = [];
  const flush = () => { if (cur.length) batches.push({ count: cur.length, to: [...cur], ...link(cur) }); cur = []; };
  for (const e of emails) {
    if (cur.length && link([...cur, e]).url.length > MAX_URL) flush();
    cur.push(e);
  }
  flush();
  const job = await MailJob.create({
    department: deptOf(user), sender: user._id, senderRole: user.role, template: template?._id, audience: input.audience.kind,
    subject: out.subject || '(konu yok)', body, total: list.people.length, status: 'opened', channel: 'zimbra',
    recipients: list.people.map((p) => p._id), batches: batches.length, finishedAt: new Date(),
  });
  return { job: { _id: job._id, total: job.total }, single, zimbraUrl, batches, subject: out.subject, text: out.text };
}

// Alıcı kümesini çöz (seçim ekranı için: grup düğmeleri, süzgeç). E-posta adresi döndürmez.
async function resolve(user, audience) {
  const list = await recipients(user, audience);
  return { count: list.people.length, advisors: list.advisors, recipients: list.people.map(({ _id, name, studentNo }) => ({ _id, name, studentNo })) };
}

// Seçim listesi: danışmanın öğrencileri / bölümün öğrencileri ve (başkan için) danışmanları
async function people(user) {
  const select = 'name studentNo classYear';
  if (user.role === 'danisman') {
    const ids = (await myStudents.selection(user._id, {})).map((x) => x._id);
    const inc = new Set((await myStudents.selection(user._id, { form: 'incomplete' })).map((x) => String(x._id)));
    const st = await User.find({ _id: T({ $in: ids }), isActive: T({ $ne: false }) }).select(select).collation({ locale: 'tr' }).sort({ name: 1 }).lean();
    return { students: st.map((x) => ({ _id: String(x._id), name: x.name, studentNo: x.studentNo || '', classYear: x.classYear || null, incomplete: inc.has(String(x._id)) })), advisors: [] };
  }
  const active = await adminStudents.selection(user, { status: 'active' });
  const inc = new Set((await adminStudents.selection(user, { status: 'active', form: 'incomplete' })).map((x) => String(x._id)));
  const st = await User.find({ _id: T({ $in: active.map((x) => x._id) }) }).select(select).collation({ locale: 'tr' }).sort({ name: 1 }).limit(5000).lean();
  const adv = await User.find({ ...scopeFilter(user), role: 'danisman', isActive: T({ $ne: false }) }).select('name title').collation({ locale: 'tr' }).sort({ name: 1 }).lean();
  return {
    students: st.map((x) => ({ _id: String(x._id), name: x.name, studentNo: x.studentNo || '', classYear: x.classYear || null, incomplete: inc.has(String(x._id)) })),
    advisors: adv.map((x) => ({ _id: String(x._id), name: x.name })),
  };
}

async function context(user) {
  const base = await valuesFor(user);
  return { values: { ...base, danismanAdi: user.name }, senderEmail: user.email };
}

async function send(user, input) {
  const { template, subject, body } = await compose(user, input);
  const list = await recipients(user, input.audience);
  if (!list.people.length) throw new AppError('Gönderilecek alıcı yok', 409);
  const audience = list.advisors ? 'advisors' : 'students';
  render.check(subject, audience, 'Konu');
  render.check(body, audience, 'Metin');
  const settings = await MailSettings.findOne({ department: deptOf(user) }).lean();
  if (!transport.ready(settings)) throw new AppError('Bölümün e-posta (SMTP) ayarları yapılmamış. Bölüm başkanı E-posta → Ayarlar bölümünden tamamlamalıdır.', 409);
  const base = await valuesFor(user);
  const job = await MailJob.create({
    department: deptOf(user), sender: user._id, senderRole: user.role, template: template?._id, audience: input.audience.kind,
    subject: render.oneLine(subject), body, total: list.people.length, status: 'sending',
  });
  await MailMessage.insertMany(list.people.map((p) => {
    const out = render.render({ subject, body }, personValues(base, p, user), input.notes?.[p._id]);
    return { job: job._id, recipient: p._id, to: p.email, subject: out.subject || '(konu yok)', text: out.text };
  }));
  // Uygulama içi bildirim: alıcıya e-postanın konusu (içerik değil)
  await Notification.insertMany(list.people.map((p) => ({
    recipient: p._id, sender: user._id, type: 'mail_sent',
    message: `${user.name} size e-posta gönderdi: ${render.oneLine(subject).slice(0, 150)}. Üniversite e-posta kutunuzu kontrol edin.`,
  })));
  return { job: { _id: job._id, total: job.total, status: job.status } };
}

/* ───────── Geçmiş ───────── */
// Danışman yalnızca kendi gönderimlerini, bölüm başkanı bölümünün bütün gönderimlerini görür
const jobScope = (user) => (user.role === 'admin' ? { department: deptOf(user) } : { sender: user._id });

async function jobs(user, { page = 1, limit = 20 } = {}) {
  const filter = jobScope(user);
  const [total, list] = await Promise.all([
    MailJob.countDocuments(filter),
    MailJob.find(filter).sort({ createdAt: -1 }).skip((page - 1) * limit).limit(limit).populate('sender', 'name').lean(),
  ]);
  return {
    total, page, pages: Math.max(1, Math.ceil(total / limit)),
    jobs: list.map((j) => ({ _id: j._id, subject: j.subject, audience: j.audience, total: j.total, sent: j.sent, failed: j.failed, status: j.status, channel: j.channel || 'smtp', batches: j.batches || 0, createdAt: j.createdAt, finishedAt: j.finishedAt, sender: j.sender ? { _id: j.sender._id, name: j.sender.name } : null })),
  };
}

async function job(user, id) {
  const j = await MailJob.findOne({ _id: id, ...jobScope(user) }).populate('sender', 'name').lean();
  if (!j) throw new AppError('Gönderim bulunamadı', 404);
  if (j.channel === 'zimbra') {
    const people = await User.find({ _id: T({ $in: j.recipients || [] }) }).select('name studentNo').collation({ locale: 'tr' }).sort({ name: 1 }).lean();
    return {
      job: { _id: j._id, subject: j.subject, body: j.body, audience: j.audience, total: j.total, sent: 0, failed: 0, status: j.status, channel: 'zimbra', createdAt: j.createdAt, sender: j.sender ? { _id: j.sender._id, name: j.sender.name } : null },
      messages: people.map((p) => ({ _id: p._id, name: p.name, studentNo: p.studentNo || '', status: 'opened', attempts: 0, error: '' })),
    };
  }
  const messages = await MailMessage.find({ job: j._id }).select('recipient to status attempts lastError sentAt').populate('recipient', 'name studentNo').lean();
  const statusOrder = { failed: 0, queued: 1, sending: 2, sent: 3 };
  messages.sort((a, b) => statusOrder[a.status] - statusOrder[b.status]);
  return {
    job: { _id: j._id, subject: j.subject, body: j.body, audience: j.audience, total: j.total, sent: j.sent, failed: j.failed, status: j.status, createdAt: j.createdAt, finishedAt: j.finishedAt, sender: j.sender ? { _id: j.sender._id, name: j.sender.name } : null },
    messages: messages.map((m) => ({ _id: m._id, name: m.recipient?.name || '', studentNo: m.recipient?.studentNo || '', to: m.to, status: m.status, attempts: m.attempts, error: m.lastError || '', sentAt: m.sentAt || null })),
  };
}

module.exports = { getSettings, saveSettings, saveZimbra, sendTest, templates, createTemplate, updateTemplate, preview, send, zimbra, resolve, people, context, jobs, job, recipients };
