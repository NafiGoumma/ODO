// Faz 3 — Bölüm başkanı Danışman Paneli ↔ Yönetici Paneli geçişi (Adım 36): şifre sorulmaz, başkanlık veritabanından
// denetlenir, aynı süre politikasıyla yeni oturum anahtarı verilir, geçiş denetim kaydına yazılır.
import { call, check, db, DEMO, HEAD, login, section, summary } from './lib.mjs';

const d = await db();
const users = d.collection('users');
const head = await users.findOne({ email: HEAD });
const switchTo = (as, token) => call('/auth/switch-role', { method: 'POST', body: { as }, token });
const claims = (t) => JSON.parse(Buffer.from(t.split('.')[1], 'base64url').toString());

section('Bölüm başkanı: danışman oturumundan yönetici paneline ve geri');
const asAdvisor = await login(HEAD, DEMO, 'danisman');
let me = await call('/auth/me', { token: asAdvisor });
check('danışman oturumunda geçiş düğmesi açık (canSwitch)', me.data.user.role === 'danisman' && me.data.user.canSwitch === true);
let r = await switchTo('admin', asAdvisor);
check('yönetici paneline geçiş: yeni anahtar, rol yönetici', r.status === 200 && Boolean(r.data.token) && r.data.user.role === 'admin' && r.data.user.canSwitch === true, r.data);
const asAdmin = r.data.token;
check('yeni anahtar aynı süre politikasıyla', claims(asAdmin).exp - claims(asAdmin).iat === claims(asAdvisor).exp - claims(asAdvisor).iat && claims(asAdmin).as === 'admin');
check('yönetici sayfaları açılır', (await call('/admin/home', { token: asAdmin })).status === 200);
r = await switchTo('danisman', asAdmin);
check('danışman paneline geri geçiş', r.status === 200 && r.data.user.role === 'danisman' && !claims(r.data.token).as);
const back = r.data.token;
check('danışman anahtarıyla yönetici sayfası 403, danışman sayfası 200', (await call('/admin/home', { token: back })).status === 403 && (await call('/danisman/my-students', { token: back })).status === 200);
const logs = await d.collection('auditlogs').find({ action: 'auth.switch_role', actor: head._id }).sort({ at: 1, _id: 1 }).toArray();
check('iki geçiş denetim kaydında (nereden → nereye)', logs.length === 2 && logs[0].meta.from === 'danisman' && logs[0].meta.to === 'admin' && logs[1].meta.from === 'admin' && logs[1].meta.to === 'danisman', logs.map((l) => l.meta));

section('Yetki ve doğrulama');
const advisor = await login('danisman@ods.edu.tr');
const student = await login('ogrenci@ods.edu.tr');
check('başkan olmayan danışmanda düğme kapalı', (await call('/auth/me', { token: advisor })).data.user.canSwitch === false);
check('başkan olmayan danışman geçemez (403)', (await switchTo('admin', advisor)).status === 403);
check('öğrenci geçemez (403)', (await switchTo('danisman', student)).status === 403 && (await switchTo('admin', student)).status === 403);
check('oturumsuz 401', (await call('/auth/switch-role', { method: 'POST', body: { as: 'admin' } })).status === 401);
check('geçersiz hedef 400', (await switchTo('ogrenci', asAdvisor)).status === 400 && (await call('/auth/switch-role', { method: 'POST', body: {}, token: asAdvisor })).status === 400);
check('silme yok (405)', (await call('/auth/switch-role', { method: 'DELETE', token: asAdvisor })).status === 405);

section('Başkanlık üniversite sisteminde kalkınca');
await users.updateOne({ _id: head._id }, { $unset: { headOfDepartment: '' } });
check('açık yönetici oturumu bir sonraki istekte reddedilir (401)', (await call('/admin/home', { token: asAdmin })).status === 401);
check('yönetici paneline geçiş reddedilir (403)', (await switchTo('admin', asAdvisor)).status === 403);
check('danışman oturumunda düğme kapanır', (await call('/auth/me', { token: asAdvisor })).data.user.canSwitch === false);
check('danışman olarak çalışmaya devam eder', (await call('/danisman/my-students', { token: asAdvisor })).status === 200);
await users.updateOne({ _id: head._id }, { $set: { headOfDepartment: head.headOfDepartment } });
check('başkanlık geri gelince geçiş yeniden açılır', (await switchTo('admin', asAdvisor)).status === 200);

await summary();
