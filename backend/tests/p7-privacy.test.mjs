// P7: bölüm başkanlığı yetkisi, öğrenci dosyasının görünürlüğü, denetim kaydı, KVKK aydınlatma onayı
import { HEAD, assignAdvisor, call, check, createUser, headLogin, makeHead, section, login, db, summary } from './lib.mjs';

const d = await db();
const users = d.collection('users');
const logs = d.collection('auditlogs');

const A = await headLogin();
const D = await login('danisman@ods.edu.tr');
const DM = await login('s.aydin@ods.edu.tr');
const S = await login('ogrenci@ods.edu.tr');
const u = (email) => users.findOne({ email });
const head = await u(HEAD);
const ali = await u('ogrenci@ods.edu.tr');
const can = await u('ogrenci3@ods.edu.tr');
const count = (q) => logs.countDocuments(q);

// Ali'nin profiline hassas alanların hepsini koy (alan politikası testi için)
await d.collection('studentprofiles').updateOne({ student: ali._id }, { $set: { address: 'Test Sk. No:1 Selçuklu/Konya', emergencyContact: { name: 'Fatma Demir', relation: 'Anne', phone: '0536 774 09 51' } } });

section('Yönetici yalnızca bölüm başkanıdır');
let r = await call('/auth/me', { token: A });
check('aynı hesap: yönetici oturumu bölümüyle döner', r.data.user.role === 'admin' && r.data.user.assignment?.label === 'Bölüm Başkanı' && Boolean(r.data.user.department?.name), r.data.user.role);
check('kayıtta rol "danisman" olarak kalır', (await users.findOne({ _id: head._id })).role === 'danisman');
const asAdvisor = await login(HEAD);
check('"Danışman" olarak girince yönetici uçları kapalı, danışman uçları açık', (await call('/admin/home', { token: asAdvisor })).status === 403 && (await call('/danisman/my-students', { token: asAdvisor })).status === 200);
check('yönetici oturumunda danışman uçları kapalı', (await call('/danisman/my-students', { token: A })).status === 403);
r = await call('/auth/login', { method: 'POST', body: { email: 'danisman@ods.edu.tr', password: 'Demo1234', role: 'admin' } });
check('başkan olmayan danışman yönetici olarak giremez (403)', r.status === 403 && !r.data.token, r.status);
for (const email of ['admin@ods.edu.tr', 'dekan@ods.edu.tr', 'rektor@ods.edu.tr']) check(`${email}: demo veride yok`, !(await u(email)));
await createUser({ name: 'Eski Üniversite Yöneticisi', email: 'eski.yonetici@ods.edu.tr', role: 'admin' });
r = await call('/auth/login', { method: 'POST', body: { email: 'eski.yonetici@ods.edu.tr', password: 'Demo1234', role: 'admin' } });
check('eski üniversite yöneticisi hesabı oturum açamaz (401)', r.status === 401 && !r.data.token, r.data.message);
const other = await users.findOne({ role: 'ogrenci', department: { $ne: head.department }, isActive: { $ne: false } });
check('başka bölümün öğrencisi görülemez → 404', (await call(`/admin/directory/${other._id}`, { token: A })).status === 404);
r = await call(`/danisman/students/${can._id}`, { token: DM });
check('danışman kendi öğrencisi olmayanı göremez → 404', r.status === 404);

section('Görünürlük');
r = await call(`/admin/directory/${ali._id}`, { token: A });
check('yönetim dosyasında ham profil, belge ve acil durum kişisi yok', r.status === 200 && !('profile' in r.data) && !('documents' in r.data) && !/emergencyContact|restrictedFields/.test(JSON.stringify(r.data)));
r = await call(`/danisman/students/${ali._id}`, { token: D });
check('danışman öğrencisinin veli telefonlarını, adresini ve acil durum kişisini görür', r.data.profile.parentInfo.fatherPhone === '0532 410 22 18' && r.data.profile.address && r.data.profile.emergencyContact?.phone);
r = await call('/students/me/profile', { token: S });
check('öğrenci kendi profilini tam görür', r.data.profile.parentInfo.motherPhone === '0536 774 09 51' && r.data.profile.address);

section('Başkanlık kalkınca erişim anında kesilir');
await users.updateOne({ _id: head._id }, { $unset: { headOfDepartment: '' } });
check('açık yönetici oturumu → 401', (await call('/admin/home', { token: A })).status === 401);
r = await call('/auth/login', { method: 'POST', body: { email: HEAD, password: 'Demo1234', role: 'admin' } });
check('yönetici olarak giriş reddedilir; danışman olarak sürer', r.status === 403 && Boolean(await login(HEAD)), r.status);
await users.updateOne({ _id: head._id }, { $set: { headOfDepartment: head.headOfDepartment } });
check('başkanlık dönünce erişim döner', (await call('/admin/home', { token: A })).status === 200);

section('KVKK aydınlatma metni');
r = await call('/meta/privacy-notice');
const version = r.data.version;
check('aydınlatma metni taslak olduğu açıkça belirtilerek sunulur', r.status === 200 && /taslak/i.test(r.data.status) && r.data.sections.length >= 5);
const C = await login('ogrenci3@ods.edu.tr', undefined, undefined, { keepGate: true });
// Faz 4: karar vermemiş öğrenci önce KVKK kapısından geçer (aydınlatma + açık rızalar)
r = await call('/students/me/profile', { token: C });
check('karar vermeyen öğrenci kapıda: 428 CONSENT_REQUIRED ve bekleyen metinler', r.status === 428 && r.data.code === 'CONSENT_REQUIRED' && r.data.pending.includes('aydinlatma') && r.data.pending.includes('acik_riza_danismanlik'), r.data);
check('oturum bilgisi açık; bekleyen metinler listelenir', (await call('/auth/me', { token: C })).data.user.consentPending.length === 4);
r = await call('/students/me/profile', { method: 'PUT', token: C, body: { phone: '0555 111 22 33' } });
check('karardan önce kayıt → 428', r.status === 428 && r.data.code === 'CONSENT_REQUIRED');
r = await call('/students/me/review', { method: 'POST', token: C });
check('karardan önce dönem onayı da → 428', r.status === 428);
r = await call('/consents/me', { method: 'POST', token: C, body: { decisions: { aydinlatma: false } } });
check('aydınlatma kabul edilmeden geçilemez → 400', r.status === 400);
r = await call('/consents/me', { method: 'POST', token: C, body: { decisions: { aydinlatma: true, acik_riza_danismanlik: true, acik_riza_ozel_nitelikli: true, iletisim: true } } });
check('kararlar kaydedilir; bekleyen kalmaz', r.status === 200 && r.data.pending.length === 0, r.data.pending);
r = await call('/students/me/privacy-notice', { method: 'POST', token: C, body: { version: 'eski' } });
check('eski uç: eski sürüm onayı reddedilir → 400', r.status === 400);
r = await call('/students/me/privacy-notice', { method: 'POST', token: C, body: { version } });
const canNow = await u('ogrenci3@ods.edu.tr');
check('aydınlatma onayı sürüm ve tarihle kaydedilir', r.status === 200 && canNow.privacyNotice?.version === version && canNow.privacyNotice.acceptedAt && canNow.consents?.aydinlatma?.version === version);
r = await call('/students/me/profile', { method: 'PUT', token: C, body: { phone: '0555 111 22 33' } });
check('kapıdan sonra kayıt başarılı', r.status === 200);

section('Denetim kaydı');
const elif = await u('ogrenci2@ods.edu.tr');
const before = await count({ action: 'profile.view', targetId: elif._id });
await call(`/admin/directory/${elif._id}`, { token: A });
check('yönetimin profil görüntülemesi tek kayıt üretir', (await count({ action: 'profile.view', targetId: elif._id })) === before + 1);
await call(`/admin/directory/${elif._id}`, { token: A });
check('30 sn içinde aynı kişinin aynı profili tekrar açması yeni kayıt üretmez', (await count({ action: 'profile.view', targetId: elif._id })) === before + 1);
const second = await users.findOne({ role: 'danisman', department: head.department, _id: { $ne: head._id } });
const BB = await makeHead(second);
await call(`/admin/directory/${elif._id}`, { token: BB });
check('başka bir yöneticinin görüntülemesi ayrı kaydedilir', (await count({ action: 'profile.view', targetId: elif._id })) === before + 2);
const last = await logs.find({ action: 'profile.view', targetId: elif._id, actor: head._id }).sort({ at: -1 }).limit(1).next();
check('kayıtta kim, rol, ne, hangi kayıt, zaman ve IP var', String(last.actor) === String(head._id) && last.actorRole === 'admin' && last.targetType === 'User' && last.at && last.ip);
const b2 = await count({ action: 'profile.view', actor: (await u('danisman@ods.edu.tr'))._id });
await call(`/danisman/students/${elif._id}`, { token: D });
check('danışmanın profil görüntülemesi de kaydedilir', (await count({ action: 'profile.view', actor: (await u('danisman@ods.edu.tr'))._id })) === b2 + 1);
const upd = await logs.findOne({ action: 'profile.update', actor: canNow._id });
check('profil güncellemesi alan ADLARIYLA kaydedilir, değerleri yazılmaz', upd && Array.isArray(upd.meta.fields) && !JSON.stringify(upd.meta).includes('0555'));
check('KVKK kararları denetim kaydında (consent.update) ve eski onay ucu (privacy.accept)', (await count({ action: 'consent.update', targetId: can._id })) >= 1 && (await count({ action: 'privacy.accept', targetId: can._id })) >= 1);
r = await assignAdvisor(A, can._id, (await u('danisman@ods.edu.tr'))._id);
const hist = await d.collection('advisorassignments').find({ studentId: can._id }).sort({ validFrom: -1 }).toArray();
check('danışman değişikliği atama tarihçesine yazılır (nedeniyle)', r.status === 200 && hist[0]?.status === 'active' && /üniversite/i.test(hist[0].assignmentReason || ''), hist[0]);
const allMeta = await logs.find({}).project({ meta: 1 }).toArray();
check('hiçbir meta alanında telefon/adres/gelir değeri yok', !allMeta.some((l) => /\d{3} \d{3} \d{2} \d{2}|Konya|familyIncome|privateNote/.test(JSON.stringify(l.meta || {}))));
check('görüntülemeler veritabanında durur, yönetim ekranında listelenmez', (await call('/admin/audit', { token: A })).status === 404 && (await call('/admin/operations', { token: D })).status === 403);
const any = await logs.findOne({});
r = await call(`/admin/audit/${any._id}`, { method: 'DELETE', token: A });
check('denetim kaydını silme kapalı (405)', r.status === 405 && (await logs.countDocuments({ _id: any._id })) === 1);

await summary();
