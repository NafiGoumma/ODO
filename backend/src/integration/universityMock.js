// DENEME üniversite servisi. Üniversitenin gerçek API belgesi gelene kadar, ÖDO'nun beklediği biçimde (UNIVERSITE_API.md)
// cevap veren küçük bir sunucudur. Yalnızca geliştirme, test ve sunum içindir; üretimde çalıştırılmaz.
//
// - Veri kendi JSON dosyasındadır. Dosya yoksa ÖDO'nun o anki (örnek) veritabanından BİR KEZ üretilir; sonra
//   ÖDO'dan bağımsızdır: değişiklikler yalnızca bu dosyada yapılır ve ÖDO'ya eşitlemeyle yansır.
// - "Deneme yönetimi" uçları (/deneme/...) üniversite tarafında yapılan bir değişikliği (ör. danışman değişikliği)
//   taklit etmek içindir; gerçek üniversite API'sinde bulunmaz.
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const express = require('express');
const bcrypt = require('bcryptjs');

const STATUS_LABEL = { active: 'Aktif', leave: 'İzinli', graduated: 'Mezun', withdrawn: 'Ayrıldı', suspended: 'Uzaklaştırma' };

/* ───────── İlk veri: ÖDO'nun örnek veritabanından ───────── */

async function bootstrap() {
  const T = require('mongoose').trusted;
  const User = require('../models/User');
  const Faculty = require('../models/Faculty');
  const Department = require('../models/Department');
  const OrganizationUnit = require('../models/OrganizationUnit');
  const AcademicSnapshot = require('../models/AcademicSnapshot');

  const faculties = await Faculty.find().sort({ name: 1 }).lean();
  const departments = await Department.find().sort({ name: 1, _id: 1 }).lean();
  const unitCodes = new Map((await OrganizationUnit.find({ legacyDepartmentId: T({ $exists: true }), code: T({ $type: 'string' }) }).select('legacyDepartmentId code').lean())
    .map((u) => [String(u.legacyDepartmentId), u.code]));
  const facultyCode = new Map(faculties.map((f, i) => [String(f._id), f.code || `F${String(i + 1).padStart(2, '0')}`]));
  const used = new Set();
  const departmentCode = new Map(departments.map((d, i) => {
    let code = d.code || unitCodes.get(String(d._id)) || `B${String(i + 1).padStart(3, '0')}`;
    if (used.has(code)) code = `B${String(i + 1).padStart(3, '0')}`;
    used.add(code);
    return [String(d._id), code];
  }));

  const users = await User.find({ role: T({ $in: ['ogrenci', 'danisman', 'admin'] }) }).select('+password').sort({ createdAt: 1, _id: 1 }).lean();
  const advisors = users.filter((u) => u.role === 'danisman');
  const staffNo = new Map(advisors.map((u, i) => [String(u._id), u.staffNo || String(100001 + i)]));
  const snapshots = await AcademicSnapshot.find().sort({ term: 1, syncedAt: 1 }).lean();
  const latest = new Map(snapshots.map((s) => [String(s.student), s]));

  const students = users.filter((u) => u.role === 'ogrenci' && u.studentNo);
  const data = {
    olusturulma: new Date().toISOString(),
    kapali: false,
    birimler: [
      ...faculties.map((f) => ({ birimKod: facultyCode.get(String(f._id)), birimAdi: f.name, tur: 'fakulte', ustBirimKod: null })),
      ...departments.map((d) => ({ birimKod: departmentCode.get(String(d._id)), birimAdi: d.name, tur: 'bolum', ustBirimKod: facultyCode.get(String(d.faculty)) || null })),
    ],
    personel: advisors.map((u) => ({
      sicilNo: staffNo.get(String(u._id)), adSoyad: u.name, eposta: u.email, unvan: 'Öğretim Üyesi',
      birimKod: departmentCode.get(String(u.headOfDepartment || u.department)) || null, aktif: u.isActive !== false,
      bolumBaskani: Boolean(u.headOfDepartment),
    })),
    ogrenciler: students.map((u, i) => {
      const s = latest.get(String(u._id));
      const erasmus = u.isActive !== false && u.classYear >= 3 && i % 11 === 4;
      return {
        ogrenciNo: u.studentNo, adSoyad: u.name, eposta: u.email,
        bolumKod: departmentCode.get(String(u.department)) || null,
        sinif: u.classYear || null,
        cinsiyet: u.gender === 'female' ? 'K' : u.gender === 'male' ? 'E' : null,
        ogretimTuru: u.educationType === 'second' ? 'İÖ' : 'NÖ',
        gano: typeof s?.gpa === 'number' ? s.gpa : null,
        mezunOlabilir: s?.graduationEligibility ? s.graduationEligibility === 'eligible' : null,
        ogrenciDurumu: STATUS_LABEL[s?.enrollmentStatus] || (u.isActive === false ? 'Ayrıldı' : 'Aktif'),
        uyruk: u.nationality || (i % 9 === 7 ? 'Azerbaycan' : i % 13 === 5 ? 'Suriye' : 'T.C.'),
        danismanSicilNo: u.danisman ? staffNo.get(String(u.danisman)) || null : null,
        erasmus: erasmus ? { donem: '2026-2027 Bahar', ulke: i % 2 ? 'Almanya' : 'Polonya', universite: i % 2 ? 'Technische Universität Dresden' : 'Politechnika Warszawska' } : null,
      };
    }),
    // Giriş doğrulaması için: e-posta ve şifre karması (yalnızca deneme)
    hesaplar: users.filter((u) => u.isActive !== false && u.password).map((u) => ({ eposta: u.email, sifre: u.password })),
  };
  fillMissing(data);
  return data;
}

// Gerçek üniversite sistemi her öğrenci için not ortalaması ve mezuniyet durumu gönderir; deneme verisinde boş kalanlar
// doldurulur. Değerler öğrenci numarasından türetilir (her açılışta aynı). Dolu değerlere dokunulmaz; sonuç: değişen sayı.
function fillMissing(data) {
  let changed = 0;
  for (const o of data.ogrenciler) {
    const n = crypto.createHash('sha256').update(String(o.ogrenciNo)).digest().readUInt16BE(0);
    if (typeof o.gano !== 'number') { o.gano = (200 + (n % 181)) / 100; changed++; }
    if (typeof o.mezunOlabilir !== 'boolean') { o.mezunOlabilir = o.sinif >= 4 && o.gano >= 2; changed++; }
    if (typeof o.akts !== 'number') { o.akts = Math.max(0, (o.sinif || 1) - 1) * 60 + 30; changed++; }
    if (typeof o.aktsDonem !== 'number') { o.aktsDonem = 30; changed++; }
  }
  return changed;
}

/* ───────── Sunucu ───────── */

function createApp(store) {
  const app = express();
  app.disable('x-powered-by');
  app.use(express.json({ limit: '50kb' }));
  const key = Buffer.from(store.apiKey);
  const save = () => store.persist();
  const db = () => store.data;

  // Her istek servis anahtarı ister (X-Api-Key); anahtar sabit zamanlı karşılaştırılır
  app.use((req, res, next) => {
    const given = Buffer.from(String(req.get('x-api-key') || ''));
    if (given.length !== key.length || !crypto.timingSafeEqual(given, key)) return res.status(401).json({ hata: 'Geçersiz servis anahtarı' });
    if (db().kapali && !req.path.startsWith('/api/v1/deneme/')) return res.status(503).json({ hata: 'Servis geçici olarak kullanılamıyor' });
    next();
  });

  const v1 = express.Router();
  const publicStudent = (o) => {
    const unit = db().birimler.find((b) => b.birimKod === o.bolumKod);
    const faculty = unit && db().birimler.find((b) => b.birimKod === unit.ustBirimKod);
    return {
      ogrenciNo: o.ogrenciNo, adSoyad: o.adSoyad, eposta: o.eposta, fakulteAdi: faculty?.birimAdi || null, bolumKod: o.bolumKod,
      bolumAdi: unit?.birimAdi || null, sinif: o.sinif, cinsiyet: o.cinsiyet, ogretimTuru: o.ogretimTuru, gano: o.gano, mezunOlabilir: o.mezunOlabilir,
      akts: o.akts, aktsDonem: o.aktsDonem, ogrenciDurumu: o.ogrenciDurumu, uyruk: o.uyruk,
    };
  };

  v1.get('/birimler', (_req, res) => res.json({ birimler: db().birimler }));
  v1.get('/birimler/:kod/personel', (req, res) => {
    if (!db().birimler.some((b) => b.birimKod === req.params.kod)) return res.status(404).json({ hata: 'Birim bulunamadı' });
    res.json({ personel: db().personel.filter((p) => p.birimKod === req.params.kod && p.aktif).map(({ sicilNo, adSoyad, eposta, unvan, bolumBaskani }) => ({ sicilNo, adSoyad, eposta, unvan, bolumBaskani: Boolean(bolumBaskani) })) });
  });
  v1.get('/danismanlar/:sicil/ogrenciler', (req, res) => {
    if (!db().personel.some((p) => p.sicilNo === req.params.sicil)) return res.status(404).json({ hata: 'Personel bulunamadı' });
    res.json({ ogrenciler: db().ogrenciler.filter((o) => o.danismanSicilNo === req.params.sicil).map(publicStudent) });
  });
  v1.get('/ogrenciler/:no/mezuniyet', (req, res) => {
    const o = db().ogrenciler.find((x) => x.ogrenciNo === req.params.no);
    if (!o) return res.status(404).json({ hata: 'Öğrenci bulunamadı' });
    res.json({ ogrenciNo: o.ogrenciNo, mezunOlabilir: o.mezunOlabilir });
  });
  v1.get('/erasmus/ogrenciler', (_req, res) => res.json({
    ogrenciler: db().ogrenciler.filter((o) => o.erasmus).map((o) => ({ ogrenciNo: o.ogrenciNo, adSoyad: o.adSoyad, ...o.erasmus })),
  }));
  v1.post('/dogrulama', async (req, res) => {
    const { eposta, sifre } = req.body || {};
    if (typeof eposta !== 'string' || typeof sifre !== 'string') return res.status(400).json({ hata: 'eposta ve sifre zorunludur' });
    const account = db().hesaplar.find((h) => h.eposta === eposta.trim().toLowerCase());
    res.json({ sonuc: Boolean(account && (await bcrypt.compare(sifre, account.sifre))) });
  });

  // Deneme yönetimi: üniversite tarafındaki bir değişikliği taklit eder
  v1.put('/deneme/hesaplar', async (req, res) => {
    const { eposta, sifre } = req.body || {};
    if (typeof eposta !== 'string' || typeof sifre !== 'string' || sifre.length < 8) return res.status(400).json({ hata: 'eposta ve en az 8 karakterlik sifre zorunludur' });
    const account = db().hesaplar.find((h) => h.eposta === eposta.trim().toLowerCase());
    if (!account) return res.status(404).json({ hata: 'Hesap bulunamadı' });
    account.sifre = await bcrypt.hash(sifre, 10);
    save();
    res.json({ tamam: true });
  });
  v1.put('/deneme/ogrenciler/:no/danisman', (req, res) => {
    const o = db().ogrenciler.find((x) => x.ogrenciNo === req.params.no);
    if (!o) return res.status(404).json({ hata: 'Öğrenci bulunamadı' });
    // sicilNo: null → öğrencinin danışmanı yok (hiçbir danışman listesinde görünmez; ör. kaydı silinmiş öğrenci denemesi)
    if (req.body?.sicilNo !== null && !db().personel.some((p) => p.sicilNo === req.body?.sicilNo)) return res.status(400).json({ hata: 'Personel bulunamadı' });
    o.danismanSicilNo = req.body.sicilNo;
    save();
    res.json({ ogrenci: publicStudent(o), danismanSicilNo: o.danismanSicilNo });
  });
  v1.put('/deneme/personel/:sicil/baskan', (req, res) => {
    const p = db().personel.find((x) => x.sicilNo === req.params.sicil);
    if (!p) return res.status(404).json({ hata: 'Personel bulunamadı' });
    p.bolumBaskani = Boolean(req.body?.bolumBaskani);
    save();
    res.json({ sicilNo: p.sicilNo, bolumBaskani: p.bolumBaskani });
  });
  const EDITABLE = ['adSoyad', 'cinsiyet', 'ogretimTuru', 'sinif', 'gano', 'mezunOlabilir', 'ogrenciDurumu', 'uyruk', 'erasmus'];
  v1.put('/deneme/ogrenciler/:no', (req, res) => {
    const o = db().ogrenciler.find((x) => x.ogrenciNo === req.params.no);
    if (!o) return res.status(404).json({ hata: 'Öğrenci bulunamadı' });
    for (const k of EDITABLE) if (req.body && k in req.body) o[k] = req.body[k];
    save();
    res.json({ ogrenci: publicStudent(o), erasmus: o.erasmus });
  });
  // Deneme verisini ÖDO'nun o anki veritabanından yeniden üretir (testlerde veritabanı yeniden yüklenince)
  v1.post('/deneme/sifirla', async (_req, res, next) => {
    try {
      store.data = await bootstrap();
      save();
      res.json({ ogrenci: db().ogrenciler.length, personel: db().personel.length });
    } catch (e) { next(e); }
  });
  v1.put('/deneme/durum', (req, res) => {
    db().kapali = Boolean(req.body?.kapali);
    save();
    res.json({ kapali: db().kapali });
  });

  app.use('/api/v1', v1);
  app.use((_req, res) => res.status(404).json({ hata: 'Bulunamadı' }));
  // eslint-disable-next-line no-unused-vars
  app.use((err, _req, res, _next) => res.status(400).json({ hata: 'Geçersiz istek' }));
  return app;
}

// Ayarlar: UNIVERSITY_MOCK_PORT (5100), UNIVERSITY_API_KEY, UNIVERSITY_MOCK_FILE, UNIVERSITY_MOCK_RESET=1 (her açılışta yeniden üret)
async function startMock() {
  const port = Number(process.env.UNIVERSITY_MOCK_PORT || 5100);
  const dbName = require('mongoose').connection.name || 'ods';
  const file = process.env.UNIVERSITY_MOCK_FILE || path.join(__dirname, '..', '..', 'data', 'universite-deneme', `${dbName}.json`);
  const store = {
    apiKey: process.env.UNIVERSITY_API_KEY || 'deneme-anahtari',
    data: null,
    persist() { fs.mkdirSync(path.dirname(file), { recursive: true }); fs.writeFileSync(file, JSON.stringify(this.data, null, 1)); },
  };
  if (process.env.UNIVERSITY_MOCK_RESET !== '1' && fs.existsSync(file)) {
    store.data = JSON.parse(fs.readFileSync(file, 'utf8'));
    if (fillMissing(store.data)) store.persist();
  } else {
    store.data = await bootstrap();
    store.persist();
  }
  const server = createApp(store).listen(port, '127.0.0.1');
  await new Promise((resolve, reject) => { server.once('listening', resolve); server.once('error', reject); });
  console.log(`Deneme üniversite servisi: http://127.0.0.1:${port}/api/v1 (${store.data.ogrenciler.length} öğrenci, ${store.data.personel.length} personel)`);
  return { server, url: `http://127.0.0.1:${port}/api/v1` };
}

module.exports = { startMock, bootstrap, createApp };
