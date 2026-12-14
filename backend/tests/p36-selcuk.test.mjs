// Selçuk API bağdaştırıcısı (test API v2.1): yayımlanan biçimi taklit eden yerel bir sunucuyla (dışarıya istek gitmez, uydurma veri).
// Ayrıntılı eşitleme durumları p37-selcuk-v21'de; bu grup bağdaştırıcının temel eşlemesini, Bilgi Formu'nu ve doğrulamayı sınar.
import http from 'node:http';
import { createRequire } from 'node:module';
import { check, db, section, summary } from './lib.mjs';

const require = createRequire(import.meta.url);
const sent = [];
const dept = { birimkod: '099001', bolum: 'Deneme Mühendisliği Bölümü', fakulte: 'Deneme Fakültesi' };
const student = (no, ad, soyad, durum, more = {}) => ({
  ogrenci_no: no, ad, soyad, cinsiyet: 'K', fakulte: dept.fakulte, birimkod: dept.birimkod, bolum: dept.bolum,
  ogretim_turu: 'İÖ', okul_turu: 'MTOK', sinif: 4, gano: 3.12, akts: 210, ogrenim_durumu: durum, uyruk: 'T.C.', ...more,
});
const routes = {
  '/ayarlar': { son_guncelleme: null, bolumler: [{ ...dept, bolum_baskani: 'Doç. Dr. Başkan Kişi', bolum_baskani_eposta: 'baskan@selcuk.edu.tr', son_guncelleme: null }] },
  '/birim/099001/danismanlar': {
    ...dept, danisman_sayisi: 3,
    danismanlar: [
      { unvan_ad_soyad: 'Doç. Dr. Başkan Kişi', eposta: 'baskan@selcuk.edu.tr', ogrenci_sayisi: 0 },
      { unvan_ad_soyad: 'Doç. Dr. Danışman Kişi', eposta: 'danisman90@selcuk.edu.tr', ogrenci_sayisi: 3 },
      { unvan_ad_soyad: 'Doç. Dr. Epostasız Kişi', eposta: null, ogrenci_sayisi: 1 },
    ],
  },
  '/danisman/danisman90@selcuk.edu.tr': {
    unvan_ad_soyad: 'Doç. Dr. Danışman Kişi', eposta: 'danisman90@selcuk.edu.tr', ogrenci_sayisi: 3,
    ogrenciler: [student('990000001', 'Birinci', 'Öğrenci', 'OKUYOR'), student('990000002', 'İkinci', 'Öğrenci', 'ÖĞRENCİLİK HAKKI YOK'), student('990000003', 'Üçüncü', 'Öğrenci', 'KAYIT DONDURMA')],
  },
};
const server = http.createServer((req, res) => {
  let body = '';
  req.on('data', (c) => (body += c));
  req.on('end', () => {
    res.setHeader('Content-Type', 'application/json');
    const path = decodeURIComponent(req.url);
    if (path === '/hesap/dogrula') { const b = JSON.parse(body); sent.push(b); return res.end(JSON.stringify({ eposta: b.eposta, dogrulandi: b.sifre === 'dogru' })); }
    res.statusCode = routes[path] ? 200 : 404;
    res.end(JSON.stringify(routes[path] || { detail: 'yok' }));
  });
});
await new Promise((r) => server.listen(0, '127.0.0.1', r));
Object.assign(process.env, { UNIVERSITY_PROVIDER: 'selcuk', UNIVERSITY_API_URL: `http://127.0.0.1:${server.address().port}` });

const mongoose = require('mongoose');
require('../src/config/db');
await mongoose.connect(process.env.TEST_MONGO_URI);
const uni = require('../src/integration/universityClient');
const sync = require('../src/services/universitySync');
const F = require('../src/dictionary/infoForm');
const { studentFills, graduationAvailable } = require('../src/integration/universityProvider');
const d = await db();
const col = (n) => d.collection(n);

section('Eşitleme');
const log = await sync.run({ trigger: 'manual' });
check('kısmen: yalnızca e-postasız danışman uyarısı', log.status === 'partial' && log.problems.length === 1 && /e-postası yok/.test(log.problems[0]), log.problems);
check('bölüm /ayarlar\'dan; fakülte bölümden', Boolean(await col('departments').findOne({ code: '099001' })) && Boolean(await col('faculties').findOne({ name: 'Deneme Fakültesi' })));
const head = await col('users').findOne({ email: 'baskan@selcuk.edu.tr' });
check('bölüm başkanı /ayarlar\'dan işaretli (ek dosya yok)', Boolean(head?.headOfDepartment));
check('e-postası olmayan danışmana hesap açılmaz', !(await col('users').findOne({ name: 'Doç. Dr. Epostasız Kişi' })));
const s = await col('users').findOne({ studentNo: '990000001' });
check('öğrenci e-postası numaradan; danışmanı bağlı', s?.email === '990000001@ogr.selcuk.edu.tr' && Boolean(s.danisman));
check('cinsiyet, öğretim türü ve okul türü API\'den', s.gender === 'female' && s.educationType === 'second' && s.schoolType === 'MTOK');
const states = [];
for (const no of ['990000001', '990000002', '990000003']) {
  const u = await col('users').findOne({ studentNo: no });
  const snap = await col('academicsnapshots').findOne({ student: u._id });
  states.push(snap.enrollmentStatus);
  if (no === '990000001') check('GANO ve AKTS; mezuniyet kararı yok', snap.gpa === 3.12 && snap.ectsCompleted === 210 && snap.graduationEligibility === undefined, snap);
}
check('öğrenim durumları', states.join() === 'active,passive,frozen', states);

section('Form ve giriş');
check('öğrenciye bırakılan hesap alanı yok; mezuniyet sütunu kapalı', studentFills().length === 0 && graduationAvailable() === false);
const kept = F.withAccount({ personal: { gender: 'male', educationType: 'normal', email: 'baska@x.tr' } }, { email: s.email, gender: s.gender, educationType: s.educationType });
check('formda üniversitenin değeri geçerlidir (öğrencinin eski cevabı yok sayılır)', kept.personal.gender === 'female' && kept.personal.educationType === 'second' && kept.personal.email === s.email);
check('doğrulama: doğru true, yanlış false', (await uni.verify(s.email, 'dogru')) === true && (await uni.verify(s.email, 'yanlis')) === false);
check('şifre JSON gövdede gider', sent[0]?.eposta === s.email && sent[0]?.sifre === 'dogru');

server.close();
await mongoose.disconnect();
await summary();
