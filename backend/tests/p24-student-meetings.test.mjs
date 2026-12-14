// Görüşmelerim (öğrenci): yalnızca yapılmış görüşmeler, sayılar, tarih aralığı, özet paylaşımı ve gizlilik.
import { call, check, db, login, section, summary, headLogin } from './lib.mjs';

const S = await login('ogrenci@ods.edu.tr');
const S2 = await login('ogrenci2@ods.edu.tr');
const D = await login('danisman@ods.edu.tr');
const A = await headLogin();
const d = await db();
const col = (n) => d.collection(n);
const user = (email) => col('users').findOne({ email });
const ali = await user('ogrenci@ods.edu.tr');
const elif = await user('ogrenci2@ods.edu.tr');
const advisor = await user('danisman@ods.edu.tr');
const mine = async (query = '', token = S) => call(`/advising/my-meetings${query}`, { token });
const names = (r) => r.data.meetings.map((m) => m.subject).join();

await col('advisingmeetings').updateMany({ studentIds: ali._id }, { $set: { status: 'cancelled' } });
const insert = (title, when, status = 'done', extra = {}) => col('advisingmeetings').insertOne({
  advisorId: advisor._id, studentIds: [ali._id], scheduledAt: new Date(when), durationMin: 30, channel: 'in_person', topic: 'academic', title, status,
  summary: `${title} özeti`, privateNote: 'GIZLI-NOT', createdAt: new Date(), updatedAt: new Date(), ...extra,
});

section('Boş geçmiş');
let r = await mine();
check('yapılmış görüşme yoksa sıfır ve boş', r.status === 200 && r.data.total === 0 && r.data.last === null && r.data.meetings.length === 0, r.data);

section('Yalnızca yapılmış görüşmeler');
await insert('Eylul', '2026-09-30T23:30:00+03:00');
await insert('Ekim-ilk', '2026-10-01T00:00:00+03:00');
await insert('Ekim-son', '2026-10-31T23:59:00+03:00');
await insert('Kasim', '2026-11-20T10:00:00+03:00', 'done', { studentIds: [ali._id, elif._id] });
await insert('Paylasilmayan', '2026-11-01T00:00:00+03:00', 'done', { shared: false });
await insert('Iptal', '2026-11-10T10:00:00+03:00', 'cancelled');
await insert('Gelmedi', '2026-11-11T10:00:00+03:00', 'no_show');
await insert('Sonucsuz', '2026-11-12T10:00:00+03:00', 'scheduled');
await insert('Gelecek', '2099-01-01T10:00:00+03:00', 'scheduled');
await insert('Baskasi', '2026-11-25T10:00:00+03:00', 'done', { studentIds: [elif._id] });
r = await mine();
check('toplam: yalnızca öğrencinin yapılmış görüşmeleri', r.data.total === 5 && r.data.meetings.length === 5, [r.data.total, names(r)]);
check('yeniden eskiye', names(r) === 'Kasim,Paylasilmayan,Ekim-son,Ekim-ilk,Eylul', names(r));
check('son görüşme tarihi', r.data.last === new Date('2026-11-20T10:00:00+03:00').toISOString(), r.data.last);
check('iptal, gelinmeyen, sonuçsuz ve gelecek görüşme yok', !/Iptal|Gelmedi|Sonucsuz|Gelecek|Baskasi/.test(names(r)));
const row = r.data.meetings[0];
check('kartta konu, tarih, danışman ve özet', row.subject === 'Kasim' && row.at && row.advisor.name === advisor.name && row.summary === 'Kasim özeti', row);
check('yalnızca gerekli alanlar (Görüşme Formu alanları dahil, özel not yok)', JSON.stringify(Object.keys(row).sort()) === '["_id","actions","advisor","at","channel","decisions","nextMeetingAt","subject","summary"]', Object.keys(row));
check('paylaşımı kapalı özet gönderilmez', r.data.meetings.find((m) => m.subject === 'Paylasilmayan').summary === '' && !JSON.stringify(r.data).includes('Paylasilmayan özeti'));
check('özel not ve grup arkadaşı görünmez', !JSON.stringify(r.data).match(/GIZLI-NOT|privateNote|studentIds/) && !JSON.stringify(r.data).includes(String(elif._id)));

section('Tarih aralığı (kampüs günü, iki gün de dâhil)');
r = await mine('?from=2026-10-01&to=2026-10-31');
check('Ekim ayı', names(r) === 'Ekim-son,Ekim-ilk', names(r));
check('süzgeç toplamı ve son görüşmeyi değiştirmez', r.data.total === 5 && r.data.last === new Date('2026-11-20T10:00:00+03:00').toISOString(), [r.data.total, r.data.last]);
check('yalnızca başlangıç', names(await mine('?from=2026-11-01')) === 'Kasim,Paylasilmayan');
check('yalnızca bitiş', names(await mine('?to=2026-09-30')) === 'Eylul');
r = await mine('?from=2025-01-01&to=2025-12-31');
check('aralıkta kayıt yoksa boş liste', r.data.meetings.length === 0 && r.data.total === 5);
for (const [name, query] of [['ters aralık', '?from=2026-11-02&to=2026-11-01'], ['geçersiz tarih', '?from=dun'], ['bilinmeyen alan', '?studentId=1'], ['operatör', '?from[$gt]=2026-01-01']]) {
  r = await mine(query);
  check(`${name} → 400`, r.status === 400, [r.status, r.data.message]);
}

section('Danışmanın kaydı yansır');
const pending = await col('advisingmeetings').findOne({ title: 'Sonucsuz' });
await call(`/advising/meetings/${pending._id}`, { method: 'PATCH', token: D, body: { status: 'done', summary: 'Yeni özet' } });
r = await mine();
check('"yapıldı" işaretlenen görüşme geçmişe girer', r.data.total === 6 && r.data.meetings.find((m) => m.subject === 'Sonucsuz')?.summary === 'Yeni özet');
await call(`/advising/meetings/${pending._id}`, { method: 'PATCH', token: D, body: { title: 'Düzeltilmiş konu', shared: false } });
r = await mine();
check('konu düzeltmesi ve paylaşımın kapatılması yansır', r.data.meetings.some((m) => m.subject === 'Düzeltilmiş konu' && m.summary === ''));
await call(`/advising/meetings/${pending._id}`, { method: 'PATCH', token: D, body: { status: 'cancelled' } });
check('iptal edilen görüşme sayıdan düşer', (await mine()).data.total === 5);

section('Yetki');
check('diğer öğrenci kendi geçmişini görür', names(await mine('', S2)).includes('Baskasi') && !names(await mine('', S2)).includes('Eylul'));
for (const [who, token, want] of [['oturumsuz', null, 401], ['danışman', D, 403], ['yönetici', A, 403]]) {
  r = await mine('', token);
  check(`${who} → ${want}`, r.status === want, r.status);
}
check('öğrenci kayıt oluşturamaz (403)', (await call('/advising/meetings', { method: 'POST', token: S, body: { studentIds: [String(ali._id)], scheduledAt: new Date().toISOString(), topic: 'academic' } })).status === 403);

await summary();
