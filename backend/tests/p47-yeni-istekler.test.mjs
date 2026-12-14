// Adım 45–47 (11.12.2026 istekleri): KVKK tek onay (kitleye göre tek metin; kayıtta metinler ayrı), Mezun Arşivi
// (elle arşive alma, dondurulan bilgiler, liste ve süzgeçler, düzenleme, iptal, bölüm kapsamı, doğrulama, denetim kaydı)
// ve üniversite eşitlemesiyle mezun arşivi ("mezun" durumu, yeniden görülme, mezuniyete işaret eden son kayıtla listeden çıkma).
// "Tümünü seç" yalnızca arayüzdür; sunucu tarafında kullandığı seçim uçları p17/p27'de sınanır.
// Deneme üniversite servisi bu grubun kendi portunda çalışır (run-tests.js → SUITE_ENV).
import { execFile } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { call, check, createUser, db, headLogin, HEAD, login, makeHead, oid, section, summary } from './lib.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const d = await db();
const col = (n) => d.collection(n);
const head = await col('users').findOne({ email: HEAD });
const H = await headLogin();
const D = await login('danisman@ods.edu.tr');
const advisor = await col('users').findOne({ email: 'danisman@ods.edu.tr' });
const stamp = String(Date.now()).slice(-7);

section('KVKK tek onay (Adım 45)');
// ogrenci3 deneme verisinde KVKK kararı vermemiş hesaptır
const fresh = await col('users').findOne({ email: 'ogrenci3@ods.edu.tr' });
const S = await login(fresh.email, undefined, undefined, { keepGate: true });
let r = await call('/consents/me', { token: S });
check('öğrenci: tek onay metni bütün metinleri kapsar', r.status === 200 && r.data.bundle?.types?.length === 4 && r.data.bundle.types.every((t) => r.data.items.some((x) => x.type === t)) && /Okudum, anladım ve onaylıyorum/.test(r.data.bundle.action), r.data.bundle);
check('personel: tek metin, ayrı onay metni yok', (await call('/consents/me', { token: D })).data.bundle === null);
check('onaysız giriş kapıda (428)', (await call('/students/me/home', { token: S })).status === 428);
r = await call('/consents/me', { method: 'POST', token: S, body: { decisions: { aydinlatma: true, acik_riza_danismanlik: false, acik_riza_ozel_nitelikli: false, iletisim: false } } });
check('rıza vermeden devam: aydınlatma kabul, rızalar "verilmedi"', r.status === 200 && r.data.pending.length === 0 && r.data.items.filter((x) => !x.required).every((x) => x.state.granted === false));
check('kapı açıldı', (await call('/students/me/home', { token: S })).status !== 428);
r = await call('/consents/me', { method: 'POST', token: S, body: { decisions: Object.fromEntries(r.data.bundle.types.map((t) => [t, true])) } });
check('tek onay: dört metin birlikte "verildi"; kayıtta her metin ayrı satır', r.status === 200 && r.data.items.every((x) => x.state.granted === true)
  && (await col('consentrecords').countDocuments({ user: fresh._id })) === 7);
r = await call('/consents/me', { method: 'POST', token: S, body: { decisions: { aydinlatma: true, acik_riza_danismanlik: false, acik_riza_ozel_nitelikli: false, iletisim: false } } });
check('onayı geri alma: üç rıza birlikte geri alınır', r.status === 200 && r.data.items.filter((x) => !x.required).every((x) => x.state.granted === false));
check('zorunlu metin reddedilemez (400)', (await call('/consents/me', { method: 'POST', token: S, body: { decisions: { aydinlatma: false } } })).status === 400);

section('Mezun Arşivi: elle arşive alma (Adım 47)');
const otherDept = await col('departments').findOne({ _id: { $ne: head.department } });
const grad = await createUser({ role: 'ogrenci', name: 'Mezun Adayı Şükrü', email: `mezun-${stamp}@ogr.ods.edu.tr`, studentNo: `48${stamp}`, department: head.department, faculty: head.faculty, classYear: 4, danisman: advisor._id });
await col('academicsnapshots').insertOne({ student: grad._id, term: '2026-2027 Güz', sourceSystem: 'test', program: 'Bilgisayar Mühendisliği', gpa: 3.12, ectsCompleted: 240, enrollmentStatus: 'graduating', syncedAt: new Date(), createdAt: new Date(), updatedAt: new Date() });
await col('advisingmeetings').insertOne({ advisorId: advisor._id, studentIds: [grad._id], scheduledAt: new Date(Date.now() - 86400000), durationMin: 30, channel: 'in_person', topic: 'academic', title: 'Mezuniyet görüşmesi', status: 'done', term: '2026-2027 Güz', createdAt: new Date(), updatedAt: new Date() });
const outsider = await createUser({ role: 'ogrenci', name: 'Başka Bölüm Mezun', email: `baska-${stamp}@ogr.ods.edu.tr`, studentNo: `49${stamp}`, department: otherDept._id, faculty: otherDept.faculty });

check('doğrulama: bilinmeyen alan, geçersiz tarih, geçersiz kimlik 400', (await call('/admin/graduates', { method: 'POST', token: H, body: { studentId: String(grad._id), x: 1 } })).status === 400
  && (await call('/admin/graduates', { method: 'POST', token: H, body: { studentId: String(grad._id), graduatedAt: '2026-13-40' } })).status === 400
  && (await call('/admin/graduates', { method: 'POST', token: H, body: { studentId: 'abc' } })).status === 400);
check('başka bölümün öğrencisi 404; danışman 403; oturumsuz 401', (await call('/admin/graduates', { method: 'POST', token: H, body: { studentId: String(outsider._id) } })).status === 404
  && (await call('/admin/graduates', { token: D })).status === 403 && (await call('/admin/graduates')).status === 401);
r = await call('/admin/graduates', { method: 'POST', token: H, body: { studentId: String(grad._id), graduatedAt: '2026-07-01', note: 'Yüksek lisansa başladı' } });
const gid = r.data.graduate?._id;
check('arşive alınır: bilgiler dondurulur (bölüm, danışman, program, GANO, AKTS, dönem)', r.status === 201 && r.data.graduate.gpa === 3.12 && r.data.graduate.ects === 240 && r.data.graduate.advisor?.name === advisor.name
  && r.data.graduate.department && r.data.graduate.program === 'Bilgisayar Mühendisliği' && r.data.graduate.lastStatus === 'Mezuniyet Aşamasında' && r.data.graduate.graduationTerm && r.data.graduate.source === 'manual', r.data);
let u = await col('users').findOne({ _id: grad._id });
check('hesap pasif, kayıt durumu "Mezun"; silinmedi', u.isActive === false && u.lifecycle.status === 'graduated' && String(u.lifecycle.changedBy) === String(head._id));
check('aynı öğrenci ikinci kez 409', (await call('/admin/graduates', { method: 'POST', token: H, body: { studentId: String(grad._id) } })).status === 409);
r = await call('/admin/graduates', { token: H });
check('listede; yıl ve danışman seçenekleri', r.status === 200 && r.data.graduates.some((g) => g._id === gid) && r.data.years.includes(2026) && r.data.advisors.some((a) => a._id === String(advisor._id)), r.data);
check('arama (Türkçe karaktersiz), yıl ve danışman süzgeci', (await call('/admin/graduates?q=sukru', { token: H })).data.graduates.some((g) => g._id === gid)
  && (await call('/admin/graduates?year=2025', { token: H })).data.graduates.every((g) => g._id !== gid)
  && (await call(`/admin/graduates?year=2026&advisor=${advisor._id}`, { token: H })).data.graduates.some((g) => g._id === gid));
check('liste sorgusu doğrulanır (400)', (await call('/admin/graduates?limit=1000', { token: H })).status === 400 && (await call('/admin/graduates?x=1', { token: H })).status === 400);
check('Tüm Öğrenciler varsayılan listesinde yok; "Kayıt Durumu: Mezun" süzgeciyle var',
  !(await call(`/admin/directory?limit=50&q=${grad.studentNo}`, { token: H })).data.students.some((s) => s._id === String(grad._id))
  && (await call(`/admin/directory?limit=50&status=graduated&q=${grad.studentNo}`, { token: H })).data.students.some((s) => s._id === String(grad._id)));
r = await call(`/admin/graduates/${gid}`, { token: H });
check('ayrıntı: görüşme ve belge sayısı; görüntüleme denetim kaydında', r.status === 200 && r.data.graduate.counts.meetings === 1 && r.data.graduate.note === 'Yüksek lisansa başladı'
  && (await col('auditlogs').countDocuments({ action: 'graduate.view', targetId: grad._id })) >= 1);
check('öğrenci dosyası açılır (eski kayıtlar)', (await call(`/admin/directory/${grad._id}`, { token: H })).status === 200);
r = await call(`/admin/graduates/${gid}`, { method: 'PUT', token: H, body: { note: 'Bir şirkette yazılım mühendisi', graduationTerm: '2025-2026 Bahar' } });
check('not ve mezuniyet dönemi düzeltilir; denetim kaydı', r.status === 200 && r.data.graduate.note === 'Bir şirkette yazılım mühendisi' && r.data.graduate.graduationTerm === '2025-2026 Bahar'
  && (await col('auditlogs').countDocuments({ action: 'graduate.update', targetId: grad._id })) === 1);
check('boş düzenleme 400; not sınırı 400', (await call(`/admin/graduates/${gid}`, { method: 'PUT', token: H, body: {} })).status === 400
  && (await call(`/admin/graduates/${gid}`, { method: 'PUT', token: H, body: { note: 'x'.repeat(2001) } })).status === 400);
const H2 = await makeHead(await col('users').findOne({ role: 'danisman', department: { $ne: head.department }, isActive: { $ne: false } }));
check('başka bölümün başkanı kaydı göremez/düzenleyemez (404) ve listesinde yok', (await call(`/admin/graduates/${gid}`, { token: H2 })).status === 404
  && (await call(`/admin/graduates/${gid}`, { method: 'PUT', token: H2, body: { note: 'x' } })).status === 404 && !(await call('/admin/graduates', { token: H2 })).data.graduates.some((g) => g._id === gid));
check('silme yok (405)', (await call(`/admin/graduates/${gid}`, { method: 'DELETE', token: H })).status === 405);
check('iptal nedeni zorunlu (400)', (await call(`/admin/graduates/${gid}/cancel`, { method: 'POST', token: H, body: { reason: 'yok' } })).status === 400);
r = await call(`/admin/graduates/${gid}/cancel`, { method: 'POST', token: H, body: { reason: 'Yanlışlıkla arşive alındı' } });
u = await col('users').findOne({ _id: grad._id });
const rec = await col('graduaterecords').findOne({ _id: oid(gid) });
check('iptal: kayıt silinmez, öğrenci önceki durumuna döner', r.status === 200 && rec.status === 'cancelled' && u.isActive === true && u.lifecycle.status === 'active' && !(await call('/admin/graduates', { token: H })).data.graduates.some((g) => g._id === gid));
check('iptal edilmiş kayıt düzenlenemez / yeniden iptal edilemez (409)', (await call(`/admin/graduates/${gid}`, { method: 'PUT', token: H, body: { note: 'x' } })).status === 409
  && (await call(`/admin/graduates/${gid}/cancel`, { method: 'POST', token: H, body: { reason: 'İkinci kez iptal' } })).status === 409);
r = await call('/admin/graduates', { method: 'POST', token: H, body: { studentId: String(grad._id) } });
check('yeniden arşive alınabilir (aynı kayıt kullanılır)', r.status === 201 && r.data.graduate._id === gid && (await col('graduaterecords').countDocuments({ student: grad._id })) === 1);

section('Mezun Arşivi: üniversite eşitlemesi');
const UNI = `http://127.0.0.1:${process.env.UNIVERSITY_MOCK_PORT}/api/v1`;
const uni = (p, body) => fetch(UNI + p, { method: 'PUT', headers: { 'X-Api-Key': process.env.UNIVERSITY_API_KEY, 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
const sync = () => new Promise((resolve) => execFile(process.execPath, ['scripts/university-sync.js'], { cwd: ROOT, env: process.env }, async () => resolve(await col('universitysyncs').find().sort({ startedAt: -1 }).limit(1).next())));
await sync();
const target = await col('users').findOne({ email: 'ogrenci2@ods.edu.tr' });
const staffNo = (await col('users').findOne({ _id: target.danisman })).staffNo;
await uni(`/deneme/ogrenciler/${target.studentNo}`, { ogrenciDurumu: 'Mezun' });
let run = await sync();
let g = await col('graduaterecords').findOne({ student: target._id });
u = await col('users').findOne({ _id: target._id });
check('üniversitede "mezun" görünen öğrenci Mezun Arşivi\'ne alınır (bilgileri dondurulur)', g?.status === 'graduate' && g.source === 'university' && typeof g.gpa === 'number' && g.advisorName && u.isActive === false && u.lifecycle.status === 'graduated' && run.counts.graduated === 1, { g, counts: run.counts, problems: run.problems });
run = await sync();
check('sonraki eşitleme aynı sonuç (yeni kayıt yok)', run.counts.graduated === 0 && (await col('graduaterecords').countDocuments({ student: target._id })) === 1);
await uni(`/deneme/ogrenciler/${target.studentNo}`, { ogrenciDurumu: 'Aktif' });
run = await sync();
g = await col('graduaterecords').findOne({ student: target._id });
u = await col('users').findOne({ _id: target._id });
check('mezun olmayan durumla yeniden görülen öğrencinin eşitleme kaydı iptal olur, hesap etkinleşir', g.status === 'cancelled' && u.isActive === true && u.lifecycle.status === 'active' && run.counts.graduateReturned === 1);

const other = await col('users').findOne({ email: 'ogrenci4@ods.edu.tr' }) || (await col('users').find({ role: 'ogrenci', department: head.department, universitySyncedAt: { $exists: true }, isActive: true, _id: { $nin: [target._id] } }).limit(1).next());
await uni(`/deneme/ogrenciler/${target.studentNo}`, { mezunOlabilir: true, ogrenciDurumu: 'Mezuniyet Aşamasında' });
await uni(`/deneme/ogrenciler/${other.studentNo}`, { mezunOlabilir: false, ogrenciDurumu: 'Aktif' });
await sync();
await uni(`/deneme/ogrenciler/${target.studentNo}/danisman`, { sicilNo: null });
await uni(`/deneme/ogrenciler/${other.studentNo}/danisman`, { sicilNo: null });
await sync();
await sync();
check('2 eşitlemede listede olmayan öğrenci henüz arşivde değil', (await col('users').findOne({ _id: target._id })).isActive === true);
run = await sync();
g = await col('graduaterecords').findOne({ student: target._id });
const o = await col('users').findOne({ _id: other._id });
check('mezuniyet aşamasındayken listeden çıkan öğrenci Mezun Arşivi\'ne alınır', g.status === 'graduate' && g.source === 'university' && (await col('users').findOne({ _id: target._id })).lifecycle.status === 'graduated' && run.counts.graduated >= 1, run.counts);
check('mezuniyete işaret etmeyen öğrenci eskisi gibi "Arşiv"e alınır', o.lifecycle.status === 'archived' && !(await col('graduaterecords').findOne({ student: other._id })));
r = await call('/admin/graduates', { method: 'POST', token: H, body: { studentId: String(other._id), note: 'Mezun olduğu bölümden öğrenildi' } });
check('Arşiv\'deki öğrenci elle Mezun Arşivi\'ne alınabilir', r.status === 201 && (await col('users').findOne({ _id: other._id })).lifecycle.status === 'graduated');
await uni(`/deneme/ogrenciler/${target.studentNo}/danisman`, { sicilNo: staffNo });
await uni(`/deneme/ogrenciler/${other.studentNo}/danisman`, { sicilNo: staffNo });

await summary();
