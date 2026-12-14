// Danışman Anasayfa: form durumu sayıları, bugün/yaklaşan sınırları, görüşme talepleri ve yetkiler.
import { createRequire } from 'node:module';
import { call, check, db, login, oid, section, summary, assignAdvisor, freeSlot, headLogin } from './lib.mjs';

const require = createRequire(import.meta.url);
const { campusDayStart } = require('../src/config/campusTime');
const { formComplete } = require('../src/dictionary/profile');

const T1 = await login('danisman@ods.edu.tr');
const T2 = await login('danisman2@ods.edu.tr');
const TS = await login('ogrenci@ods.edu.tr');
const TA = await headLogin();
const d = await db();
const col = (n) => d.collection(n);
const get = (path, token = T1) => call(path, { token });
const post = (path, body, token = T1) => call(path, { method: 'POST', body, token });
const patch = (path, body, token = T1) => call(path, { method: 'PATCH', body, token });

const advisor = await col('users').findOne({ email: 'danisman@ods.edu.tr' });
const ali = await col('users').findOne({ email: 'ogrenci@ods.edu.tr' });
const mine = await col('users').find({ role: 'ogrenci', danisman: advisor._id, isActive: { $ne: false } }).toArray();

section('Kampüs günü sınırı (Europe/Istanbul)');
const at = (iso) => campusDayStart(new Date(iso)).toISOString();
check('gece yarısından hemen önce: aynı gün', at('2026-11-29T20:59:59Z') === '2026-11-28T21:00:00.000Z', at('2026-11-29T20:59:59Z'));
check('İstanbul gece yarısında yeni gün', at('2026-11-29T21:00:00Z') === '2026-11-29T21:00:00.000Z', at('2026-11-29T21:00:00Z'));
check('gün kaydırma', campusDayStart(new Date('2026-11-29T12:00:00Z'), 6).toISOString() === '2026-12-04T21:00:00.000Z');

section('Öğrenci durumu');
const home = async () => (await get('/advising/home')).data;
let h = await home();
const profiles = await col('studentprofiles').find({ student: { $in: mine.map((m) => m._id) } }).toArray();
const complete = profiles.filter(formComplete).length;
check('toplam = danışmanın etkin öğrencileri', h.students.total === mine.length, h.students);
check('tamamlayan = veritabanındaki eksiksiz profiller', h.students.complete === complete, [h.students.complete, complete]);
check('tamamlayan + eksik = toplam', h.students.complete + h.students.incomplete === h.students.total);
const roster = (await get('/danisman/my-students/selection')).data.students;
check('Öğrencilerim süzgeci aynı sayıları verir', roster.filter((s) => s.form === 'complete').length === h.students.complete && roster.filter((s) => s.form === 'incomplete').length === h.students.incomplete);

// Bir öğrenci formunu eksiltince/tamamlayınca sayılar değişir
const aliProfile = await col('studentprofiles').findOne({ student: ali._id });
const wasComplete = formComplete(aliProfile);
await col('studentprofiles').updateOne({ student: ali._id }, { $unset: { 'form.submittedAt': 1 } });
const less = (await home()).students;
check('form gönderilmemişse öğrenci "eksik" sayılır', wasComplete && less.complete === h.students.complete - 1 && less.total === h.students.total, [h.students, less]);
await col('studentprofiles').updateOne({ student: ali._id }, { $set: { 'form.submittedAt': aliProfile.form.submittedAt } });
check('form gönderilince sayı geri gelir', (await home()).students.complete === h.students.complete);

section('Bugünkü ve yaklaşan görüşmeler');
await col('advisingmeetings').updateMany({ advisorId: advisor._id }, { $set: { status: 'cancelled' } });
h = await home();
check('planlı görüşme yokken listeler boş', h.today.length === 0 && h.upcoming.length === 0);
const day = (n) => campusDayStart(new Date(), n).getTime();
const mk = async (label, when, status = 'scheduled') => {
  const r = await col('advisingmeetings').insertOne({ advisorId: advisor._id, studentIds: [ali._id], scheduledAt: new Date(when), durationMin: 30, channel: 'in_person', topic: 'academic', title: label, status, createdAt: new Date(), updatedAt: new Date() });
  return String(r.insertedId);
};
await mk('dun-son-dakika', day(0) - 60000);
await mk('bugun-aksam', day(1) - 60000);
await mk('bugun-sabah', day(0));
await mk('bugun-yapildi', day(0) + 3600000, 'done');
await mk('bugun-iptal', day(0) + 7200000, 'cancelled');
await mk('yarin', day(1));
await mk('besinci-gun-son', day(6) - 60000);
await mk('altinci-gun', day(6));
await mk('yarin-iptal', day(1) + 3600000, 'cancelled');
await mk('yarin-yapildi', day(1) + 7200000, 'done');
const moved = await mk('ertelenecek', day(2) + 3600000);
h = await home();
const titles = (list) => list.map((m) => m.title);
check('bugün: saat sırasıyla, iptal hariç, durumlarıyla', JSON.stringify(titles(h.today)) === JSON.stringify(['bugun-sabah', 'bugun-yapildi', 'bugun-aksam']), titles(h.today));
check('yaklaşan: yarından 5. günün sonuna, yalnızca planlanan, tarih sırasıyla', JSON.stringify(titles(h.upcoming)) === JSON.stringify(['yarin', 'ertelenecek', 'besinci-gun-son']), titles(h.upcoming));
check('görüşmede öğrenci adı ve numarası var', h.today[0].studentIds[0].name === ali.name && h.today[0].studentIds[0].studentNo === ali.studentNo);
check('özel not ana sayfa yanıtında yok', ![...h.today, ...h.upcoming].some((m) => 'privateNote' in m));
check('görüşme geçmiş bir güne taşınamaz', (await patch(`/advising/meetings/${moved}`, { scheduledAt: new Date(day(0) - 3600000).toISOString() })).status === 400);
// Bugünün henüz gelmemiş ve öbür deneme görüşmeleriyle çakışmayan bir saati: gece yarısından hemen sonra 00:00
// görüşmesinin, gün sonunda 23:59 görüşmesinin üstüne gelmez
const free = Math.max(Date.now() + 60000, Math.min(Math.max(Date.now() + 180000, day(0) + 3 * 3600000), day(1) - 420000));
await patch(`/advising/meetings/${moved}`, { scheduledAt: new Date(free).toISOString(), durationMin: 5 });
h = await home();
check('tarihi bugüne alınan görüşme "bugün"e geçer', titles(h.today).includes('ertelenecek') && !titles(h.upcoming).includes('ertelenecek'));
await patch(`/advising/meetings/${moved}`, { status: 'cancelled' });
check('iptal edilen görüşme listelerden düşer', !titles((await home()).today).includes('ertelenecek'));
const detail = await get(`/advising/meetings/${moved}`);
check('görüşme ayrıntısı doğru kaydı döndürür', detail.status === 200 && detail.data.meeting.title === 'ertelenecek' && detail.data.meeting.studentIds[0].name === ali.name);
check('başka danışman ayrıntıyı göremez (404)', (await get(`/advising/meetings/${moved}`, T2)).status === 404);
check('öğrenci ve yönetici ayrıntı adresine giremez (403)', (await get(`/advising/meetings/${moved}`, TS)).status === 403 && (await get(`/advising/meetings/${moved}`, TA)).status === 403);
check('geçersiz kimlik 400', (await get('/advising/meetings/abc')).status === 400);
check('başka danışmanın ana sayfasında bu görüşmeler yok', !JSON.stringify((await get('/advising/home', T2)).data).includes('bugun-sabah'));

section('Görüşme talepleri');
const body = { topic: 'academic', reason: 'Ders seçimi hakkında görüşmek istiyorum.', proposedAt: await freeSlot(TS, 1) };
check('danışman talep oluşturamaz', (await post('/advising/meeting-requests', body)).status === 403);
check('konu zorunlu', (await post('/advising/meeting-requests', { reason: 'Konusuz talep' }, TS)).status === 400);
check('geçmiş tarih önerilemez', (await post('/advising/meeting-requests', { ...body, proposedAt: new Date(Date.now() - 3600000).toISOString() }, TS)).status === 400);
check('fazladan alan (danışman, durum) kabul edilmez', (await post('/advising/meeting-requests', { ...body, status: 'approved' }, TS)).status === 400);
let r = await post('/advising/meeting-requests', body, TS);
const R1 = r.data.request?._id;
check('öğrenci talep gönderir; kendi danışmanına gider', r.status === 201 && r.data.request.advisorId === String(advisor._id) && r.data.request.status === 'pending', r.status);
check('ikinci bekleyen talep 409', (await post('/advising/meeting-requests', body, TS)).status === 409);
h = await home();
const row = h.requests.find((x) => x._id === R1);
check('talep ana sayfada: ad, numara, bölüm, tarih, konu', row && row.studentId.name === ali.name && row.studentId.studentNo === ali.studentNo && row.studentId.department?.name && row.createdAt && row.topic === 'academic', row);
const note = await col('notifications').findOne({ recipient: advisor._id, type: 'meeting_request' });
check('danışmana talebe bağlı bildirim gider', note?.link === `/danisman/gorusme-talepleri/${R1}`, note?.link);
r = await get(`/advising/meeting-requests/${R1}`);
check('talep ayrıntısı: neden ve önerilen zaman', r.status === 200 && r.data.request.reason === body.reason && r.data.request.proposedAt && r.data.request.studentId.name === ali.name);
check('başka danışman göremez ve karar veremez (404)', (await get(`/advising/meeting-requests/${R1}`, T2)).status === 404 && (await post(`/advising/meeting-requests/${R1}/reject`, {}, T2)).status === 404 && (await post(`/advising/meeting-requests/${R1}/approve`, { scheduledAt: body.proposedAt }, T2)).status === 404);
check('öğrenci karar veremez (403)', (await post(`/advising/meeting-requests/${R1}/approve`, { scheduledAt: body.proposedAt }, TS)).status === 403);
check('geçmiş zamanla onaylanamaz; talep bekliyor kalır', (await post(`/advising/meeting-requests/${R1}/approve`, { scheduledAt: new Date(Date.now() - 1000).toISOString() })).status === 400 && (await col('meetingrequests').findOne({ _id: oid(R1) })).status === 'pending');
const before = await col('advisingmeetings').countDocuments({ advisorId: advisor._id });
const both = await Promise.all([1, 2].map(() => post(`/advising/meeting-requests/${R1}/approve`, { scheduledAt: body.proposedAt, channel: 'online', note: 'Uygundur' })));
check('aynı anda iki onaydan yalnızca biri geçer', JSON.stringify(both.map((x) => x.status).sort()) === '[200,409]', both.map((x) => x.status));
check('tek görüşme oluşur', (await col('advisingmeetings').countDocuments({ advisorId: advisor._id })) === before + 1);
const saved = await col('meetingrequests').findOne({ _id: oid(R1) });
check('talep "Onaylandı" ve görüşmeye bağlı', saved.status === 'approved' && saved.meetingId && saved.decisionNote === 'Uygundur');
h = await home();
check('onaylanan talep listeden çıkar, görüşme yaklaşanlarda görünür', !h.requests.some((x) => x._id === R1) && h.upcoming.some((m) => m._id === String(saved.meetingId)));
check('öğrenciye karar bildirimi', Boolean(await col('notifications').findOne({ recipient: ali._id, type: 'meeting_request_decided' })));
r = await post('/advising/meeting-requests', { topic: 'career', reason: 'Staj hakkında' }, TS);
const R2 = r.data.request?._id;
check('karar sonrası yeni talep açılabilir', r.status === 201);
r = await post(`/advising/meeting-requests/${R2}/reject`, { note: 'Önce formu tamamlayın' });
check('ret: durum "Reddedildi", listeden çıkar, görüşme oluşmaz', r.status === 200 && r.data.request.status === 'rejected' && !(await home()).requests.length && (await col('advisingmeetings').countDocuments({ advisorId: advisor._id })) === before + 1);
check('sonuçlanan talebe ikinci karar 409', (await post(`/advising/meeting-requests/${R2}/approve`, { scheduledAt: body.proposedAt })).status === 409);
const own = await get('/advising/meeting-requests', TS);
check('öğrenci yalnızca kendi taleplerini görür', own.status === 200 && own.data.requests.length === 2 && own.data.requests.every((x) => x.studentId._id === String(ali._id)));
check('talepler silinemez (405)', (await call(`/advising/meeting-requests/${R1}`, { method: 'DELETE', token: T1 })).status === 405);

section('Danışman değişince');
r = await post('/advising/meeting-requests', { topic: 'other', reason: 'Bekleyen talep' }, TS);
const R3 = r.data.request?._id;
const second = await col('users').findOne({ email: 'danisman2@ods.edu.tr' });
r = await assignAdvisor(TA, ali._id, second._id);
check('öğrenci başka danışmana aktarıldı', r.status === 200, r.status);
check('eski danışman talebi artık görmez', !(await home()).requests.length && (await get(`/advising/meeting-requests/${R3}`)).status === 404);
check('yeni danışmana eski talep görünmez', !(await get('/advising/home', T2)).data.requests.some((x) => x._id === R3));
const gone = await col('meetingrequests').findOne({ _id: oid(R3) });
check('kayıt veritabanında duruyor; sistem iptali olarak işaretli', gone?.status === 'cancelled' && gone.cancelReason === 'advisor_changed' && gone.cancelledAt, gone?.status);
check('öğrenciye iptal bildirimi', Boolean(await col('notifications').findOne({ recipient: ali._id, type: 'meeting_request_decided', link: '/ogrenci/randevularim', message: /Danışmanınız değiştiği için/ })));
check('Randevularım iptal nedenini taşır', (await get('/advising/appointments', TS)).data.items.some((x) => x._id === R3 && x.status === 'cancelled' && x.cancelReason === 'advisor_changed'));
check('sonuçlanmış eski talepler değişmez', (await col('meetingrequests').findOne({ _id: oid(R1) })).status === 'approved' && (await col('meetingrequests').findOne({ _id: oid(R2) })).status === 'rejected');
check('oturumsuz istek 401', (await call('/advising/home')).status === 401 && (await call('/advising/meeting-requests')).status === 401);
check('ana sayfa yalnızca danışmana açık (403)', (await get('/advising/home', TS)).status === 403 && (await get('/advising/home', TA)).status === 403);

await summary();
