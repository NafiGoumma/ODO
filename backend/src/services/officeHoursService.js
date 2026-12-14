// Danışman görüşme saatleri (Faz 6, Adım 39): dönemlik haftalık saatler, randevu saatlerinin kaynağı, bölüm başkanı
// için bölümün çizelgesi ve çıktısı (PDF, Excel). Danışman tanımlamamışsa genel saatler (config/officeHours.js) geçerlidir.
const mongoose = require('mongoose');
const AppError = require('../utils/AppError');
const User = require('../models/User');
const AdvisorOfficeHours = require('../models/AdvisorOfficeHours');
const OH = require('../config/officeHours');
const { currentTerm } = require('../config/terms');
const { scopeFilter } = require('../policies/scope');
const { PdfDocument, A4 } = require('../utils/pdf');
const { xlsx } = require('../utils/xlsx');

const T = mongoose.trusted;
const DAYS = { 1: 'Pazartesi', 2: 'Salı', 3: 'Çarşamba', 4: 'Perşembe', 5: 'Cuma' };
const MODES = { in_person: 'Yüz yüze', online: 'Çevrim içi' };
const EARLIEST = '07:00';
const LATEST = '21:00';
const MAX_SLOTS = 20;
const minutes = (hhmm) => Number(hhmm.slice(0, 2)) * 60 + Number(hhmm.slice(3));

const DEFAULT_SLOTS = OH.DAYS.map((day) => ({ day, from: OH.FROM, to: OH.TO, mode: 'in_person', location: '' }));
const sortSlots = (slots) => [...slots].sort((a, b) => a.day - b.day || minutes(a.from) - minutes(b.from));

// Saat aralıkları: başlangıç bitişten önce, en az bir randevu süresi, 07:00–21:00 içinde, aynı gün çakışma yok
function check(slots) {
  if (slots.length > MAX_SLOTS) throw new AppError(`En çok ${MAX_SLOTS} saat aralığı eklenebilir`, 400);
  const sorted = sortSlots(slots);
  sorted.forEach((s, i) => {
    const label = `${DAYS[s.day]} ${s.from}–${s.to}`;
    if (minutes(s.from) >= minutes(s.to)) throw new AppError(`${label}: başlangıç saati bitişten önce olmalı`, 400);
    if (minutes(s.to) - minutes(s.from) < OH.STEP_MIN) throw new AppError(`${label}: aralık en az ${OH.STEP_MIN} dakika olmalı`, 400);
    if (minutes(s.from) < minutes(EARLIEST) || minutes(s.to) > minutes(LATEST)) throw new AppError(`${label}: saatler ${EARLIEST} ile ${LATEST} arasında olmalı`, 400);
    const prev = sorted[i - 1];
    if (prev && prev.day === s.day && minutes(prev.to) > minutes(s.from)) throw new AppError(`${DAYS[s.day]}: ${prev.from}–${prev.to} ile ${s.from}–${s.to} çakışıyor`, 400);
  });
  return sorted;
}

const shape = (doc, term) => (doc
  ? { term, custom: true, slots: sortSlots(doc.slots.map(({ day, from, to, mode, location }) => ({ day, from, to, mode, location: location || '' }))), note: doc.note || '', updatedAt: doc.updatedAt }
  : { term, custom: false, slots: DEFAULT_SLOTS, note: '', updatedAt: null });

async function of(advisorId, term = currentTerm()) {
  return shape(await AdvisorOfficeHours.findOne({ advisor: advisorId, term }).lean(), term);
}

async function save(advisorId, { slots, note = '' }, by) {
  const term = currentTerm();
  const clean = check(slots);
  const doc = await AdvisorOfficeHours.findOneAndUpdate(
    { advisor: advisorId, term },
    { $set: { slots: clean, note: note.trim(), updatedBy: by } },
    { upsert: true, new: true, runValidators: true, setDefaultsOnInsert: true },
  ).lean();
  return shape(doc, term);
}

// Randevu için: verilen gündeki (YYYY-AA-GG, kampüs takvimi) saat aralıkları, o günün dönemine göre
async function windowsFor(advisorId, date) {
  const noon = new Date(`${date}T12:00:00+03:00`);
  const day = noon.getUTCDay();
  const hours = await of(advisorId, currentTerm(noon));
  return hours.slots.filter((s) => s.day === day);
}

// Bölüm başkanı: kendi bölümündeki danışmanların çizelgesi (pasif danışmanlar dahil değil)
async function department(admin, term = currentTerm()) {
  const advisors = await User.find({ ...scopeFilter(admin), role: 'danisman', isActive: T({ $ne: false }) })
    .select('name email title').collation({ locale: 'tr' }).sort({ name: 1 }).lean();
  const docs = await AdvisorOfficeHours.find({ advisor: T({ $in: advisors.map((a) => a._id) }), term }).lean();
  const byAdvisor = new Map(docs.map((d) => [String(d.advisor), d]));
  return {
    term,
    general: { days: OH.DAYS, from: OH.FROM, to: OH.TO },
    advisors: advisors.map((a) => ({ _id: String(a._id), name: a.name, email: a.email, ...shape(byAdvisor.get(String(a._id)), term) })),
  };
}

const slotText = (s) => `${s.from}–${s.to} · ${MODES[s.mode]}${s.location ? ` · ${s.location}` : ''}`;

function spreadsheet(table) {
  const rows = [['Danışman', 'E-posta', 'Gün', 'Başlangıç', 'Bitiş', 'Görüşme şekli', 'Yer / bağlantı bilgisi', 'Kaynak', 'Not']];
  for (const a of table.advisors) {
    const source = a.custom ? 'Danışmanın belirlediği' : 'Genel saatler';
    if (!a.slots.length) rows.push([a.name, a.email, '—', '', '', '', '', source, a.note]);
    for (const s of a.slots) rows.push([a.name, a.email, DAYS[s.day], s.from, s.to, MODES[s.mode], s.location, source, a.note]);
  }
  return xlsx(rows, { sheet: 'Görüşme Saatleri' });
}

// PDF: her danışman bir blok; satırlar günlere göre. Bölüm adı ve dönem başlıkta.
function pdf(table, { department: deptName = '', generatedBy = '' } = {}) {
  const doc = new PdfDocument({ title: `Danışman Görüşme Saatleri – ${table.term}` });
  const LEFT = 42;
  const RIGHT = A4.width - 42;
  const BLUE = [0, 51, 102];
  const INK = [20, 28, 40];
  const MUTED = [90, 100, 115];
  let y = 0;
  const page = () => {
    doc.addPage();
    doc.rect(0, 0, A4.width, 6, { fill: [255, 201, 13] });
    doc.text(LEFT, 34, 'SELÇUK ÜNİVERSİTESİ · ÖĞRENCİ DANIŞMANLIK OTOMASYONU', { size: 8, bold: true, color: MUTED });
    doc.text(LEFT, 58, 'Danışman Görüşme Saatleri', { size: 18, bold: true, color: BLUE });
    doc.text(LEFT, 76, `${deptName ? `${deptName} · ` : ''}${table.term}`, { size: 10, color: MUTED });
    doc.line(LEFT, 84, RIGHT, 84, { color: BLUE, lineWidth: 1.2 });
    doc.line(LEFT, A4.height - 40, RIGHT, A4.height - 40);
    doc.text(LEFT, A4.height - 27, `Oluşturan: ${generatedBy} · ${new Intl.DateTimeFormat('tr-TR', { timeZone: 'Europe/Istanbul', dateStyle: 'long', timeStyle: 'short' }).format(new Date())}`, { size: 8, color: MUTED });
    y = 108;
  };
  page();
  if (!table.advisors.length) doc.text(LEFT, y, 'Bölümde danışman yok.', { size: 10, color: INK });
  for (const a of table.advisors) {
    const lines = Math.max(1, a.slots.length) + (a.note ? doc.wrap(a.note, RIGHT - LEFT - 16, 9).length : 0);
    if (y + 34 + lines * 15 > A4.height - 60) page();
    doc.rect(LEFT, y - 12, RIGHT - LEFT, 20, { fill: [238, 242, 249] });
    doc.text(LEFT + 8, y + 1.5, a.name, { size: 11, bold: true, color: BLUE });
    const source = a.custom ? '' : 'Genel saatler';
    if (source) doc.text(RIGHT - 8 - doc.width(source, 8.5), y + 1, source, { size: 8.5, color: MUTED });
    y += 24;
    if (!a.slots.length) { doc.text(LEFT + 8, y, 'Bu dönem görüşme saati yok.', { size: 10, color: INK }); y += 15; }
    for (const s of a.slots) {
      doc.text(LEFT + 8, y, DAYS[s.day], { size: 10, bold: true, color: INK });
      doc.text(LEFT + 90, y, slotText(s), { size: 10, color: INK });
      doc.line(LEFT + 8, y + 5, RIGHT - 8, y + 5, { color: [232, 236, 242], lineWidth: 0.5 });
      y += 15;
    }
    if (a.note) for (const line of doc.wrap(a.note, RIGHT - LEFT - 16, 9)) { doc.text(LEFT + 8, y, line, { size: 9, color: MUTED }); y += 13; }
    y += 12;
  }
  return doc.toBuffer();
}

module.exports = { DAYS, MODES, MAX_SLOTS, EARLIEST, LATEST, DEFAULT_SLOTS, check, of, save, windowsFor, department, spreadsheet, pdf };
