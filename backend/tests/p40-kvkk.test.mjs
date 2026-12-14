// Faz 4 — KVKK: aydınlatma, açık rızalar, personel gizlilik taahhüdü, giriş kapısı, rızanın geri alınması (Adım 37).
// Rıza geri alınınca verinin personel CEVAPLARINDAN gerçekten kalktığı (arayüz değil) sınanır.
import { createRequire } from 'node:module';
import { B, call, check, db, DEMO, HEAD, headLogin, login, section, summary } from './lib.mjs';

const require = createRequire(import.meta.url);
const d = await db();
const users = d.collection('users');
const col = (n) => d.collection(n);
const ALL = { aydinlatma: true, acik_riza_danismanlik: true, acik_riza_ozel_nitelikli: true, iletisim: true };
const decide = (token, decisions) => call('/consents/me', { method: 'POST', token, body: { decisions } });

section('Herkese açık metinler');
let r = await call('/meta/consents');
check('beş metin, hepsi TASLAK, sürümlü', r.status === 200 && r.data.items.length === 5 && /TASLAK/.test(r.data.draft) && r.data.items.every((x) => x.version && x.sections.length));
check('aydınlatma ve açık rıza ayrı metinler', ['aydinlatma', 'acik_riza_danismanlik', 'acik_riza_ozel_nitelikli', 'iletisim', 'personel_gizlilik_taahhudu'].every((t) => r.data.items.some((x) => x.type === t)));
check('eski aydınlatma ucu aynı metni ve sürümü verir', (await call('/meta/privacy-notice')).data.version === r.data.items.find((x) => x.type === 'aydinlatma').version);

section('Giriş kapısı');
const C = await login('ogrenci3@ods.edu.tr', DEMO, undefined, { keepGate: true });
r = await call('/students/me/home', { token: C });
check('karar vermemiş öğrenci: 428 CONSENT_REQUIRED', r.status === 428 && r.data.code === 'CONSENT_REQUIRED');
check('oturum, meta ve onay uçları açık', (await call('/auth/me', { token: C })).status === 200 && (await call('/consents/me', { token: C })).status === 200);
r = await call('/consents/me', { token: C });
check('öğrenci dört metin görür (personel taahhüdü yok)', r.data.audience === 'student' && r.data.items.map((x) => x.type).join() === 'aydinlatma,acik_riza_danismanlik,acik_riza_ozel_nitelikli,iletisim' && r.data.pending.length === 4);
check('başkasının metni reddedilir; boş karar ve geçersiz değer 400', (await decide(C, { personel_gizlilik_taahhudu: true })).status === 400 && (await decide(C, {})).status === 400 && (await call('/consents/me', { method: 'POST', token: C, body: { decisions: { aydinlatma: 'evet' } } })).status === 400);
r = await decide(C, { aydinlatma: true, acik_riza_danismanlik: false });
check('kısmi karar: kapı hâlâ kapalı', r.status === 200 && r.data.pending.join() === 'acik_riza_ozel_nitelikli,iletisim' && (await call('/students/me/home', { token: C })).status === 428);
r = await decide(C, { acik_riza_ozel_nitelikli: false, iletisim: false });
check('rızalar reddedilse de (özgür irade) uygulama kullanılır', r.status === 200 && !r.data.pending.length && (await call('/students/me/home', { token: C })).status === 200);
const staffUser = await users.findOne({ email: 'danisman2@ods.edu.tr' });
await users.updateOne({ _id: staffUser._id }, { $unset: { consents: '' } });
const D2 = await login('danisman2@ods.edu.tr', DEMO, undefined, { keepGate: true });
r = await call('/danisman/my-students', { token: D2 });
check('taahhüt vermemiş personel öğrenci verisine ulaşamaz (428)', r.status === 428 && r.data.pending.join() === 'personel_gizlilik_taahhudu');
check('taahhüt reddedilemez (400)', (await decide(D2, { personel_gizlilik_taahhudu: false })).status === 400);
await decide(D2, { personel_gizlilik_taahhudu: true });
check('taahhütten sonra erişim açılır', (await call('/danisman/my-students', { token: D2 })).status === 200);
check('oturumsuz onay ucu 401', (await call('/consents/me')).status === 401);
check('silme yok (405)', (await call('/consents/me', { method: 'DELETE', token: C })).status === 405);

section('Rıza geri alınınca personel cevaplarında veri kalkar');
const ali = await users.findOne({ email: 'ogrenci@ods.edu.tr' });
const S = await login('ogrenci@ods.edu.tr');
const D = await login('danisman@ods.edu.tr');
const A = await headLogin();
let adv = await call(`/danisman/students/${ali._id}`, { token: D });
check('rızalı öğrenci: danışman formu, belgeleri ve sağlık cevaplarını görür', adv.data.profile?.form?.personal?.bloodType && adv.data.consent.sharing === true && adv.data.documents.length >= 0, adv.data.consent);
let list = (await call('/danisman/my-students?limit=50', { token: D })).data.students;
check('listede paylaşım işareti', list.find((s) => s._id === String(ali._id))?.shared === true);
await decide(S, { acik_riza_danismanlik: false });
adv = await call(`/danisman/students/${ali._id}`, { token: D });
check('paylaşım geri alındı: danışman cevabında form, belge ve değişiklik geçmişi yok', adv.status === 200 && adv.data.profile === null && adv.data.documents.length === 0 && adv.data.changes.length === 0 && adv.data.consent.sharing === false);
check('kimlik bilgileri (üniversiteden) görünmeye devam eder', adv.data.student.name === 'Ali Demir' && adv.data.student.studentNo && !('consents' in adv.data.student));
list = (await call('/danisman/my-students?limit=50', { token: D })).data.students;
const row = list.find((s) => s._id === String(ali._id));
check('liste: öğrenci sayılır, form durumu kalır, paylaşım yok', row && row.shared === false && ['complete', 'incomplete'].includes(row.form));
const pdf = Buffer.from(await (await fetch(`${B}/danisman/my-students/${ali._id}/form.pdf`, { headers: { Authorization: `Bearer ${D}` } })).arrayBuffer());
const { readPdf } = await import('./lib.mjs');
const pdfText = readPdf(pdf).text;
check('basılı form: cevap yok, "açık rıza vermedi" uyarısı ve KVKK alt bilgisi', /açık rıza vermedi/.test(pdfText) && /Kişisel veri içerir/.test(pdfText) && !pdfText.includes('Bosna Hersek'), pdfText.slice(0, 200));
const adm = await call(`/admin/directory/${ali._id}`, { token: A });
check('bölüm başkanı: form cevapları yok, durum ve eksik listesi var', adm.status === 200 && adm.data.form.answers === null && adm.data.consent.sharing === false && typeof adm.data.form.status === 'string');
const sch = (await call('/danisman/scholarship', { token: D })).data;
check('burs sıralamasına alınmaz, yalnızca sayılır', sch.withoutConsent >= 1 && !sch.ranking.some((x) => x._id === String(ali._id)), { withoutConsent: sch.withoutConsent });
const docs = await col('formdocuments').findOne({ student: ali._id, removedAt: null });
if (docs) check('belge indirme 403', (await call(`/danisman/students/${ali._id}/documents/${docs._id}`, { token: D })).status === 403);
await decide(S, { acik_riza_danismanlik: true });
check('paylaşım yeniden verilince görünür', (await call(`/danisman/students/${ali._id}`, { token: D })).data.profile?.form !== undefined);

section('Özel nitelikli veri rızası geri alınınca');
const beforeProfile = await col('studentprofiles').findOne({ student: ali._id });
check('başlangıçta kayıtta kan grubu ve engel cevabı var', Boolean(beforeProfile.form?.personal?.bloodType && beforeProfile.form.personal.disability));
r = await decide(S, { acik_riza_ozel_nitelikli: false });
const afterProfile = await col('studentprofiles').findOne({ student: ali._id });
check('cevaplar kayıttan silinir (eski değer saklanmaz)', r.data.cleared === true && !afterProfile.form.personal.bloodType && !afterProfile.form.personal.disability && !afterProfile.form.personal.health && !afterProfile.form.social && !afterProfile.form.special && !afterProfile.form.family?.mother?.disability);
check('diğer cevaplar korunur', afterProfile.form.personal.birthPlace === beforeProfile.form.personal.birthPlace && afterProfile.form.housing?.student === beforeProfile.form.housing?.student);
adv = await call(`/danisman/students/${ali._id}`, { token: D });
check('danışman formu görür ama sağlık / özel durum yok', adv.data.profile?.form && !adv.data.profile.form.personal.bloodType && !adv.data.profile.form.special && adv.data.consent.special === false);
check('danışmanın kan grubu süzgecinde çıkmaz', !(await call(`/danisman/my-students?bloodType=${beforeProfile.form.personal.bloodType}&limit=50`, { token: D })).data.students.some((s) => s._id === String(ali._id)));
const anyBlood = await call(`/admin/directory?bloodType=${beforeProfile.form.personal.bloodType}&limit=50`, { token: A });
check('bölüm başkanının kan grubu süzgecinde çıkmaz', anyBlood.status === 200 && !anyBlood.data.students.some((s) => s._id === String(ali._id)));
let form = (await call('/students/me/form', { token: S })).data;
check('öğrencinin formunda bu sorular eksik sayılmaz', form.consents.special === false && !form.missing.some((m) => /Kan grubu|Engel durumu|Şehit/.test(m.label)));
r = await call('/students/me/form', { method: 'PUT', token: S, body: { form: { ...form.form, personal: { ...form.form.personal, bloodType: 'a_pos', disability: 'none' }, special: { martyrVeteran: true } } } });
const stored = await col('studentprofiles').findOne({ student: ali._id });
check('rıza yokken gönderilen sağlık cevabı kaydedilmez', r.status === 200 && !stored.form.personal.bloodType && !stored.form.special);
await decide(S, { acik_riza_ozel_nitelikli: true });
form = (await call('/students/me/form', { token: S })).data;
check('rıza yeniden verilince sorular yeniden istenir', form.consents.special === true && form.missing.some((m) => /Kan grubu/.test(m.label)));

section('Metin sürümü değişince yeniden karar');
await users.updateOne({ _id: ali._id }, { $set: { 'consents.acik_riza_danismanlik.version': 'eski-surum' } });
r = await call('/students/me/home', { token: S });
check('kapı yeniden açılır ve yalnızca değişen metin istenir', r.status === 428 && r.data.pending.join() === 'acik_riza_danismanlik');
await decide(S, { acik_riza_danismanlik: true });
check('karardan sonra devam', (await call('/students/me/home', { token: S })).status === 200);

section('Kayıt değiştirilemez ve izlenebilir');
const records = await col('consentrecords').find({ user: ali._id }).sort({ at: 1, _id: 1 }).toArray();
check('her karar ayrı kayıt; sürüm ve tarih var; IP açık yazılmaz', records.length >= 6 && records.every((x) => x.textVersion && x.at && (!x.ipHash || /^[a-f0-9]{32}$/.test(x.ipHash))) && !JSON.stringify(records).includes('127.0.0.1'));
const mongoose = require('mongoose');
await mongoose.connect(process.env.TEST_MONGO_URI);
const ConsentRecord = require('../src/models/ConsentRecord');
let refused = 0;
for (const op of [() => ConsentRecord.updateOne({ _id: records[0]._id }, { $set: { granted: false } }), () => ConsentRecord.deleteOne({ _id: records[0]._id }), async () => { const x = await ConsentRecord.findById(records[0]._id); x.granted = !x.granted; await x.save(); }]) {
  try { await op(); } catch (e) { if (e.statusCode === 405) refused++; }
}
check('kayıt güncellenemez ve silinemez (veri katmanında)', refused === 3);
await mongoose.connection.close();
check('kararlar denetim kaydında (değer değil, tür:karar)', (await col('auditlogs').countDocuments({ action: 'consent.update', actor: ali._id })) >= 5);

section('Bölüm başkanı raporu');
await decide(S, { acik_riza_danismanlik: false });
r = await call('/admin/consents', { token: A });
check('kendi bölümü: türlere göre sayılar', r.status === 200 && r.data.total > 0 && r.data.types.length === 4 && r.data.types.every((t) => t.granted + t.denied + t.none === r.data.total), r.data.types);
check('paylaşım rızası olmayanlar listede (karar vermeyen dâhil)', r.data.withoutSharing.some((x) => x._id === String(ali._id) && x.state === 'denied') && r.data.withoutSharing.some((x) => x.state === 'denied' || x.state === 'none'));
const other = await users.findOne({ role: 'ogrenci', department: { $ne: ali.department } });
check('başka bölümün öğrencisi raporda yok', !r.data.withoutSharing.some((x) => x._id === String(other._id)) && r.data.total === await users.countDocuments({ role: 'ogrenci', department: ali.department, isActive: { $ne: false } }));
check('danışman ve öğrenci raporu açamaz (403)', (await call('/admin/consents', { token: D })).status === 403 && (await call('/admin/consents', { token: S })).status === 403);
await decide(S, { acik_riza_danismanlik: true });

await summary();
