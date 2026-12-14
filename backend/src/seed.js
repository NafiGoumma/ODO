// Sahte (demo) veri. Doğrudan çalıştırma: `npm run seed` (mevcut veriyi SİLER).
// Rastgelelik sabit tohumlu olduğu için her çalıştırmada aynı veri üretilir.
const mongoose = require('mongoose');
const User = require('./models/User');
const Faculty = require('./models/Faculty');
const Department = require('./models/Department');
const StudentProfile = require('./models/StudentProfile');
const ProfileChange = require('./models/ProfileChange');
const Notification = require('./models/Notification');
const OrganizationUnit = require('./models/OrganizationUnit');
const UnitLeadershipAssignment = require('./models/UnitLeadershipAssignment');
const ProfileReview = require('./models/ProfileReview');
const AdvisorAssignment = require('./models/AdvisorAssignment');
const AdvisingMeeting = require('./models/AdvisingMeeting');
const MeetingRequest = require('./models/MeetingRequest');
const RoleAssignment = require('./models/RoleAssignment');
const AcademicSnapshot = require('./models/AcademicSnapshot');
const AuditLog = require('./models/AuditLog');
const { PRIVACY_NOTICE } = require('./config/privacy');
const { addDemoAdvising, addDemoAcademic, addDemoProfiles } = require('./services/demoExtras');
const { addDemoStudentFields } = require('./services/demoStudentFields');
const RecordHistory = require('./models/RecordHistory');
const { allowDemoReset } = require('./utils/preserve');
// Turnuva modülünün koleksiyonları (demo sıfırlamasında temizlenir)
const UserPhoto = require('./models/UserPhoto');
const orgImport = require('./services/orgImport');
const searchIndex = require('./services/searchIndex');
const advisorService = require('./services/advisorService');
const { LEGACY, HOBBY_MAP, employmentFromJob, codes, completion } = require('./dictionary/profile');
const { currentTerm } = require('./config/terms');
const org = require('./services/orgService');
const { FIRST_M, FIRST_F, genderOf } = require('./services/demoGender');

const DEMO_PASSWORD = 'Demo1234';

// Basit sabit tohumlu üretici (mulberry32)
function rng(seed) {
  return () => {
    seed |= 0;
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const rand = rng(2026);
// Yeni alanlar ayrı üreticiyle dolar, böylece mevcut örnek veri değişmez.
const rand2 = rng(77);
const phone2 = () => `05${30 + Math.floor(rand2() * 30)} ${100 + Math.floor(rand2() * 900)} ${10 + Math.floor(rand2() * 90)} ${10 + Math.floor(rand2() * 90)}`;
const pickOne = (arr) => arr[Math.floor(rand() * arr.length)];
const pickSome = (arr, min, max) => {
  const n = min + Math.floor(rand() * (max - min + 1));
  return [...arr].sort(() => rand() - 0.5).slice(0, n);
};
const between = (min, max) => min + Math.floor(rand() * (max - min + 1));
const daysAgo = (d) => new Date(Date.now() - d * 86400000 - between(0, 86400000));

const STRUCTURE = {
  'Mühendislik Fakültesi': ['Bilgisayar Mühendisliği', 'Elektrik-Elektronik Mühendisliği', 'Makine Mühendisliği', 'İnşaat Mühendisliği'],
  'İktisadi ve İdari Bilimler Fakültesi': ['İşletme', 'İktisat', 'Uluslararası İlişkiler'],
  'Fen-Edebiyat Fakültesi': ['Matematik', 'Fizik', 'Türk Dili ve Edebiyatı'],
  'Eğitim Fakültesi': ['Sınıf Öğretmenliği', 'Rehberlik ve Psikolojik Danışmanlık'],
};

// Resmî akademik yapı yüklendiğinde demo kişileri GERÇEK birimlere yerleştirilir (demo bölüm adı → resmî birim).
// SEED_OFFICIAL_ORG=0: küçük sabit örnek yapı (yalnızca otomatik testler için).
const OFFICIAL_PLACEMENT = {
  'Bilgisayar Mühendisliği': ['Teknoloji Fakültesi', 'Bilgisayar Mühendisliği'],
  'Elektrik-Elektronik Mühendisliği': ['Teknoloji Fakültesi', 'Elektrik-Elektronik Mühendisliği'],
  'Makine Mühendisliği': ['Teknoloji Fakültesi', 'Makine Mühendisliği'],
  'İnşaat Mühendisliği': ['Teknoloji Fakültesi', 'Mekatronik Mühendisliği'],
  'İşletme': ['İktisadi ve İdari Bilimler Fakültesi', 'İşletme'],
  'İktisat': ['İktisadi ve İdari Bilimler Fakültesi', 'İktisat'],
  'Uluslararası İlişkiler': ['İktisadi ve İdari Bilimler Fakültesi', 'Uluslararası İlişkiler'],
  'Matematik': ['Fen Fakültesi', 'Matematik'],
  'Fizik': ['Fen Fakültesi', 'Fizik'],
  'Türk Dili ve Edebiyatı': ['Edebiyat Fakültesi', 'Türk Dili ve Edebiyatı'],
  'Sınıf Öğretmenliği': ['Eğitim Fakültesi', 'Temel Eğitim'],
  'Rehberlik ve Psikolojik Danışmanlık': ['Eğitim Fakültesi', 'Eğitim Bilimleri'],
};

async function placeOfficial() {
  await org.ensureRoot();
  const stats = await orgImport.importDataset(orgImport.loadDataset(), { apply: true });
  if (stats.errors.length) throw new Error(`Resmî yapı yüklenemedi: ${stats.errors.slice(0, 3).join('; ')}`);
  const depByName = {};
  for (const [demoName, [facultyName, depName]] of Object.entries(OFFICIAL_PLACEMENT)) {
    const faculty = await Faculty.findOne({ name: facultyName });
    const dep = faculty && (await Department.findOne({ name: depName, faculty: faculty._id }));
    if (!dep) throw new Error(`Resmî birim bulunamadı: ${facultyName} / ${depName}`);
    depByName[demoName] = dep;
  }
  return depByName;
}

const ADVISORS = [
  ['Dr. Öğr. Üyesi Mehmet Yılmaz', 'danisman@ods.edu.tr', 'Bilgisayar Mühendisliği'],
  ['Doç. Dr. Zeynep Kaya', 'danisman2@ods.edu.tr', 'Bilgisayar Mühendisliği'],
  ['Prof. Dr. Hüseyin Arslan', 'h.arslan@ods.edu.tr', 'Elektrik-Elektronik Mühendisliği'],
  ['Dr. Öğr. Üyesi Selin Aydın', 's.aydin@ods.edu.tr', 'Makine Mühendisliği'],
  ['Doç. Dr. Murat Çelik', 'm.celik@ods.edu.tr', 'İşletme'],
  ['Dr. Öğr. Üyesi Gülşen Koç', 'g.koc@ods.edu.tr', 'İktisat'],
  ['Prof. Dr. Ahmet Şimşek', 'a.simsek@ods.edu.tr', 'Matematik'],
  ['Dr. Öğr. Üyesi Derya Polat', 'd.polat@ods.edu.tr', 'Rehberlik ve Psikolojik Danışmanlık'],
];

const LAST = ['Demir', 'Şahin', 'Öztürk', 'Yıldız', 'Aydın', 'Özdemir', 'Arslan', 'Doğan', 'Kılıç', 'Aslan', 'Çetin', 'Kara', 'Koç', 'Kurt', 'Özkan', 'Şimşek', 'Polat', 'Erdoğan', 'Güneş', 'Aksoy'];
const JOBS_F = ['İşçi', 'Memur', 'Esnaf', 'Çiftçi', 'Şoför', 'Emekli', 'Öğretmen', 'Mühendis', 'İnşaat ustası', 'İşsiz', 'Serbest meslek', 'Güvenlik görevlisi'];
const JOBS_M = ['Ev hanımı', 'Memur', 'Öğretmen', 'Hemşire', 'İşçi', 'Emekli', 'Terzi', 'Esnaf', 'Temizlik görevlisi', 'Muhasebeci'];
const HOUSING = ['Ailesiyle evde', 'Öğrenci yurdu', 'Kiralık ev', 'Arkadaşlarıyla evde'];
const FAMILY_HOUSE = ['Kendi evi', 'Kira', 'Kira', 'Lojman'];
const HOBBIES = ['Satranç', 'Futbol', 'Basketbol', 'Kitap okumak', 'Müzik', 'Gitar', 'Fotoğrafçılık', 'Yüzme', 'Resim', 'Yazılım', 'Doğa yürüyüşü', 'Sinema', 'Voleybol', 'Tiyatro'];
const ASCII = { ç: 'c', ğ: 'g', ı: 'i', İ: 'i', ö: 'o', ş: 's', ü: 'u', Ç: 'c', Ğ: 'g', Ö: 'o', Ş: 's', Ü: 'u' };
const slug = (s) => s.replace(/[çğıİöşüÇĞÖŞÜ]/g, (c) => ASCII[c]).toLowerCase();

// Yapılandırılmış profil alanları ayrı üreticiyle doldurulur (mevcut örnek verinin sırası bozulmaz)
const rand3 = rng(303);
const pick3 = (arr) => arr[Math.floor(rand3() * arr.length)];
const DISTRICTS = ['Selçuklu', 'Meram', 'Karatay'];
const STREETS = ['Bosna Hersek Mah. Kule Sok.', 'Yazır Mah. Kampüs Cad.', 'Akademi Mah. Yeni İstanbul Cad.', 'Beyhekim Mah. Lale Sok.', 'Feritpaşa Mah. Gül Sok.'];
const COMPANIES = ['Konya Yazılım A.Ş.', 'Anadolu Makine Ltd.', 'Selçuklu Belediyesi', 'Meram Eğitim Vakfı', 'Teknokent Ar-Ge'];
function enrichProfile(doc, fixed) {
  const pi = doc.parentInfo;
  const full = Boolean(pi.fatherJob);
  const r = () => rand3();
  doc.address = `${pick3(STREETS)} No:${1 + Math.floor(r() * 60)}, ${pick3(DISTRICTS)}/Konya`;
  if (full) {
    pi.fatherEmployment = employmentFromJob(pi.fatherJob);
    pi.motherEmployment = employmentFromJob(pi.motherJob);
    pi.fatherEducation = pick3(['primary', 'secondary', 'high_school', 'high_school', 'bachelor']);
    pi.motherEducation = pick3(['primary', 'primary', 'secondary', 'high_school', 'associate']);
    const size = 3 + Math.floor(r() * 5);
    doc.family = { size, siblings: Math.max(0, size - 2 - Math.floor(r() * 2)), dependents: Math.max(1, size - 2) };
    doc.economic = { monthlyExpenses: (6 + Math.floor(r() * 20)) * 500, incomeMeasuredAt: new Date(Date.now() - Math.floor(r() * 120) * 86400000) };
    if (r() < 0.2) doc.economic.otherSupport = { has: true, supportType: pick3(['food', 'financial']), provider: pick3(['KYK', 'Belediye', 'Özel vakıf']) };
    if (r() < 0.3) doc.experiences = [{ type: pick3(['internship', 'work', 'volunteer']), title: pick3(['Yaz stajı', 'Yarı zamanlı satış danışmanı', 'Gönüllü eğitmen']), organization: pick3(COMPANIES), startDate: new Date('2026-06-15'), endDate: new Date('2026-08-15') }];
    doc.skills = { languages: [{ language: 'İngilizce', level: pick3(['A2', 'B1', 'B2', 'C1']) }], technical: r() < 0.5 ? ['MS Office'] : [] };
  }
  const interests = { sports: [], cultural: [], tech: [], activities: [] };
  for (const h of doc.hobbies || []) { const m = HOBBY_MAP[h]; if (m && !interests[m[0]].includes(m[1])) interests[m[0]].push(m[1]); }
  if (r() < 0.4) interests.activities.push(pick3(codes('activities')));
  doc.interests = interests;
  if (fixed || r() < 0.6) {
    doc.lastReviewTerm = currentTerm();
    doc.lastReviewedAt = new Date(Date.now() - Math.floor(r() * 30) * 86400000);
  }
  if (fixed) {
    doc.address = 'Bosna Hersek Mah. Kule Sok. No:12, Selçuklu/Konya';
    doc.family = { size: 5, siblings: 2, dependents: 3 };
    doc.economic = { monthlyExpenses: 7500, incomeMeasuredAt: new Date('2026-09-15') };
    doc.interests = { sports: ['chess', 'football'], cultural: ['reading'], tech: ['software'], activities: ['student_clubs'] };
    doc.skills = { languages: [{ language: 'İngilizce', level: 'B2' }], technical: ['Python', 'JavaScript'] };
    doc.experiences = [{ type: 'internship', title: 'Yazılım stajı', organization: 'Konya Teknokent', startDate: new Date('2026-07-01'), endDate: new Date('2026-08-29') }];
  }
}

// DEMO: her öğrenciye sınıf; bölümünde resmî program varsa programı (ayrı üreteç: mevcut örnek veri değişmez)
async function assignDemoStudyInfo() {
  const r = rng(909);
  const students = await User.find({ role: 'ogrenci' }).sort('studentNo').select('department').lean();
  const programs = await OrganizationUnit.find({ unitType: 'program', depth: 3 }).select('ancestorIds degreeLevels name').lean();
  const depUnits = await OrganizationUnit.find({ legacyDepartmentId: mongoose.trusted({ $ne: null }) }).select('legacyDepartmentId').lean();
  const unitOf = new Map(depUnits.map((u) => [String(u.legacyDepartmentId), String(u._id)]));
  for (const s of students) {
    const dep = unitOf.get(String(s.department));
    const program = programs.find((p) => dep && p.ancestorIds.some((a) => String(a) === dep) && (!p.degreeLevels?.length || p.degreeLevels.includes('bachelor')));
    await User.updateOne({ _id: s._id }, { $set: { classYear: 1 + Math.floor(r() * 4), ...(program ? { programUnit: program._id } : {}) } });
  }
}

// Demo verisini SIFIRDAN yükler. Veritabanında kayıt varsa yalnızca reset=true ile çalışır (kayıt koruması).
async function seed({ reset = false } = {}) {
  if (process.env.NODE_ENV === 'production') throw new Error('Üretim ortamında demo verisi yüklenemez');
  if (!reset && (await User.estimatedDocumentCount()) > 0) {
    throw new Error('Veritabanında kayıt var; korumak için hiçbir şey yapılmadı. Demo verisini bilerek sıfırlamak için: npm run seed -- --reset-demo');
  }
  const models = [User, Faculty, Department, StudentProfile, ProfileChange, Notification, OrganizationUnit, UnitLeadershipAssignment, ProfileReview, AdvisorAssignment, AdvisingMeeting, MeetingRequest, require('./models/FormDocument'), RoleAssignment, AcademicSnapshot, UserPhoto, require('./models/SystemSetting'), require('./models/ConsentRecord'), require('./models/AdvisorOfficeHours'), require('./models/MailSettings'), require('./models/MailTemplate'), require('./models/MailJob'), require('./models/MailMessage'), require('./models/DocumentCategory'), require('./models/DocumentRequest'), require('./models/DocumentSubmission'), require('./models/AcademicTerm')];
  await allowDemoReset(async () => {
    await Promise.all(models.map((m) => m.deleteMany({})));
  });
  // Denetim kaydı ve tarihçe uygulamada değiştirilemez; demo sıfırlamasında koleksiyon doğrudan temizlenir
  await Promise.all([AuditLog.collection.deleteMany({}), RecordHistory.collection.deleteMany({}), require('./models/Operation').collection.deleteMany({}), require('./models/UniversitySync').collection.deleteMany({})]);
  // Koleksiyonlar ve dizinler önceden kurulur (işlem kayıtları transaction içinde yazılır)
  for (const m of [User, OrganizationUnit, require('./models/Operation'), require('./models/AdvisorAssignment')]) await m.syncIndexes();

  const official = process.env.SEED_OFFICIAL_ORG !== '0';
  // Fakülte ve bölümler
  let depByName = {};
  if (official) depByName = await placeOfficial();
  else {
    for (const [facultyName, deps] of Object.entries(STRUCTURE)) {
      const faculty = await Faculty.create({ name: facultyName });
      for (const name of deps) depByName[name] = await Department.create({ name, faculty: faculty._id });
    }
  }

  // Danışmanlar
  const advisors = [];
  for (const [name, email, depName] of ADVISORS) {
    const dep = depByName[depName];
    advisors.push(await User.create({ name, email, password: DEMO_PASSWORD, role: 'danisman', faculty: dep.faculty, department: dep._id, phone: `0332 000 00 ${String(advisors.length + 1).padStart(2, '0')}` }));
  }

  // Bölüm başkanı: danışmanla aynı türde hesap; üniversitenin "bölüm başkanı" bilgisiyle yönetici olarak da girer
  const head = depByName['Bilgisayar Mühendisliği'];
  await User.create({ name: 'Prof. Dr. Leyla Tan', email: 'bolumbaskani@ods.edu.tr', password: DEMO_PASSWORD, role: 'danisman', faculty: head.faculty, department: head._id, headOfDepartment: head._id });

  // Öğrenciler: her danışmana 3–6 öğrenci + birkaç danışmansız öğrenci
  const usedEmails = new Set();
  const students = [];
  const makeStudent = async (dep, danisman, fixed) => {
    let name;
    let email;
    if (fixed) {
      [name, email] = fixed;
    } else {
      do {
        const first = rand() < 0.5 ? pickOne(FIRST_M) : pickOne(FIRST_F);
        name = `${first} ${pickOne(LAST)}`;
        email = `${slug(name).replace(' ', '.')}@ogr.ods.edu.tr`;
      } while (usedEmails.has(email));
    }
    usedEmails.add(email);
    const s = await User.create({
      name, email, password: DEMO_PASSWORD, role: 'ogrenci',
      faculty: dep.faculty, department: dep._id, danisman: danisman?._id || null,
      studentNo: String(233010000 + students.length + 1),
      gender: genderOf(name),
      // Adım 54: uyruk (gerçekte üniversiteden gelir; deneme verisinde çoğu T.C.)
      nationality: students.length % 9 === 7 ? 'Azerbaycan' : students.length % 13 === 5 ? 'Suriye' : 'T.C.',
    });
    students.push(s);
    return s;
  };

  // Elle test için sabit hesaplar
  const bm = depByName['Bilgisayar Mühendisliği'];
  await makeStudent(bm, advisors[0], ['Ali Demir', 'ogrenci@ods.edu.tr']);
  await makeStudent(bm, advisors[0], ['Elif Şahin', 'ogrenci2@ods.edu.tr']);
  await makeStudent(bm, advisors[1], ['Can Öztürk', 'ogrenci3@ods.edu.tr']);

  for (const adv of advisors) {
    const count = between(3, 6);
    for (let i = 0; i < count; i++) await makeStudent(await Department.findById(adv.department), adv);
  }
  // Etkin öğrenci danışmansız olamaz: kalan örnek öğrenciler danışmanı olan bölümlere yazılır
  for (let i = 0; i < 4; i++) {
    const adv = pickOne(advisors);
    await makeStudent(await Department.findById(adv.department), adv);
  }

  // Profiller: çoğu dolu, bir kısmı hiç girilmemiş, bir kısmı eksik
  const profiles = new Map();
  for (const s of students) {
    if (s.email === 'ogrenci2@ods.edu.tr') continue; // bilinçli olarak boş profil
    if (s.email !== 'ogrenci@ods.edu.tr' && rand() < 0.15) continue;
    const partial = rand() < 0.15;
    const last = s.name.split(' ').pop();
    const doc = {
      student: s._id,
      phone: `05${between(30, 59)} ${between(100, 999)} ${between(10, 99)} ${between(10, 99)}`,
      housingType: LEGACY.housingType[pickOne(HOUSING)],
      familyHouseStatus: LEGACY.familyHouseStatus[pickOne(FAMILY_HOUSE)],
      parentInfo: partial
        ? { fatherName: `${pickOne(FIRST_M)} ${last}` }
        : {
            fatherName: `${pickOne(FIRST_M)} ${last}`,
            fatherJob: pickOne(JOBS_F),
            fatherPhone: phone2(),
            motherName: `${pickOne(FIRST_F)} ${last}`,
            motherJob: pickOne(JOBS_M),
            motherPhone: phone2(),
            familyIncome: between(8, 90) * 1000,
          },
      hobbies: partial ? [] : pickSome(HOBBIES, 1, 3),
      workingStatus: rand() < 0.35,
    };
    if (s.email === 'ogrenci@ods.edu.tr') {
      Object.assign(doc, {
        phone: '0555 123 45 67', housingType: 'dormitory', familyHouseStatus: 'rented', workingStatus: true,
        parentInfo: { fatherName: 'Hasan Demir', fatherJob: 'İşçi', fatherPhone: '0532 410 22 18', motherName: 'Fatma Demir', motherJob: 'Ev hanımı', motherPhone: '0536 774 09 51', familyIncome: 22000 },
        hobbies: ['Satranç', 'Futbol'],
      });
    }
    enrichProfile(doc, s.email === 'ogrenci@ods.edu.tr');
    doc.completion = completion(doc);
    profiles.set(String(s._id), await StudentProfile.create(doc));
  }
  // Dönem onayları (ProfileReview) — onaylı profillerin kaydı
  const reviewed = [...profiles.values()].filter((p) => p.lastReviewTerm);
  await ProfileReview.insertMany(reviewed.map((p) => ({ student: p.student, term: p.lastReviewTerm, submittedAt: p.lastReviewedAt, submittedBy: p.student, changedFields: [], confirmedNoChange: true })));

  const notifications = [];
  const changes = [];
  // Örnek bildirimler: profil güncellemeleri
  for (const s of students.filter((x) => x.danisman)) {
    if (rand() < 0.35) {
      const fields = [['telefon'], ['barınma türü', 'aile evi durumu'], ['aile geliri'], ['çalışma durumu', 'telefon']][Math.floor(rand2() * 4)];
      const when = daysAgo(between(0, 10));
      notifications.push({ recipient: s.danisman, sender: s._id, type: 'profile_updated', message: `${s.name} profil bilgilerini güncelledi: ${fields.join(', ')}.`, read: rand() < 0.4, createdAt: when });
      changes.push({ student: s._id, fields, createdAt: when });
    }
  }
  await Notification.insertMany(notifications);
  await ProfileChange.insertMany(changes);

  // Akademik birim ağacı: mevcut fakülte/bölümlerden göç + yeni birim türlerinden demo örnekleri
  await org.migrateLegacy();
  const CODES = {
    'Mühendislik Fakültesi': 'MF', 'İktisadi ve İdari Bilimler Fakültesi': 'IIBF', 'Fen-Edebiyat Fakültesi': 'FEF', 'Eğitim Fakültesi': 'EF',
    'Bilgisayar Mühendisliği': 'MF-BM', 'Elektrik-Elektronik Mühendisliği': 'MF-EEM', 'Makine Mühendisliği': 'MF-MM', 'İnşaat Mühendisliği': 'MF-IM',
    'İşletme': 'IIBF-ISL', 'İktisat': 'IIBF-IKT', 'Uluslararası İlişkiler': 'IIBF-UI', 'Matematik': 'FEF-MAT', 'Fizik': 'FEF-FIZ',
    'Türk Dili ve Edebiyatı': 'FEF-TDE', 'Sınıf Öğretmenliği': 'EF-SO', 'Rehberlik ve Psikolojik Danışmanlık': 'EF-RPD',
  };
  if (!official) {
    for (const [name, code] of Object.entries(CODES)) await OrganizationUnit.updateOne({ name, depth: mongoose.trusted({ $in: [1, 2] }) }, { code });
    const root = await org.ensureRoot();
    const demoUnit = (name, code, unitType, parent) => org.createUnitUnchecked({ name, code, unitType, parent, source: 'Elle eklendi' });
    const fbe = await demoUnit('Fen Bilimleri Enstitüsü', 'FBE', 'institute', root);
    await demoUnit('Bilgisayar Mühendisliği Anabilim Dalı', 'FBE-BM', 'department', fbe);
    const myo = await demoUnit('Teknik Bilimler Meslek Yüksekokulu', 'TBMYO', 'vocational_school', root);
    await demoUnit('Bilgisayar Programcılığı', 'TBMYO-BP', 'program', myo);
    const dk = await demoUnit('Devlet Konservatuvarı', 'DK', 'conservatory', root);
    await demoUnit('Müzik Bölümü', 'DK-MZK', 'department', dk);
    await demoUnit('Bilgisayar Mühendisliği (İngilizce)', 'MF-BM-EN', 'program', await OrganizationUnit.findOne({ code: 'MF-BM' }));
  }
  const unitCount = await OrganizationUnit.countDocuments();

  // Sınıf ve (varsa) program bilgisi; üniversite yönetimine özel durum verisi yetkisi (DEMO)
  await assignDemoStudyInfo();

  // Yönetim görevlendirmeleri (P7): her yöneticinin rolü ve birimi görevlendirme kaydından okunur
  // KVKK aydınlatma metni (taslak): demo öğrencileri onaylamış sayılır; ogrenci3@ ilk kayıttaki onay akışını göstermek için onaysız bırakılır
  await User.updateMany({ role: 'ogrenci', email: mongoose.trusted({ $ne: 'ogrenci3@ods.edu.tr' }) }, { $set: { privacyNotice: { version: PRIVACY_NOTICE.version, acceptedAt: new Date() } } });
  // KVKK kararları (Faz 4, DEMO): personele gizlilik taahhüdü, aydınlatmayı onaylamış öğrencilere aydınlatma + açık rızalar.
  // ogrenci3@ hiçbir karar vermemiş olarak kalır: girişte KVKK kapısını görür.
  await require('./services/demoConsents').grantDemo();

  // Danışman atama tarihçesi + örnek görüşmeler (danisman@ hesabı için)
  await advisorService.backfill();
  await addDemoAdvising();

  // Örnek akademik durum kayıtları (DEMO — resmî kaynak değildir)
  await addDemoAcademic();

  // Filtreler için örnek ilgi alanları ve beyanlar
  await addDemoProfiles();
  await addDemoStudentFields();
  // Örnek Bilgi Formları (eski profil bilgilerinden türetilir)
  await require('./services/demoInfoForm').addDemoInfoForms();

  // Arama özeti tüm öğrenciler için yeniden üretilir
  await searchIndex.rebuild();

  console.log(
    `Sahte veri yüklendi (${official ? 'resmî akademik yapı' : 'küçük test yapısı'}): ${await Faculty.countDocuments()} birinci düzey birim, ${await Department.countDocuments()} bölüm, ${advisors.length} danışman, ` +
      `${students.length} öğrenci, ${profiles.size} profil, ${notifications.length} bildirim, ${unitCount} akademik birim. ` +
      `Tüm şifreler: ${DEMO_PASSWORD}`
  );
}

module.exports = { seed };

if (require.main === module) {
  require('dotenv').config();
  const { connectDB, disconnectDB } = require('./config/db');
  const reset = process.argv.includes('--reset-demo');
  connectDB()
    .then(() => seed({ reset }))
    .then(disconnectDB)
    .catch((err) => {
      console.error(err.message);
      process.exit(1);
    });
}
