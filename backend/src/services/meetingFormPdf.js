// Görüşme Formu çıktısı (Faz 7, Adım 40): görüşmenin bilgileri, görüşülen konular, alınan kararlar, yapılacaklar ve
// sonraki görüşme tarihi. Danışmanın özel notu ve çevrim içi görüşme bağlantısı çıktıya HİÇ yazılmaz.
const { PdfDocument, A4 } = require('../utils/pdf');
const D = require('../dictionary/advising');

const LEFT = 48;
const RIGHT = A4.width - 48;
const BLUE = [0, 51, 102];
const INK = [20, 28, 40];
const MUTED = [90, 100, 115];
const when = (d, opts = { dateStyle: 'long', timeStyle: 'short' }) => (d ? new Intl.DateTimeFormat('tr-TR', { timeZone: 'Europe/Istanbul', ...opts }).format(new Date(d)) : '—');

function meetingFormPdf(m, { subject, advisor, students }) {
  const doc = new PdfDocument({ title: `Görüşme Formu – ${subject}` });
  let y = 0;
  const page = () => {
    doc.addPage();
    doc.rect(0, 0, A4.width, 6, { fill: [255, 201, 13] });
    doc.text(LEFT, 34, 'SELÇUK ÜNİVERSİTESİ · ÖĞRENCİ DANIŞMANLIK OTOMASYONU', { size: 8, bold: true, color: MUTED });
    doc.text(LEFT, 58, 'Danışmanlık Görüşme Formu', { size: 18, bold: true, color: BLUE });
    doc.line(LEFT, 70, RIGHT, 70, { color: BLUE, lineWidth: 1.2 });
    doc.line(LEFT, A4.height - 46, RIGHT, A4.height - 46);
    doc.text(LEFT, A4.height - 33, 'KVKK: Bu form kişisel veri içerir; yalnızca danışmanlık amacıyla kullanılır, üçüncü kişilerle paylaşılmaz.', { size: 7.5, color: MUTED });
    doc.text(LEFT, A4.height - 22, `Oluşturulma: ${when(new Date())}`, { size: 7.5, color: MUTED });
    y = 94;
  };
  const ensure = (h) => { if (y + h > A4.height - 60) page(); };
  const row = (name, value) => {
    const lines = doc.wrap(String(value || '—'), RIGHT - LEFT - 140, 10);
    ensure(lines.length * 14 + 4);
    doc.text(LEFT, y, name, { size: 9, color: MUTED });
    lines.forEach((l, i) => doc.text(LEFT + 140, y + i * 14, l, { size: 10, bold: i === 0 && lines.length === 1, color: INK }));
    y += lines.length * 14 + 4;
  };
  const block = (title, text) => {
    ensure(40);
    doc.rect(LEFT, y - 11, RIGHT - LEFT, 18, { fill: [238, 242, 249] });
    doc.text(LEFT + 8, y + 1.5, title, { size: 11, bold: true, color: BLUE });
    y += 22;
    const body = (text || '').trim();
    const lines = body ? body.split('\n').flatMap((p) => doc.wrap(p, RIGHT - LEFT - 16, 10)) : ['—'];
    for (const l of lines) { ensure(14); doc.text(LEFT + 8, y, l, { size: 10, color: INK }); y += 14; }
    y += 8;
  };

  page();
  row('Görüşme konusu', subject);
  row('Tarih ve saat', `${when(m.scheduledAt)} · ${m.durationMin} dk`);
  row('Görüşme şekli', m.channel === 'online' ? `${D.meetingChannel.online}${m.platform ? ` (${D.meetingPlatform[m.platform]})` : ''}` : D.meetingChannel[m.channel]);
  row('Durum', D.meetingStatus[m.status]);
  row('Danışman', advisor);
  row(students.length > 1 ? 'Öğrenciler' : 'Öğrenci', students.map((s) => `${s.name}${s.studentNo ? ` (${s.studentNo})` : ''}`).join(', '));
  y += 8;
  block('Görüşülen konular', m.summary);
  block('Alınan kararlar', m.decisions);
  ensure(40);
  doc.rect(LEFT, y - 11, RIGHT - LEFT, 18, { fill: [238, 242, 249] });
  doc.text(LEFT + 8, y + 1.5, 'Yapılacaklar', { size: 11, bold: true, color: BLUE });
  y += 22;
  if (!m.actions?.length) { doc.text(LEFT + 8, y, '—', { size: 10, color: INK }); y += 14; }
  for (const a of m.actions || []) {
    const lines = doc.wrap(a.task, RIGHT - LEFT - 200, 10);
    ensure(lines.length * 14 + 6);
    lines.forEach((l, i) => doc.text(LEFT + 8, y + i * 14, `${i === 0 ? '• ' : '  '}${l}`, { size: 10, color: INK }));
    doc.text(RIGHT - 180, y, D.actionOwner[a.owner] || '', { size: 9, bold: true, color: INK });
    doc.text(RIGHT - 90, y, a.due ? when(a.due, { dateStyle: 'medium' }) : 'Tarih yok', { size: 9, color: MUTED });
    y += lines.length * 14 + 6;
  }
  y += 8;
  row('Sonraki görüşme', m.nextMeetingAt ? when(m.nextMeetingAt) : 'Belirlenmedi');
  if (m.shared === false) row('Paylaşım', 'Bu formun içeriği öğrenciyle paylaşılmadı');
  ensure(70);
  y += 30;
  doc.line(LEFT, y, LEFT + 180, y);
  doc.line(RIGHT - 180, y, RIGHT, y);
  doc.text(LEFT, y + 13, 'Danışman', { size: 9, color: MUTED });
  doc.text(RIGHT - 180, y + 13, 'Öğrenci', { size: 9, color: MUTED });
  return doc.toBuffer();
}

module.exports = { meetingFormPdf };
