// Raporlarım: dönem aralıkları, öğrenci / görüşme / talep sayıları (veritabanıyla), PDF, Excel ve yetkiler.
import { createRequire } from 'node:module';
import zlib from 'node:zlib';
import { B, call, check, db, login, section, summary, headLogin } from './lib.mjs';

const require = createRequire(import.meta.url);
const { formComplete } = require('../src/dictionary/profile');
const { reportPeriods } = require('../src/config/terms');

const T1 = await login('danisman@ods.edu.tr');
const T2 = await login('danisman2@ods.edu.tr');
const TS = await login('ogrenci@ods.edu.tr');
const TA = await headLogin();
const d = await db();
const col = (n) => d.collection(n);
const report = (query = '', token = T1) => call(`/danisman/reports/summary${query}`, { token });
const file = async (path, token = T1) => {
  const r = await fetch(B + path, { headers: token ? { Authorization: `Bearer ${token}` } : {} });
  const data = Buffer.from(await r.arrayBuffer());
  return { status: r.status, data, headers: r.headers, json: () => JSON.parse(data.toString('utf8')) };
};
// PDF metni (yazı tipi eşleme tablosuyla çözülür)
function pdfText(buf) {
  const raw = buf.toString('latin1');
  const objects = new Map([...raw.matchAll(/(\d+) 0 obj\n([\s\S]*?)\nendobj/g)].map((m) => [Number(m[1]), m[2]]));
  const inflate = (id) => {
    const body = objects.get(id);
    const from = body.indexOf('stream\n') + 7;
    return zlib.inflateSync(Buffer.from(body.slice(from, body.lastIndexOf('\nendstream')), 'latin1')).toString('latin1');
  };
  const fonts = {};
  const resources = [...objects.values()].find((o) => o.includes('/ExtGState <<'));
  for (const [, key, id] of resources.matchAll(/\/(F\d) (\d+) 0 R/g)) {
    const cmap = inflate(Number(objects.get(Number(id)).match(/\/ToUnicode (\d+)/)[1]));
    fonts[key] = new Map([...cmap.matchAll(/<([0-9a-f]{4})> <([0-9a-f]{4})>/g)].map((m) => [m[1], String.fromCharCode(parseInt(m[2], 16))]));
  }
  const pages = [...objects.values()].filter((o) => /\/Type \/Page\b/.test(o)).map((o) => {
    const content = inflate(Number(o.match(/\/Contents (\d+)/)[1]));
    return [...content.matchAll(/\/(F\d) [\d.]+ Tf[^<]*<([0-9a-f]+)> Tj/g)].map(([, font, hex]) => hex.match(/.{4}/g).map((g) => fonts[font].get(g) || '?').join('')).join('\n');
  });
  return { pages: pages.length, text: pages.join('\n') };
}
function xlsxRows(buf) {
  let i = 0;
  while (buf.readUInt32LE(i) === 0x04034b50) {
    const size = buf.readUInt32LE(i + 18);
    const n = buf.readUInt16LE(i + 26);
    if (buf.toString('utf8', i + 30, i + 30 + n) === 'xl/worksheets/sheet1.xml') {
      const xml = zlib.inflateRawSync(buf.subarray(i + 30 + n, i + 30 + n + size)).toString('utf8');
      return [...xml.matchAll(/<row [^>]*>(.*?)<\/row>/g)].map((r) => [...r[1].matchAll(/<c [^>]*?(?:\/>|>(.*?)<\/c>)/g)].map((c) => (c[1] || '').replace(/<[^>]+>/g, '')));
    }
    i += 30 + n + size;
  }
  return [];
}

const advisor = await col('users').findOne({ email: 'danisman@ods.edu.tr' });
const second = await col('users').findOne({ email: 'danisman2@ods.edu.tr' });
const mine = await col('users').find({ role: 'ogrenci', danisman: advisor._id, isActive: { $ne: false } }).sort({ studentNo: 1 }).toArray();
const foreign = await col('users').findOne({ role: 'ogrenci', danisman: { $ne: advisor._id } });
const profiles = await col('studentprofiles').find({ student: { $in: mine.map((m) => m._id) } }).toArray();

section('Dönem aralıkları');
const at = (day) => reportPeriods(new Date(`${day}T10:00:00Z`));
const span = (p) => `${p.from}..${p.to}`;
check('Güz: 01.09 – 31.01', span(at('2026-11-29').current) === '2026-09-01..2027-01-31' && span(at('2027-01-15').current) === '2026-09-01..2027-01-31');
check('Güz döneminde önceki dönem: geçen Bahar', span(at('2026-11-29').previous) === '2026-02-01..2026-06-30');
check('Baharda: dönem 01.02 – 30.06, önceki dönem Güz', span(at('2027-03-10').current) === '2027-02-01..2027-06-30' && span(at('2027-03-10').previous) === '2026-09-01..2027-01-31');
check('akademik yıl: 01.09 – 31.08', span(at('2026-11-29').year) === '2026-09-01..2027-08-31' && span(at('2027-07-20').year) === '2026-09-01..2027-08-31');
check('yeni yıl İstanbul saatine göre başlar', span(reportPeriods(new Date('2026-08-31T21:00:00Z')).current) === '2026-09-01..2027-01-31' && span(reportPeriods(new Date('2026-08-31T20:59:00Z')).current) === '2026-07-01..2026-08-31');
let r = await report();
const periods = reportPeriods();
check('aralık verilmezse içinde bulunulan dönem', r.status === 200 && span(r.data.range) === span(periods.current) && JSON.stringify(r.data.periods) === JSON.stringify(periods), r.data.range);

section('Öğrenci sayıları');
const complete = profiles.filter(formComplete).length;
check('toplam, tamamlayan ve eksik veritabanıyla aynı', r.data.students.total === mine.length && r.data.students.complete === complete && r.data.students.incomplete === mine.length - complete, [r.data.students, mine.length, complete]);
const home = (await call('/advising/home', { token: T1 })).data.students;
check('Anasayfa ile aynı sayılar', JSON.stringify(home) === JSON.stringify(r.data.students), [home, r.data.students]);

section('Görüşme sayıları: seçilen aralık (kampüs saati, bitiş günü dâhil)');
const meeting = async (title, when, status, extra = {}) => col('advisingmeetings').insertOne({
  advisorId: advisor._id, studentIds: [mine[0]._id], scheduledAt: new Date(when), durationMin: 30, channel: 'in_person', topic: 'academic',
  title, status, summary: `${title} özeti`, privateNote: 'GIZLI-OZEL-NOT', createdAt: new Date(), updatedAt: new Date(), ...extra,
});
await meeting('R-onceki-gun', '2019-12-31T23:59:00+03:00', 'done');
await meeting('R-ilk-dakika', '2020-01-01T00:00:00+03:00', 'done');
await meeting('R-grup', '2020-01-10T10:00:00+03:00', 'done', { studentIds: [mine[0]._id, mine[1]._id], requestedBy: 'student' });
await meeting('R-iptal', '2020-01-11T10:00:00+03:00', 'cancelled');
await meeting('R-gelmedi', '2020-01-12T10:00:00+03:00', 'no_show');
await meeting('R-sonuclanmamis', '2020-01-13T10:00:00+03:00', 'scheduled');
await meeting('R-son-dakika', '2020-01-31T23:59:00+03:00', 'done');
await meeting('R-sonraki-gun', '2020-02-01T00:00:00+03:00', 'done');
await meeting('R-baska-danisman', '2020-01-15T10:00:00+03:00', 'done', { advisorId: second._id });
await meeting('R-gelecek', '2031-03-05T10:00:00+03:00', 'scheduled');
const January = '?from=2020-01-01&to=2020-01-31';
r = await report(January);
const m = r.data.meetings;
check('yalnızca aralıktaki ve danışmanın kendi görüşmeleri', m.total === 6, m);
check('durumlara göre: yapılan 3, iptal 1, gelinmeyen 1, sonuç bekleyen 1, yaklaşan 0', m.done === 3 && m.cancelled === 1 && m.no_show === 1 && m.pending === 1 && m.upcoming === 0, m);
check('durumların toplamı = toplam', m.done + m.upcoming + m.cancelled + m.no_show + m.pending === m.total);
r = await report('?from=2031-03-01&to=2031-03-31');
check('ileri tarihli planlı görüşme "yaklaşan" sayılır', r.data.meetings.upcoming === 1 && r.data.meetings.total === 1, r.data.meetings);
r = await report('?from=2020-01-10&to=2020-01-10');
check('tek günlük aralık', r.data.meetings.total === 1, r.data.meetings);
const records = (await call('/advising/records?from=2020-01-01&to=2020-01-31&limit=50', { token: T1 })).data;
check('Görüşmelerim ile aynı kayıt sayısı', records.matched === 6, records.matched);

section('Görüşme talepleri');
await col('meetingrequests').updateMany({ status: 'pending' }, { $set: { status: 'rejected' } });
const request = (studentId, status, when, advisorId = advisor._id) => col('meetingrequests').insertOne({ studentId, advisorId, topic: 'academic', reason: 'Rapor testi', status, createdAt: new Date(when), updatedAt: new Date(when) });
await request(mine[0]._id, 'approved', '2020-01-02T10:00:00+03:00');
await request(mine[1]._id, 'approved', '2020-01-03T10:00:00+03:00');
await request(mine[0]._id, 'rejected', '2020-01-04T10:00:00+03:00');
await request(mine[0]._id, 'pending', '2020-01-31T23:30:00+03:00');
await request(foreign._id, 'pending', '2020-01-05T10:00:00+03:00'); // danışmandan ayrılmış öğrenci
await request(mine[2]._id, 'approved', '2020-02-01T00:10:00+03:00'); // aralık dışı
await request(mine[0]._id, 'approved', '2020-01-06T10:00:00+03:00', second._id); // başka danışman
r = await report(January);
check('onaylanan 2, reddedilen 1, bekleyen 1, toplam 4', JSON.stringify(r.data.requests) === JSON.stringify({ total: 4, approved: 2, rejected: 1, pending: 1, cancelled: 0 }), r.data.requests);
r = await report('?from=2018-01-01&to=2018-12-31');
check('kaydı olmayan aralıkta görüşme ve talep sayıları sıfır', r.data.meetings.total === 0 && r.data.requests.total === 0 && r.data.students.total === mine.length);

section('Dönem Danışmanlık Raporu (PDF)');
const audits = () => col('auditlogs').countDocuments({ action: 'export.term_report', actor: advisor._id });
const before = await audits();
let f = await file(`/danisman/reports/summary.pdf${January}`);
check('PDF iner', f.status === 200 && f.headers.get('content-type') === 'application/pdf' && f.data.subarray(0, 4).toString() === '%PDF' && /danismanlik-raporu-2020-01-01_2020-01-31\.pdf/.test(f.headers.get('content-disposition')), f.status);
const pdf = pdfText(f.data);
const after = (name) => { const lines = pdf.text.split('\n'); return lines[lines.indexOf(name) + 1]; };
check('tek sayfa; başlık, danışman ve tarih aralığı', pdf.pages === 1 && ['Dönem Danışmanlık Raporu', advisor.name, '01.01.2020 – 31.01.2020'].every((t) => pdf.text.includes(t)), pdf.text.slice(0, 300));
check('öğrenci bölümü', after('Toplam Öğrenci') === String(mine.length) && after('Bilgi Formunu Tamamlayan') === String(complete) && after('Bilgi Formunu Tamamlamayan') === String(mine.length - complete));
check('görüşme bölümü', after('Gerçekleşen Görüşmeler') === '3' && after('Yaklaşan Görüşmeler') === '0' && after('İptal Edilen Görüşmeler') === '1' && after('Öğrenci Gelmedi') === '1' && after('Sonuç Bekliyor') === '1' && after('Toplam Görüşme Kaydı') === '6', pdf.text);
check('talep bölümü', after('Onaylanan Talepler') === '2' && after('Reddedilen Talepler') === '1' && after('Karar Bekleyen Talepler') === '1' && after('Toplam Talep') === '4');
check('eski rapor alanları yok (Tür, Kategori, Aksiyon, Kaydeden, Riskli)', !/Kategori|Aksiyon|Kaydeden|Riskli|\bTür\b/.test(pdf.text));
check('öğrenci adı ve özel not rapora yazılmaz', !pdf.text.includes(mine[0].name) && !pdf.text.includes('GIZLI-OZEL-NOT'));
f = await file('/danisman/reports/summary.pdf?from=2018-01-01&to=2018-12-31');
const empty = pdfText(f.data).text;
check('boş aralıkta da rapor oluşur; olmayan durum satırları yazılmaz', f.status === 200 && empty.includes('Toplam Görüşme Kaydı') && !empty.includes('Öğrenci Gelmedi') && !empty.includes('Sonuç Bekliyor'));
check('rapor indirme denetim kaydında', (await audits()) === before + 2);

section('Görüşme Listesi (Excel)');
f = await file(`/danisman/reports/meetings.xlsx${January}`);
check('Excel iner', f.status === 200 && /spreadsheetml/.test(f.headers.get('content-type')) && /gorusme-listesi-2020-01-01_2020-01-31\.xlsx/.test(f.headers.get('content-disposition')), f.status);
const rows = xlsxRows(f.data);
check('yedi sütun, istenen sırada', JSON.stringify(rows[0]) === JSON.stringify(['Tarih', 'Öğrenci', 'Öğrenci No', 'Konu', 'Özet', 'Durum', 'Talep Eden']), rows[0]);
check('aralıktaki 6 görüşme, eskiden yeniye', rows.length === 7 && rows.slice(1).map((x) => x[3]).join() === 'R-ilk-dakika,R-grup,R-iptal,R-gelmedi,R-sonuclanmamis,R-son-dakika', rows.map((x) => x[3]));
check('satır içeriği', rows[1][0].includes('01.01.2020') && rows[1][1] === mine[0].name && rows[1][2] === mine[0].studentNo && rows[1][4] === 'R-ilk-dakika özeti' && rows[1][5] === 'Gerçekleşti' && rows[1][6] === 'Danışman', rows[1]);
check('grup görüşmesi tek satır: iki ad ve iki numara; talep eden Öğrenci', rows[2][1] === `${mine[0].name}, ${mine[1].name}` && rows[2][2] === `${mine[0].studentNo}, ${mine[1].studentNo}` && rows[2][6] === 'Öğrenci', rows[2]);
check('durum adları', rows.slice(3, 6).map((x) => x[5]).join() === 'İptal Edildi,Öğrenci Gelmedi,Sonuç Bekliyor', rows.slice(3, 6).map((x) => x[5]));
check('özel not dosyada yok', !JSON.stringify(rows).includes('GIZLI-OZEL-NOT'));
f = await file('/danisman/reports/meetings.xlsx?from=2018-01-01&to=2018-12-31');
check('kayıt yoksa Excel oluşturulmaz → 400', f.status === 400 && /görüşme kaydı yok/.test(f.json().message), f.status);
f = await file(`/danisman/reports/meetings.xlsx${January}`, T2);
check('diğer danışman yalnızca kendi kaydını alır', f.status === 200 && xlsxRows(f.data).slice(1).map((x) => x[3]).join() === 'R-baska-danisman');

section('Girdi ve yetki');
for (const [name, query] of [['başlangıç bitişten sonra', '?from=2020-02-01&to=2020-01-01'], ['geçersiz tarih', '?from=dun'], ['olmayan gün biçimi', '?to=2020-13-40'], ['bilinmeyen alan', '?advisorId=1'], ['operatör', '?from[$gt]=2020-01-01']]) {
  r = await report(query);
  check(`${name} → 400`, r.status === 400, [r.status, r.data.message]);
}
for (const path of ['/danisman/reports/summary', '/danisman/reports/summary.pdf', '/danisman/reports/meetings.xlsx']) {
  const status = [(await file(path, null)).status, (await file(path, TS)).status, (await file(path, TA)).status];
  check(`${path}: oturumsuz 401, öğrenci ve yönetici 403`, status.join() === '401,403,403', status);
}

await summary();
