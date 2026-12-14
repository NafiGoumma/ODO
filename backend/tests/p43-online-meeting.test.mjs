// Faz 7 — Çevrim içi görüşme ve Görüşme Formu (Adım 40).
// Sınananlar: bağlantı denetimi (yalnızca https; javascript:, http:, kullanıcı bilgili, boşluklu adres yok), bağlantının
// yalnızca katılanlara gitmesi, özel notun öğrenciye hiç gitmemesi, form alanları (kararlar, yapılacaklar, sonraki görüşme),
// paylaşım kapalıyken formun öğrenciye gitmemesi, çevrim içi görüşmenin form doldurulmadan "Yapıldı" olamaması,
// öğrencinin talepte yüz yüze / çevrim içi seçmesi, eski kayıtların geçişi (tekrar çalıştırılabilir), PDF, 401/403/404/405.
import { createRequire } from 'node:module';
import { B, assignAdvisor, call, check, createUser, db, headLogin, HEAD, login, readPdf, section, summary } from './lib.mjs';

const require = createRequire(import.meta.url);
const d = await db();
const users = d.collection('users');
const head = await users.findOne({ email: HEAD });
const stamp = Date.now().toString(36);
const mk = (role, key, extra = {}) => createUser({ role, name: `Çevrim ${key} ${stamp}`, email: `cevrim-${key}-${stamp}@${role === 'ogrenci' ? 'ogr.' : ''}ods.edu.tr`, department: head.department, faculty: head.faculty, ...extra });
const advisor = await mk('danisman', 'd');
const other = await mk('danisman', 'x');
const stu = await mk('ogrenci', 'o', { studentNo: `7${String(Date.now()).slice(-8)}`, classYear: 3 });
const peer = await mk('ogrenci', 'p', { studentNo: `6${String(Date.now()).slice(-8)}`, classYear: 3 });
await assignAdvisor(null, [stu._id, peer._id], advisor._id);

const A = await login(advisor.email);
const X = await login(other.email);
const S = await login(stu.email);
const P = await login(peer.email);
const H = await headLogin();
const later = (days, time = '10:00') => {
  const day = new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Istanbul' }).format(new Date(Date.now() + days * 86400000));
  return new Date(`${day}T${time}:00+03:00`).toISOString();
};
const create = (body, token = A) => call('/advising/meetings', { method: 'POST', token, body: { studentIds: [String(stu._id)], topic: 'academic', ...body } });
const patch = (id, body, token = A) => call(`/advising/meetings/${id}`, { method: 'PATCH', token, body });
const URL_OK = 'https://teams.microsoft.com/l/meetup-join/19%3aabc';

section('Bağlantı denetimi');
for (const [name, url] of [['javascript:', 'javascript:alert(1)'], ['http:', 'http://zoom.us/j/1'], ['data:', 'data:text/html,x'], ['kullanıcı bilgili', 'https://a:b@zoom.us/j/1'], ['boşluklu', 'https://zoom.us/j/1 2'], ['alan adı olmayan', 'https://localhost/x'], ['501 karakter', `https://zoom.us/${'a'.repeat(490)}`]]) {
  check(`${name} bağlantı 400`, (await create({ scheduledAt: later(3), channel: 'online', platform: 'zoom', meetingUrl: url })).status === 400);
}
check('geçersiz platform 400', (await create({ scheduledAt: later(3), channel: 'online', platform: 'skype', meetingUrl: URL_OK })).status === 400);
let r = await create({ scheduledAt: later(3), channel: 'online', platform: 'teams', meetingUrl: URL_OK, privateNote: 'GIZLI-NOT-7' });
check('https bağlantılı çevrim içi görüşme planlanır', r.status === 201 && r.data.meeting.meetingUrl === URL_OK && r.data.meeting.platform === 'teams');
const online = r.data.meeting._id;
r = await create({ scheduledAt: later(4), channel: 'in_person', platform: 'zoom', meetingUrl: URL_OK });
check('yüz yüze görüşmede platform ve bağlantı tutulmaz', r.status === 201 && !r.data.meeting.meetingUrl && !r.data.meeting.platform);
const inPerson = r.data.meeting._id;

section('Bağlantı yalnızca katılanlara');
r = await call('/advising/appointments', { token: S });
const item = r.data.items.find((x) => x._id === online);
check('katılan öğrenci yaklaşan randevuda bağlantıyı ve platformu görür', item?.meetingUrl === URL_OK && item.platform === 'teams');
check('öğrenci cevaplarında özel not yok', !JSON.stringify(r.data).includes('GIZLI-NOT-7') && !JSON.stringify((await call('/advising/meetings', { token: S })).data).includes('GIZLI-NOT-7'));
check('katılmayan öğrenci bağlantıyı görmez', !JSON.stringify((await call('/advising/appointments', { token: P })).data).includes('teams.microsoft') && !JSON.stringify((await call('/advising/meetings', { token: P })).data).includes('teams.microsoft'));
check('başka danışman görüşmeyi açamaz (404) ve bağlantıyı göremez', (await call(`/advising/meetings/${online}`, { token: X })).status === 404 && (await call(`/advising/meetings/${online}/form.pdf`, { token: X })).status === 404);
check('bölüm başkanı yalnızca sayıları görür (bağlantı yok)', !JSON.stringify((await call('/advising/stats', { token: H })).data).includes('teams.microsoft'));

section('Görüşme Formu');
r = await patch(online, { status: 'done' });
check('çevrim içi görüşme form doldurulmadan "Yapıldı" olamaz (400)', r.status === 400 && /Görüşme Formu/.test(r.data.message));
const form = {
  summary: 'Ders seçimi ve staj planı konuşuldu.',
  decisions: 'Bahar döneminde iki seçmeli ders alınacak.',
  actions: [{ task: 'Staj yeri başvurusu', owner: 'student', due: '2027-01-15' }, { task: 'Referans mektubu', owner: 'advisor' }],
  nextMeetingAt: later(20, '11:00'),
};
check('yapılacaklarda boş iş, geçersiz sorumlu, fazladan alan ve 21 madde 400', (await patch(online, { actions: [{ task: '' }] })).status === 400 && (await patch(online, { actions: [{ task: 'x', owner: 'dekan' }] })).status === 400 && (await patch(online, { actions: [{ task: 'x', $set: 1 }] })).status === 400 && (await patch(online, { actions: Array.from({ length: 21 }, () => ({ task: 'x' })) })).status === 400);
check('kararlar 2000 karakteri aşamaz (400)', (await patch(online, { decisions: 'x'.repeat(2001) })).status === 400);
r = await patch(online, { ...form, status: 'done', scheduledAt: undefined });
check('form doldurulunca "Yapıldı" kaydedilir', r.status === 200 && r.data.meeting.status === 'done' && r.data.meeting.actions.length === 2 && r.data.meeting.actions[0].owner === 'student');
// Görüşme geçmişi "Yapıldı" ve geçmiş tarih ister: tarih geri alınır (test hazırlığı doğrudan veritabanında)
await d.collection('advisingmeetings').updateOne({ _id: new (require('mongoose').Types.ObjectId)(online) }, { $set: { scheduledAt: new Date(Date.now() - 86400000) } });
r = await call('/advising/my-meetings', { token: S });
const past = r.data.meetings.find((m) => String(m._id) === online);
check('öğrenci görüşme geçmişinde konuları, kararları, yapılacakları, sonraki görüşmeyi görür', past?.summary === form.summary && past.decisions === form.decisions && past.actions.length === 2 && Boolean(past.nextMeetingAt));
check('öğrenci özel notu görmez', !JSON.stringify(r.data).includes('GIZLI-NOT-7'));
await patch(online, { shared: false });
r = await call('/advising/my-meetings', { token: S });
const hidden = r.data.meetings.find((m) => String(m._id) === online);
check('paylaşım kapalıyken öğrenci formu (konular, kararlar, yapılacaklar) görmez', hidden && !hidden.summary && !hidden.decisions && !hidden.actions && !JSON.stringify((await call('/advising/meetings', { token: S })).data).includes('Bahar döneminde'));
await patch(online, { shared: true });
check('yüz yüze görüşme formsuz da "Yapıldı" olabilir', (await d.collection('advisingmeetings').updateOne({ _id: new (require('mongoose').Types.ObjectId)(inPerson) }, { $set: { scheduledAt: new Date(Date.now() - 86400000) } })) && (await patch(inPerson, { status: 'done' })).status === 200);

section('Form çıktısı (PDF)');
const pdf = async (id, token = A) => { const x = await fetch(`${B}/advising/meetings/${id}/form.pdf`, { headers: { Authorization: `Bearer ${token}` } }); return { status: x.status, type: x.headers.get('content-type'), data: Buffer.from(await x.arrayBuffer()) }; };
r = await pdf(online);
const text = r.status === 200 ? readPdf(r.data).text : '';
check('PDF: konular, kararlar, yapılacaklar ve öğrenci', r.status === 200 && r.type === 'application/pdf' && text.includes('Ders seçimi ve staj planı') && text.includes('Bahar döneminde') && text.includes('Staj yeri başvurusu') && text.includes(stu.name));
check('PDF\'te özel not ve görüşme bağlantısı yok', !text.includes('GIZLI-NOT-7') && !text.includes('teams.microsoft'));
check('çıktı işlem kaydına', (await d.collection('auditlogs').countDocuments({ action: 'meeting.form_print' })) >= 1);
check('öğrenci ve yönetici form çıktısını alamaz (403)', (await pdf(online, S)).status === 403 && (await pdf(online, H)).status === 403);
check('geçersiz kimlik 400', (await pdf('abc')).status === 400);

section('Öğrenci talebinde görüşme şekli');
await d.collection('meetingrequests').updateMany({ studentId: stu._id }, { $set: { status: 'rejected' } });
check('geçersiz şekil 400', (await call('/advising/meeting-requests', { method: 'POST', token: S, body: { subject: 'Staj görüşmesi', channel: 'telefon' } })).status === 400);
r = await call('/advising/meeting-requests', { method: 'POST', token: S, body: { subject: 'Staj görüşmesi', channel: 'online' } });
check('öğrenci çevrim içi görüşme ister', r.status === 201 && r.data.request.channel === 'online');
const reqId = r.data.request._id;
check('bekleyen talepte şekil öğrenciye görünür', (await call('/advising/appointments', { token: S })).data.items.find((x) => x._id === reqId)?.channel === 'online');
r = await call(`/advising/meeting-requests/${reqId}/approve`, { method: 'POST', token: A, body: { scheduledAt: later(6, '14:00'), meetingUrl: 'https://zoom.us/j/123', platform: 'zoom' } });
const approved = await d.collection('advisingmeetings').findOne({ _id: new (require('mongoose').Types.ObjectId)(r.data.meeting?._id || r.data.request?.meetingId) });
check('onayda şekil talepten gelir; bağlantı kaydedilir', r.status === 200 && approved?.channel === 'online' && approved.meetingUrl === 'https://zoom.us/j/123');
check('onayda güvensiz bağlantı 400', (await call(`/advising/meeting-requests/${reqId}/approve`, { method: 'POST', token: A, body: { scheduledAt: later(6, '15:00'), meetingUrl: 'javascript:alert(1)' } })).status === 400);

section('Eski kayıtların geçişi');
const ins = await d.collection('advisingmeetings').insertOne({ advisorId: advisor._id, studentIds: [stu._id], scheduledAt: new Date(Date.now() - 5 * 86400000), durationMin: 30, topic: 'academic', title: 'Eski kayıt', status: 'done', createdAt: new Date(), updatedAt: new Date() });
await d.collection('meetingrequests').insertOne({ studentId: peer._id, advisorId: advisor._id, topic: 'academic', subject: 'Eski talep', status: 'rejected', createdAt: new Date(), updatedAt: new Date() });
require('../src/config/db');
const mongoose = require('mongoose');
if (mongoose.connection.readyState !== 1) await mongoose.connect(process.env.TEST_MONGO_URI);
const { migrateMeetingChannel } = require('../src/services/meetingMigration');
const dry = await migrateMeetingChannel();
check('kuru çalıştırma yalnızca sayar (değiştirmez)', dry.meetings >= 1 && dry.requests >= 1 && !(await d.collection('advisingmeetings').findOne({ _id: ins.insertedId })).channel);
const first = await migrateMeetingChannel({ apply: true });
const after = await d.collection('advisingmeetings').findOne({ _id: ins.insertedId });
check('şekli olmayan eski görüşme ve talep "yüz yüze" olur; başka alan değişmez', first.meetings >= 1 && first.requests >= 1 && after.channel === 'in_person' && after.title === 'Eski kayıt' && after.status === 'done');
const second = await migrateMeetingChannel({ apply: true });
check('tekrar çalıştırmak bir şey değiştirmez', second.meetings === 0 && second.requests === 0);
check('geçişten sonra kayıt silinmedi', (await d.collection('advisingmeetings').countDocuments({ _id: ins.insertedId })) === 1);

section('Yetki');
check('oturumsuz 401', (await call(`/advising/meetings/${online}/form.pdf`)).status === 401);
check('silme yok (405)', (await call(`/advising/meetings/${online}`, { method: 'DELETE', token: A })).status === 405);

await summary();
