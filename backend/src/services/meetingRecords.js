// Danışmanın "Görüşmelerim" sayfası: görüşme kayıtlarında arama, süzme, sayfalama ve Excel aktarımı.
// Süzme veritabanında yapılır; danışman yalnızca kendi görüşme kayıtlarını görür.
const mongoose = require('mongoose');
const User = require('../models/User');
const AdvisingMeeting = require('../models/AdvisingMeeting');
const MeetingRequest = require('../models/MeetingRequest');
const D = require('../dictionary/advising');
const { campusDayStart } = require('../config/campusTime');
const { tokens } = require('../utils/fold');
const { xlsx } = require('../utils/xlsx');

const T = mongoose.trusted;
const EXPORT_LIMIT = 5000;
const dayOf = (ymd, offset = 0) => campusDayStart(new Date(`${ymd}T12:00:00+03:00`), offset);

// Görüşmenin konusu: serbest metin; boşsa hazır konu adı
const subjectOf = (m) => m.title || D.meetingTopic[m.topic] || '';
const topicFor = (subject = '') => {
  const wanted = subject.trim().toLocaleLowerCase('tr-TR');
  return Object.keys(D.meetingTopic).find((k) => D.meetingTopic[k].toLocaleLowerCase('tr-TR') === wanted) || 'other';
};

// Kaydın sayfadaki durumu. Zamanı geçtiği hâlde sonuçlandırılmamış görüşme "Yaklaşan" sayılmaz.
function stateOf(m, now = new Date()) {
  if (m.status === 'scheduled') return m.scheduledAt >= now ? 'upcoming' : 'pending';
  return m.status; // done, cancelled, no_show
}
// Özet öğrenciyle paylaşılır; yalnızca yapılmış ve özeti olan görüşmede paylaşım durumu vardır
const shareOf = (m) => (m.status === 'done' && m.summary ? (m.shared === false ? 'not_shared' : 'shared') : 'none');

const when = (d) => d.toLocaleString('tr-TR', { timeZone: 'Europe/Istanbul', day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' });

// Alanı olmayan eski kayıtlarda talep eden, bağlı görüşme talebinden anlaşılır
async function requesters(meetings) {
  const unknown = meetings.filter((m) => !m.requestedBy).map((m) => m._id);
  if (!unknown.length) return new Set();
  return new Set((await MeetingRequest.find({ meetingId: T({ $in: unknown }) }).distinct('meetingId')).map(String));
}

async function buildFilter(advisorId, { q, subject, state, from, to, term }) {
  const and = [{ advisorId }];
  // Dönem süzgeci (Faz 10)
  if (term) and.push({ term });
  const now = new Date();
  if (subject) {
    const code = Object.keys(D.meetingTopic).find((k) => D.meetingTopic[k] === subject);
    and.push(code ? { $or: [{ title: subject }, { title: T({ $in: [null, ''] }), topic: code }] } : { title: subject });
  }
  if (state === 'upcoming') and.push({ status: 'scheduled', scheduledAt: T({ $gte: now }) });
  else if (state === 'pending') and.push({ status: 'scheduled', scheduledAt: T({ $lt: now }) });
  else if (state) and.push({ status: state });
  if (from) and.push({ scheduledAt: T({ $gte: dayOf(from) }) });
  if (to) and.push({ scheduledAt: T({ $lt: dayOf(to, 1) }) });
  const words = tokens(q || '');
  if (words.length) {
    // Yalnızca bu danışmanın kayıtlarında geçen öğrenciler aranır
    const ids = await AdvisingMeeting.find({ advisorId }).distinct('studentIds');
    const students = await User.find({ _id: T({ $in: ids }) }).select('name studentNo').lean();
    const match = students.filter((s) => {
      const names = tokens(s.name);
      return words.every((w) => names.some((n) => n.startsWith(w)) || String(s.studentNo || '').includes(w));
    });
    and.push({ studentIds: T({ $in: match.map((s) => s._id) }) });
  }
  return and.length === 1 ? and[0] : { $and: and.map((c) => c) };
}

async function rows(filter, { sort = 'desc', skip = 0, limit }) {
  const meetings = await AdvisingMeeting.find(filter)
    .select('scheduledAt studentIds requestedBy topic title summary status shared')
    .sort({ scheduledAt: sort === 'asc' ? 1 : -1, _id: 1 }).skip(skip).limit(limit)
    .populate('studentIds', 'name studentNo').lean();
  const fromStudent = await requesters(meetings);
  const now = new Date();
  return meetings.map((m) => ({
    _id: m._id,
    scheduledAt: m.scheduledAt,
    students: m.studentIds,
    requestedBy: m.requestedBy || (fromStudent.has(String(m._id)) ? 'student' : 'advisor'),
    subject: subjectOf(m),
    summary: m.summary || '',
    state: stateOf(m, now),
    share: shareOf(m),
  }));
}

async function list(advisorId, { page = 1, limit = 10, sort, ...filters }) {
  const filter = await buildFilter(advisorId, filters);
  const [all, total, matched, unresolved, noShow] = await Promise.all([
    AdvisingMeeting.find({ advisorId }).select('title topic').lean(),
    AdvisingMeeting.countDocuments({ advisorId }),
    AdvisingMeeting.countDocuments(filter),
    AdvisingMeeting.exists({ advisorId, status: 'scheduled', scheduledAt: T({ $lt: new Date() }) }),
    AdvisingMeeting.exists({ advisorId, status: 'no_show' }),
  ]);
  const pages = Math.max(1, Math.ceil(matched / limit));
  const current = Math.min(page, pages);
  return {
    total, matched, page: current, pages, limit,
    terms: (await AdvisingMeeting.distinct('term', { advisorId })).filter(Boolean).sort().reverse(),
    records: await rows(filter, { sort, skip: (current - 1) * limit, limit }),
    // Konu süzgeci: danışmanın kayıtlarında geçen konular
    subjects: [...new Set(all.map(subjectOf))].sort((a, b) => a.localeCompare(b, 'tr')),
    // Üç temel durumun dışındakiler yalnızca böyle bir kayıt varsa süzgeçte yer alır
    extraStates: [unresolved && 'pending', noShow && 'no_show'].filter(Boolean),
  };
}

async function spreadsheet(advisorId, { sort, ...filters }) {
  const records = await rows(await buildFilter(advisorId, filters), { sort, limit: EXPORT_LIMIT });
  const table = [['Tarih', 'Öğrenci', 'Öğrenci No', 'Talep Eden', 'Konu', 'Özet', 'Durum', 'Paylaşım']];
  for (const r of records) {
    table.push([
      when(r.scheduledAt),
      r.students.map((s) => s.name).join(', '),
      r.students.map((s) => s.studentNo).join(', '),
      D.requestedBy[r.requestedBy], r.subject, r.summary, D.recordState[r.state], D.shareState[r.share],
    ]);
  }
  return { data: xlsx(table, { sheet: 'Görüşmelerim' }), count: records.length };
}

module.exports = { list, spreadsheet, buildFilter, rows, when, EXPORT_LIMIT, stateOf, shareOf, requesters, subjectOf, topicFor };
