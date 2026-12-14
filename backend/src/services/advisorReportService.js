// Danışmanın "Raporlarım" sayfası: dönem danışmanlık raporu (PDF) ve görüşme listesi (Excel).
// Rapora ait ayrı veri tutulmaz; sayılar Öğrencilerim, Görüşmelerim ve görüşme taleplerinin kayıtlarından hesaplanır.
// Tarih aralığı kampüs saatine göredir ve bitiş günü dâhildir. Öğrenci sayıları raporun alındığı andaki durumdur.
const mongoose = require('mongoose');
const AppError = require('../utils/AppError');
const AdvisingMeeting = require('../models/AdvisingMeeting');
const MeetingRequest = require('../models/MeetingRequest');
const myStudents = require('./myStudentsService');
const records = require('./meetingRecords');
const D = require('../dictionary/advising');
const { reportPeriods } = require('../config/terms');
const { campusDayStart } = require('../config/campusTime');
const { PdfDocument, A4 } = require('../utils/pdf');
const { xlsx } = require('../utils/xlsx');

const T = mongoose.trusted;
const dayOf = (ymd, offset = 0) => campusDayStart(new Date(`${ymd}T12:00:00+03:00`), offset);
const trDate = (ymd) => ymd.split('-').reverse().join('.');

// Aralık verilmezse içinde bulunulan dönem
function resolveRange({ from, to } = {}) {
  const periods = reportPeriods();
  const range = { from: from || periods.current.from, to: to || periods.current.to };
  if (range.from > range.to) throw new AppError('Başlangıç tarihi bitiş tarihinden sonra olamaz', 400);
  return { range, periods };
}

const tally = (keys, values) => values.reduce((out, v) => ({ ...out, [v]: out[v] + 1 }), Object.fromEntries(keys.map((k) => [k, 0])));

async function summary(advisorId, query) {
  const { range, periods } = resolveRange(query);
  const within = T({ $gte: dayOf(range.from), $lt: dayOf(range.to, 1) });
  const [students, meetings, requests] = await Promise.all([
    myStudents.selection(advisorId, {}),
    AdvisingMeeting.find({ advisorId, scheduledAt: within }).select('status scheduledAt').lean(),
    MeetingRequest.find({ advisorId, createdAt: within }).select('status studentId').lean(),
  ]);
  const complete = students.filter((s) => s.form === 'complete').length;
  // Danışmandan ayrılmış öğrencinin bekleyen talebi artık karara bağlanamaz; Anasayfa'daki gibi sayılmaz
  const mine = new Set(students.map((s) => s._id));
  const counted = requests.filter((r) => r.status !== 'pending' || mine.has(String(r.studentId)));
  const now = new Date();
  return {
    range,
    periods,
    students: { total: students.length, complete, incomplete: students.length - complete },
    meetings: { total: meetings.length, ...tally(['done', 'upcoming', 'cancelled', 'no_show', 'pending'], meetings.map((m) => records.stateOf(m, now))) },
    requests: { total: counted.length, ...tally(['approved', 'rejected', 'pending', 'cancelled'], counted.map((r) => r.status)) },
  };
}

// Rapordaki bölümler. "Öğrenci Gelmedi" ve "Sonuç Bekliyor" yalnızca böyle bir kayıt varsa yazılır.
function sections({ students, meetings, requests }) {
  return [
    ['Öğrenci Bilgileri', [
      ['Toplam Öğrenci', students.total],
      ['Bilgi Formunu Tamamlayan', students.complete],
      ['Bilgi Formunu Tamamlamayan', students.incomplete],
    ]],
    ['Görüşmeler', [
      ['Gerçekleşen Görüşmeler', meetings.done],
      ['Yaklaşan Görüşmeler', meetings.upcoming],
      ['İptal Edilen Görüşmeler', meetings.cancelled],
      ...(meetings.no_show ? [[D.recordState.no_show, meetings.no_show]] : []),
      ...(meetings.pending ? [[D.recordState.pending, meetings.pending]] : []),
      ['Toplam Görüşme Kaydı', meetings.total],
    ]],
    ['Görüşme Talepleri', [
      ['Onaylanan Talepler', requests.approved],
      ['Reddedilen Talepler', requests.rejected],
      ['Karar Bekleyen Talepler', requests.pending],
      ...(requests.cancelled ? [['İptal Edilen Talepler', requests.cancelled]] : []),
      ['Toplam Talep', requests.total],
    ]],
  ];
}

function pdf(data, advisor) {
  const BLUE = [28, 69, 139];
  const INK = [20, 28, 40];
  const MUTED = [100, 112, 130];
  const LEFT = 40;
  const RIGHT = A4.width - 40;
  const created = new Date().toLocaleDateString('tr-TR', { timeZone: 'Europe/Istanbul' });
  const doc = new PdfDocument({ title: 'Dönem Danışmanlık Raporu' });
  doc.addPage();
  doc.rect(0, 0, A4.width, 6, { fill: [255, 201, 13] });
  doc.text(LEFT, 34, 'SELÇUK ÜNİVERSİTESİ · ÖĞRENCİ DANIŞMANLIK OTOMASYONU', { size: 8, bold: true, color: MUTED });
  doc.text(LEFT, 58, 'Dönem Danışmanlık Raporu', { size: 18, bold: true, color: BLUE });
  doc.line(LEFT, 70, RIGHT, 70, { color: BLUE, lineWidth: 1.2 });
  let y = 92;
  const term = Object.values(data.periods).find((p) => p.from === data.range.from && p.to === data.range.to);
  for (const [name, value] of [
    ['Danışman', advisor],
    ['Rapor tarih aralığı', `${trDate(data.range.from)} – ${trDate(data.range.to)}${term ? ` (${term.label})` : ''}`],
    ['Oluşturulma tarihi', created],
  ]) {
    doc.text(LEFT, y, name, { size: 9, color: MUTED });
    doc.text(LEFT + 130, y, value, { size: 10, bold: true, color: INK });
    y += 17;
  }
  y += 16;
  for (const [title, rows] of sections(data)) {
    doc.rect(LEFT, y - 11, RIGHT - LEFT, 18, { fill: [238, 242, 249] });
    doc.text(LEFT + 8, y + 1.5, title, { size: 11, bold: true, color: BLUE });
    y += 27;
    for (const [name, value] of rows) {
      const text = Number(value).toLocaleString('tr-TR');
      doc.text(LEFT + 8, y, name, { size: 10, color: INK });
      doc.text(RIGHT - 8 - doc.width(text, 11, true), y, text, { size: 11, bold: true, color: INK });
      doc.line(LEFT + 8, y + 7, RIGHT - 8, y + 7, { color: [232, 236, 242], lineWidth: 0.5 });
      y += 22;
    }
    y += 14;
  }
  for (const note of [
    'Öğrenci sayıları raporun oluşturulduğu andaki durumu gösterir.',
    'Görüşmeler görüşme tarihine, talepler gönderildikleri tarihe göre seçilen aralığa girer.',
  ]) {
    doc.text(LEFT, y, note, { size: 8.5, color: MUTED });
    y += 13;
  }
  doc.line(LEFT, A4.height - 40, RIGHT, A4.height - 40);
  doc.text(LEFT, A4.height - 27, advisor, { size: 8, color: MUTED });
  return doc.toBuffer();
}

// Görüşme Listesi: danışmanın özel notu dosyaya yazılmaz (kayıt sorgusu bu alanı hiç okumaz)
async function meetingList(advisorId, query) {
  const { range } = resolveRange(query);
  const list = await records.rows(await records.buildFilter(advisorId, range), { sort: 'asc', limit: records.EXPORT_LIMIT });
  const table = [['Tarih', 'Öğrenci', 'Öğrenci No', 'Konu', 'Özet', 'Durum', 'Talep Eden']];
  for (const r of list) {
    table.push([
      records.when(r.scheduledAt),
      r.students.map((s) => s.name).join(', '),
      r.students.map((s) => s.studentNo).join(', '),
      r.subject, r.summary, D.recordState[r.state], D.requestedBy[r.requestedBy],
    ]);
  }
  return { range, count: list.length, data: xlsx(table, { sheet: 'Görüşme Listesi' }) };
}

module.exports = { summary, pdf, sections, meetingList };
