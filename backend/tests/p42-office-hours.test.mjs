// Faz 6 — Danışman görüşme saatleri ve bölüm başkanı çıktısı (Adım 39).
// Sınananlar: saat doğrulaması (başlangıç < bitiş, en az 30 dk, 07:00–21:00, çakışma, gün, biçim), randevu saatlerinin
// danışmanın saatlerinden üretilmesi, mevcut randevuların bozulmaması, bölüm başkanının yalnızca kendi bölümünü görmesi,
// PDF ve Excel'in veriyle aynı olması, denetim kaydı, 401/403/405.
import zlib from 'node:zlib';
import { B, assignAdvisor, call, check, createUser, db, headLogin, HEAD, login, oid, readPdf, section, summary } from './lib.mjs';

const d = await db();
const users = d.collection('users');
const head = await users.findOne({ email: HEAD });
const otherDept = (await d.collection('departments').findOne({ _id: { $ne: head.department } }))?._id;
const stamp = Date.now().toString(36);
const advisor = await createUser({ role: 'danisman', name: `Saat Danışman ${stamp}`, email: `saat-d-${stamp}@ods.edu.tr`, department: head.department, faculty: head.faculty });
const outsider = await createUser({ role: 'danisman', name: `Başka Bölüm ${stamp}`, email: `saat-x-${stamp}@ods.edu.tr`, department: otherDept, faculty: head.faculty });
const stu = await createUser({ role: 'ogrenci', name: `Saat Öğrenci ${stamp}`, email: `saat-o-${stamp}@ogr.ods.edu.tr`, studentNo: `8${String(Date.now()).slice(-8)}`, classYear: 2, department: head.department, faculty: head.faculty });
await assignAdvisor(null, [stu._id], advisor._id);

const A = await login(advisor.email);
const S = await login(stu.email);
const H = await headLogin();
const put = (body, token = A) => call('/danisman/office-hours', { method: 'PUT', token, body });
const ok = (slots, note) => put({ slots, ...(note !== undefined ? { note } : {}) });
const slot = (day, from, to, extra = {}) => ({ day, from, to, mode: 'in_person', ...extra });

// Kampüs takvimiyle bir sonraki (yarından itibaren) verilen hafta günü
const ymd = (date) => new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Istanbul' }).format(date);
function next(weekday) {
  for (let i = 1; i <= 14; i++) {
    const day = ymd(new Date(Date.now() + i * 86400000));
    if (new Date(`${day}T12:00:00Z`).getUTCDay() === weekday) return day;
  }
  return null;
}
const monday = next(1);
const tuesday = next(2);
const wednesday = next(3);
const slotsOn = async (date) => (await call(`/advising/slots?date=${date}`, { token: S })).data;

section('Varsayılan: genel saatler');
let r = await call('/danisman/office-hours', { token: A });
check('tanımlanmamışsa genel saatler (Pzt–Cum 09:00–17:00), dönem bilgisiyle', r.status === 200 && r.data.custom === false && r.data.slots.length === 5 && r.data.slots.every((s) => s.from === '09:00' && s.to === '17:00') && /Güz|Bahar|Yaz/.test(r.data.term));
check('öğrenci genel saatlerden randevu görür (Pazartesi 09:00 ilk saat)', (await slotsOn(monday)).slots[0] === '09:00');

section('Doğrulama');
const bad = async (slots, note) => (await ok(slots, note)).status;
check('başlangıç bitişten sonra 400', (await bad([slot(1, '12:00', '10:00')])) === 400);
check('eşit saatler 400', (await bad([slot(1, '10:00', '10:00')])) === 400);
check('30 dakikadan kısa 400', (await bad([slot(1, '10:00', '10:20')])) === 400);
check('07:00 öncesi ve 21:00 sonrası 400', (await bad([slot(1, '06:30', '08:00')])) === 400 && (await bad([slot(1, '20:00', '21:30')])) === 400);
r = await ok([slot(1, '09:00', '11:00'), slot(1, '10:30', '12:00')]);
check('aynı gün çakışma 400 ve anlaşılır ileti', r.status === 400 && /çakışıyor/.test(r.data.message));
check('cumartesi (6) ve 0 günü 400', (await bad([slot(6, '10:00', '11:00')])) === 400 && (await bad([slot(0, '10:00', '11:00')])) === 400);
check('biçim: "9:00" ve "24:00" 400', (await bad([slot(1, '9:00', '10:00')])) === 400 && (await bad([slot(1, '20:00', '24:00')])) === 400);
check('geçersiz görüşme şekli ve fazladan anahtar 400', (await bad([slot(1, '10:00', '11:00', { mode: 'telefon' })])) === 400 && (await bad([slot(1, '10:00', '11:00', { $set: 1 })])) === 400);
check('20\'den fazla aralık 400', (await bad(Array.from({ length: 21 }, (_, i) => slot(1 + (i % 5), `${String(7 + Math.floor(i / 5) * 2).padStart(2, '0')}:00`, `${String(8 + Math.floor(i / 5) * 2).padStart(2, '0')}:00`)))) === 400);
check('500 karakterden uzun not 400', (await bad([slot(1, '10:00', '11:00')], 'x'.repeat(501))) === 400);
check('uç uca aralıklar çakışma sayılmaz (10–11, 11–12)', (await bad([slot(2, '10:00', '11:00'), slot(2, '11:00', '12:00')])) === 200);

section('Kaydetme ve randevu saatleri');
// Mevcut planlanmış görüşmeler: biri yeni saatlerin dışında (bozulmamalı), biri içinde (o saat dolu görünmeli)
const at = (date, time) => new Date(`${date}T${time}:00+03:00`);
const outside = (await d.collection('advisingmeetings').insertOne({ advisorId: advisor._id, studentIds: [stu._id], scheduledAt: at(monday, '15:00'), durationMin: 30, channel: 'in_person', topic: 'academic', title: 'Eski saatte randevu', status: 'scheduled', createdAt: new Date(), updatedAt: new Date() })).insertedId;
await d.collection('advisingmeetings').insertOne({ advisorId: advisor._id, studentIds: [stu._id], scheduledAt: at(monday, '10:30'), durationMin: 30, channel: 'in_person', topic: 'academic', title: 'Dolu saat', status: 'scheduled', createdAt: new Date(), updatedAt: new Date() });
r = await ok([slot(3, '14:00', '15:00', { mode: 'online', location: 'Teams' }), slot(1, '10:00', '12:00', { location: 'Oda 214' })], 'Sınav haftasında saatler değişebilir.');
check('kaydedilir, günlere göre sıralanır, dönemlik', r.status === 200 && r.data.custom === true && r.data.slots.map((s) => `${s.day}${s.from}`).join() === '110:00,314:00' && r.data.slots[1].mode === 'online' && r.data.note.startsWith('Sınav'));
check('tekrar okununca aynı', JSON.stringify((await call('/danisman/office-hours', { token: A })).data.slots) === JSON.stringify(r.data.slots));
r = await slotsOn(monday);
check('Pazartesi: yalnızca 10:00–12:00 içindeki boş saatler (10:30 dolu)', r.slots.join() === '10:00,11:00,11:30');
check('saat aralığının yeri/şekli bildirilir', JSON.stringify(r.hours || []).includes('Oda 214'));
r = await slotsOn(tuesday);
check('Salı: saat yok → boş ve ileti', r.slots.length === 0 && /görüşme saati yok/.test(r.message));
check('Çarşamba: 14:00 ve 14:30 (çevrim içi)', (await slotsOn(wednesday)).slots.join() === '14:00,14:30');
check('mevcut randevu (eski saatte) bozulmaz', (await d.collection('advisingmeetings').findOne({ _id: outside })).status === 'scheduled' && JSON.stringify((await call('/advising/appointments', { token: S })).data).includes(String(outside)));
r = await call('/advising/meeting-requests', { method: 'POST', token: S, body: { subject: 'Ders seçimi', proposedAt: at(monday, '15:00').toISOString() } });
check('saatlerin dışında talep 409', r.status === 409);
r = await call('/advising/meeting-requests', { method: 'POST', token: S, body: { subject: 'Ders seçimi', proposedAt: at(monday, '11:00').toISOString() } });
check('saatlerin içinde talep kabul edilir', r.status === 201 || r.status === 200);
check('değişiklik denetim kaydına', (await d.collection('auditlogs').countDocuments({ action: 'office_hours.update', actor: oid(advisor._id) })) >= 2);
check('saatleri boşaltmak (o dönem randevu yok) mümkün; kayıt silinmez', (await ok([])).status === 200 && (await slotsOn(monday)).slots.length === 0 && (await d.collection('advisorofficehours').countDocuments({ advisor: advisor._id })) === 1);
await ok([slot(1, '10:00', '12:00', { location: 'Oda 214' }), slot(3, '14:00', '15:00', { mode: 'online', location: 'Teams' })], 'Not satırı');

section('Bölüm başkanı: çizelge ve çıktı');
r = await call('/admin/office-hours', { token: H });
const row = r.data.advisors?.find((a) => a._id === String(advisor._id));
check('kendi bölümündeki danışman, saatleriyle', r.status === 200 && row?.custom === true && row.slots.length === 2 && row.note === 'Not satırı');
check('başka bölümün danışmanı listede yok', !r.data.advisors.some((a) => a._id === String(outsider._id)));
check('saat tanımlamayan danışman "genel saatler" olarak', r.data.advisors.some((a) => a.custom === false && a.slots.length === 5));
const bin = async (path, token = H) => { const x = await fetch(`${B}${path}`, { headers: { Authorization: `Bearer ${token}` } }); return { status: x.status, type: x.headers.get('content-type'), name: x.headers.get('content-disposition'), data: Buffer.from(await x.arrayBuffer()) }; };
let f = await bin('/admin/office-hours/export.pdf');
const text = f.status === 200 ? readPdf(f.data).text : '';
check('PDF: dosya adı dönemli, danışman ve saatleri içerir', f.status === 200 && f.type === 'application/pdf' && /gorusme-saatleri-\d{4}-\d{4}-(Guz|Bahar|Yaz)\.pdf/.test(f.name) && text.includes(advisor.name) && text.includes('10:00–12:00') && text.includes('Oda 214') && !text.includes(outsider.name));
f = await bin('/admin/office-hours/export.xlsx');
const unzip = (buf, name) => { let i = 0; while ((i = buf.indexOf('PK\u0003\u0004', i, 'latin1')) >= 0) { const n = buf.readUInt16LE(i + 26); const e = buf.readUInt16LE(i + 28); const fname = buf.toString('utf8', i + 30, i + 30 + n); const size = buf.readUInt32LE(i + 18); const start = i + 30 + n + e; if (fname === name) { const body = buf.subarray(start, start + size); return buf.readUInt16LE(i + 8) === 8 ? zlib.inflateRawSync(body).toString('utf8') : body.toString('utf8'); } i = start + size; } return ''; };
const sheet = unzip(f.data, 'xl/worksheets/sheet1.xml') + unzip(f.data, 'xl/sharedStrings.xml');
check('Excel: danışmanın iki satırı, gün ve yer bilgisiyle; başka bölüm yok', f.status === 200 && sheet.includes(advisor.name) && sheet.includes('Pazartesi') && sheet.includes('Çarşamba') && sheet.includes('Teams') && !sheet.includes(outsider.name));
check('çıktılar denetim kaydına', (await d.collection('auditlogs').countDocuments({ action: 'export.office_hours' })) >= 2);

section('Yetki');
check('oturumsuz 401', (await call('/danisman/office-hours')).status === 401 && (await call('/admin/office-hours')).status === 401);
check('öğrenci 403 (danışman ve yönetici uçları)', (await call('/danisman/office-hours', { token: S })).status === 403 && (await put({ slots: [] }, S)).status === 403 && (await call('/admin/office-hours', { token: S })).status === 403);
check('danışman yönetici çizelgesine erişemez (403)', (await call('/admin/office-hours', { token: A })).status === 403 && (await bin('/admin/office-hours/export.pdf', A)).status === 403);
check('silme yok (405)', (await call('/danisman/office-hours', { method: 'DELETE', token: A })).status === 405);

await summary();
