// Faz 1 — Selçuk test API v2.1 eşitlemesi. Sözleşmeyi (openapi.json, v2.1.0) taklit eden yerel bir sunucuyla çalışır:
// dışarıya hiçbir istek gitmez, bütün kişi ve sayılar uydurmadır. API sunucusu bu grupta Selçuk bağlantısıyla açılır
// (run-tests.js → SUITE_ENV), böylece giriş de bu yerel sunucunun /hesap/dogrula ucuyla yapılır.
import http from 'node:http';
import zlib from 'node:zlib';
import { createRequire } from 'node:module';
import { B, call, check, db, section, summary } from './lib.mjs';

const require = createRequire(import.meta.url);
const PASSWORD = 'dogru-sifre';

/* ───────── Uydurma üniversite verisi (v2.1 biçiminde) ───────── */
const FAC1 = 'Deneme Teknoloji Fakültesi';
const FAC2 = 'Deneme İktisadi ve İdari Bilimler Fakültesi';
const D1 = { birimkod: '900101', bolum: 'Deneme Mühendisliği', fakulte: FAC1 };
const D2 = { birimkod: '900102', bolum: 'Örnek Yazılım Mühendisliği', fakulte: FAC1 };
const D3 = { birimkod: '2001', bolum: 'Deneme İktisat', fakulte: FAC2 }; // altı haneden kısa: 002001 olarak saklanır
const ogr = (no, ad, soyad, dept, durum, more = {}) => ({
  ogrenci_no: no, ad, soyad, cinsiyet: 'K', fakulte: dept.fakulte, birimkod: dept.birimkod.padStart(6, '0'), bolum: dept.bolum,
  ogretim_turu: 'NO', okul_turu: 'GOK', sinif: 2, gano: 2.75, akts: 60, ogrenim_durumu: durum, uyruk: 'T.C.', ...more,
});
const fixture = () => ({
  ayarlar: {
    son_guncelleme: '2026-12-10T01:34:33',
    bolumler: [
      { ...D1, bolum_baskani: 'Prof. Dr. Başkan Bir', bolum_baskani_eposta: 'baskan.bir@selcuk.edu.tr', son_guncelleme: null },
      { ...D2, bolum_baskani: 'Doç. Dr. Başkan İki', bolum_baskani_eposta: 'baskan.iki@selcuk.edu.tr', son_guncelleme: null },
      { ...D3, bolum_baskani: null, bolum_baskani_eposta: null, son_guncelleme: null },
    ],
  },
  birim: {
    900101: [
      { unvan_ad_soyad: 'Prof. Dr. Başkan Bir', eposta: 'baskan.bir@selcuk.edu.tr', ogrenci_sayisi: 1 },
      { unvan_ad_soyad: 'Dr. Öğr. Üyesi Ortak Danışman', eposta: 'ortak.danisman@selcuk.edu.tr', ogrenci_sayisi: 1 },
      { unvan_ad_soyad: 'Öğr. Gör. Epostasız Kişi', eposta: null, ogrenci_sayisi: 3 },
    ],
    900102: [{ unvan_ad_soyad: 'Dr. Öğr. Üyesi Ortak Danışman', eposta: 'Ortak.Danisman@selcuk.edu.tr', ogrenci_sayisi: 2 }],
    '002001': [{ unvan_ad_soyad: 'Doç. Dr. İktisat Danışmanı', eposta: 'iktisat.danisman@selcuk.edu.tr', ogrenci_sayisi: 2 }],
  },
  danisman: {
    'baskan.bir@selcuk.edu.tr': [ogr('99100001', 'Ayşe', 'Birinci', D1, 'OKUYOR', { akts: 120, sinif: 3 })],
    'ortak.danisman@selcuk.edu.tr': [
      ogr('99100002', 'Mehmet', 'İkinci', D2, 'AKTİF-BEKLEMELİ', { cinsiyet: 'E', ogretim_turu: 'İÖ', okul_turu: 'MTOK' }),
      ogr('99100003', 'Zeynep', 'Üçüncü', D2, 'ERASMUS(GİDEN)'),
      ogr('99100004', 'Can', 'Dördüncü', D1, 'KAYIT DONDURMA'),
    ],
    'iktisat.danisman@selcuk.edu.tr': [
      ogr('99100005', 'Elif', 'Beşinci', D3, 'ÖĞRENCİLİK HAKKI YOK'),
      ogr('99100006', 'Burak', 'Altıncı', D3, 'YATAY GEÇİŞ'),
    ],
  },
});
let data = fixture();
const failing = new Set(); // 503 dönecek yollar
const verifyBodies = [];
const requested = [];

const json = (res, status, body) => {
  res.statusCode = status;
  res.setHeader('Content-Type', 'application/json');
  res.end(JSON.stringify(body));
};
const server = http.createServer((req, res) => {
  let body = '';
  req.on('data', (c) => (body += c));
  req.on('end', () => {
    const path = decodeURIComponent(new URL(req.url, 'http://x').pathname);
    requested.push(`${req.method} ${req.url}`);
    if (failing.has(path)) return json(res, 503, { detail: 'geçici hata' });
    if (req.method === 'POST' && path === '/hesap/dogrula') {
      const b = JSON.parse(body || '{}');
      verifyBodies.push(b);
      return json(res, 200, { eposta: b.eposta, dogrulandi: b.sifre === PASSWORD });
    }
    if (path === '/health') return json(res, 200, { durum: 'calisiyor', surum: '2.1.0', veri_yuklenme_zamani: '2026-12-10T01:34:33Z', kayit_sayilari: {}, api_anahtari_gerekli: false, veri_hatasi: null });
    if (path === '/ayarlar') return json(res, 200, data.ayarlar);
    let m = path.match(/^\/birim\/(\d+)\/danismanlar$/);
    if (m) {
      const code = m[1].padStart(6, '0');
      const list = data.birim[code] || data.birim[Number(code)];
      if (!list) return json(res, 404, { detail: 'Birim bulunamadı' });
      const d = data.ayarlar.bolumler.find((x) => x.birimkod.padStart(6, '0') === code);
      return json(res, 200, { birimkod: code, bolum: d.bolum, fakulte: d.fakulte, danisman_sayisi: list.length, danismanlar: list });
    }
    m = path.match(/^\/danisman\/(.+)$/);
    if (m) {
      const key = m[1].toLowerCase();
      const list = data.danisman[key];
      if (!list) return json(res, 404, { detail: 'Danışman bulunamadı' });
      return json(res, 200, { unvan_ad_soyad: key, eposta: key, ogrenci_sayisi: list.length, ogrenciler: list });
    }
    json(res, 404, { detail: 'Not Found' });
  });
});
const url = new URL(process.env.UNIVERSITY_API_URL);
await new Promise((r) => server.listen(Number(url.port), '127.0.0.1', r));

const mongoose = require('mongoose');
require('../src/config/db');
await mongoose.connect(process.env.TEST_MONGO_URI);
const sync = require('../src/services/universitySync');
const d = await db();
const col = (n) => d.collection(n);
const user = (q) => col('users').findOne(q);
const snap = async (no) => {
  const u = await user({ studentNo: no });
  return u && col('academicsnapshots').findOne({ student: u._id, sourceSystem: 'Üniversite API' });
};
const dept = (code) => col('departments').findOne({ code });

/* ───────── 1. İlk eşitleme ───────── */
section('İlk eşitleme: bölümler, danışmanlar, öğrenciler');
let log = await sync.run({ trigger: 'manual' });
check('kısmen başarılı (yalnızca gerekçeli uyarılar: e-postasız danışman, tanınmayan durum)', log.status === 'partial' && log.problems.length === 2, log.problems);
check('sayılar: 2 fakülte + 3 bölüm, 4 danışman, 6 öğrenci', log.counts.units === 5 && log.counts.staff === 4 && log.counts.students === 6, log.counts);
check('kısa birim kodu altı haneye tamamlanır (2001 → 002001)', Boolean(await dept('002001')) && !(await dept('2001')));
check('çağrılan uçlar yalnızca v2.1 uçları', requested.every((r) => /^GET \/(ayarlar|birim\/\d+\/danismanlar|danisman\/[^/]+)$/.test(r)), requested);
check('danışman yolu e-postayla ve kodlanmış (%40)', requested.some((r) => r === 'GET /danisman/baskan.bir%40selcuk.edu.tr'));

section('Bölüm başkanları /ayarlar\'dan');
const d1 = await dept('900101');
const d2 = await dept('900102');
const d3 = await dept('002001');
const head1 = await user({ email: 'baskan.bir@selcuk.edu.tr' });
const head2 = await user({ email: 'baskan.iki@selcuk.edu.tr' });
check('danışman olan başkan: başkan işaretli', String(head1?.headOfDepartment) === String(d1._id) && head1.role === 'danisman');
check('danışman listesinde olmayan başkan: öğrencisiz danışman hesabı açılır, başkan işaretli', head2?.role === 'danisman' && String(head2.headOfDepartment) === String(d2._id) && String(head2.department) === String(d2._id));
check('başkanı öğrencisiz: /danisman ucu çağrılmaz', !requested.some((r) => r.includes('baskan.iki')));
check('API\'de başkanı olmayan bölüm: kimse başkan yapılmaz', !(await user({ headOfDepartment: d3._id })));
check('sicil numarası yok: staffNo boş', !head1.staffNo && !head2.staffNo);

section('E-postasız ve iki bölümlü danışman');
check('e-postası olmayan danışmana hesap açılmaz', !(await user({ name: 'Öğr. Gör. Epostasız Kişi' })));
const noMail = log.departmentProblems.find((p) => /e-postası yok/.test(p.message));
check('uyarı bölümüne yazılır ve öğrenci sayısını söyler', String(noMail?.departmentId) === String(d1._id) && /3 öğrencisi eşitlenemedi/.test(noMail.message), noMail);
const both = await col('users').find({ email: 'ortak.danisman@selcuk.edu.tr' }).toArray();
check('iki bölümde görünen danışmanın tek hesabı var (e-posta küçük harfe çevrilir)', both.length === 1);
check('hesabın bölümü öğrencilerinin çoğunun bölümü (2 öğrenci D2, 1 öğrenci D1)', String(both[0].department) === String(d2._id));
check('danışmanın öğrencileri yalnızca bir kez istenir', requested.filter((r) => r.includes('ortak.danisman')).length === 1);

section('Öğrenci alanları');
const s1 = await user({ studentNo: '99100001' });
const s2 = await user({ studentNo: '99100002' });
const s4 = await user({ studentNo: '99100004' });
check('e-posta numaradan; ad soyad birleşir', s1?.email === '99100001@ogr.selcuk.edu.tr' && s1.name === 'Ayşe Birinci');
check('cinsiyet, öğretim türü (NO → normal, İÖ → ikinci), okul türü', s1.gender === 'female' && s1.educationType === 'normal' && s1.schoolType === 'GOK' && s2.gender === 'male' && s2.educationType === 'second' && s2.schoolType === 'MTOK');
check('öğrenci kendi birim koduna göre bölümüne bağlanır', String(s4.department) === String(d1._id) && String(s2.department) === String(d2._id));
check('danışman eşleşmesi', String(s1.danisman) === String(head1._id) && String(s4.danisman) === String(both[0]._id));
const a1 = await snap('99100001');
check('GANO ve AKTS kaydedilir; mezuniyet kararı yok', a1.gpa === 2.75 && a1.ectsCompleted === 120 && a1.graduationEligibility === undefined, a1);

section('Öğrenim durumları (OBS)');
const states = {};
for (const no of ['99100001', '99100002', '99100003', '99100004', '99100005', '99100006']) {
  const a = await snap(no);
  states[no] = `${a.enrollmentStatus}|${a.obsStatus}`;
}
check('OKUYOR → Aktif', states['99100001'] === 'active|OKUYOR', states);
check('AKTİF-BEKLEMELİ → Aktif (asıl yazı saklanır)', states['99100002'] === 'active|AKTİF-BEKLEMELİ');
check('ERASMUS(GİDEN) → Aktif ve Erasmus işaretli', states['99100003'] === 'active|ERASMUS(GİDEN)' && Boolean((await snap('99100003')).erasmus?.term) && log.counts.erasmus === 1);
check('KAYIT DONDURMA → Kayıt Dondurmuş', states['99100004'] === 'frozen|KAYIT DONDURMA');
check('ÖĞRENCİLİK HAKKI YOK → Pasif', states['99100005'] === 'passive|ÖĞRENCİLİK HAKKI YOK');
check('tanınmayan durum → Bilinmiyor, eşitleme durmaz, uyarı yazılır', states['99100006'] === 'other|YATAY GEÇİŞ' && log.problems.some((p) => /YATAY GEÇİŞ/.test(p)));

/* ───────── 2. Tekrar ───────── */
section('Eşitleme iki kez çalışınca aynı sonuç');
const before = { users: await col('users').countDocuments(), snaps: await col('academicsnapshots').countDocuments(), depts: await col('departments').countDocuments(), assigns: await col('advisorassignments').countDocuments() };
log = await sync.run({ trigger: 'manual' });
const after = { users: await col('users').countDocuments(), snaps: await col('academicsnapshots').countDocuments(), depts: await col('departments').countDocuments(), assigns: await col('advisorassignments').countDocuments() };
check('yeni kayıt yok, değişiklik yok', JSON.stringify(before) === JSON.stringify(after) && log.counts.created === 0 && log.counts.updated === 0 && log.counts.advisorChanged === 0, { before, after, counts: log.counts });
check('aynı uyarılar (2)', log.status === 'partial' && log.problems.length === 2, log.problems);

/* ───────── 3. Üniversitede değişiklik ───────── */
section('Üniversitedeki değişiklik ÖDO\'ya yansır');
data.danisman['ortak.danisman@selcuk.edu.tr'] = data.danisman['ortak.danisman@selcuk.edu.tr'].filter((o) => o.ogrenci_no !== '99100004');
data.danisman['baskan.bir@selcuk.edu.tr'].push(ogr('99100004', 'Can', 'Dördüncü', D1, 'OKUYOR'));
data.danisman['baskan.bir@selcuk.edu.tr'][0].sinif = 4;
log = await sync.run({ trigger: 'manual' });
check('danışman değişikliği tarihçeye yazılır', log.counts.advisorChanged === 1 && String((await user({ studentNo: '99100004' })).danisman) === String(head1._id), log.counts);
check('sınıf ve durum güncellenir', (await user({ studentNo: '99100001' })).classYear === 4 && (await snap('99100004')).enrollmentStatus === 'active');
check('iki bölümlü danışmanın bölümü yeniden hesaplanır (artık yalnızca D2 öğrencisi)', String((await user({ email: 'ortak.danisman@selcuk.edu.tr' })).department) === String(d2._id));

/* ───────── 4. Hatalar ───────── */
section('Eşitleme sırasında 5xx: veri bozulmaz, eşitleme "kısmen"');
const iktisatBefore = await col('users').find({ studentNo: { $in: ['99100005', '99100006'] } }).sort({ studentNo: 1 }).toArray();
data.danisman['iktisat.danisman@selcuk.edu.tr'][0].sinif = 7; // görülürse değişirdi
failing.add('/birim/002001/danismanlar');
log = await sync.run({ trigger: 'manual' });
const iktisatAfter = await col('users').find({ studentNo: { $in: ['99100005', '99100006'] } }).sort({ studentNo: 1 }).toArray();
check('durum "kısmen", neden yazılı', log.status === 'partial' && log.problems.some((p) => /Deneme İktisat: danışman listesi alınamadı — Üniversite sistemi hata verdi \(503\)/.test(p)), log.problems);
check('okunamayan bölümün öğrencilerine dokunulmaz', JSON.stringify(iktisatBefore.map((u) => [u.classYear, String(u.danisman), String(u.department)])) === JSON.stringify(iktisatAfter.map((u) => [u.classYear, String(u.danisman), String(u.department)])));
check('diğer bölümler eşitlenir', log.counts.students === 4, log.counts);
failing.clear();

failing.add('/danisman/ortak.danisman@selcuk.edu.tr');
const ortakStudents = await col('users').countDocuments({ danisman: both[0]._id });
log = await sync.run({ trigger: 'manual' });
check('danışmanın öğrenci listesi alınamazsa öğrencileri yerinde kalır', log.status === 'partial' && (await col('users').countDocuments({ danisman: both[0]._id })) === ortakStudents && log.problems.some((p) => /Ortak Danışman: öğrenci listesi alınamadı/.test(p)), log.problems);
check('öğrencileri okunamayan iki bölümlü danışmanın bölümü değişmez', String((await user({ email: 'ortak.danisman@selcuk.edu.tr' })).department) === String(d2._id));
failing.clear();

failing.add('/ayarlar');
const usersBefore = await col('users').countDocuments();
log = await sync.run({ trigger: 'manual' });
check('/ayarlar alınamazsa eşitleme başarısız, hiçbir kayıt değişmez', log.status === 'failed' && (await col('users').countDocuments()) === usersBefore && /503/.test(log.problems.at(-1)), log.problems);
failing.clear();

data.danisman['iktisat.danisman@selcuk.edu.tr'].push(ogr('99100007', 'Deniz', 'Yedinci', { ...D3, birimkod: '777777' }, 'OKUYOR'));
log = await sync.run({ trigger: 'manual' });
check('bilinmeyen bölüm kodlu öğrenci: uyarı yazılır', log.problems.some((p) => /99100007: 777777 kodlu bölüm bulunamadı/.test(p)), log.problems);

/* ───────── 5. Giriş (yerel /hesap/dogrula) ───────── */
section('Giriş: bölüm başkanları yönetici olarak');
const login = (email, password, role) => call('/auth/login', { method: 'POST', body: { email, password, ...(role ? { role } : {}) } });
let r = await login('baskan.bir@selcuk.edu.tr', PASSWORD, 'admin');
check('danışman olan başkan "Yönetici" girer', r.status === 200 && r.data.user?.role === 'admin', r.status);
r = await login('baskan.iki@selcuk.edu.tr', PASSWORD, 'admin');
check('öğrencisiz başkan "Yönetici" girer', r.status === 200 && r.data.user?.role === 'admin', r.status);
r = await login('ortak.danisman@selcuk.edu.tr', PASSWORD, 'admin');
check('başkan olmayan danışman "Yönetici" giremez (403)', r.status === 403);
r = await login('baskan.bir@selcuk.edu.tr', 'yanlis', 'admin');
check('yanlış şifre 401; şifre yalnızca JSON gövdede gider', r.status === 401 && verifyBodies.at(-1)?.sifre === 'yanlis' && !requested.some((x) => x.includes('yanlis')));

section('Danışman ekranı: okul türü, OBS durumu, mezuniyet sütunu yok');
const token = (await login('ortak.danisman@selcuk.edu.tr', PASSWORD, 'danisman')).data.token;
// Üniversiteden yeni gelen personel önce KVKK gizlilik taahhüdünü verir (Faz 4)
check('yeni personel önce KVKK kapısında (428)', (await call('/danisman/my-students', { token })).status === 428);
await call('/consents/me', { method: 'POST', token, body: { decisions: { personel_gizlilik_taahhudu: true } } });
r = await call('/danisman/my-students?limit=50', { token });
check('mezuniyet bilgisi kaynakta yok: graduationAvailable=false', r.status === 200 && r.data.graduationAvailable === false, r.data.graduationAvailable);
check('okul türü süzgeç seçenekleri', JSON.stringify(r.data.options.schoolType) === JSON.stringify(['GOK', 'MTOK']), r.data.options);
r = await call('/danisman/my-students?schoolType=MTOK', { token });
check('okul türü süzgeci', r.status === 200 && r.data.students.length === 1 && r.data.students[0].studentNo === '99100002');
check('geçersiz okul türü 400', (await call('/danisman/my-students?schoolType=XYZ', { token })).status === 400);
check('oturumsuz 401', (await call('/danisman/my-students?schoolType=MTOK')).status === 401);
const mtok = await user({ studentNo: '99100002' });
r = await call(`/danisman/students/${mtok._id}`, { token });
check('öğrenci penceresi: okul türü ve OBS yazısı', r.status === 200 && r.data.student.schoolType === 'MTOK' && r.data.academic[0].obsStatus === 'AKTİF-BEKLEMELİ');
const xr = await fetch(`${B}/danisman/my-students/export.xlsx`, { method: 'POST', headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' }, body: JSON.stringify({ ids: [String(mtok._id)] }) });
const buf = Buffer.from(await xr.arrayBuffer());
let at = 0;
let sheet = '';
while (buf.readUInt32LE(at) === 0x04034b50) {
  const size = buf.readUInt32LE(at + 18);
  const nameLength = buf.readUInt16LE(at + 26);
  const name = buf.toString('utf8', at + 30, at + 30 + nameLength);
  const content = zlib.inflateRawSync(buf.subarray(at + 30 + nameLength, at + 30 + nameLength + size)).toString('utf8');
  if (name === 'xl/worksheets/sheet1.xml') sheet = content;
  at += 30 + nameLength + size;
}
check('Excel\'de "Mezun Olabilir mi?" sütunu yok', xr.status === 200 && sheet.includes('Kayıt Durumu') && !sheet.includes('Mezun Olabilir'));
check('silme yok (405)', (await call(`/danisman/my-students/${mtok._id}`, { method: 'DELETE', token })).status === 405);

server.close();
await mongoose.disconnect();
await summary();
