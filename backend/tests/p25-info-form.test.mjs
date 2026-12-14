// Öğrenci Bilgi Formu: taslak, koşullu zorunlu alanlar, gönderme, eski alanlara aktarım, burs puanı, belgeler ve gizlilik.
import zlib from 'node:zlib';
import { B, call, check, db, login, section, summary, unassign, headLogin } from './lib.mjs';

const S = await login('ogrenci@ods.edu.tr');
const S2 = await login('ogrenci2@ods.edu.tr');
const S3 = await login('ogrenci3@ods.edu.tr', undefined, undefined, { keepGate: true }); // KVKK kararı vermemiş: kayıt 428
// Danışmanı olmayan (kural dışı kalmış) kayıtta da ekranlar bozulmamalı
await unassign((await (await db()).collection('users').findOne({ email: 'ogrenci3@ods.edu.tr' }))._id);
const D = await login('danisman@ods.edu.tr');
const D2 = await login('danisman2@ods.edu.tr');
const A = await headLogin();
const d = await db();
const col = (n) => d.collection(n);
const user = (email) => col('users').findOne({ email });
const elif = await user('ogrenci2@ods.edu.tr');
const advisor = await user('danisman@ods.edu.tr');
const get = (token = S2) => call('/students/me/form', { token });
const put = (form, token = S2) => call('/students/me/form', { method: 'PUT', token, body: { form } });
const submit = (form, token = S2, declaration = true) => call('/students/me/form/submit', { method: 'POST', token, body: { form, declaration } });
const missingSteps = (r) => [...new Set(r.data.missing.map((m) => m.step))].join();

const FULL = {
  personal: { birthPlace: 'Konya', birthDate: '2005-04-12', gender: 'female', educationType: 'normal', phone: '0555 123 45 67', email: 'elif@ornek.edu.tr', address: 'Selçuklu, Konya', health: false, disability: 'none', bloodType: 'a_pos', tcNo: '10000001234', previousSchool: 'Meram Lisesi' },
  family: {
    mother: { name: 'Ayşe Şahin', alive: true, education: 'high_school', occupation: 'Ev Hanımı', disability: 'none', phone: '0555 111 11 11', workplace: 'Çalışmıyor', insured: false, income: 0 },
    father: { name: 'Veli Şahin', alive: true, education: 'bachelor', occupation: 'Memur', disability: 'with_report', phone: '0555 222 22 22', workplace: 'Belediye', insured: true, income: 30000 },
    together: true, siblings: { total: 3, university: 1, highSchool: 1, primary: 0 }, supported: 5, city: 'Konya', address: 'Karatay, Konya', homePhone: '0332 000 00 00', assets: ['car'],
  },
  housing: { student: 'kyk', studentCost: 1200, family: 'rented', familyRent: 9000 },
  financial: { incomeBand: 'wage_0_1', earners: 1, familySupports: 'partly', expenses: 6000, works: false, hasScholarship: true, institution: 'kyk', scholarshipType: 'loan', scholarshipAmount: 3000 },
  social: { careDependent: false, disabledMember: true, disabledSibling: false, chronicIllness: false },
  special: { stateCare: false, martyrVeteran: false, disaster: true },
};
const clone = (x) => JSON.parse(JSON.stringify(x));

section('Boş form ve ön doldurma');
let r = await get();
check('form yoksa "başlanmadı"; hesap bilgileri gelir', r.status === 200 && r.data.status === 'new' && r.data.account.name === elif.name && r.data.account.studentNo === elif.studentNo && r.data.account.department, r.data.account);
check('e-posta hesaptan önerilir', r.data.form.personal?.email === elif.email);
check('eksikler adım numarasıyla', missingSteps(r) === '1,2,3,4,5,6,7' && r.data.missing.some((m) => m.label === 'Fotoğraf'), missingSteps(r));
check('Ana Sayfa: başlanmadı', (await call('/students/me/home', { token: S2 })).data.form.status === 'not_started');

section('Üniversiteden gelen alanlar');
{
  const account = await col('users').findOne({ _id: elif._id });
  r = await put({ personal: { gender: account.gender === 'male' ? 'female' : 'male', educationType: account.educationType === 'second' ? 'normal' : 'second', email: 'baska@ornek.edu.tr', birthPlace: 'Konya' } });
  check('öğrencinin gönderdiği cinsiyet, öğretim türü ve e-posta yok sayılır', r.status === 200 && r.data.form.personal.gender === account.gender && r.data.form.personal.educationType === account.educationType && r.data.form.personal.email === account.email, r.data.form?.personal);
  await col('users').updateOne({ _id: elif._id }, { $unset: { gender: '' } });
  r = await get();
  check('üniversite cinsiyet göndermediyse alan boş ve eksik sayılır', r.data.form.personal.gender === undefined && r.data.missing.some((m) => m.label === 'Cinsiyet'), r.data.form.personal);
  r = await put({ personal: { gender: 'female', birthPlace: 'Konya' } });
  check('boş cinsiyeti öğrenci dolduramaz', r.status === 200 && r.data.form.personal.gender === undefined, r.data.form?.personal);
  await col('users').updateOne({ _id: elif._id }, { $set: { gender: account.gender } });
}

section('Taslak');
r = await put({ personal: { birthPlace: 'Konya', gender: 'female', unknownField: 'x' }, extra: { a: 1 } });
check('yarım taslak kaydedilir', r.status === 200 && r.data.status === 'draft' && r.data.savedAt && r.data.form.personal.birthPlace === 'Konya', r.data.message);
const stored = (await col('studentprofiles').findOne({ student: elif._id })).form;
check('bilinmeyen alanlar atılır', !('extra' in stored) && !('unknownField' in stored.personal));
check('Ana Sayfa: eksik; danışman sayfasında eksik', (await call('/students/me/home', { token: S2 })).data.form.status === 'incomplete' && (await call('/danisman/my-students/selection?form=incomplete', { token: D })).data.students.some((s) => s._id === String(elif._id)));
for (const [name, form] of [
  ['okuyan kardeş toplamı fazla', { family: { siblings: { total: 1, university: 1, highSchool: 1 } } }],
  ['gelecek doğum tarihi', { personal: { birthDate: '2099-01-01' } }],
  ['sözlükte olmayan seçenek', { personal: { disability: 'percent_40' } }],
  ['olmayan gelir dilimi', { financial: { incomeBand: 'band_1_2' } }],
  ['negatif tutar', { financial: { expenses: -5 } }],
]) {
  r = await put(form);
  check(`${name} → 400`, r.status === 400, r.data.message);
}

section('Koşullu zorunlu alanlar');
const gaps = async (form) => (await put(form)).data.missing.map((m) => m.label);
let g = await gaps({ ...clone(FULL), financial: { ...FULL.financial, works: true } });
check('çalışıyorsa tür ve gelir zorunlu', g.includes('Çalışma türü') && g.includes('Aylık kişisel gelir'));
g = await gaps({ ...clone(FULL), financial: { ...FULL.financial, hasScholarship: true, institution: 'other', scholarshipType: undefined } });
check('"Diğer" kurumda ad, bursta tür zorunlu', g.includes('Burs veren kurumun adı') && g.includes('Burs türü'));
g = await gaps({ ...clone(FULL), housing: { student: 'family_home', family: 'owned' } });
check('aile yanında ve aileye ait evde kira sorulmaz', !g.some((x) => /kira/i.test(x)));
const deadFather = clone(FULL);
deadFather.family.father = { name: 'Veli Şahin', alive: false, education: 'bachelor' };
delete deadFather.family.together;
g = await gaps(deadFather);
check('vefat eden ebeveynde engel ve "birlikte mi" sorulmaz', !g.some((x) => /Baba engel|birlikte/.test(x)), g);
g = await gaps({ ...clone(FULL), family: { ...FULL.family, together: false } });
check('birlikte değilse aile durumu zorunlu', g.includes('Aile durumu'));
const sp = await gaps({ ...clone(FULL), special: {} });
check('şehit/gazi ve yetiştirme yurdu soruları zorunlu; afet isteğe bağlı', sp.some((x) => /Şehit/.test(x)) && sp.some((x) => /koruma/.test(x)) && !sp.some((x) => /afet/i.test(x)), sp);
// Basılı formun bütün kutuları sorulur (03.12.2026)
const bare = clone(FULL);
for (const k of ['tcNo', 'previousSchool']) delete bare.personal[k];
for (const k of ['address', 'homePhone', 'assets']) delete bare.family[k];
for (const k of ['workplace', 'insured', 'income', 'phone']) delete bare.family.mother[k];
const bg = await gaps(bare);
check('kimlik no, önceki okul, aile adresi/telefonu, mal varlığı ve anne iş bilgileri zorunlu', ['T.C. kimlik numarası', 'Önceki mezun olduğunuz okul', 'Ailenin ev adresi', 'Ailenin telefon numarası', 'Ailenin sahip olduğu mal varlığı', 'Anne iş yerinin adı', 'Anne sosyal güvencesi', 'Anne aylık geliri', 'Anne telefonu'].every((l) => bg.includes(l)), bg);
const cond = await gaps({ ...clone(FULL), personal: { ...FULL.personal, health: true, disability: 'with_report' }, family: { ...FULL.family, father: { name: 'Veli Şahin', alive: false, education: 'bachelor' } } });
check('koşullu: hastalık adı, engel oranı ve türü, vefat yılı', ['Kronik hastalığın adı', 'Engel oranı', 'Engel türü', 'Baba vefat yılı'].every((l) => cond.includes(l)) && !cond.some((x) => /Baba (telefonu|iş yeri|aylık)/.test(x)), cond);
check('geçersiz T.C. kimlik numarası reddedilir', (await put({ ...clone(FULL), personal: { ...FULL.personal, tcNo: '123' } })).status === 400);
await put(FULL);

section('Kan grubu, ailenin yaşadığı il ve birden çok burs (02.12.2026)');
g = await gaps({ ...clone(FULL), personal: { ...FULL.personal, bloodType: undefined }, family: { ...FULL.family, city: undefined } });
check('kan grubu ve ailenin yaşadığı il zorunlu', g.includes('Kan grubu') && g.includes('Ailenin yaşadığı il'), g);
r = await put({ ...clone(FULL), personal: { ...FULL.personal, bloodType: 'xyz' } });
const storedBlood = (await call('/students/me/form', { token: S2 })).data.form;
check('geçersiz kan grubu kaydedilmez', r.status === 400 || !storedBlood.personal.bloodType || storedBlood.personal.bloodType !== 'xyz', r.status);
const MULTI = [{ institution: 'kyk', type: 'loan', amount: 3000 }, { institution: 'foundation', type: 'grant', amount: 2000 }, { institution: 'other', institutionOther: 'Köy Derneği', type: 'grant', amount: 500 }];
r = await put({ ...clone(FULL), financial: { ...FULL.financial, hasScholarship: true, institution: undefined, scholarshipType: undefined, scholarshipAmount: undefined, scholarships: MULTI } });
const multi = (await call('/students/me/form', { token: S2 })).data.form.financial;
check('üç burs kaydedilir; kurum, tür ve tutar satır satır', r.status === 200 && multi.scholarships.length === 3 && multi.scholarships[2].institutionOther === 'Köy Derneği' && multi.scholarships[1].amount === 2000, multi.scholarships);
check('eski tek burs alanları listeden türetilir (toplam tutar; karşılıksız varsa "karşılıksız")', multi.scholarshipAmount === 5500 && multi.scholarshipType === 'grant' && multi.institution === 'kyk' && multi.hasScholarship === true, multi);
r = await put({ ...clone(FULL), financial: { ...FULL.financial, hasScholarship: true, scholarships: [{ institution: 'kyk' }, { institution: 'other', type: 'grant' }] } });
check('eksik burs satırı: hangi bursun ne eksiği yazılır', r.data.missing.map((m) => m.label).includes('1. burs: Burs türü') && r.data.missing.some((m) => /2. burs: Burs veren kurumun adı/.test(m.label)), r.data.missing);
r = await put({ ...clone(FULL), financial: { ...FULL.financial, hasScholarship: true, scholarships: Array.from({ length: 9 }, () => ({ institution: 'kyk', type: 'loan', amount: 100 })) } });
check('en çok altı burs saklanır', (await call('/students/me/form', { token: S2 })).data.form.financial.scholarships.length === 6);
r = await put({ ...clone(FULL), financial: { ...FULL.financial, hasScholarship: false, scholarships: MULTI } });
check('"Bursum yok" denince liste temizlenir', !(await call('/students/me/form', { token: S2 })).data.form.financial.scholarships);
await put(FULL);

section('Gönderme');
r = await submit(FULL);
check('fotoğraf yokken gönderilemez', r.status === 400 && r.data.missing.some((m) => m.label === 'Fotoğraf'), r.data.message);
await col('users').updateOne({ _id: elif._id }, { $set: { photo: { version: 'test', updatedAt: new Date() } } });
r = await submit(FULL, S2, false);
check('beyan kutusu olmadan gönderilemez', r.status === 400 && r.data.missing.some((m) => m.label === 'Bilgilerin doğruluğu beyanı'));
const incomplete = clone(FULL);
delete incomplete.social.chronicIllness;
r = await submit(incomplete);
check('eksik alanla gönderilemez; eksik adım belirtilir', r.status === 400 && r.data.missing.some((m) => m.step === 5));
await col('studentprofiles').updateOne({ student: elif._id }, { $set: { 'parentInfo.familyIncome': 12345 } });
const notesBefore = await col('notifications').countDocuments({ recipient: advisor._id, type: 'profile_updated' });
r = await submit(FULL);
check('eksiksiz form gönderilir', r.status === 200 && r.data.status === 'submitted' && r.data.submittedAt && r.data.missing.length === 0, r.data.message);
check('danışmana "tamamladı" bildirimi', (await col('notifications').countDocuments({ recipient: advisor._id, type: 'profile_updated', message: /bilgi formunu tamamladı/ })) === 1 && (await col('notifications').countDocuments({ recipient: advisor._id, type: 'profile_updated' })) === notesBefore + 1);
check('Ana Sayfa ve danışman: tamamlandı', (await call('/students/me/home', { token: S2 })).data.form.status === 'complete' && (await call('/danisman/my-students/selection?form=complete', { token: D })).data.students.some((s) => s._id === String(elif._id)));

section('Eski alanlara aktarım ve burs puanı');
const p = await col('studentprofiles').findOne({ student: elif._id });
check('iletişim, barınma ve aile alanları', p.phone === FULL.personal.phone && p.housingType === 'dormitory' && p.familyHouseStatus === 'rented' && p.parentInfo.fatherName === 'Veli Şahin' && p.family.size === 5 && p.family.siblings === 3, p.parentInfo);
check('burs değerlendirme alanları', p.scholarship.dormType === 'state' && p.scholarship.familyStatus === 'together' && p.scholarship.universitySiblings === 1 && p.scholarship.schoolSiblings === 1 && p.scholarship.incomeStatus === 'kyk_loan', p.scholarship);
check('gelir dilimi seçilince eski sayısal gelir temizlenir', p.parentInfo.familyIncome === undefined || p.parentInfo.familyIncome === null, p.parentInfo.familyIncome);
const burs = (await call('/danisman/scholarship?count=0', { token: D })).data;
// 27.500 / 5 = 5.500 TL → asgari ücretin %19,6’sı: A=40 · B birlikte 0 · C aile kirada 6 + KYK 5 · D 4+2 · E kredi 7 · F not
const row = burs.ranking.find((x) => x._id === String(elif._id));
check('burs puanı formdan hesaplanır (dilim orta noktası / kişi)', row && row.missing.every((m) => m === 'Not ortalaması') && row.score >= 40 + 6 + 5 + 6 + 7 && row.formComplete, row);

section('Gönderildikten sonra düzenleme');
const changed = clone(FULL);
changed.housing = { student: 'rented', studentCost: 7000, family: 'owned' };
r = await put(changed);
check('her zaman düzenlenir; durum gönderilmiş kalır', r.status === 200 && r.data.status === 'submitted' && r.data.changedSections.join() === 'housing' && r.data.notified === true, r.data.changedSections);
check('değişiklik geçmişine bölüm adıyla, değersiz yazılır', Boolean(await col('profilechanges').findOne({ student: elif._id, fields: 'bilgi formu: barınma bilgisi', changes: [] })));
r = await put({ ...changed, personal: { ...changed.personal, address: '' } });
check('gönderilmiş formda zorunlu alan boşaltılamaz → 400', r.status === 400 && /Adres/.test(r.data.message), r.data.message);
r = await put(changed);
check('değişiklik yoksa bildirim ve geçmiş yazılmaz', r.status === 200 && r.data.changedSections.length === 0 && r.data.notified === false);
const updates = () => col('notifications').find({ recipient: advisor._id, sender: elif._id, type: 'profile_updated', message: /bilgi formunu güncelledi/ }).toArray();
r = await put({ ...changed, personal: { ...changed.personal, address: 'Meram, Konya' } });
let sent = await updates();
check('okunmamış güncelleme bildirimi tek kalır, bölümler birleşir', r.data.notified === true && sent.length === 1 && /barınma bilgisi, öğrenci bilgisi/.test(sent[0].message), sent.map((n) => n.message));
await col('notifications').updateOne({ _id: sent[0]._id }, { $set: { read: true } });
await put(changed);
sent = await updates();
check('okunduktan sonraki değişiklik yeni bildirim olur', sent.length === 2, sent.map((n) => n.message));

section('Belgeler');
const pdf = Buffer.from('%PDF-1.4\n1 0 obj << /Type /Catalog >> endobj\ntrailer << /Root 1 0 R >>\n%%EOF');
const docPost = (body, token = S2) => call('/students/me/documents', { method: 'POST', token, body });
check('belge türü zorunlu', (await docPost({ filename: 'gelir.pdf', data: pdf.toString('base64') })).status === 400);
check('PDF / JPG / PNG dışı reddedilir', (await docPost({ kind: 'income', filename: 'x.exe', data: Buffer.from('MZ-not-allowed').toString('base64') })).status === 400);
check('2 MB üstü reddedilir', [400, 413].includes((await docPost({ kind: 'income', filename: 'buyuk.pdf', data: Buffer.concat([pdf, Buffer.alloc(2 * 1024 * 1024)]).toString('base64') })).status));
r = await docPost({ kind: 'income', filename: 'gelir/../belgesi.pdf', data: pdf.toString('base64') });
const DOC = r.data.document?._id;
check('belge yüklenir; ad temizlenir', r.status === 201 && r.data.document.mime === 'application/pdf' && !r.data.document.filename.includes('/'), r.data.message);
check('listede görünür; dosya içeriği listede yok', (await get()).data.documents.length === 1 && !JSON.stringify((await get()).data.documents).includes('data'));
const file = async (path, token) => { const res = await fetch(B + path, { headers: { Authorization: `Bearer ${token}` } }); return { status: res.status, type: res.headers.get('content-type'), body: Buffer.from(await res.arrayBuffer()) }; };
let f = await file(`/students/me/documents/${DOC}/file`, S2);
check('öğrenci kendi belgesini açar', f.status === 200 && f.type === 'application/pdf' && f.body.equals(pdf));
f = await file(`/danisman/students/${elif._id}/documents/${DOC}`, D);
check('danışmanı belgeyi açar; denetim kaydı yazılır', f.status === 200 && f.body.equals(pdf) && (await col('auditlogs').countDocuments({ action: 'document.view', targetId: elif._id })) === 1);
check('başka öğrenci ve başka danışman açamaz → 404', (await file(`/students/me/documents/${DOC}/file`, S)).status === 404 && (await file(`/danisman/students/${elif._id}/documents/${DOC}`, D2)).status === 404);
check('yönetici açamaz → 403', (await file(`/danisman/students/${elif._id}/documents/${DOC}`, A)).status === 403);
r = await call(`/students/me/documents/${DOC}/remove`, { method: 'POST', token: S2, body: {} });
check('kaldırılan belge listeden düşer, kayıt silinmez', r.status === 200 && (await get()).data.documents.length === 0 && (await col('formdocuments').countDocuments({ _id: (await col('formdocuments').findOne({}))._id, removedAt: { $ne: null } })) === 1);
check('belge silinemez (405)', (await call(`/students/me/documents/${DOC}`, { method: 'DELETE', token: S2 })).status === 405);
const removed = await col('formdocuments').findOne({ student: elif._id });
check('kaldırılan belgenin dosyası saklanmaz, kayıt durur', removed && removed.removedAt && removed.data === undefined && removed.filename && removed.kind === 'income', Object.keys(removed || {}));

section('Gizlilik ve yetki');
r = await call(`/danisman/students/${elif._id}`, { token: D });
check('danışman formu (sağlık ve engel dâhil) görür', r.data.profile.form?.personal?.disability === 'none' && r.data.profile.form.family.father.disability === 'with_report' && Array.isArray(r.data.documents));
r = await call(`/admin/directory/${elif._id}`, { token: A });
check('bölüm başkanı formu öğrenci dosyasında görür; belgeler gitmez', r.status === 200 && r.data.form.answers.family.father.disability === 'with_report' && !('documents' in r.data) && !/filename/.test(JSON.stringify(r.data)));
// Formdan türeyen anne-baba durumu (vefat, boşanma, devlet koruması) da yönetime gitmez
const sensitive = clone(FULL);
sensitive.family.father = { name: 'Veli Şahin', alive: false, education: 'bachelor', deathYear: 2020 };
delete sensitive.family.together;
sensitive.special = { stateCare: true, martyrVeteran: false };
sensitive.housing = { student: 'rented', studentCost: 7000, family: 'owned' };
check('vefat eden ebeveyn varken vefattan önceki durum zorunludur', (await put(sensitive)).status === 400);
sensitive.family.preDeathSeparation = 'together';
const saved = await put(sensitive);
const stored2 = await col('studentprofiles').findOne({ student: elif._id });
check('türetilen alanlar kayıtta oluşur', saved.status === 200 && stored2.scholarship.familyStatus === 'state_care' && stored2.parentInfo.fatherEmployment === 'deceased', saved.data.message);
r = await call(`/admin/directory/${elif._id}`, { token: A });
check('dosya türetilen burs ve profil alanlarını göndermez; eski yönetim ucu yoktur', r.status === 200 && !('profile' in r.data) && !/state_care"?,"fatherEmployment|"scholarship":\{"familyStatus"|fatherEmployment/.test(JSON.stringify(r.data)) && (await call(`/admin/students/${elif._id}`, { token: A })).status === 404);
check('danışman aynı bilgiyi görmeye devam eder', (await call(`/danisman/students/${elif._id}`, { token: D })).data.profile.scholarship.familyStatus === 'state_care');
const pdfRes = await fetch(`${B}/danisman/my-students/${elif._id}/form.pdf`, { headers: { Authorization: `Bearer ${D}` } });
const raw = Buffer.from(await pdfRes.arrayBuffer()).toString('latin1');
const streams = [...raw.matchAll(/stream\n([\s\S]*?)\nendstream/g)].map((m) => { try { return zlib.inflateSync(Buffer.from(m[1], 'latin1')).toString('latin1'); } catch { return ''; } }).join('');
check('basılı formda yeni bölümler var', pdfRes.status === 200 && streams.length > 0);
check('KVKK kararı olmadan kaydedilemez (428)', (await put({ personal: { gender: 'male' } }, S3)).status === 428);
for (const [who, token, want] of [['oturumsuz', null, 401], ['danışman', D, 403], ['yönetici', A, 403]]) {
  check(`${who}: form ucu → ${want}`, (await call('/students/me/form', { token })).status === want);
}

await summary();
