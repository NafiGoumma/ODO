// Yönetici Ana Sayfa: beş sayı, "Son İşlemler" listesi, kapsam ve gizlilik.
import { assignAdvisor, call, check, createUser, db, login, section, setLifecycle, summary, unassign, headLogin, HEAD, makeHead } from './lib.mjs';

const A = await headLogin();
const D = await login('danisman@ods.edu.tr');
const S = await login('ogrenci2@ods.edu.tr');
const d = await db();
const col = (n) => d.collection(n);
const user = (email) => col('users').findOne({ email });
const home = async (token = A) => (await call('/admin/home', { token })).data;
const active = { isActive: { $ne: false } };

async function fromDb(scope = {}) {
  const students = await col('users').find({ ...scope, ...active, role: 'ogrenci' }).toArray();
  const formComplete = await col('studentprofiles').countDocuments({ student: { $in: students.map((s) => s._id) }, 'form.submittedAt': { $ne: null } });
  return {
    students: students.length,
    advisors: await col('users').countDocuments({ ...scope, ...active, role: 'danisman' }),
    formComplete,
    formMissing: students.length - formComplete,
  };
}
const ownDept = { department: (await user(HEAD)).department };
const same = (a, b) => Object.keys(b).length === Object.keys(a).length && Object.keys(b).every((k) => a[k] === b[k]);

section('Sayılar ve yetki');
let r = await call('/admin/home', { token: A });
let expected = await fromDb(ownDept);
check('dört sayı yalnızca bölümün verisi', r.status === 200 && same(r.data.stats, expected), r.data.stats);
check('tamamlayan + eksik = toplam', r.data.stats.formComplete + r.data.stats.formMissing === r.data.stats.students);
check('oturumsuz → 401', (await call('/admin/home')).status === 401);
check('danışman → 403', (await call('/admin/home', { token: D })).status === 403);
check('öğrenci → 403', (await call('/admin/home', { token: S })).status === 403);
check('bölüm sayıları üniversite toplamından küçüktür', expected.students < (await fromDb()).students, expected.students);
const outsider = await col('users').findOne({ role: 'danisman', department: { $ne: ownDept.department }, isActive: { $ne: false } });
const OTHER = await makeHead(outsider);
const theirs = await home(OTHER);
check('başka bölüm başkanı yalnızca kendi bölümünü görür', same(theirs.stats, await fromDb({ department: outsider.department })), theirs.stats);

section('Bilgi Formu gönderilince sayılar değişir');
const elif = await user('ogrenci2@ods.edu.tr');
await col('studentprofiles').updateOne({ student: elif._id }, { $unset: { form: '' } });
await col('users').updateOne({ _id: elif._id }, { $set: { photo: { version: 'test', updatedAt: new Date() } } });
const before = (await home()).stats;
const form = {
  personal: { birthPlace: 'Konya', birthDate: '2005-04-12', gender: 'female', educationType: 'normal', phone: '0555 123 45 67', email: 'elif@ornek.edu.tr', address: 'Selçuklu, Konya', health: false, disability: 'none', bloodType: 'a_pos', tcNo: '10000001234', previousSchool: 'Meram Lisesi' },
  family: {
    mother: { name: 'Ayşe Şahin', alive: true, education: 'high_school', occupation: 'Ev Hanımı', disability: 'none', phone: '0555 111 11 11', workplace: 'Çalışmıyor', insured: false, income: 0 },
    father: { name: 'Veli Şahin', alive: true, education: 'bachelor', occupation: 'Memur', disability: 'with_report', phone: '0555 222 22 22', workplace: 'Belediye', insured: true, income: 30000 },
    together: true, siblings: { total: 3, university: 1, highSchool: 1, primary: 0 }, supported: 5, city: 'Konya', address: 'Karatay, Konya', homePhone: '0332 000 00 00', assets: ['car'],
  },
  housing: { student: 'kyk', studentCost: 1200, family: 'rented', familyRent: 9000 },
  financial: { incomeBand: 'wage_0_1', earners: 1, familySupports: 'partly', expenses: 6000, works: false, hasScholarship: true, institution: 'kyk', scholarshipType: 'loan', scholarshipAmount: 3000 },
  social: { careDependent: false, disabledMember: true, disabledSibling: false, chronicIllness: false },
  special: { disaster: true, stateCare: false, martyrVeteran: false },
};
r = await call('/students/me/form/submit', { method: 'POST', token: S, body: { form, declaration: true } });
let now = (await home()).stats;
check('tamamlayan 1 artar, eksik 1 azalır', r.status === 200 && now.formComplete === before.formComplete + 1 && now.formMissing === before.formMissing - 1, r.data.message || now);
check('öğrencinin form işlemi "Son İşlemler"e girmez', !(await home()).activity.some((a) => a.text.includes(elif.name)));

section('Yeni öğrenci ve danışman atama');
const advisor = await user('danisman@ods.edu.tr');
const advisor2 = await user('danisman2@ods.edu.tr');
const top = async () => (await home()).activity[0];
const total = async () => col('auditlogs').countDocuments({});
const base = (await home()).stats;
// Uygulamada hesap açılmaz: kayıt başka kaynaktan geldiğinde sayılar değişir
const created = await createUser({ name: 'Deneme Öğrenci', email: 'deneme.ogrenci@ogr.ods.edu.tr', role: 'ogrenci', faculty: advisor.faculty, department: advisor.department, studentNo: '990000001' });
const id = String(created._id);
now = (await home()).stats;
check('yeni öğrenci: toplam ve eksik form artar', now.students === base.students + 1 && now.formMissing === base.formMissing + 1, now);
check('danışmansız sayısı gönderilmez', !('unassigned' in now));

// Danışman üniversite sisteminden gelir: tek tek atamalar yöneticinin işlemi değildir, satır oluşturmaz
let count = await total();
let item = await top();
await assignAdvisor(A, id, advisor._id);
await assignAdvisor(A, id, advisor2._id);
check('üniversiteden gelen danışman değişikliği ayrı satır oluşturmaz', (await total()) === count && (await top())?.id === item?.id);

section('Dışa aktarma ve görüntüleme');
const mine = (await call('/danisman/my-students/selection', { token: D })).data.students.map((s) => s._id);
r = await fetch(`${process.env.API_URL}/danisman/my-students/export.xlsx`, { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${D}` }, body: JSON.stringify({ ids: mine.slice(0, 2) }) });
item = await top();
check('Excel dışa aktarımı listeye eklenir', r.status === 200 && item.title === 'Excel’e Aktarıldı' && item.text === 'Öğrenci listesi dışa aktarıldı', item);
await call(`/admin/directory/${id}`, { token: A });
check('görüntüleme işlem sayılmaz', (await top()).id === item.id);

section('Üniversite eşitlemesi ve danışman sayısı');
const admin = await user(HEAD);
for (const [status, text] of [['failed', 'Eşitleme başarısız oldu'], ['partial', 'Eşitleme uyarılarla tamamlandı'], ['success', 'Eşitleme tamamlandı']]) {
  await col('auditlogs').insertOne({ actor: admin._id, actorRole: 'admin', action: 'university.sync', targetType: 'UniversitySync', meta: { status }, at: new Date() });
  item = await top();
  check(`eşitleme satırı: ${text}`, item.title === 'Üniversite Sistemiyle Eşitlendi' && item.text === text && item.kind === 'university', item);
}
const target = await col('users').findOne({ role: 'danisman', department: advisor.department, _id: { $ne: advisor._id }, ...active });
let done = await home();
await unassign(id);
await assignAdvisor(A, id, advisor._id);
await setLifecycle(target._id, 'inactive');
check('pasifleşen danışman toplamdan düşer', (await home()).stats.advisors === done.stats.advisors - 1);
done = await home();

section('Liste kuralları');
// Listeyi doldurmak için iki dışa aktarma daha (toplam altı işlem; yalnızca beşi gösterilir)
for (let i = 0; i < 2; i++) await fetch(`${process.env.API_URL}/danisman/my-students/export.xlsx`, { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${D}` }, body: JSON.stringify({ ids: mine.slice(0, 1) }) });
done = await home();
check('en çok beş işlem', done.activity.length === 5 && (await col('auditlogs').countDocuments({ action: { $in: ['export.students', 'university.sync'] } })) >= 6, done.activity.length);
check('yeniden eskiye sıralı', done.activity.every((a, i, all) => !i || new Date(all[i - 1].at) >= new Date(a.at)));
check('yalnızca tür, başlık, açıklama ve zaman gönderilir', done.activity.every((a) => Object.keys(a).sort().join() === 'at,id,kind,text,title'));
const KINDS = ['advisor', 'bulk', 'undo', 'user', 'import', 'xlsx', 'pdf', 'export', 'org', 'assignment', 'sensitive', 'university'];
check('tür yalnızca bilinen kodlardan biridir', done.activity.every((a) => KINDS.includes(a.kind)), done.activity.map((a) => a.kind));
check('sayılar yine veritabanıyla aynı', same((await home()).stats, await fromDb(ownDept)));
const log = await col('auditlogs').findOne({ action: 'export.students' }, { sort: { at: -1 } });
check('denetim kaydında sayı var, ad yok', log?.meta.count && !/Deneme|Yılmaz/.test(JSON.stringify(log.meta)), log?.meta);

check('başka bölümün başkanı bu bölümün işlemlerini görmez', !(await home(OTHER)).activity.some((a) => a.text === 'Öğrenci listesi dışa aktarıldı'));

await summary();
