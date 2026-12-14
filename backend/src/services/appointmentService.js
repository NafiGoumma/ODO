// Öğrencinin "Randevularım" sayfası: onaylanan randevular (görüşme kayıtları) ile sonuçlanmamış ya da
// sonuçsuz kalan talepler tek listede. Onaylanan talep kendi görüşme kaydıyla gösterilir, iki kez yazılmaz.
const mongoose = require('mongoose');
const AdvisingMeeting = require('../models/AdvisingMeeting');
const MeetingRequest = require('../models/MeetingRequest');
const User = require('../models/User');
const { subjectOf } = require('./meetingRecords');
const D = require('../dictionary/advising');
const OH = require('../config/officeHours');
const officeHours = require('./officeHoursService');
const { campusDayStart } = require('../config/campusTime');

const T = mongoose.trusted;
const MINUTE = 60000;
const LIMIT = 300;
const ymdOf = (date) => new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Istanbul' }).format(date);
const minutes = (hhmm) => Number(hhmm.slice(0, 2)) * 60 + Number(hhmm.slice(3));
const hhmm = (total) => `${String(Math.floor(total / 60)).padStart(2, '0')}:${String(total % 60).padStart(2, '0')}`;
const requestSubject = (r) => r.subject || D.meetingTopic[r.topic] || '';

const bookingWindow = (now = new Date()) => ({ from: ymdOf(now), to: ymdOf(campusDayStart(now, OH.HORIZON_DAYS)) });

// Danışmanın o gün boş olan saatleri. Planlanmış bir görüşmeyle çakışan ve geçmiş saatler listede yer almaz.
async function slots(advisorId, date, now = new Date()) {
  const window = bookingWindow(now);
  if (date < window.from || date > window.to) return { date, slots: [], message: 'Bu tarih için randevu alınamaz' };
  const weekday = new Date(`${date}T12:00:00Z`).getUTCDay();
  if (weekday === 0 || weekday === 6) return { date, slots: [], message: 'Hafta sonu randevu alınamaz' };
  // Faz 6: danışmanın o günün dönemindeki görüşme saatleri (tanımlamamışsa genel saatler)
  const hours = await officeHours.windowsFor(advisorId, date);
  if (!hours.length) return { date, slots: [], hours, message: 'Danışmanın bu gün görüşme saati yok' };
  const day = new Date(`${date}T00:00:00+03:00`).getTime();
  const busy = await AdvisingMeeting.find({
    advisorId, status: 'scheduled', scheduledAt: T({ $gt: new Date(day - 480 * MINUTE), $lt: new Date(day + 1440 * MINUTE) }),
  }).select('scheduledAt durationMin').lean();
  const free = [];
  for (const w of hours) {
    for (let m = minutes(w.from); m + OH.STEP_MIN <= minutes(w.to); m += OH.STEP_MIN) {
      const start = day + m * MINUTE;
      const end = start + OH.STEP_MIN * MINUTE;
      const taken = busy.some((x) => x.scheduledAt.getTime() < end && x.scheduledAt.getTime() + x.durationMin * MINUTE > start);
      if (start > now.getTime() && !taken) free.push(hhmm(m));
    }
  }
  return { date, slots: free, hours, ...(free.length ? {} : { message: 'Bu gün için uygun saat kalmadı' }) };
}

// Verilen an, danışmanın boş randevu saatlerinden biri mi?
async function isFree(advisorId, at) {
  const date = ymdOf(at);
  const free = (await slots(advisorId, date)).slots;
  return free.some((time) => new Date(`${date}T${time}:00+03:00`).getTime() === at.getTime());
}

async function list(student, now = new Date()) {
  const advisorId = student.danisman?._id || student.danisman;
  const [meetings, requests, advisor] = await Promise.all([
    // Danışmanın özel notu ve grup görüşmesindeki diğer öğrenciler hiç okunmaz
    AdvisingMeeting.find({ studentIds: student._id }).sort('-scheduledAt').limit(LIMIT)
      .select('scheduledAt durationMin channel platform meetingUrl status topic title description advisorId').populate('advisorId', 'name').lean(),
    MeetingRequest.find({ studentId: student._id }).sort('-createdAt').limit(LIMIT).populate('advisorId', 'name').lean(),
    advisorId ? User.findOne({ _id: advisorId, role: 'danisman', isActive: T({ $ne: false }) }).select('name').lean() : null,
  ]);
  const noteOf = new Map(requests.filter((r) => r.meetingId && r.decisionNote).map((r) => [String(r.meetingId), r.decisionNote]));
  const person = (u) => (u ? { _id: u._id, name: u.name } : null);

  const fromMeetings = meetings.map((m) => {
    let status = 'past';
    if (m.status === 'cancelled') status = 'cancelled';
    else if (m.status === 'scheduled' && m.scheduledAt >= now) status = 'approved';
    return {
      _id: m._id, kind: 'meeting', status, subject: subjectOf(m), at: m.scheduledAt, advisor: person(m.advisorId),
      description: m.description || '', note: noteOf.get(String(m._id)) || '', durationMin: m.durationMin, channel: m.channel,
      // Çevrim içi görüşmenin platformu ve bağlantısı yalnızca yaklaşan (onaylı) randevuda gösterilir (Faz 7)
      ...(m.channel === 'online' && status === 'approved' ? { platform: m.platform || null, meetingUrl: m.meetingUrl || null } : {}),
      // Süresi geçmiş randevu kendiliğinden "gerçekleşti" sayılmaz; sonucu danışmanın kaydı belirler
      ...(status === 'past' ? { outcome: m.status === 'scheduled' ? 'pending' : m.status } : {}),
    };
  });
  const fromRequests = requests.filter((r) => r.status !== 'approved').map((r) => ({
    _id: r._id, kind: 'request', status: r.status, subject: requestSubject(r), at: r.proposedAt || null, createdAt: r.createdAt,
    advisor: person(r.advisorId), description: r.reason || '', note: r.decisionNote || '', channel: r.channel || 'in_person', cancelReason: r.cancelReason || undefined,
  }));

  // Önce bekleyen ve yaklaşanlar (en yakın başta), sonra diğerleri (en yeni başta)
  const open = (x) => x.status === 'approved' || x.status === 'pending';
  const time = (x) => new Date(x.at || x.createdAt).getTime();
  const items = [...fromMeetings, ...fromRequests].sort((a, b) => (open(b) - open(a)) || (open(a) ? time(a) - time(b) : time(b) - time(a)));
  return {
    counts: { total: items.length, upcoming: items.filter((x) => x.status === 'approved').length, pending: items.filter((x) => x.status === 'pending').length },
    items,
    booking: { advisor: person(advisor), hasPending: Boolean(advisor) && requests.some((r) => r.status === 'pending' && String(r.advisorId?._id) === String(advisor._id)), ...bookingWindow(now) },
  };
}

// "Görüşmelerim": yalnızca danışmanın "yapıldı" olarak kaydettiği görüşmeler. Tarihler kampüs gününe göredir.
// Özet, danışman paylaşımı kapatmadıysa gönderilir; özel not ve diğer katılımcılar hiç okunmaz.
async function history(studentId, { from, to } = {}) {
  const all = { studentIds: studentId, status: 'done' };
  const range = {
    ...(from ? { $gte: new Date(`${from}T00:00:00+03:00`) } : {}),
    ...(to ? { $lt: new Date(new Date(`${to}T00:00:00+03:00`).getTime() + 1440 * MINUTE) } : {}),
  };
  const filter = from || to ? { ...all, scheduledAt: T(range) } : all;
  const [total, latest, meetings] = await Promise.all([
    AdvisingMeeting.countDocuments(all),
    AdvisingMeeting.findOne(all).sort('-scheduledAt').select('scheduledAt').lean(),
    AdvisingMeeting.find(filter).sort({ scheduledAt: -1, _id: 1 }).limit(LIMIT)
      .select('scheduledAt channel topic title summary decisions actions nextMeetingAt shared advisorId').populate('advisorId', 'name').lean(),
  ]);
  return {
    total,
    last: latest?.scheduledAt || null,
    meetings: meetings.map((m) => ({
      _id: m._id, at: m.scheduledAt, subject: subjectOf(m), advisor: m.advisorId ? { _id: m.advisorId._id, name: m.advisorId.name } : null,
      summary: m.shared === false ? '' : m.summary || '',
      // Görüşme Formu (Faz 7): kararlar, yapılacaklar ve sonraki görüşme de paylaşım ayarına uyar
      ...(m.shared === false ? {} : { decisions: m.decisions || '', actions: m.actions || [], nextMeetingAt: m.nextMeetingAt || null }),
      channel: m.channel || 'in_person',
    })),
  };
}

module.exports = { list, history, slots, isFree, requestSubject, bookingWindow };
