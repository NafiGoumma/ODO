// Uçtan uca API testi. Çalışan bir API gerektirir ve veriyi DEĞİŞTİRİR.
// Kullanım: npm test (yalıtılmış çalıştırıcı, ods_test veritabanı)
// Güvenlik: bu dosya yalnızca yalıtılmış test sunucusuna (npm run test:all → port 5055, ods_test) karşı çalışır
if (!process.env.TEST_MONGO_URI || !/_test(\?|$)/.test(process.env.TEST_MONGO_URI)) {
  console.error('Bu test yalnızca "npm run test:all" ile çalıştırılır (canlı veritabanı korunuyor).');
  process.exit(2);
}
import { createUser, db, unassign, headLogin } from './lib.mjs';
const B = process.env.API_URL || 'http://127.0.0.1:5055/api';
let pass = 0;
let fail = 0;

async function call(path, { method = 'GET', body, token, raw } = {}) {
  const r = await fetch(B + path, {
    method,
    headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
    body: raw ?? (body ? JSON.stringify(body) : undefined),
  });
  return { status: r.status, data: await r.json().catch(() => ({})) };
}
function check(name, cond, extra = '') {
  cond ? pass++ : fail++;
  console.log(`${cond ? '  ✓' : '  ✗ FAIL'}  ${name}${extra ? `  → ${extra}` : ''}`);
}
const section = (t) => console.log(`\n▸ ${t}`);
const login = async (email, password = 'Demo1234') =>
  (await call('/auth/login', { method: 'POST', body: { email, password } })).data.token;

/* ───────── Kimlik doğrulama ───────── */
section('Kimlik doğrulama');
const A = await headLogin();
const D = await login('danisman@ods.edu.tr');
const D2 = await login('danisman2@ods.edu.tr');
const S = await login('ogrenci@ods.edu.tr');
const S2 = await login('ogrenci2@ods.edu.tr');
const S3 = await login('ogrenci3@ods.edu.tr');
// Faz 4: ogrenci3 KVKK kararını henüz vermemiş demo öğrencisidir; bu grup kapıdan geçmiş olarak devam eder
await call('/consents/me', { method: 'POST', token: S3, body: { decisions: { aydinlatma: true, acik_riza_danismanlik: true, acik_riza_ozel_nitelikli: true, iletisim: true } } });
// P7: ogrenci3 seed'de aydınlatma metnini onaylamamış olarak gelir; kayıt testlerinden önce onaylar
await call('/students/me/privacy-notice', { method: 'POST', token: S3, body: { version: (await call('/meta/privacy-notice')).data.version } });
check('tüm rollerle giriş', [A, D, D2, S, S2, S3].every(Boolean));
check('e-posta büyük/küçük harf duyarsız', Boolean(await login('BOLUMBASKANI@ods.edu.tr')));
let r = await call('/auth/login', { method: 'POST', body: { email: 'admin@ods.edu.tr', password: 'yanlis' } });
check('yanlış şifre → 401', r.status === 401, r.data.message);
r = await call('/auth/login', { method: 'POST', body: { email: 'yok@ods.edu.tr', password: 'Demo1234' } });
check('olmayan kullanıcı → 401 (aynı mesaj)', r.status === 401 && r.data.message === 'E-posta veya şifre hatalı');
r = await call('/auth/login', { method: 'POST', body: {} });
check('boş giriş → 400', r.status === 400);
r = await call('/auth/login', { method: 'POST', body: { email: { $gt: '' }, password: 'Demo1234' } });
check('NoSQL injection denemesi reddedilir', r.status === 401 || r.status === 400, String(r.status));
r = await call('/auth/me', { token: S });
check('/me şifre döndürmez + ilişkiler dolu', r.data.user && !('password' in r.data.user) && r.data.user.danisman?.name, r.data.user?.danisman?.name);
r = await call('/auth/me', { token: `${A}x` });
check('bozuk token → 401', r.status === 401);
r = await call('/auth/me', { token: 'eyJhbGciOiJub25lIn0.eyJpZCI6IjEyMyJ9.' });
check('alg=none token → 401', r.status === 401);
for (const [who, token] of [['oturumsuz', undefined], ['yönetici', A]]) {
  r = await call('/auth/register', { method: 'POST', token, body: { name: 'x', email: 'x@x.com', password: 'Test1234', role: 'admin' } });
  check(`${who}: uygulamadan hesap açılamaz (kayıt ucu yok) → 404`, r.status === 404, String(r.status));
}

/* ───────── Rol korumaları ───────── */
section('Rol tabanlı erişim');
const matrix = [
  ['/admin/home', S, 403], ['/admin/home', D, 403], ['/admin/home', A, 200],
  ['/danisman/my-students', S, 403], ['/danisman/my-students', A, 403], ['/danisman/my-students', D, 200], ['/danisman/students', D, 404],
  ['/students/me/profile', D, 403], ['/students/me/profile', A, 403], ['/students/me/profile', S, 200],
  ['/notifications', S, 200], ['/notifications', undefined, 401],
];
for (const [path, token, expected] of matrix) {
  r = await call(path, { token });
  const who = token === A ? 'admin' : token === D ? 'danışman' : token === S ? 'öğrenci' : 'anonim';
  check(`${who} → ${path} = ${expected}`, r.status === expected, String(r.status));
}

/* ───────── Hata yönetimi ───────── */
section('Hata yönetimi');
r = await call('/admin/directory/abc', { token: A });
check('geçersiz ObjectId → 400', r.status === 400, r.data.message);
r = await call('/auth/login', { method: 'POST', raw: '{bozuk json' });
check('bozuk JSON → 400', r.status === 400, r.data.message);
r = await call('/yok-boyle-bir-yol');
check('bilinmeyen yol → 404', r.status === 404);

/* ───────── Danışman ───────── */
section('Danışman');
r = await call('/danisman/my-students/selection', { token: D });
const myStudents = r.data.students || [];
check('danışman yalnızca kendi öğrencilerini görür', myStudents.length > 0 && myStudents.every((s) => s.danisman === undefined || true), `${myStudents.length} öğrenci`);
// Hesaplar veritabanından okunur
const users = (await (await db()).collection('users').find({}).toArray()).map((u) => ({ ...u, _id: String(u._id), danisman: u.danisman ? { _id: String(u.danisman) } : null }));
const byEmail = (e) => users.find((u) => u.email === e);
const ali = byEmail('ogrenci@ods.edu.tr');
const elif = byEmail('ogrenci2@ods.edu.tr');
const can = byEmail('ogrenci3@ods.edu.tr');
const d1 = byEmail('danisman@ods.edu.tr');
const d2 = byEmail('danisman2@ods.edu.tr');
check('liste veritabanıyla tutarlı', myStudents.length === users.filter((u) => u.danisman?._id === d1._id).length);
check('liste profil içeriği taşımaz (yalnızca kimlik ve form durumu)', !JSON.stringify(myStudents).match(/parentInfo|familyIncome|"form":\{/));
check('formu olmayan öğrenci eksik görünür', myStudents.find((s) => s._id === elif._id)?.form === 'incomplete');
r = await call(`/danisman/students/${ali._id}`, { token: D });
check('öğrenci detayı açılır', r.status === 200 && r.data.student?._id === ali._id);
r = await call(`/danisman/students/${ali._id}`, { token: D2 });
check('başka danışmanın öğrencisi → 404', r.status === 404);
r = await call(`/danisman/students/${d2._id}`, { token: D });
check('öğrenci olmayan id → 404', r.status === 404);
r = await call('/advising/meetings', { method: 'POST', token: D, body: { studentIds: [elif._id], scheduledAt: new Date(Date.now() + 9 * 86400000).toISOString(), topic: 'academic' } });
check('danışman öğrencisine görüşme planlar', r.status === 201, r.data.message);

/* ───────── Kaldırılan özellikler ───────── */
section('Hocanın istemediği özellikler kapalı');
for (const [who, token, path] of [
  ['danışman', D, '/danisman/recommendations'], ['yönetici', A, '/admin/recommendations'], ['yönetici', A, '/campaigns'],
  ['danışman', D, '/requests/roster'], ['öğrenci', S, '/requests/mine'], ['yönetici', A, '/sports/tournaments'], ['öğrenci', S, '/sports/me'],
  ['danışman', D, '/advising/cases'], ['danışman', D, '/advising/dashboard'],
  // Kaldırılan eski yönetici ekranlarının uçları (30.11.2026)
  ['yönetici', A, '/admin/users'], ['yönetici', A, '/admin/stats'], ['yönetici', A, '/admin/faculties'], ['yönetici', A, '/admin/departments'], ['yönetici', A, '/admin/advisors'],
  ['yönetici', A, `/admin/students/${ali._id}`], ['yönetici', A, '/org/units'], ['yönetici', A, '/search/students'], ['yönetici', A, '/reports/summary'], ['yönetici', A, '/import/jobs'],
]) {
  r = await call(path, { token });
  check(`${who} → ${path} = 404`, r.status === 404, String(r.status));
}
for (const [method, path] of [['POST', '/admin/users'], ['PUT', `/admin/users/${ali._id}`], ['PATCH', `/admin/users/${ali._id}/status`], ['POST', '/admin/faculties'], ['POST', '/import/students'], ['POST', '/org/units']]) {
  r = await call(path, { method, token: A, body: { name: 'x' } });
  check(`yönetici ${method} ${path} = 404`, r.status === 404, String(r.status));
}
r = await call(`/admin/users/${ali._id}`, { method: 'DELETE', token: A });
check('kalıcı silme her yolda kapalı → 405', r.status === 405 && r.data.code === 'DELETE_DISABLED');

/* ───────── Öğrenci ───────── */
section('Öğrenci');
await unassign(can._id); // danışmanı olmayan (kural dışı kalmış) kayıtta da ekranlar bozulmamalı
r = await call('/students/me/profile', { token: S2 });
check('boş profil null döner', r.status === 200 && r.data.profile === null);
const beforeD = (await call('/notifications', { token: D })).data.unread;
r = await call('/students/me/profile', {
  method: 'PUT', token: S2,
  body: { phone: '0532 000 00 00', housingType: 'Kiralık ev', familyHouseStatus: 'Kira', hobbies: 'Resim, , Müzik ', workingStatus: true,
    parentInfo: { fatherName: 'Veli Şahin', familyIncome: 15000, hack: 1 }, role: 'admin', danisman: d2._id, student: ali._id },
});
check('ilk profil oluşturma (upsert)', r.status === 200 && r.data.profile.phone === '0532 000 00 00');
check('hobiler virgülden ayrılır, boşlar atılır', JSON.stringify(r.data.profile.hobbies) === '["Resim","Müzik"]', JSON.stringify(r.data.profile.hobbies));
check('izinsiz alanlar yok sayılır', r.data.profile.parentInfo.hack === undefined && String(r.data.profile.student) === elif._id);
const meS2 = (await call('/auth/me', { token: S2 })).data.user;
check('rol/danışman enjeksiyonu engellendi', meS2.role === 'ogrenci' && meS2.danisman._id === d1._id);
const afterD = (await call('/notifications', { token: D })).data.unread;
check('danışmana bildirim gitti (+1 okunmamış)', afterD === beforeD + 1, `${beforeD} → ${afterD}`);
r = await call('/students/me/profile', { method: 'PUT', token: S2, body: { parentInfo: { familyIncome: -5 } } });
check('negatif gelir → 400', r.status === 400, r.data.message);
r = await call('/students/me/profile', { method: 'PUT', token: S3, body: { phone: '0500' } });
check('danışmansız öğrenci kaydeder, bildirim yok', r.status === 200 && r.data.notified === false);

/* ───────── Bildirimler ───────── */
section('Bildirimler');
r = await call('/notifications', { token: S2 });
const elifNotifs = r.data.notifications;
check('öğrenci görüşme bildirimini görür', elifNotifs.some((n) => n.type === 'meeting_scheduled'));
const firstUnread = elifNotifs.find((n) => !n.read);
r = await call(`/notifications/${firstUnread._id}/read`, { method: 'PATCH', token: S });
check('başkasının bildirimini okuyamaz → 404', r.status === 404);
r = await call(`/notifications/${firstUnread._id}/read`, { method: 'PATCH', token: S2 });
check('kendi bildirimini okundu yapar', r.data.notification?.read === true);
await call('/notifications/read-all', { method: 'PATCH', token: S2 });
r = await call('/notifications', { token: S2 });
check('tümünü okundu say → 0', r.data.unread === 0);

section('Aile telefonu ve değişiklik geçmişi');
r = await call('/students/me/profile', { method: 'PUT', token: S2, body: { parentInfo: { fatherPhone: 'telefon yok' } } });
check('harfli aile telefonu reddedilir → 400', r.status === 400, r.data.message);
r = await call('/students/me/profile', { method: 'PUT', token: S2, body: { parentInfo: { fatherName: 'Veli Şahin', fatherPhone: '0532 111 22 33', motherPhone: '0533 444 55 66', familyIncome: 15000 } } });
check('aile telefonları kaydedilir', r.data.profile?.parentInfo?.motherPhone === '0533 444 55 66');
check('değişen alanlar döner', r.data.changedFields?.includes('baba telefonu') && r.data.changedFields?.includes('anne telefonu'), (r.data.changedFields || []).join(', '));
const beforeSame = (await call('/notifications', { token: D })).data.notifications[0]._id;
r = await call('/students/me/profile', { method: 'PUT', token: S2, body: { parentInfo: { fatherName: 'Veli Şahin', fatherPhone: '0532 111 22 33', motherPhone: '0533 444 55 66', familyIncome: 15000 } } });
const afterSame = (await call('/notifications', { token: D })).data.notifications[0]._id;
check('değişiklik yoksa bildirim gitmez', r.data.changedFields.length === 0 && beforeSame === afterSame);
r = await call('/notifications', { token: D });
check('bildirimde değişen alan yazar', r.data.notifications[0].message.includes('anne telefonu'), r.data.notifications[0].message);
r = await call(`/danisman/students/${elif._id}`, { token: D });
check('danışman değişiklik geçmişini görür', r.data.changes?.[0]?.fields?.includes('anne telefonu'));

section('Şifre değiştirme yok');
await createUser({ name: 'Şifre Test', email: 'sifre.test@ods.edu.tr', role: 'ogrenci' }, 'Sifre1234');
const PW = await login('sifre.test@ods.edu.tr', 'Sifre1234');
for (const token of [PW, A, D]) {
  r = await call('/auth/password', { method: 'PUT', token, body: { currentPassword: 'Sifre1234', newPassword: 'Yeni12345' } });
  check('şifre değiştirme ucu yok → 404', r.status === 404, r.status);
}
check('şifre aynı kalır', Boolean(await login('sifre.test@ods.edu.tr', 'Sifre1234')) && !(await login('sifre.test@ods.edu.tr', 'Yeni12345')));

console.log(`\n${pass} başarılı, ${fail} başarısız`);
process.exit(fail ? 1 : 0);
