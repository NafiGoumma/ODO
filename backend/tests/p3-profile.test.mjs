// P3: yapılandırılmış öğrenci profili, sözlük kodları, eski kayıt uyumluluğu, dönem onayı
import { execFile } from 'node:child_process';
import { call, check, section, login, db, summary, headLogin } from './lib.mjs';

const d = await db();
const S = await login('ogrenci@ods.edu.tr'); // Ali Demir
const S3 = await login('ogrenci3@ods.edu.tr'); // profili yok, danışmanı yok
// P7: ogrenci3 seed'de aydınlatma metnini onaylamamış olarak gelir; kayıt testlerinden önce onaylar
await call('/students/me/privacy-notice', { method: 'POST', token: S3, body: { version: (await call('/meta/privacy-notice')).data.version } });
const D = await login('danisman@ods.edu.tr');
const A = await headLogin();
const users = d.collection('users');
const profiles = d.collection('studentprofiles');

section('Sözlük');
let r = await call('/meta/dictionary');
check('sözlük kodları ve Türkçe etiketleri döner', r.data.profile?.housingType?.dormitory === 'Öğrenci yurdu' && r.data.profile.employmentStatus.retired === 'Emekli' && r.data.org?.unitTypes?.institute === 'Enstitü');

section('Eski kayıtlarla uyumluluk');
const elif = await users.findOne({ email: 'ogrenci2@ods.edu.tr' });
await profiles.deleteOne({ student: elif._id });
await profiles.insertOne({ student: elif._id, phone: '0500 111 22 33', housingType: 'Kiralık ev', familyHouseStatus: 'Lojman', hobbies: ['Satranç', 'Origami'], parentInfo: { fatherName: 'Veli Şahin', fatherJob: 'Emekli', motherJob: 'Ev hanımı' }, workingStatus: false, createdAt: new Date(), updatedAt: new Date() });
const S2 = await login('ogrenci2@ods.edu.tr');
r = await call('/students/me/profile', { token: S2 });
check('eski etiketli kayıt okunur ve kodla döner', r.status === 200 && r.data.profile.housingType === 'rented' && r.data.profile.familyHouseStatus === 'lodging', r.data.profile);
check('profil doluluğu sunucuda hesaplanır', typeof r.data.profile.completion === 'number' && r.data.profile.completion > 0, r.data.profile.completion);
r = await call(`/danisman/students/${elif._id}`, { token: D });
check('danışman eski kaydı kodla görür', r.data.profile?.housingType === 'rented');
// Betikler eşzamansız çalıştırılır: spawnSync test sürecini bekletince sunucunun kapattığı boştaki bağlantı fark
// edilmiyor ve yavaş makinede sonraki istek "ECONNRESET" ile düşüyordu
const script = (args, options) =>
  new Promise((resolve) => execFile(process.execPath, args, { encoding: 'utf8', maxBuffer: 32 * 1024 * 1024, ...options }, (error, stdout, stderr) => resolve({ status: error ? error.code ?? 1 : 0, stdout, stderr })));
const mig = (uri) => script(['scripts/migrate-profiles.js'], { env: { ...process.env, MONGO_URI: uri } });
let m = await mig(process.env.TEST_MONGO_URI);
const migrated = await profiles.findOne({ student: elif._id });
check('göç eski değerleri koda çevirir', m.status === 0 && migrated.housingType === 'rented' && migrated.familyHouseStatus === 'lodging', m.stdout.split('\n')[1]);
check('göç: meslekten çalışma durumu, meslek metni korunur', migrated.parentInfo.fatherEmployment === 'retired' && migrated.parentInfo.motherEmployment === 'homemaker' && migrated.parentInfo.fatherJob === 'Emekli');
check('göç: bilinen hobi kodlanır, tanınmayan "öneri" listesine girer', migrated.interests.sports.includes('chess') && migrated.interests.otherRequested.includes('Origami') && migrated.hobbies.length === 2);
m = await mig(process.env.TEST_MONGO_URI);
check('göç tekrar çalıştırılınca bir şey değişmez (idempotent)', /güncellenen: 0/.test(m.stdout), m.stdout.split('\n')[1]);

section('Yapılandırılmış alanlara yazma');
r = await call('/students/me/profile', { method: 'PUT', token: S2, body: { housingType: 'Öğrenci yurdu' } });
check('eski Türkçe etiket yazılabilir, kod olarak saklanır', r.status === 200 && (await profiles.findOne({ student: elif._id })).housingType === 'dormitory');
r = await call('/students/me/profile', { method: 'PUT', token: S2, body: { housingType: 'saray' } });
check('sözlükte olmayan kod → 400', r.status === 400, r.data.message);
r = await call('/students/me/profile', { method: 'PUT', token: S2, body: { parentInfo: { fatherEmployment: 'astronot' } } });
check('geçersiz çalışma durumu → 400', r.status === 400, r.data.message);
r = await call('/students/me/profile', { method: 'PUT', token: S2, body: { interests: { sports: ['football', 'quidditch'] } } });
check('geçersiz ilgi alanı kodu → 400', r.status === 400, r.data.message);
const fullBody = {
  address: 'Yazır Mah. No:5, Selçuklu/Konya',
  housingType: 'rented',
  emergencyContact: { name: 'Ayşe Şahin', relation: 'Teyze', phone: '0533 000 11 22' },
  parentInfo: { fatherName: 'Veli Şahin', fatherJob: 'Emekli', fatherEmployment: 'retired', fatherEducation: 'high_school', motherName: 'Hatice Şahin', motherEmployment: 'homemaker', motherPhone: '0533 111 22 33', familyIncome: 18000 },
  family: { size: 5, siblings: 2, dependents: 3 },
  economic: { monthlyExpenses: 6500, otherSupport: { has: true, supportType: 'food', provider: 'KYK' } },
  interests: { sports: ['football'], cultural: ['reading', 'music'], tech: ['software'], activities: ['volunteering'], otherRequested: ['Origami'] },
  experiences: [{ type: 'internship', title: 'Yaz stajı', organization: 'Teknokent', startDate: '2026-07-01', endDate: '2026-08-30' }],
  skills: { languages: [{ language: 'İngilizce', level: 'B2' }], technical: ['Excel'] },
};
r = await call('/students/me/profile', { method: 'PUT', token: S2, body: fullBody });
check('tüm yapılandırılmış alanlar kaydedilir', r.status === 200 && r.data.profile.family.size === 5 && r.data.profile.economic.otherSupport.supportType === 'food' && r.data.profile.experiences.length === 1, r.data.message);
check('değişen alanlar Türkçe adlarıyla listelenir', ['adres', 'hane büyüklüğü', 'aylık harcama', 'ilgi alanları', 'deneyimler'].every((f) => r.data.changedFields.includes(f)), r.data.changedFields?.join(', '));
check('öğrencinin aylık harcaması aile gelirinden ayrı tutulur', r.data.profile.economic.monthlyExpenses === 6500 && r.data.profile.parentInfo.familyIncome === 18000);
r = await call('/students/me/profile', { method: 'PUT', token: S2, body: { experiences: Array.from({ length: 31 }, (_, i) => ({ type: 'project', title: `P${i}` })) } });
check('30\'dan fazla deneyim → 400', r.status === 400, r.data.message);
r = await call('/students/me/profile', { method: 'PUT', token: S2, body: { experiences: [{ type: 'work', title: 'Ters tarih', startDate: '2026-05-01', endDate: '2026-01-01' }] } });
check('bitiş tarihi başlangıçtan önce → 400', r.status === 400, r.data.message);
r = await call('/students/me/profile', { method: 'PUT', token: S2, body: { family: { size: -3 } } });
check('negatif hane büyüklüğü → 400', r.status === 400);
r = await call('/students/me/profile', { method: 'PUT', token: S2, body: { economic: { monthlyExpenses: 'çok' } } });
check('sayısal olmayan harcama → 400', r.status === 400);
r = await call('/students/me/profile', { method: 'PUT', token: S2, body: { lastReviewedAt: '2020-01-01', lastReviewTerm: 'sahte', student: String((await users.findOne({ email: 'ogrenci@ods.edu.tr' }))._id), contactVerifiedAt: '2020-01-01' } });
const after = await profiles.findOne({ student: elif._id });
check('öğrenci onay/doğrulama alanlarını ve sahipliği yazamaz', r.status === 200 && !after.lastReviewTerm && String(after.student) === String(elif._id) && !after.contactVerifiedAt);
r = await call('/students/me/profile', { method: 'PUT', token: S2, body: { parentInfo: { ...fullBody.parentInfo, hack: 1 }, family: { size: 5, siblings: 2, dependents: 3, $gt: 1 } } });
check('iç içe bilinmeyen alanlar/operatörler reddedilir veya atılır', [200, 400].includes(r.status) && !('hack' in ((await profiles.findOne({ student: elif._id })).parentInfo)));

section('Dönem onayı');
await profiles.deleteOne({ student: (await users.findOne({ email: 'ogrenci3@ods.edu.tr' }))._id });
r = await call('/students/me/review', { method: 'POST', token: S3 });
check('profili olmayan öğrenci onaylayamaz → 400', r.status === 400, r.data.message);
r = await call('/students/me/review', { method: 'POST', token: S2 });
const term = r.data.review?.term;
check('değişiklik sonrası onay: değişen alanlar kayda geçer', r.status === 201 && r.data.review.confirmedNoChange === false && r.data.review.changedFields.includes('adres'), r.data.review?.changedFields?.join(', '));
check('profilde son onay ve dönem güncellenir', r.data.profile.lastReviewTerm === term && Boolean(r.data.profile.lastReviewedAt) && /\d{4}-\d{4} (Güz|Bahar|Yaz)/.test(term), term);
const beforeUpdatedAt = (await profiles.findOne({ student: elif._id })).updatedAt;
r = await call('/students/me/review', { method: 'POST', token: S2 });
check('değişiklik olmadan onay: confirmedNoChange=true', r.status === 201 && r.data.review.confirmedNoChange === true && r.data.review.changedFields.length === 0);
check('onay "son güncelleme" tarihini değiştirmez', String((await profiles.findOne({ student: elif._id })).updatedAt) === String(beforeUpdatedAt));
r = await call('/students/me/history', { token: S2 });
check('öğrenci kendi değişiklik ve onay geçmişini görür', r.data.reviews?.length === 2 && r.data.changes?.length >= 1 && r.data.currentTerm === term);
r = await call('/students/me/history', { token: D });
check('danışman öğrenci geçmiş ucuna erişemez → 403', r.status === 403);
r = await call(`/danisman/students/${elif._id}`, { token: D });
check('danışman son onay dönemini görür', r.data.profile.lastReviewTerm === term);

section('Seed ve görünürlük');
check('seed profilleri kodlu ve dönem onaylı', (await profiles.countDocuments({ housingType: { $in: ['Öğrenci yurdu', 'Kiralık ev'] } })) === 0 && (await profiles.countDocuments({ lastReviewTerm: term })) > 5);
const ali = await users.findOne({ email: 'ogrenci@ods.edu.tr' });
r = await call(`/danisman/students/${ali._id}`, { token: D });
check('danışman ayrıntısında yapılandırılmış alanlar ve doluluk', r.data.profile?.interests?.sports?.includes('chess') && r.data.profile.completion === 100, r.data.profile?.completion);
check('form dışındaki profil alanlarında sağlık/engellilik yok (veri azaltma)', !JSON.stringify({ ...r.data.profile, form: undefined }).match(/health|disab|saglik|sağlık|engel/i));
r = await call('/students/me/profile', { token: S });
check('öğrenci kendi profilini tüm alanlarıyla görür', r.data.profile.skills.technical.includes('Python') && r.data.currentTerm === term);

await summary();
