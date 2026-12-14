// Üniversite API bağlantısı (Aşama 0): deneme üniversite servisi, eşitleme, danışmanın üniversiteden değişmesi,
// akademik bilgiler, Erasmus, servis kesintisi, yetkiler. Bu grup kendi süreç ayarlarıyla çalışır (run-tests.js → SUITE_ENV).
import { execFile } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { HEAD, call, check, db, freeSlot, headLogin, login, section, summary } from './lib.mjs';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');

const UNI = `http://127.0.0.1:${process.env.UNIVERSITY_MOCK_PORT}/api/v1`;
const KEY = process.env.UNIVERSITY_API_KEY;
const uni = async (path, { method = 'GET', body, key = KEY } = {}) => {
  const r = await fetch(UNI + path, { method, headers: { 'X-Api-Key': key, ...(body ? { 'Content-Type': 'application/json' } : {}) }, body: body ? JSON.stringify(body) : undefined });
  return { status: r.status, data: await r.json().catch(() => null) };
};
const D = await login('danisman@ods.edu.tr');
const d = await db();
const col = (n) => d.collection(n);
const user = (email) => col('users').findOne({ email });
// Uygulamada eşitleme düğmesi yoktur: sunucudaki komut çalıştırılır, sonuç kayıttan okunur
const sync = () => new Promise((resolve) => execFile(process.execPath, ['scripts/university-sync.js'], { cwd: ROOT, env: process.env }, async () => {
  const data = await col('universitysyncs').find().sort({ startedAt: -1 }).limit(1).next();
  resolve({ status: data ? 200 : 500, data: data || {} });
}));
const A = await headLogin();

section('Deneme üniversite servisi (sözleşme)');
check('servis anahtarı olmadan 401', (await uni('/birimler', { key: 'yanlis' })).status === 401);
const units = (await uni('/birimler')).data.birimler;
check('birimler: kod, ad, tür, üst birim', units.length > 0 && units.every((u) => u.birimKod && u.birimAdi && ['fakulte', 'bolum'].includes(u.tur)) && units.some((u) => u.tur === 'bolum' && u.ustBirimKod));
const advisor = await user('danisman@ods.edu.tr');
const advisorDeptName = (await col('departments').findOne({ _id: advisor.department })).name;
const advisorDept = units.find((u) => u.tur === 'bolum' && u.birimAdi === advisorDeptName);
const staff = (await uni(`/birimler/${advisorDept.birimKod}/personel`)).data.personel;
const me = staff.find((p) => p.eposta === advisor.email);
check('birim personeli: sicil no ve ad soyad', Boolean(me?.sicilNo && me.adSoyad === advisor.name), staff);
const roster = (await uni(`/danismanlar/${me.sicilNo}/ogrenciler`)).data.ogrenciler;
const FIELDS = ['ogrenciNo', 'adSoyad', 'fakulteAdi', 'bolumAdi', 'sinif', 'gano', 'mezunOlabilir', 'ogrenciDurumu', 'uyruk'];
check('danışmanın öğrencileri: istenen bütün alanlar', roster.length > 0 && roster.every((o) => FIELDS.every((f) => f in o)), Object.keys(roster[0] || {}));
const mineInDb = await col('users').countDocuments({ role: 'ogrenci', danisman: advisor._id, studentNo: { $exists: true } });
check('liste ÖDO’daki eşleşmeyle aynı', roster.length === mineInDb, [roster.length, mineInDb]);
const grad = await uni(`/ogrenciler/${roster[0].ogrenciNo}/mezuniyet`);
check('mezun olabilir mi: true / false / null', grad.status === 200 && [true, false, null].includes(grad.data.mezunOlabilir) && (await uni('/ogrenciler/000/mezuniyet')).status === 404);
check('Erasmus listesi', Array.isArray((await uni('/erasmus/ogrenciler')).data.ogrenciler));
check('doğrulama: doğru şifre true, yanlış ve bilinmeyen false', (await uni('/dogrulama', { method: 'POST', body: { eposta: 'ogrenci@ods.edu.tr', sifre: 'Demo1234' } })).data.sonuc === true
  && (await uni('/dogrulama', { method: 'POST', body: { eposta: 'ogrenci@ods.edu.tr', sifre: 'yanlis1234' } })).data.sonuc === false
  && (await uni('/dogrulama', { method: 'POST', body: { eposta: 'yok@ods.edu.tr', sifre: 'Demo1234' } })).data.sonuc === false);

section('Yetki ve durum');
let r = await call('/admin/university', { token: A });
check('durum: ayarlı, deneme servisi, henüz eşitleme yok', r.status === 200 && r.data.configured && r.data.mock && r.data.runs.length === 0 && r.data.syncHour === null, r.data);
check('oturumsuz 401; danışman 403', (await call('/admin/university')).status === 401 && (await call('/admin/university', { token: D })).status === 403);
check('uygulamada elle eşitleme ucu yok', (await call('/admin/university/sync', { method: 'POST', token: A, body: {} })).status === 404);

section('İlk eşitleme');
const assignmentsBefore = await col('advisorassignments').countDocuments();
r = await sync();
check('başarılı; danışman değişikliği yok (aynı veri)', r.status === 200 && r.data.status === 'success' && r.data.counts.advisorChanged === 0 && r.data.counts.students > 0, r.data);
check('atama tarihçesi değişmedi', (await col('advisorassignments').countDocuments()) === assignmentsBefore);
const synced = await user('danisman@ods.edu.tr');
check('personel sicil numarası ÖDO’ya geldi', synced.staffNo === me.sicilNo);
const ali = await col('users').findOne({ studentNo: roster[0].ogrenciNo });
check('uyruk ÖDO’ya geldi', ali.nationality === roster[0].uyruk && Boolean(ali.universitySyncedAt));
const snap = await col('academicsnapshots').findOne({ student: ali._id, sourceSystem: 'Üniversite API' });
check('akademik kayıt: GANO, durum, mezuniyet üniversite kaynağıyla', snap && (roster[0].gano === null ? snap.gpa === undefined : snap.gpa === roster[0].gano) && snap.enrollmentStatus, snap);
check('bölüm kodları eşlendi', Boolean((await col('departments').findOne({ _id: advisor.department })).code === advisorDept.birimKod));
r = await sync();
check('ikinci eşitleme hiçbir şeyi değiştirmez', r.data.status === 'success' && r.data.counts.created === 0 && r.data.counts.updated === 0 && r.data.counts.advisorChanged === 0, r.data.counts);

section('Danışman üniversite sisteminde değişir');
const target = await col('users').findOne({ studentNo: roster[0].ogrenciNo });
const studentToken = await login(target.email);
const pending = await call('/advising/meeting-requests', { method: 'POST', token: studentToken, body: { topic: 'career', reason: 'Eşitleme denemesi', proposedAt: await freeSlot(studentToken) } });
const other = staff.find((p) => p.sicilNo !== me.sicilNo);
const meetingsBefore = await col('advisingmeetings').countDocuments({ studentIds: target._id });
check('aynı bölümde ikinci danışman var', Boolean(other), staff.map((p) => p.sicilNo));
check('üniversitede değişiklik (deneme yönetimi)', (await uni(`/deneme/ogrenciler/${target.studentNo}/danisman`, { method: 'PUT', body: { sicilNo: other.sicilNo } })).status === 200);
r = await sync();
const after = await col('users').findOne({ _id: target._id });
const newAdvisor = await col('users').findOne({ staffNo: other.sicilNo });
check('ÖDO’da danışman değişti', r.data.counts.advisorChanged === 1 && String(after.danisman) === String(newAdvisor._id), r.data.counts);
check('eşitleme kaydında önceki ve yeni danışman', r.data.changes.length === 1 && r.data.changes[0].fromName === advisor.name && r.data.changes[0].toName === newAdvisor.name && r.data.changes[0].studentNo === target.studentNo);
const hist = await col('advisorassignments').find({ studentId: target._id }).sort({ validFrom: -1 }).toArray();
check('atama tarihçesi: eski kapandı, yeni açık, neden yazılı', hist[0].status === 'active' && String(hist[0].advisorId) === String(newAdvisor._id) && /Üniversite/.test(hist[0].assignmentReason) && hist.some((h) => h.status === 'ended' && String(h.advisorId) === String(advisor._id) && h.validTo));
if (pending.status === 201) check('eski danışmana bekleyen talep iptal edildi', (await col('meetingrequests').findOne({ _id: (await col('meetingrequests').findOne({ studentId: target._id }, { sort: { createdAt: -1 } }))._id })).cancelReason === 'advisor_changed');
check('görüşmeler silinmedi', (await col('advisingmeetings').countDocuments({ studentIds: target._id })) === meetingsBefore);
check('eski danışman listesinde artık yok', !(await call('/danisman/my-students/selection', { token: D })).data.students.some((s) => s._id === String(target._id)));

section('Cinsiyet, öğretim türü ve e-posta üniversiteden gelir');
{
  const before = await col('users').findOne({ _id: target._id });
  const gender = before.gender === 'male' ? 'female' : 'male';
  await uni('/deneme/ogrenciler/' + target.studentNo, { method: 'PUT', body: { cinsiyet: gender === 'male' ? 'E' : 'K', ogretimTuru: 'İÖ' } });
  await sync();
  const now = await col('users').findOne({ _id: target._id });
  check('cinsiyet ve öğretim türü ÖDO’ya geldi', now.gender === gender && now.educationType === 'second', [now.gender, now.educationType]);
  const form = (await call('/students/me/form', { token: studentToken })).data.form;
  check('öğrencinin formunda güncel değerler ve hesabın e-postası', form.personal.gender === gender && form.personal.educationType === 'second' && form.personal.email === now.email, form.personal);
  await uni('/deneme/ogrenciler/' + target.studentNo, { method: 'PUT', body: { cinsiyet: null } });
  await sync();
  check('üniversite cinsiyeti boş gönderirse eski değer silinmez', (await col('users').findOne({ _id: target._id })).gender === gender);
}

section('Ad, akademik durum ve Erasmus üniversiteden gelir');
await uni(`/deneme/ogrenciler/${target.studentNo}`, { method: 'PUT', body: { adSoyad: 'Değişen Ad Soyad', gano: 3.62, mezunOlabilir: true, ogrenciDurumu: 'İzinli', erasmus: { donem: '2026-2027 Bahar', ulke: 'İtalya', universite: 'Università di Bologna' } } });
r = await sync();
const renamed = await col('users').findOne({ _id: target._id });
const snap2 = await col('academicsnapshots').findOne({ student: target._id, sourceSystem: 'Üniversite API' });
check('ad soyad güncellendi', renamed.name === 'Değişen Ad Soyad');
check('GANO, mezuniyet ve durum güncellendi', snap2.gpa === 3.62 && snap2.graduationEligibility === 'eligible' && snap2.enrollmentStatus === 'leave', snap2);
check('Erasmus bilgisi geldi', snap2.erasmus?.country === 'İtalya' && r.data.counts.erasmus >= 1);
await uni(`/deneme/ogrenciler/${target.studentNo}`, { method: 'PUT', body: { erasmus: null } });
await sync();
check('Erasmus’tan dönünce bilgi kalkar', !(await col('academicsnapshots').findOne({ student: target._id, sourceSystem: 'Üniversite API' })).erasmus);

section('Servis kesintisi');
await uni('/deneme/durum', { method: 'PUT', body: { kapali: true } });
const usersBefore = JSON.stringify(await col('users').find({}, { projection: { name: 1, danisman: 1 } }).sort({ _id: 1 }).toArray());
r = await sync();
check('eşitleme başarısız olarak kaydedilir, neden yazılı', r.status === 200 && r.data.status === 'failed' && /kullanılamıyor|hata/i.test(r.data.problems.join(' ')), r.data);
check('ÖDO verisi değişmedi, sistem çalışmaya devam eder', JSON.stringify(await col('users').find({}, { projection: { name: 1, danisman: 1 } }).sort({ _id: 1 }).toArray()) === usersBefore && (await call('/danisman/my-students', { token: D })).status === 200);
await uni('/deneme/durum', { method: 'PUT', body: { kapali: false } });

section('Giriş üniversite doğrulamasıyla yapılır');
const loginRaw = (email, password) => fetch(`${process.env.API_URL}/auth/login`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email, password }) }).then(async (x) => ({ status: x.status, data: await x.json() }));
const synced2 = await user('ogrenci@ods.edu.tr');
check('eşitlenen hesap giriş yapar (üniversite doğrular)', Boolean(synced2.universitySyncedAt) && (await loginRaw('ogrenci@ods.edu.tr', 'Demo1234')).status === 200);
await uni('/deneme/hesaplar', { method: 'PUT', body: { eposta: 'ogrenci@ods.edu.tr', sifre: 'Yeni12345' } });
check('şifre üniversitede değişince yeni şifre geçer, eski şifre geçmez', (await loginRaw('ogrenci@ods.edu.tr', 'Yeni12345')).status === 200 && (await loginRaw('ogrenci@ods.edu.tr', 'Demo1234')).status === 401);
const headRaw = () => fetch(`${process.env.API_URL}/auth/login`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email: HEAD, password: 'Demo1234', role: 'admin' }) });
check('yönetici (bölüm başkanı) de üniversite doğrulamasıyla girer', (await headRaw()).status === 200);
const studentTok = (await loginRaw('ogrenci@ods.edu.tr', 'Yeni12345')).data.token;
r = await call('/auth/password', { method: 'PUT', token: studentTok, body: { currentPassword: 'Yeni12345', newPassword: 'Baska12345' } });
check('şifre ÖDO’da değiştirilemez (uç yok)', r.status === 404, r.status);
check('yanlış şifre ve bilinmeyen e-posta aynı cevabı alır (401)', (await loginRaw('ogrenci@ods.edu.tr', 'yanlis')).status === 401 && (await loginRaw('yok@ods.edu.tr', 'Yeni12345')).status === 401);
await uni('/deneme/durum', { method: 'PUT', body: { kapali: true } });
r = await loginRaw('ogrenci@ods.edu.tr', 'Yeni12345');
check('üniversiteye ulaşılamazsa giriş 503; yerel şifre yedek yol değil', r.status === 503 && /ulaşılamıyor/.test(r.data.message), r.data);
check('yönetici girişi de 503; açık oturum kesintiden etkilenmez', (await headRaw()).status === 503 && (await call('/auth/me', { token: studentTok })).status === 200);
await uni('/deneme/durum', { method: 'PUT', body: { kapali: false } });

section('Bölüm başkanının gördüğü geçmiş');
const headDoc = await user(HEAD);
r = await call('/admin/university', { token: A });
check('geçmiş yeniden eskiye; yalnızca bölüm bilgisi', r.data.runs.length >= 6 && r.data.runs[0].status === 'failed' && r.data.runs.every((x) => x.trigger === 'manual' && !('counts' in x) && 'advisorChanged' in x), r.data.runs[0]);
const changedRun = await col('universitysyncs').findOne({ 'changes.0': { $exists: true } });
let detail = await call(`/admin/university/runs/${changedRun._id}`, { token: A });
check('kendi bölümündeki danışman değişikliği görünür', detail.status === 200 && detail.data.changes.length === 1 && detail.data.changes[0].studentNo === target.studentNo, detail.data);
detail = await call(`/admin/university/runs/${r.data.runs[0]._id}`, { token: A });
check('başarısız eşitlemede neden yazılır', detail.status === 200 && detail.data.problems.length > 0, detail.data.problems);
check('geçersiz ve olmayan kayıt', (await call('/admin/university/runs/abc', { token: A })).status === 400 && (await call('/admin/university/runs/0123456789abcdef01234567', { token: A })).status === 404);

section('Bölüm başkanlığı üniversiteden gelir');
const roster2 = (await uni(`/birimler/${advisorDept.birimKod}/personel`)).data.personel;
const oldHead = roster2.find((p) => p.eposta === HEAD);
const nextHead = roster2.find((p) => p.eposta === advisor.email);
check('servis bölüm başkanını bildirir', oldHead?.bolumBaskani === true && nextHead?.bolumBaskani === false, roster2.map((p) => [p.eposta, p.bolumBaskani]));
await uni(`/deneme/personel/${oldHead.sicilNo}/baskan`, { method: 'PUT', body: { bolumBaskani: false } });
await uni(`/deneme/personel/${nextHead.sicilNo}/baskan`, { method: 'PUT', body: { bolumBaskani: true } });
await sync();
check('eski başkanın yönetici oturumu kapanır', (await call('/admin/home', { token: A })).status === 401 && !(await user(HEAD)).headOfDepartment);
const newHead = await login(advisor.email, 'Demo1234', 'admin');
check('yeni başkan aynı hesabıyla yönetici olarak girer', Boolean(newHead) && String((await user(advisor.email)).headOfDepartment) === String(headDoc.department) && (await call('/admin/home', { token: newHead })).status === 200);

check('kayıtlarda şifre ve şifre karması yok', !/\$2[aby]\$|sifre|password/.test(JSON.stringify(await col('universitysyncs').find().toArray())));

await summary();
