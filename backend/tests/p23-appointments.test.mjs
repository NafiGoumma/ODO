// Randevularım: boş saatler, yeni talep, durum geçişleri, öğrenci iptali, liste ve yetkiler.
import { call, check, db, freeSlot, login, oid, section, summary, unassign, headLogin } from './lib.mjs';

const S = await login('ogrenci@ods.edu.tr');
const S2 = await login('ogrenci2@ods.edu.tr');
const S3 = await login('ogrenci3@ods.edu.tr');
// Danışmanı olmayan (kural dışı kalmış) kayıtta da ekranlar bozulmamalı
await unassign((await (await db()).collection('users').findOne({ email: 'ogrenci3@ods.edu.tr' }))._id);
const D = await login('danisman@ods.edu.tr');
const D2 = await login('danisman2@ods.edu.tr');
const A = await headLogin();
const d = await db();
const col = (n) => d.collection(n);
const user = (email) => col('users').findOne({ email });
const ali = await user('ogrenci@ods.edu.tr');
const elif = await user('ogrenci2@ods.edu.tr');
const advisor = await user('danisman@ods.edu.tr');
const post = (path, body = {}, token = S) => call(path, { method: 'POST', body, token });
const mine = async (token = S) => (await call('/advising/appointments', { token })).data;
const slotsOf = async (date, token = S) => (await call(`/advising/slots?date=${date}`, { token })).data;
const ymd = (n) => new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Istanbul' }).format(new Date(Date.now() + n * 86400000));
const weekday = (date) => new Date(`${date}T12:00:00Z`).getUTCDay();
const nextDay = (test, from = 3) => { let n = from; while (!test(weekday(ymd(n)))) n++; return ymd(n); };
const at = (date, time) => new Date(`${date}T${time}:00+03:00`).toISOString();

await col('advisingmeetings').updateMany({ advisorId: advisor._id }, { $set: { status: 'cancelled' } });
await col('meetingrequests').updateMany({}, { $set: { status: 'rejected' } });

section('Danışmanın boş saatleri');
const monday = nextDay((w) => w === 1);
let s = await slotsOf(monday);
check('hafta içi: 09:00 – 16:30 arası yarım saatlik 16 seçenek', s.slots.length === 16 && s.slots[0] === '09:00' && s.slots.at(-1) === '16:30', s.slots);
s = await slotsOf(nextDay((w) => w === 6));
check('hafta sonu saat yok', s.slots.length === 0 && /Hafta sonu/.test(s.message), s);
check('geçmiş gün ve 60 günden sonrası kapalı', !(await slotsOf(ymd(-1))).slots.length && !(await slotsOf(ymd(75))).slots.length);
await call('/advising/meetings', { method: 'POST', token: D, body: { studentIds: [String(elif._id)], scheduledAt: at(monday, '10:15'), durationMin: 60, topic: 'academic', title: 'Dolu saat' } });
s = await slotsOf(monday);
check('dolu görüşmeyle çakışan saatler listeden çıkar (10:00, 10:30, 11:00)', !['10:00', '10:30', '11:00'].some((t) => s.slots.includes(t)) && s.slots.includes('09:30') && s.slots.includes('11:30') && s.slots.length === 13, s.slots);
check('yanıtta başkasının görüşme bilgisi yok', !JSON.stringify(s).match(/Dolu saat|studentIds/));
check('geçersiz tarih → 400', (await call('/advising/slots?date=yarin', { token: S })).status === 400 && (await call('/advising/slots', { token: S })).status === 400);
check('danışmansız öğrenci saat alamaz → 400', (await call(`/advising/slots?date=${monday}`, { token: S3 })).status === 400);
for (const [who, token, want] of [['oturumsuz', null, 401], ['danışman', D, 403], ['yönetici', A, 403]]) {
  const a = await call(`/advising/slots?date=${monday}`, { token });
  const b = await call('/advising/appointments', { token });
  check(`${who}: saatler ve randevular → ${want}`, a.status === want && b.status === want, [a.status, b.status]);
}

section('Yeni randevu talebi');
const ask = (body, token) => post('/advising/meeting-requests', body, token);
check('konu zorunlu', (await ask({ proposedAt: at(monday, '09:00') })).status === 400);
check('dolu saat istenemez → 409', (await ask({ subject: 'Bireysel Görüşme', proposedAt: at(monday, '10:30') })).status === 409);
check('çalışma saati dışı ve ara dakika istenemez → 409', (await ask({ subject: 'Bireysel Görüşme', proposedAt: at(monday, '18:00') })).status === 409 && (await ask({ subject: 'Bireysel Görüşme', proposedAt: at(monday, '09:10') })).status === 409);
check('hafta sonu istenemez → 409', (await ask({ subject: 'Bireysel Görüşme', proposedAt: at(nextDay((w) => w === 0), '10:00') })).status === 409);
let r = await ask({ subject: 'Bireysel Görüşme', reason: 'Kısa açıklama', proposedAt: at(monday, '11:30') });
const R1 = r.data.request?._id;
check('boş saate talep: Beklemede', r.status === 201 && r.data.request.status === 'pending' && r.data.request.subject === 'Bireysel Görüşme', r.data.message);
let list = await mine();
let row = list.items.find((x) => x._id === R1);
check('listede: konu, tarih, danışman, açıklama', row && row.kind === 'request' && row.status === 'pending' && row.subject === 'Bireysel Görüşme' && row.at === at(monday, '11:30') && row.advisor.name === advisor.name && row.description === 'Kısa açıklama', row);
check('bekleyen talep bilgisi ve tarih aralığı', list.booking.hasPending === true && list.booking.advisor.name === advisor.name && list.booking.from === ymd(0) && list.booking.to === ymd(60), list.booking);
const home = (await call('/advising/home', { token: D })).data.requests.find((x) => x._id === R1);
check('danışmanın Bekleyen Görüşme Talepleri bölümünde görünür', home && home.subject === 'Bireysel Görüşme');
const note = await col('notifications').findOne({ recipient: advisor._id, type: 'meeting_request' }, { sort: { createdAt: -1 } });
check('danışmana konuyla bildirim', note.message.includes('Bireysel Görüşme') && note.link.endsWith(String(R1)), note.message);
check('ikinci bekleyen talep → 409', (await ask({ subject: 'İkinci', proposedAt: at(monday, '12:00') })).status === 409);

section('Onay');
r = await post(`/advising/meeting-requests/${R1}/approve`, { scheduledAt: at(monday, '11:30'), note: 'Odama bekliyorum' }, D);
const M1 = r.data.meeting?._id;
list = await mine();
row = list.items.find((x) => x._id === M1);
check('onaylanan talep randevu olur: konu ve açıklama korunur, not görünür', row && row.kind === 'meeting' && row.status === 'approved' && row.subject === 'Bireysel Görüşme' && row.description === 'Kısa açıklama' && row.note === 'Odama bekliyorum' && !list.items.some((x) => x._id === R1), row);
check('danışmanın görüşmelerinde de aynı konu', (await call(`/advising/meetings/${M1}`, { token: D })).data.meeting.title === 'Bireysel Görüşme');
check('Ana Sayfa yaklaşan randevularında', (await call('/students/me/home', { token: S })).data.upcoming.some((m) => m._id === M1));
check('onaylanan saat artık boş değil', !(await slotsOf(monday)).slots.includes('11:30'));
check('karar bildirimi Randevularım’a götürür', (await col('notifications').findOne({ recipient: ali._id, type: 'meeting_request_decided' }, { sort: { createdAt: -1 } })).link === '/ogrenci/randevularim');
check('onaylanmış talep öğrenci tarafından iptal edilemez → 409', (await post(`/advising/meeting-requests/${R1}/cancel`)).status === 409);

section('Ret ve öğrenci iptali');
r = await ask({ subject: 'Reddedilecek', proposedAt: await freeSlot(S, 2) });
const R2 = r.data.request?._id;
await post(`/advising/meeting-requests/${R2}/reject`, { note: 'O hafta uygun değilim' }, D);
row = (await mine()).items.find((x) => x._id === R2);
check('ret: Reddedildi ve neden', row.status === 'rejected' && row.note === 'O hafta uygun değilim', row);
r = await ask({ subject: 'Vazgeçilecek', proposedAt: await freeSlot(S, 3) });
const R3 = r.data.request?._id;
check('başka öğrenci iptal edemez → 404', (await post(`/advising/meeting-requests/${R3}/cancel`, {}, S2)).status === 404);
check('danışman bu uçtan iptal edemez → 403', (await post(`/advising/meeting-requests/${R3}/cancel`, {}, D)).status === 403);
check('geçersiz kimlik → 400', (await post('/advising/meeting-requests/abc/cancel')).status === 400);
r = await post(`/advising/meeting-requests/${R3}/cancel`);
const saved = await col('meetingrequests').findOne({ _id: oid(R3) });
check('öğrenci bekleyen talebini iptal eder; kayıt durur', r.status === 200 && saved.status === 'cancelled' && saved.cancelledAt, r.data.message);
check('ikinci iptal → 409', (await post(`/advising/meeting-requests/${R3}/cancel`)).status === 409);
list = await mine();
check('listede İptal Edildi; yeni talep açılabilir', list.items.find((x) => x._id === R3).status === 'cancelled' && list.booking.hasPending === false);
check('danışmanın bekleyenlerinden düşer', !(await call('/advising/home', { token: D })).data.requests.some((x) => x._id === R3));
check('iptal edilen talep onaylanamaz → 409', (await post(`/advising/meeting-requests/${R3}/approve`, { scheduledAt: at(monday, '14:00') }, D)).status === 409);
check('danışmana iptal bildirimi', Boolean(await col('notifications').findOne({ recipient: advisor._id, message: /talebini iptal etti \(Vazgeçilecek\)/ })));
check('talep ayrıntısında İptal Edildi durumu', (await call(`/advising/meeting-requests/${R3}`, { token: D })).data.request.status === 'cancelled');

section('Geçmiş, iptal ve sayılar');
const insert = (title, offset, status, extra = {}) => col('advisingmeetings').insertOne({ advisorId: advisor._id, studentIds: [ali._id], scheduledAt: new Date(Date.now() + offset * 86400000), durationMin: 30, channel: 'online', topic: 'academic', title, status, privateNote: 'GIZLI-NOT', createdAt: new Date(), updatedAt: new Date(), ...extra });
await insert('G-yapildi', -3, 'done');
await insert('G-gelmedi', -4, 'no_show');
await insert('G-sonucsuz', -5, 'scheduled');
await insert('G-grup', 20, 'scheduled', { studentIds: [ali._id, elif._id] });
await call(`/advising/meetings/${M1}`, { method: 'PATCH', token: D, body: { status: 'cancelled' } });
list = await mine();
const by = (title) => list.items.find((x) => x.subject === title);
check('süresi geçen randevu Geçmiş; sonuç danışman kaydından', by('G-yapildi').status === 'past' && by('G-yapildi').outcome === 'done' && by('G-gelmedi').outcome === 'no_show' && by('G-sonucsuz').status === 'past' && by('G-sonucsuz').outcome === 'pending');
check('danışmanın iptali İptal Edildi olarak yansır', list.items.find((x) => x._id === M1).status === 'cancelled');
const c = list.counts;
check('sayılar listeyle aynı', c.total === list.items.length && c.upcoming === list.items.filter((x) => x.status === 'approved').length && c.upcoming === 1 && c.pending === 0, c);
check('önce yaklaşanlar, sonra diğerleri yeniden eskiye', list.items[0].subject === 'G-grup' && list.items.slice(1).every((x) => !['approved', 'pending'].includes(x.status)));
check('özel not ve grup arkadaşı görünmez', !JSON.stringify(list).match(/GIZLI-NOT|privateNote|studentIds/) && !JSON.stringify(list).includes(String(elif._id)) && !JSON.stringify(list).includes(elif.name));
const other = await mine(S2);
check('başka öğrenci yalnızca kendi kayıtlarını görür', !other.items.some((x) => ['G-yapildi', 'Reddedilecek', 'Vazgeçilecek'].includes(x.subject)));
check('danışmanın raporunda öğrenci iptali ayrı sayılır', (await call('/danisman/reports/summary', { token: D })).data.requests.cancelled === 1);
check('diğer danışman bu talepleri görmez', (await call(`/advising/meeting-requests/${R3}`, { token: D2 })).status === 404);
check('talepler silinemez (405)', (await call(`/advising/meeting-requests/${R3}`, { method: 'DELETE', token: S })).status === 405);

await summary();
