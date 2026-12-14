// Genel Ayarlar (bölüm başkanı), öğrencinin kendi PDF'i, vefattan önceki aile durumu, vefat eden ebeveyn alanları,
// öncelikli gruplar ve danışman ekranında uyruk.
import { createRequire } from 'node:module';
import { B, call, check, db, login, section, summary, headLogin, makeHead, readPdf } from './lib.mjs';

const require = createRequire(import.meta.url);
const F = require('../src/dictionary/infoForm');
const { evaluate } = require('../src/services/scholarshipService');
const { MIN_NET_WAGE, DEFAULT_WEIGHTS } = require('../src/config/scholarship');

const d = await db();
const col = (n) => d.collection(n);
const A = await headLogin();
const T = await login('danisman@ods.edu.tr');
const S = await login('ogrenci@ods.edu.tr');
const student = await col('users').findOne({ email: 'ogrenci@ods.edu.tr' });

section('Vefat eden ebeveyn: koşullu alanlar ve vefattan önceki durum');
const parent = { name: 'Ayşe Demir', alive: false, education: 'primary', occupation: 'Ev Hanımı', disability: 'none', phone: '0500 000 00 00', insured: true, workplace: 'İş', income: 5000, deathYear: 2020 };
const cleaned = F.clean({ family: { mother: parent, father: { alive: true, deathYear: 2001 }, together: true, separation: 'divorced', preDeathSeparation: 'divorced' } }).family;
check('hayatta olmayanın telefon, iş yeri, gelir, güvence ve engel bilgisi atılır', ['phone', 'workplace', 'income', 'insured', 'disability'].every((k) => !(k in cleaned.mother)) && cleaned.mother.name && cleaned.mother.deathYear === 2020, cleaned.mother);
check('"birlikte mi" atılır, vefattan önceki durum tutulur', !('together' in cleaned) && !('separation' in cleaned) && cleaned.preDeathSeparation === 'divorced' && !('deathYear' in cleaned.father), cleaned);
const both = F.clean({ family: { mother: { alive: true }, father: { alive: true }, together: true, preDeathSeparation: 'separated' } }).family;
check('ikisi de hayattayken vefattan önceki durum saklanmaz', both.together === true && !('preDeathSeparation' in both), both);
check('geçersiz kod saklanmaz', !('preDeathSeparation' in F.clean({ family: { mother: { alive: false }, preDeathSeparation: 'uydurma' } }).family));
const asks = (mother, father, extra = {}) => F.missing({ family: { mother: { alive: mother }, father: { alive: father }, ...extra } }).some((m) => m.label === 'Vefattan önce anne-baba durumu');
check('yalnızca biri vefat ettiyse zorunlu', asks(false, true) && asks(true, false));
check('ikisi vefat ettiyse ya da ikisi sağsa zorunlu değil; cevaplanınca eksik kalmaz', !asks(false, false) && !asks(true, true) && !asks(false, true, { preDeathSeparation: 'together' }));

await call('/students/me/privacy-notice', { method: 'POST', token: S, body: { accepted: true, version: (await call('/students/me/form', { token: S })).data.privacyVersion } });
const consent = await col('users').findOne({ _id: student._id });
await col('studentprofiles').deleteMany({ student: student._id });
const { PRIVACY_NOTICE } = require('../src/config/privacy');
await col('users').updateOne({ _id: student._id }, { $set: { privacyNotice: { ...consent.privacyNotice, version: PRIVACY_NOTICE.version, acceptedAt: new Date() } } });
let r = await call('/students/me/form', { method: 'PUT', token: S, body: { form: { family: { mother: parent, father: { alive: true }, preDeathSeparation: 'separated', together: true } } } });
let saved = (await col('studentprofiles').findOne({ student: student._id }))?.form?.family;
check('sunucu doğrudan gönderilen alanları da atar ve yeni alanı kaydeder', r.status === 200 && saved.preDeathSeparation === 'separated' && !('together' in saved) && !('phone' in saved.mother) && !('income' in saved.mother), [r.status, r.data.message, saved]);

section('Öğrencinin kendi formu (PDF)');
const pdf = async (token, q = '') => {
  const x = await fetch(`${B}/students/me/form.pdf${q}`, { headers: token ? { Authorization: `Bearer ${token}` } : {} });
  return { status: x.status, headers: x.headers, data: Buffer.from(await x.arrayBuffer()) };
};
check('gönderilmeden önce 409', (await pdf(S)).status === 409);
await col('studentprofiles').updateOne({ student: student._id }, { $set: { 'form.submittedAt': new Date() } });
const other = await col('users').findOne({ role: 'ogrenci', danisman: student.danisman, isActive: { $ne: false }, _id: { $ne: student._id } });
let f = await pdf(S, `?id=${other._id}`);
let text = f.status === 200 ? readPdf(f.data).text : '';
check('gönderildikten sonra iner; her zaman yalnızca kendi formu', f.status === 200 && f.headers.get('content-type') === 'application/pdf' && /attachment/.test(f.headers.get('content-disposition')) && text.includes(student.studentNo) && !text.includes(other.studentNo), f.status);
check('PDF vefattan önceki durumu yazar', text.includes('Vefattan önceki durum'));
check('danışman ve yönetici bu uca giremez; oturumsuz 401', (await pdf(T)).status === 403 && (await pdf(A)).status === 403 && (await pdf()).status === 401);
const mine = await call(`/danisman/students/${student._id}`, { token: T });
const head = await call(`/admin/directory/${student._id}`, { token: A });
check('danışman ve bölüm başkanı yeni cevabı görür', mine.data.profile?.form?.family?.preDeathSeparation === 'separated' && head.data.form?.answers?.family?.preDeathSeparation === 'separated', [mine.status, head.status]);

section('Uyruk');
await col('users').updateOne({ _id: student._id }, { $set: { nationality: 'T.C.' } });
check('danışmanın öğrenci ayrıntısında uyruk var', (await call(`/danisman/students/${student._id}`, { token: T })).data.student?.nationality === 'T.C.');

section('Öncelikli gruplar');
const plain = { family: { mother: { alive: true } } };
const score = (change) => evaluate({ classYear: 2 }, { parentInfo: { familyIncome: 1e6 }, family: { size: 4, siblings: 0 }, familyHouseStatus: 'owned', housingType: 'family_home', workingStatus: false, scholarship: { familyStatus: 'together', incomeStatus: 'full_time' }, ...change }, 3.5).score;
const evalForm = (extra) => evaluate({ classYear: 2 }, { form: { ...plain, ...extra } }, 3.5).score;
const base = evalForm({});
check('her grup ayrı +30', evalForm({ special: { martyrVeteran: true } }) === base + 30 && evalForm({ personal: { disability: 'with_report' } }) === base + 30 && evalForm({ special: { nationalAthlete: true } }) === base + 30 && evalForm({ special: { disaster: true } }) === base + 30, base);
check('iki grup +60; toplam 100’ü geçmez', evalForm({ special: { martyrVeteran: true, disaster: true } }) === base + 60 && evalForm({ personal: { disability: 'with_report' }, special: { martyrVeteran: true, disaster: true, nationalAthlete: true } }) === 100);
check('“Hayır” ve engelsizlik puan eklemez', evalForm({ personal: { disability: 'none' }, special: { martyrVeteran: false, disaster: false, nationalAthlete: false } }) === base);
check('millî sporcu cevabı kaydedilir', F.clean({ special: { nationalAthlete: true } }).special.nationalAthlete === true);

section('Genel Ayarlar');
const put = (body, token = A) => call('/admin/settings', { method: 'PUT', token, body });
const weights = { income: 30, parents: 20, housing: 15, siblings: 10, support: 10, grade: 15 };
r = await call('/admin/settings', { token: A });
check('kayıt yokken varsayılanlar', r.status === 200 && r.data.netWage === MIN_NET_WAGE && JSON.stringify(r.data.weights) === JSON.stringify(DEFAULT_WEIGHTS) && r.data.department && !r.data.updatedAt, r.data);
check('varsayılan ayar puanı değiştirmez', score({}) === evaluate({ classYear: 2 }, { parentInfo: { familyIncome: 1e6 }, family: { size: 4, siblings: 0 }, familyHouseStatus: 'owned', housingType: 'family_home', workingStatus: false, scholarship: { familyStatus: 'together', incomeStatus: 'full_time' } }, 3.5, { netWage: MIN_NET_WAGE, weights: DEFAULT_WEIGHTS }).score);
check('ağırlık not puanını ölçekler', evaluate({ classYear: 2 }, undefined, 3.5, { weights }).score === 15 && evaluate({ classYear: 2 }, undefined, 3.5).score === 5);
check('toplam 100 değilse, negatif, kesirli, geçersiz ücret ve başka alan 400', (await put({ netWage: 30000, weights: { ...weights, grade: 10 } })).status === 400
  && (await put({ netWage: 30000, weights: { ...weights, income: -5, grade: 50 } })).status === 400
  && (await put({ netWage: 30000, weights: { ...weights, income: 29.5, grade: 15.5 } })).status === 400
  && (await put({ netWage: 5, weights })).status === 400
  && (await put({ netWage: 30000, weights, department: String(student.department) })).status === 400);
check('danışman ve öğrenci 403', (await put({ netWage: 30000, weights }, T)).status === 403 && (await put({ netWage: 30000, weights }, S)).status === 403 && (await call('/admin/settings', { token: T })).status === 403);
const ranking = async () => (await call(`/danisman/scholarship?page=1`, { token: T })).data.ranking;
await col('academicsnapshots').deleteMany({ student: other._id });
await col('studentprofiles').deleteMany({ student: other._id });
await col('academicsnapshots').insertOne({ student: other._id, term: '2026 T', sourceSystem: 'Test', gpa: 3.5, syncedAt: new Date() });
const before = (await ranking()).find((x) => x._id === String(other._id));
r = await put({ netWage: 30000, weights });
const after = (await ranking()).find((x) => x._id === String(other._id));
check('kaydedilen ağırlık danışmanın sıralamasında kullanılır', r.status === 200 && r.data.netWage === 30000 && r.data.weights.grade === 15 && before?.score === 5 && after?.score === 15, [r.status, before?.score, after?.score]);
check('denetim kaydı ve İşlem Geçmişi', Boolean(await col('auditlogs').findOne({ action: 'settings.update' })) && (await call('/admin/operations?type=settings', { token: A })).data.operations?.[0]?.typeLabel === 'Puanlama Ayarı Değişikliği');
const op = (await call('/admin/operations?type=settings', { token: A })).data.operations[0];
check('işlem ayrıntısında yeni değerler', (await call(`/admin/operations/${op._id}`, { token: A })).data.operation.report.filters.some((x) => x.value === '15'));
const outsider = await col('users').findOne({ role: 'danisman', department: { $ne: student.department, $exists: true } });
if (outsider) {
  const O = await makeHead(outsider);
  r = await call('/admin/settings', { token: O });
  check('başka bölümün başkanı kendi (varsayılan) ayarını görür', r.status === 200 && r.data.netWage === MIN_NET_WAGE && !r.data.updatedAt, r.data);
} else check('örnek veride başka bölümden personel var', false);
await put({ netWage: MIN_NET_WAGE, weights: DEFAULT_WEIGHTS });

await summary();
