// Danışmanlık: ana sayfa, görüşme kayıtları, görüşmeler ve görüşme talepleri.
// Danışman yalnızca kendi etkin öğrencileriyle çalışır; öğrenci yalnızca kendi görüşmelerini (özel not olmadan) görür;
// yöneticiler yalnızca kapsamlarındaki toplu sayıları görür.
const router = require('express').Router();
const mongoose = require('mongoose');
const { protect, authorize } = require('../middlewares/auth');
const { notifyLimiter, meetingLimiter } = require('../middlewares/security');
const { z, validate, objectId } = require('../validation');
const asyncHandler = require('../utils/asyncHandler');
const AppError = require('../utils/AppError');
const User = require('../models/User');
const StudentProfile = require('../models/StudentProfile');
const Notification = require('../models/Notification');
const AdvisingMeeting = require('../models/AdvisingMeeting');
const MeetingRequest = require('../models/MeetingRequest');
const D = require('../dictionary/advising');
const records = require('../services/meetingRecords');
const { audit } = require('../services/auditService');
const { scopeFilter } = require('../policies/scope');
const { campusDayStart } = require('../config/campusTime');
const appointments = require('../services/appointmentService');
const { withLock } = require('../utils/lock');
const { formComplete } = require('../dictionary/profile');
const { isSafeMeetingUrl } = require('../utils/safeUrl');
const { meetingFormPdf } = require('../services/meetingFormPdf');
const terms = require('../services/termService');

const T = mongoose.trusted;
const enumOf = (map) => z.enum(Object.keys(map));
const isoDate = z.coerce.date();

async function myStudentIds(advisorId) {
  return User.find({ role: 'ogrenci', danisman: advisorId, isActive: T({ $ne: false }) }).distinct('_id');
}

/* ───────── Şemalar ───────── */
const dayOnly = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'tarih YYYY-AA-GG biçiminde olmalı').refine((v) => !Number.isNaN(Date.parse(v)), 'geçersiz tarih')
  .transform((v) => new Date(`${v}T12:00:00+03:00`));
// Görüşme Formu → Yapılacaklar (Faz 7)
const actionItem = z.object({ task: z.string().trim().min(1, 'Yapılacak iş boş olamaz').max(300), owner: enumOf(D.actionOwner).optional(), due: dayOnly.optional() }).strict();
const meetingUrl = z.string().trim().max(500).refine((v) => !v || isSafeMeetingUrl(v), 'Görüşme bağlantısı https:// ile başlayan geçerli bir adres olmalı');
const meetingCreate = z
  .object({
    studentIds: z.array(objectId).min(1).max(200),
    scheduledAt: isoDate,
    durationMin: z.number().int().min(5).max(480).optional(),
    channel: enumOf(D.meetingChannel).optional(),
    topic: enumOf(D.meetingTopic).optional(),
    title: z.string().trim().max(120).optional(),
    description: z.string().trim().max(2000).optional(),
    summary: z.string().trim().max(2000).optional(),
    privateNote: z.string().trim().max(2000).optional(),
    nextMeetingAt: isoDate.nullable().optional(),
    shared: z.boolean().optional(),
    platform: enumOf(D.meetingPlatform).nullable().optional(),
    meetingUrl: meetingUrl.optional(),
    decisions: z.string().trim().max(2000).optional(),
    actions: z.array(actionItem).max(20, 'En çok 20 yapılacak iş eklenebilir').optional(),
  })
  .strict();

// Görüşme Formu kuralları (Faz 7): çevrim içi olmayan görüşmede platform ve bağlantı tutulmaz; çevrim içi görüşme
// "Yapıldı" olarak kaydedilmeden önce görüşülen konular yazılmalıdır.
function applyFormRules(m) {
  if (m.channel !== 'online') { m.platform = undefined; m.meetingUrl = undefined; }
  if (m.meetingUrl === '') m.meetingUrl = undefined;
  if (m.status === 'done' && m.channel === 'online' && !(m.summary || '').trim()) {
    throw new AppError('Çevrim içi görüşme "Yapıldı" olarak kaydedilmeden önce Görüşme Formu doldurulmalı: görüşülen konuları yazın', 400);
  }
}
const meetingUpdate = meetingCreate.omit({ studentIds: true }).partial().extend({ status: enumOf(D.meetingStatus).optional() }).strict();
// Yeni kayıt ya planlanır ya da yapılmış görüşme olarak yazılır
const meetingNew = meetingCreate.extend({ status: z.enum(['scheduled', 'done']).optional() }).strict();
const meetingQuery = z
  .object({ from: isoDate.optional(), to: isoDate.optional(), status: enumOf(D.meetingStatus).optional(), studentId: objectId.optional() })
  .strict();
const STUDENT_FIELDS = '-privateNote';

// Danışmanın aynı zaman aralığında planlanmış başka görüşmesi var mı? (yalnızca ileri tarihli planlar için)
// Geçmiş bir zamana görüşme PLANLANAMAZ; yapılmış görüşme "Yapıldı" olarak sonradan kaydedilebilir (30.11.2026 kararı)
function assertFuture(start) {
  if (start <= new Date()) throw new AppError('Görüşme zamanı ileri bir tarih ve saat olmalı', 400);
}
const sameMinute = (a, b) => Math.floor(a.getTime() / 60000) === Math.floor(b.getTime() / 60000);

async function assertFree(advisorId, start, durationMin = 30, exceptId) {
  if (start <= new Date()) return;
  const end = new Date(start.getTime() + durationMin * 60000);
  const near = await AdvisingMeeting.find({
    advisorId, status: 'scheduled', ...(exceptId ? { _id: T({ $ne: exceptId }) } : {}),
    scheduledAt: T({ $gt: new Date(start.getTime() - 480 * 60000), $lt: end }),
  }).select('scheduledAt durationMin').lean();
  const clash = near.find((m) => m.scheduledAt.getTime() + m.durationMin * 60000 > start.getTime());
  if (clash) throw new AppError(`Bu zamanda başka bir görüşmeniz var (${trWhen(clash.scheduledAt)}). Farklı bir saat seçin.`, 409);
}

const ymd = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'tarih YYYY-AA-GG biçiminde olmalı').refine((v) => !Number.isNaN(Date.parse(v)), 'geçersiz tarih');
const recordFilters = {
  q: z.string().trim().max(100).optional(),
  subject: z.string().trim().max(120).optional(),
  state: enumOf(D.recordState).optional(),
  from: ymd.optional(),
  to: ymd.optional(),
  sort: z.enum(['asc', 'desc']).optional(),
  term: z.string().trim().max(40).optional(),
};
const recordQuery = z.object({ ...recordFilters, page: z.coerce.number().int().min(1).max(100000).optional(), limit: z.coerce.number().int().min(1).max(50).optional() }).strict();
const recordExport = z.object(recordFilters).strict();
const historyQuery = z.object({ from: ymd.optional(), to: ymd.optional() }).strict();

/* ───────── Görüşme kayıtları (Görüşmelerim) ───────── */
router.get('/records', protect, authorize('danisman'), validate(recordQuery, 'query'), asyncHandler(async (req, res) => {
  res.json(await records.list(req.user._id, req.valid.query));
}));

router.get('/records/export.xlsx', protect, authorize('danisman'), validate(recordExport, 'query'), asyncHandler(async (req, res) => {
  const { data, count } = await records.spreadsheet(req.user._id, req.valid.query);
  if (!count) throw new AppError('Dışa aktarılacak görüşme kaydı yok', 400);
  await audit(req, 'export.meetings', 'User', req.user._id, { count, format: 'xlsx' });
  const day = new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Istanbul' }).format(new Date());
  res.set({ 'Content-Type': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', 'Content-Disposition': `attachment; filename="gorusmelerim-${day}.xlsx"`, 'Cache-Control': 'no-store' });
  res.end(data);
}));

// Konu serbest metindir (hazır konu kodu da kabul edilir); açıklama isteğe bağlıdır
const requestCreate = z
  .object({ subject: z.string().trim().min(3, 'Görüşme konusu en az 3 karakter olmalı').max(120).optional(), topic: enumOf(D.meetingTopic).optional(), reason: z.string().trim().max(1000).optional(), proposedAt: isoDate.optional(), channel: z.enum(['in_person', 'online']).optional() })
  .strict()
  .refine((v) => v.subject || v.topic, { message: 'Görüşme konusu zorunludur', path: ['subject'] });
const requestApprove = z
  .object({ scheduledAt: isoDate, durationMin: z.number().int().min(5).max(480).optional(), channel: enumOf(D.meetingChannel).optional(), platform: enumOf(D.meetingPlatform).optional(), meetingUrl: meetingUrl.optional(), note: z.string().trim().max(500).optional() })
  .strict();
const requestReject = z.object({ note: z.string().trim().max(500).optional() }).strict();
const requestQuery = z.object({ status: z.enum(['pending', 'approved', 'rejected', 'cancelled', 'all']).optional() }).strict();
const slotQuery = z.object({ date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'tarih YYYY-AA-GG biçiminde olmalı').refine((v) => !Number.isNaN(Date.parse(v)), 'geçersiz tarih') }).strict();

const trWhen = (d) => d.toLocaleString('tr-TR', { dateStyle: 'medium', timeStyle: 'short', timeZone: 'Europe/Istanbul' });

/* ───────── Anasayfa (danışman) ───────── */
// Sayılar ve listeler diğer sayfaların kullandığı kayıtlardan okunur; ana sayfaya ait ayrı veri yoktur.
// Bugün: kampüs gününde iptal edilmemiş görüşmeler. Yaklaşan: yarından başlayarak 5 gün, yalnızca planlananlar.
router.get(
  '/home',
  protect,
  authorize('danisman'),
  asyncHandler(async (req, res) => {
    const me = req.user._id;
    const ids = await myStudentIds(me);
    const now = new Date();
    const today = campusDayStart(now);
    const tomorrow = campusDayStart(now, 1);
    const end = campusDayStart(now, 6);
    const meetingsBetween = (from, to, status) =>
      AdvisingMeeting.find({ advisorId: me, status, scheduledAt: T({ $gte: from, $lt: to }) })
        .select('scheduledAt durationMin status topic title studentIds').sort('scheduledAt').populate('studentIds', 'name studentNo').lean();
    const [profiles, todays, upcoming, requests] = await Promise.all([
      StudentProfile.find({ student: T({ $in: ids }) }).lean(),
      meetingsBetween(today, tomorrow, T({ $ne: 'cancelled' })),
      meetingsBetween(tomorrow, end, 'scheduled'),
      MeetingRequest.find({ advisorId: me, studentId: T({ $in: ids }), status: 'pending' })
        .sort('createdAt').populate({ path: 'studentId', select: 'name studentNo department', populate: { path: 'department', select: 'name' } }).lean(),
    ]);
    // Profili olmayan öğrenci "eksik" sayılır; bir öğrenci iki sayıya birden giremez
    const complete = profiles.filter(formComplete).length;
    res.json({
      students: { total: ids.length, complete, incomplete: ids.length - complete },
      today: todays,
      upcoming,
      requests,
    });
  })
);

/* ───────── Görüşmelerim (öğrenci) ───────── */
router.get('/my-meetings', protect, authorize('ogrenci'), validate(historyQuery, 'query'), asyncHandler(async (req, res) => {
  const { from, to } = req.valid.query;
  if (from && to && from > to) throw new AppError('Başlangıç tarihi bitiş tarihinden sonra olamaz', 400);
  res.json(await appointments.history(req.user._id, req.valid.query));
}));

/* ───────── Randevularım (öğrenci) ───────── */
router.get('/appointments', protect, authorize('ogrenci'), asyncHandler(async (req, res) => {
  res.json(await appointments.list(req.user));
}));

// Danışmanın seçilen gündeki boş saatleri
router.get('/slots', protect, authorize('ogrenci'), validate(slotQuery, 'query'), asyncHandler(async (req, res) => {
  const advisorId = req.user.danisman?._id || req.user.danisman;
  if (!advisorId) throw new AppError('Size atanmış bir danışman yok', 400);
  res.json(await appointments.slots(advisorId, req.valid.query.date));
}));

// Öğrenci yalnızca kendi, henüz karara bağlanmamış talebini iptal eder. Kayıt silinmez.
router.post('/meeting-requests/:id/cancel', protect, authorize('ogrenci'), notifyLimiter, asyncHandler(async (req, res) => {
  if (!mongoose.isValidObjectId(req.params.id)) throw new AppError('Geçersiz kimlik (ID)', 400);
  const own = { _id: req.params.id, studentId: req.user._id };
  const request = await MeetingRequest.findOneAndUpdate({ ...own, status: 'pending' }, { $set: { status: 'cancelled', cancelledAt: new Date() } }, { returnDocument: 'after' });
  if (!request) {
    if (!(await MeetingRequest.exists(own))) throw new AppError('Görüşme talebi bulunamadı', 404);
    throw new AppError('Bu talep daha önce sonuçlandırılmış', 409);
  }
  await Notification.create({
    recipient: request.advisorId, sender: req.user._id, type: 'meeting_request', link: `/danisman/gorusme-talepleri/${request._id}`,
    message: `${req.user.name} görüşme talebini iptal etti (${appointments.requestSubject(request)}).`,
  });
  res.json({ request });
}));

/* ───────── Görüşme talepleri ───────── */
// Danışman yalnızca kendisine gönderilmiş ve hâlâ kendi etkin öğrencisi olan kişinin talebini görür
async function findRequest(advisorId, id) {
  if (!mongoose.isValidObjectId(id)) throw new AppError('Geçersiz kimlik (ID)', 400);
  const doc = await MeetingRequest.findOne({ _id: id, advisorId });
  if (!doc || !(await User.exists({ _id: doc.studentId, role: 'ogrenci', danisman: advisorId, isActive: T({ $ne: false }) }))) {
    throw new AppError('Görüşme talebi bulunamadı', 404);
  }
  return doc;
}

router.post(
  '/meeting-requests',
  protect,
  authorize('ogrenci'),
  notifyLimiter,
  validate(requestCreate),
  asyncHandler(async (req, res) => {
    const advisorId = req.user.danisman?._id || req.user.danisman;
    if (!advisorId) throw new AppError('Size atanmış bir danışman yok', 400);
    const body = req.valid.body;
    if (body.proposedAt && body.proposedAt <= new Date()) throw new AppError('Önerilen zaman ileri bir tarih olmalı', 400);
    if (body.proposedAt && !(await appointments.isFree(advisorId, body.proposedAt))) throw new AppError('Seçilen saat uygun değil. Listeden boş bir saat seçin.', 409);
    const waiting = () => new AppError('Bekleyen bir görüşme talebiniz zaten var', 409);
    if (await MeetingRequest.exists({ studentId: req.user._id, advisorId, status: 'pending' })) throw waiting();
    const topic = body.topic || records.topicFor(body.subject);
    const request = await MeetingRequest.create({ ...body, topic, studentId: req.user._id, advisorId }).catch((e) => {
      throw e.code === 11000 ? waiting() : e;
    });
    await Notification.create({
      recipient: advisorId, sender: req.user._id, type: 'meeting_request', link: `/danisman/gorusme-talepleri/${request._id}`,
      message: `${req.user.name} görüşme talep etti (${appointments.requestSubject(request)}).`,
    });
    res.status(201).json({ request });
  })
);

router.get(
  '/meeting-requests',
  protect,
  authorize('danisman', 'ogrenci'),
  validate(requestQuery, 'query'),
  asyncHandler(async (req, res) => {
    const status = req.valid.query.status || 'all';
    const filter = req.user.role === 'ogrenci'
      ? { studentId: req.user._id }
      : { advisorId: req.user._id, studentId: T({ $in: await myStudentIds(req.user._id) }) };
    if (status !== 'all') filter.status = status;
    const requests = await MeetingRequest.find(filter).sort('-createdAt').limit(200).populate('studentId', 'name studentNo').lean();
    res.json({ requests });
  })
);

router.get(
  '/meeting-requests/:id',
  protect,
  authorize('danisman'),
  asyncHandler(async (req, res) => {
    const doc = await findRequest(req.user._id, req.params.id);
    const student = await User.findById(doc.studentId).select('name studentNo email classYear department').populate('department', 'name').lean();
    res.json({ request: { ...doc.toObject(), studentId: student } });
  })
);

// Karar yalnızca bekleyen talep için ve bir kez verilir (eş zamanlı iki istekten biri reddedilir)
async function claimRequest(advisorId, id, status, note) {
  await findRequest(advisorId, id);
  const doc = await MeetingRequest.findOneAndUpdate(
    { _id: id, status: 'pending' },
    { $set: { status, decidedAt: new Date(), ...(note ? { decisionNote: note } : {}) } },
    { returnDocument: 'after' }
  );
  if (!doc) throw new AppError('Bu talep daha önce sonuçlandırılmış', 409);
  return doc;
}

router.post(
  '/meeting-requests/:id/approve',
  protect,
  authorize('danisman'),
  notifyLimiter,
  validate(requestApprove),
  asyncHandler(async (req, res) => {
    const { scheduledAt, durationMin, channel, platform, meetingUrl: url, note } = req.valid.body;
    if (scheduledAt <= new Date()) throw new AppError('Görüşme zamanı ileri bir tarih olmalı', 400);
    await findRequest(req.user._id, req.params.id);
    const { request, meeting } = await withLock(String(req.user._id), async () => {
      await assertFree(req.user._id, scheduledAt, durationMin);
      const claimed = await claimRequest(req.user._id, req.params.id, 'approved', note);
      try {
        // Görüşme şekli verilmediyse öğrencinin talebindeki şekil kullanılır (Faz 7)
        const form = { channel: channel || claimed.channel || 'in_person', platform, meetingUrl: url, status: 'scheduled' };
        applyFormRules(form);
        const created = await AdvisingMeeting.create({ advisorId: req.user._id, studentIds: [claimed.studentId], scheduledAt, durationMin, channel: form.channel, platform: form.platform, meetingUrl: form.meetingUrl, topic: claimed.topic, title: claimed.subject, description: claimed.reason, requestedBy: 'student' });
        return { request: claimed, meeting: created };
      } catch (e) {
        // Görüşme oluşturulamadıysa talep yeniden bekleyen duruma döner
        await MeetingRequest.updateOne({ _id: claimed._id }, { $set: { status: 'pending' }, $unset: { decidedAt: 1, decisionNote: 1 } });
        throw e;
      }
    });
    request.meetingId = meeting._id;
    await request.save();
    await Notification.create({
      recipient: request.studentId, sender: req.user._id, type: 'meeting_request_decided', link: '/ogrenci/randevularim',
      message: `Danışmanınız ${req.user.name} görüşme talebinizi onayladı: ${trWhen(meeting.scheduledAt)}.${note ? ` Not: ${note}` : ''}`.slice(0, 600),
    });
    res.json({ request, meeting });
  })
);

router.post(
  '/meeting-requests/:id/reject',
  protect,
  authorize('danisman'),
  notifyLimiter,
  validate(requestReject),
  asyncHandler(async (req, res) => {
    const request = await claimRequest(req.user._id, req.params.id, 'rejected', req.valid.body.note);
    await Notification.create({
      recipient: request.studentId, sender: req.user._id, type: 'meeting_request_decided', link: '/ogrenci/randevularim',
      message: `Danışmanınız ${req.user.name} görüşme talebinizi reddetti.${request.decisionNote ? ` Not: ${request.decisionNote}` : ''}`.slice(0, 600),
    });
    res.json({ request });
  })
);

/* ───────── Görüşmeler ───────── */
router.get(
  '/meetings',
  protect,
  authorize('danisman', 'ogrenci'),
  validate(meetingQuery, 'query'),
  asyncHandler(async (req, res) => {
    const q = req.valid.query;
    const filter = req.user.role === 'danisman' ? { advisorId: req.user._id } : { studentIds: req.user._id };
    if (q.status) filter.status = q.status;
    if (q.studentId) {
      if (req.user.role !== 'danisman') throw new AppError('Bu filtre rolünüz için kullanılamaz', 403);
      filter.studentIds = q.studentId;
    }
    if (q.from || q.to) filter.scheduledAt = T({ ...(q.from ? { $gte: q.from } : {}), ...(q.to ? { $lte: q.to } : {}) });
    let query = AdvisingMeeting.find(filter).sort('-scheduledAt').limit(200).populate('advisorId', 'name');
    query = req.user.role === 'danisman' ? query.populate('studentIds', 'name studentNo') : query.select(STUDENT_FIELDS);
    const meetings = await query.lean();
    // Öğrenci grup görüşmelerinde diğer öğrencilerin kimliğini görmez
    if (req.user.role === 'ogrenci') meetings.forEach((m) => { m.studentIds = [req.user._id]; m.groupSize = undefined; if (m.shared === false) { delete m.summary; delete m.decisions; delete m.actions; } });
    res.json({ meetings });
  })
);

// Tek görüşme: yalnızca görüşmenin danışmanı
router.get(
  '/meetings/:id',
  protect,
  authorize('danisman'),
  asyncHandler(async (req, res) => {
    if (!mongoose.isValidObjectId(req.params.id)) throw new AppError('Geçersiz kimlik (ID)', 400);
    const meeting = await AdvisingMeeting.findOne({ _id: req.params.id, advisorId: req.user._id })
      .populate('studentIds', 'name studentNo email classYear').lean();
    if (!meeting) throw new AppError('Görüşme bulunamadı', 404);
    const requestedBy = meeting.requestedBy || ((await records.requesters([meeting])).size ? 'student' : 'advisor');
    res.json({ meeting: { ...meeting, requestedBy, share: records.shareOf(meeting) } });
  })
);

router.post(
  '/meetings',
  protect,
  authorize('danisman'),
  meetingLimiter,
  validate(meetingNew),
  asyncHandler(async (req, res) => {
    const body = req.valid.body;
    const mine = new Set((await myStudentIds(req.user._id)).map(String));
    const unique = [...new Set(body.studentIds)];
    if (!unique.every((id) => mine.has(id))) throw new AppError('Öğrenci bulunamadı veya size atanmamış', 404);
    if (!body.topic && !body.title) throw new AppError('Görüşme konusu zorunludur', 400);
    const topic = body.topic || records.topicFor(body.title);
    if (body.status !== 'done') assertFuture(body.scheduledAt);
    else if (body.scheduledAt > new Date()) throw new AppError('İleri tarihli görüşme "Yapıldı" olarak kaydedilemez', 400);
    const doc = { ...body, channel: body.channel || 'in_person', status: body.status || 'scheduled' };
    applyFormRules(doc);
    await terms.assertOpen(body.scheduledAt);
    const meeting = await withLock(String(req.user._id), async () => {
      await assertFree(req.user._id, body.scheduledAt, body.durationMin);
      return AdvisingMeeting.create({ ...doc, topic, studentIds: unique, advisorId: req.user._id, requestedBy: 'advisor' });
    });
    if (meeting.status === 'scheduled' && meeting.scheduledAt > new Date()) {
      const when = meeting.scheduledAt.toLocaleString('tr-TR', { dateStyle: 'medium', timeStyle: 'short', timeZone: 'Europe/Istanbul' });
      await Notification.insertMany(
        unique.map((sid) => ({ recipient: sid, sender: req.user._id, type: 'meeting_scheduled', message: `Danışmanınız ${req.user.name}, ${when} için görüşme planladı (${records.subjectOf(meeting)}).` }))
      );
    }
    res.status(201).json({ meeting });
  })
);

router.patch(
  '/meetings/:id',
  protect,
  authorize('danisman'),
  validate(meetingUpdate),
  asyncHandler(async (req, res) => {
    if (!mongoose.isValidObjectId(req.params.id)) throw new AppError('Geçersiz kimlik (ID)', 400);
    const changes = { ...req.valid.body };
    const meeting = await withLock(String(req.user._id), async () => {
      const found = await AdvisingMeeting.findOne({ _id: req.params.id, advisorId: req.user._id });
      if (!found) throw new AppError('Görüşme bulunamadı', 404);
      // Kapanmış döneme ait görüşme değiştirilemez; başka bir kapanmış döneme de taşınamaz (Faz 10)
      await terms.assertOpen(found.scheduledAt);
      if (changes.scheduledAt) await terms.assertOpen(changes.scheduledAt);
      // Düzenleme formu dakika hassasiyetindedir: aynı dakika "değişmedi" sayılır ve kayıtlı zaman korunur
      if (changes.scheduledAt && sameMinute(changes.scheduledAt, found.scheduledAt)) delete changes.scheduledAt;
      if (changes.scheduledAt && (changes.status || found.status) === 'scheduled') assertFuture(changes.scheduledAt);
      const at = changes.scheduledAt || found.scheduledAt;
      const duration = changes.durationMin || found.durationMin;
      // Yeniden planlanan, süresi uzayan ya da iptalden geri alınan görüşme başka bir planla çakışamaz
      const needsSlot = (changes.status || found.status) === 'scheduled'
        && (found.status !== 'scheduled' || at.getTime() !== found.scheduledAt.getTime() || duration > found.durationMin);
      if (needsSlot) await assertFree(req.user._id, at, duration, found._id);
      Object.assign(found, changes);
      if (changes.title !== undefined && !changes.topic && changes.title) found.topic = records.topicFor(changes.title);
      applyFormRules(found);
      return found.save();
    });
    res.json({ meeting });
  })
);

// Görüşme Formu çıktısı (Faz 7): yalnızca görüşmenin danışmanı. Özel not ve görüşme bağlantısı çıktıya yazılmaz.
router.get(
  '/meetings/:id/form.pdf',
  protect,
  authorize('danisman'),
  asyncHandler(async (req, res) => {
    if (!mongoose.isValidObjectId(req.params.id)) throw new AppError('Geçersiz kimlik (ID)', 400);
    const meeting = await AdvisingMeeting.findOne({ _id: req.params.id, advisorId: req.user._id }).populate('studentIds', 'name studentNo').lean();
    if (!meeting) throw new AppError('Görüşme bulunamadı', 404);
    const data = meetingFormPdf(meeting, { subject: records.subjectOf(meeting), advisor: req.user.name, students: meeting.studentIds });
    await audit(req, 'meeting.form_print', 'AdvisingMeeting', meeting._id);
    const day = new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Istanbul' }).format(meeting.scheduledAt);
    res.set({ 'Content-Type': 'application/pdf', 'Content-Disposition': `inline; filename="gorusme-formu-${day}.pdf"`, 'Content-Length': data.length, 'Cache-Control': 'no-store' });
    res.end(data);
  })
);

// Yöneticiler: kapsamdaki görüşmelerin yalnızca toplu sayıları (içerik yok)
router.get(
  '/stats',
  protect,
  authorize('admin'),
  asyncHandler(async (req, res) => {
    const scope = scopeFilter(req.user);
    const advisorIds = await User.find({ role: 'danisman', ...scope }).distinct('_id');
    const meetings = await AdvisingMeeting.aggregate([{ $match: { advisorId: { $in: advisorIds } } }, { $group: { _id: '$status', n: { $sum: 1 } } }]);
    const obj = (rows) => Object.fromEntries(rows.map((r) => [r._id, r.n]));
    res.json({ meetings: obj(meetings) });
  })
);

module.exports = router;
