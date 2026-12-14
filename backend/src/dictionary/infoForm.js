// Öğrenci Bilgi Formu (hocanın formu): seçenekler, zorunlu alan kuralları ve eski profil alanlarına aktarım.
// Veritabanında yalnızca KOD tutulur; Türkçe etiketler arayüzde gösterilir.
const { studentFills } = require('../integration/universityProvider');
const { INCOME_BANDS, ALL_INCOME_BANDS, incomeBandLabel } = require('../config/scholarship');
const STUDENTS = require('./students');

const CITIES = ['Adana', 'Adıyaman', 'Afyonkarahisar', 'Ağrı', 'Aksaray', 'Amasya', 'Ankara', 'Antalya', 'Ardahan', 'Artvin', 'Aydın', 'Balıkesir', 'Bartın', 'Batman', 'Bayburt', 'Bilecik', 'Bingöl', 'Bitlis', 'Bolu', 'Burdur', 'Bursa', 'Çanakkale', 'Çankırı', 'Çorum', 'Denizli', 'Diyarbakır', 'Düzce', 'Edirne', 'Elazığ', 'Erzincan', 'Erzurum', 'Eskişehir', 'Gaziantep', 'Giresun', 'Gümüşhane', 'Hakkâri', 'Hatay', 'Iğdır', 'Isparta', 'İstanbul', 'İzmir', 'Kahramanmaraş', 'Karabük', 'Karaman', 'Kars', 'Kastamonu', 'Kayseri', 'Kilis', 'Kırıkkale', 'Kırklareli', 'Kırşehir', 'Kocaeli', 'Konya', 'Kütahya', 'Malatya', 'Manisa', 'Mardin', 'Mersin', 'Muğla', 'Muş', 'Nevşehir', 'Niğde', 'Ordu', 'Osmaniye', 'Rize', 'Sakarya', 'Samsun', 'Şanlıurfa', 'Siirt', 'Sinop', 'Sivas', 'Şırnak', 'Tekirdağ', 'Tokat', 'Trabzon', 'Tunceli', 'Uşak', 'Van', 'Yalova', 'Yozgat', 'Zonguldak', 'Diğer'];

const OPTIONS = {
  gender: { female: 'Kadın', male: 'Erkek' },
  educationType: STUDENTS.educationType,
  // Engel durumu yalnızca üç seçenektir; tür, oran veya tanı TOPLANMAZ
  disability: { none: 'Yok', with_report: 'Var (raporlu)', without_report: 'Var (raporsuz)' },
  education: {
    none: 'Okuma Yazma Bilmiyor', primary: 'İlkokul', secondary: 'Ortaokul', high_school: 'Lise',
    associate: 'Ön Lisans', bachelor: 'Lisans', master: 'Yüksek Lisans', doctorate: 'Doktora',
  },
  separation: { divorced: 'Boşanmış', separated: 'Ayrı Yaşıyor', other: 'Diğer' },
  // Vefattan önceki aile durumu: anne ya da baba hayatta değilse sorulur
  preDeathSeparation: { together: 'Hayır, birlikteydiler', divorced: 'Boşanmışlardı', separated: 'Ayrı yaşıyorlardı' },
  studentHousing: { family_home: 'Aile Yanında', kyk: 'KYK Yurdu', private_dorm: 'Özel Yurt', rented: 'Kiralık Öğrenci Evi', relatives: 'Akraba Yanında', other: 'Diğer' },
  familyHouse: { owned: 'Aileye Ait', mortgage: 'Kredi Ödemeli Kendi Evi', rented: 'Kira', lodging: 'Lojman, Kira Ödemeden Oturulan Yakının Evi', other: 'Diğer' },
  // Ailenin sahip olduğu (hisseli ya da bütün) mal varlığı; "Hiçbiri" tek başına seçilir
  assets: { summer_house: 'Yazlık Ev', shop: 'Dükkân', rental_house: 'Kira Getiren Ev', car: 'Araba', none: 'Hiçbiri' },
  familySupports: { yes: 'Evet', partly: 'Kısmen', no: 'Hayır' },
  workType: { full_time: 'Tam Zamanlı', part_time: 'Yarı Zamanlı', seasonal: 'Mevsimlik', freelance: 'Serbest / Freelance' },
  institution: { kyk: 'KYK', foundation: 'Vakıf / Dernek', municipality: 'Belediye', university: 'Üniversite', company: 'Özel Kuruluş', other: 'Diğer' },
  scholarshipType: { grant: 'Karşılıksız', loan: 'Geri Ödemeli' },
  // Kan grubu: acil durumlarda (kaza vb.) gerekir; 02.12.2026 kararıyla toplanır
  bloodType: { a_pos: 'A Rh+', a_neg: 'A Rh-', b_pos: 'B Rh+', b_neg: 'B Rh-', ab_pos: 'AB Rh+', ab_neg: 'AB Rh-', o_pos: '0 Rh+', o_neg: '0 Rh-', unknown: 'Bilmiyorum' },
  documentKind: { income: 'Gelir Belgesi', rent: 'Kira Belgesi', other: 'Diğer Belge' },
};

const STEPS = ['Öğrenci Bilgisi', 'Aile Bilgisi', 'Barınma Bilgisi', 'Maddi Durum', 'Sosyal Durum', 'Özel Durumlar', 'Belge ve Onay'];
// Kira / yurt ücreti sorulan konaklama türleri
const PAYS_RENT = ['kyk', 'private_dorm', 'rented'];

// Formun yapısı: [alan, tür]. Bilinmeyen anahtar atılır; boş değer "cevap yok" sayılır.
const PARENT = { name: 'text', alive: 'bool', education: 'code', occupation: 'text', disability: 'code', phone: 'text', insured: 'bool', workplace: 'text', income: 'int', deathYear: 'int' };
// Bir öğrencinin birden çok bursu olabilir (kurum kurum, tutarıyla). En çok MAX_SCHOLARSHIPS satır.
const SCHOLARSHIP = { institution: 'code', institutionOther: 'text', type: 'code', amount: 'int' };
const MAX_SCHOLARSHIPS = 6;
const SHAPE = {
  personal: { birthPlace: 'text', birthDate: 'date', gender: 'code', educationType: 'code', phone: 'text', email: 'text', address: 'text', health: 'bool', healthDetail: 'text', disability: 'code', disabilityRate: 'int', disabilityType: 'text', bloodType: 'code', tcNo: 'text', previousSchool: 'text' },
  family: { mother: PARENT, father: PARENT, together: 'bool', separation: 'code', preDeathSeparation: 'code', city: 'text', address: 'text', homePhone: 'text', assets: 'codes', siblings: { total: 'int', university: 'int', universityOutside: 'int', highSchool: 'int', primary: 'int' }, supported: 'int' },
  housing: { student: 'code', studentCost: 'int', family: 'code', familyRent: 'int' },
  financial: { incomeBand: 'code', earners: 'int', familySupports: 'code', expenses: 'int', works: 'bool', workType: 'code', studentIncome: 'int', hasScholarship: 'bool', institution: 'code', institutionOther: 'text', scholarshipType: 'code', scholarshipAmount: 'int', scholarships: [SCHOLARSHIP] },
  social: { careDependent: 'bool', disabledMember: 'bool', disabledSibling: 'bool', chronicIllness: 'bool' },
  special: { stateCare: 'bool', martyrVeteran: 'bool', disaster: 'bool', nationalAthlete: 'bool' },
};

const blank = (v) => v === undefined || v === null || v === '';
function cleanShape(input, shape) {
  const out = {};
  if (!input || typeof input !== 'object' || Array.isArray(input)) return out;
  for (const [key, type] of Object.entries(shape)) {
    const v = input[key];
    if (Array.isArray(type)) {
      // Satır listesi: boş satırlar atılır
      const rows = (Array.isArray(v) ? v : []).slice(0, MAX_SCHOLARSHIPS).map((row) => cleanShape(row, type[0])).filter((row) => Object.keys(row).length);
      if (rows.length) out[key] = rows;
    } else if (typeof type === 'object') {
      const nested = cleanShape(v, type);
      if (Object.keys(nested).length) out[key] = nested;
    } else if (blank(v)) {
      // cevap yok
    } else if (type === 'bool') {
      if (typeof v === 'boolean') out[key] = v;
    } else if (type === 'codes') {
      const list = [...new Set((Array.isArray(v) ? v : []).filter((x) => typeof x === 'string' && x))].slice(0, 10);
      if (list.length) out[key] = list.includes('none') ? ['none'] : list;
    } else if (type === 'int') {
      if (Number.isFinite(Number(v))) out[key] = Math.round(Number(v));
    } else if (typeof v === 'string' || type === 'date') {
      out[key] = typeof v === 'string' ? v.trim() : v;
    }
  }
  return out;
}

// Burslar: liste asıl kayıttır; eski tek burs alanları listeden türetilir (eski ekranlar, burs puanı ve basılı form onları okur).
// Eski kayıtta yalnızca tek burs alanları varsa liste onlardan oluşturulur. En az bir hibe varsa tür "karşılıksız" sayılır
// (ihtiyaç puanı için en az ihtiyaç gösteren durum), tutar toplamdır.
function normalizeScholarships(financial) {
  const m = financial;
  if (!m) return;
  if (!m.scholarships && m.hasScholarship === true && (m.institution || m.scholarshipType || has(m.scholarshipAmount))) {
    const row = Object.fromEntries(Object.entries({ institution: m.institution, institutionOther: m.institutionOther, type: m.scholarshipType, amount: m.scholarshipAmount }).filter(([, v]) => !blank(v)));
    if (Object.keys(row).length) m.scholarships = [row];
  }
  if (m.hasScholarship === false) {
    for (const k of ['institution', 'institutionOther', 'scholarshipType', 'scholarshipAmount', 'scholarships']) delete m[k];
  } else if (m.scholarships?.length) {
    const rows = m.scholarships;
    m.hasScholarship = true;
    m.institution = rows[0].institution;
    if (rows[0].institution === 'other') m.institutionOther = rows[0].institutionOther; else delete m.institutionOther;
    m.scholarshipType = rows.some((r) => r.type === 'grant') ? 'grant' : rows.every((r) => r.type === 'loan') ? 'loan' : rows.find((r) => r.type)?.type;
    const amounts = rows.map((r) => r.amount).filter((a) => a !== undefined);
    m.scholarshipAmount = amounts.length ? amounts.reduce((a, b) => a + b, 0) : undefined;
    for (const k of ['institution', 'scholarshipType', 'scholarshipAmount']) if (m[k] === undefined) delete m[k];
  }
}
// Koşulu kalkan cevaplar saklanmaz (arayüzdeki prune ile aynı kural): hayatta olmayan ebeveynin yalnızca sağ olana
// sorulan bilgileri silinir; "birlikte mi" yalnızca ikisi de hayattayken, "vefattan önce" yalnızca biri yokken geçerlidir.
const ALIVE_ONLY = ['disability', 'insured', 'workplace', 'income', 'phone'];
function pruneFamily(family) {
  if (!family) return;
  for (const who of ['mother', 'father']) {
    if (family[who]?.alive === false) for (const k of ALIVE_ONLY) delete family[who][k];
    else if (family[who]) delete family[who].deathYear;
  }
  if (family.mother?.alive === false || family.father?.alive === false) {
    delete family.together;
    delete family.separation;
    if (!OPTIONS.preDeathSeparation[family.preDeathSeparation]) delete family.preDeathSeparation;
  } else delete family.preDeathSeparation;
  if (family.together !== false) delete family.separation;
}
function clean(input) {
  const out = cleanShape(input, SHAPE);
  pruneFamily(out.family);
  normalizeScholarships(out.financial);
  return out;
}

const has = (v) => !blank(v);

// Üniversiteden gelen kişisel bilgiler: formda HER ZAMAN hesaptaki değer geçerlidir, öğrencinin gönderdiği yok sayılır.
// Hesapta değer yoksa alan boş (form eksik) kalır; üniversite sisteminde düzeltilmesi gerekir.
const ACCOUNT_FIELDS = ['gender', 'educationType', 'email'];
function withAccount(form = {}, user = {}) {
  const personal = { ...form.personal };
  for (const key of ACCOUNT_FIELDS) {
    if (user[key]) personal[key] = user[key];
    // Üniversitenin hiç göndermediği alanda öğrencinin kendi cevabı korunur
    else if (!studentFills().includes(key)) delete personal[key];
  }
  return { ...form, personal };
}
// Doldurulmamış zorunlu alanlar: [{ step (1-7), label }]. ctx: { hasPhoto, privacy, declared, special }
// special === false: öğrenci özel nitelikli veri (sağlık, engel, kan grubu, özel durumlar) için açık rıza vermemiş;
// bu sorular sorulmaz ve form onlarsız tamamlanır (Faz 4).
const SENSITIVE_PERSONAL = new Set(['health', 'disability', 'bloodType']);
function missing(form = {}, ctx = {}) {
  const out = [];
  const sens = ctx.special !== false;
  const need = (step, value, label) => { if (!has(value)) out.push({ step, label }); };
  const p = form.personal || {};
  [['birthPlace', 'Doğum yeri'], ['birthDate', 'Doğum tarihi'], ['gender', 'Cinsiyet'], ['educationType', 'Öğrenim türü'], ['phone', 'Telefon'], ['email', 'E-posta'], ['address', 'Adres'], ['health', 'Sağlık sorunu sorusu'], ['disability', 'Engel durumu'], ['bloodType', 'Kan grubu'], ['tcNo', 'T.C. kimlik numarası'], ['previousSchool', 'Önceki mezun olduğunuz okul']]
    .filter(([k]) => sens || !SENSITIVE_PERSONAL.has(k))
    .forEach(([k, label]) => need(1, p[k], label));
  if (sens && p.health === true) need(1, p.healthDetail, 'Kronik hastalığın adı');
  if (sens && p.disability && p.disability !== 'none') {
    need(1, p.disabilityRate, 'Engel oranı');
    need(1, p.disabilityType, 'Engel türü');
  }
  const f = form.family || {};
  for (const [who, name] of [['mother', 'Anne'], ['father', 'Baba']]) {
    const x = f[who] || {};
    need(2, x.name, `${name} adı soyadı`);
    need(2, x.alive, `${name} hayatta mı`);
    need(2, x.education, `${name} eğitim durumu`);
    if (x.alive !== false) {
      if (sens) need(2, x.disability, `${name} engel durumu`);
      need(2, x.phone, `${name} telefonu`);
      need(2, x.occupation, `${name} mesleği`);
      need(2, x.workplace, `${name} iş yerinin adı`);
      need(2, x.insured, `${name} sosyal güvencesi`);
      need(2, x.income, `${name} aylık geliri`);
    } else need(2, x.deathYear, `${name} vefat yılı`);
  }
  need(2, f.address, 'Ailenin ev adresi');
  need(2, f.homePhone, 'Ailenin telefon numarası');
  need(2, f.assets?.length ? f.assets : undefined, 'Ailenin sahip olduğu mal varlığı');
  if (f.mother?.alive !== false && f.father?.alive !== false) {
    need(2, f.together, 'Anne ve babanın birlikte yaşayıp yaşamadığı');
    if (f.together === false) need(2, f.separation, 'Aile durumu');
  } else if (!(f.mother?.alive === false && f.father?.alive === false)) {
    // Yalnızca biri hayatta değilse zorunlu; ikisi de vefat ettiyse isteğe bağlıdır
    need(2, f.preDeathSeparation, 'Vefattan önce anne-baba durumu');
  }
  need(2, f.city, 'Ailenin yaşadığı il');
  need(2, f.siblings?.total, 'Kardeş sayısı');
  need(2, f.supported, 'Gelirden yararlanan kişi sayısı');
  const h = form.housing || {};
  need(3, h.student, 'Konaklama türü');
  if (PAYS_RENT.includes(h.student)) need(3, h.studentCost, 'Aylık kira / yurt ücreti');
  need(3, h.family, 'Ailenin evinin durumu');
  if (h.family === 'rented') need(3, h.familyRent, 'Ailenin aylık kira gideri');
  const m = form.financial || {};
  // Eski TL dilimiyle verilmiş cevap yeniden sorulur
  need(4, INCOME_BANDS.some((b) => b.code === m.incomeBand) ? m.incomeBand : undefined, 'Ailenin aylık toplam net geliri');
  need(4, m.earners, 'Gelir getiren kişi sayısı');
  need(4, m.familySupports, 'Giderleri ailenin karşılayıp karşılamadığı');
  need(4, m.expenses, 'Aylık gider miktarı');
  need(4, m.works, 'Çalışma durumu');
  if (m.works) {
    need(4, m.workType, 'Çalışma türü');
    need(4, m.studentIncome, 'Aylık kişisel gelir');
  }
  need(4, m.hasScholarship, 'Burs durumu');
  if (m.hasScholarship) {
    const rows = m.scholarships?.length ? m.scholarships : [{}];
    rows.forEach((row, i) => {
      const n = rows.length > 1 ? `${i + 1}. burs: ` : '';
      need(4, row.institution, `${n}Burs aldığınız kurum`);
      if (row.institution === 'other') need(4, row.institutionOther, `${n}Burs veren kurumun adı`);
      need(4, row.type, `${n}Burs türü`);
      need(4, row.amount, `${n}Aylık burs tutarı`);
    });
  }
  if (sens) {
    const s = form.social || {};
    [['careDependent', 'Bakıma muhtaç birey sorusu'], ['disabledMember', 'Engelli birey sorusu'], ['chronicIllness', 'Kronik hastalık sorusu']].forEach(([k, label]) => need(5, s[k], label));
    if (s.disabledMember === true) need(5, s.disabledSibling, 'Engelli kardeş sorusu');
    need(6, form.special?.martyrVeteran, 'Şehit veya gazi yakını sorusu');
    need(6, form.special?.stateCare, 'Devlet koruması (yetiştirme yurdu) sorusu');
  }
  if (ctx.hasPhoto === false) out.push({ step: 7, label: 'Fotoğraf' });
  if (ctx.privacy === false) out.push({ step: 7, label: 'KVKK aydınlatma metni onayı' });
  if (ctx.declared === false) out.push({ step: 7, label: 'Bilgilerin doğruluğu beyanı' });
  return out;
}

// Tutarlılık hataları (kaydı engeller)
function problems(form = {}) {
  const out = [];
  const sib = form.family?.siblings || {};
  const listed = (sib.university || 0) + (sib.highSchool || 0) + (sib.primary || 0);
  if (has(sib.total) && listed > sib.total) out.push('Okuyan kardeşlerin toplamı kardeş sayısından fazla olamaz');
  for (const [k, max] of [['total', 20], ['university', 20], ['highSchool', 20], ['primary', 20]]) if (has(sib[k]) && (sib[k] < 0 || sib[k] > max)) out.push('Kardeş sayıları 0 ile 20 arasında olmalı');
  if (has(form.family?.supported) && (form.family.supported < 1 || form.family.supported > 30)) out.push('Gelirden yararlanan kişi sayısı 1 ile 30 arasında olmalı');
  if (has(form.financial?.earners) && (form.financial.earners < 0 || form.financial.earners > 20)) out.push('Gelir getiren kişi sayısı 0 ile 20 arasında olmalı');
  for (const [k, label] of [['studentCost', 'Kira / yurt ücreti'], ['familyRent', 'Ailenin kira gideri']]) if (has(form.housing?.[k]) && form.housing[k] < 0) out.push(`${label} negatif olamaz`);
  for (const [k, label] of [['expenses', 'Aylık gider'], ['studentIncome', 'Kişisel gelir'], ['scholarshipAmount', 'Burs tutarı']]) if (has(form.financial?.[k]) && form.financial[k] < 0) out.push(`${label} negatif olamaz`);
  const tc = form.personal?.tcNo;
  if (tc && !/^[1-9]\d{10}$/.test(tc)) out.push('T.C. kimlik numarası 11 rakam olmalı ve 0 ile başlamamalı');
  const rate = form.personal?.disabilityRate;
  if (has(rate) && (rate < 1 || rate > 100)) out.push('Engel oranı 1 ile 100 arasında olmalı');
  for (const [who, name] of [['mother', 'Anne'], ['father', 'Baba']]) {
    const x = form.family?.[who] || {};
    if (has(x.deathYear) && (x.deathYear < 1950 || x.deathYear > new Date().getFullYear())) out.push(`${name} vefat yılı geçersiz`);
    if (has(x.income) && x.income < 0) out.push(`${name} aylık geliri negatif olamaz`);
  }
  if (has(sib.universityOutside) && (sib.universityOutside < 0 || sib.universityOutside > (sib.university || 0))) out.push('Kent dışında okuyan sayısı üniversitede okuyan kardeş sayısından fazla olamaz');
  const born = form.personal?.birthDate && new Date(form.personal.birthDate);
  if (born && (Number.isNaN(born.getTime()) || born > new Date() || born < new Date('1930-01-01'))) out.push('Doğum tarihi geçersiz');
  return [...new Set(out)];
}

const filled = (form = {}) => Object.values(SHAPE).length && ['personal', 'family', 'housing', 'financial', 'social', 'special'].some((k) => form[k] && Object.keys(form[k]).length);

// Burs puanı ve eski ekranlar için formdan eski profil alanları (gelir HARİÇ: dilim, kesin tutar gibi gösterilmez)
const OLD_EDUCATION = { none: 'none', primary: 'primary', secondary: 'secondary', high_school: 'high_school', associate: 'associate', bachelor: 'bachelor', master: 'graduate', doctorate: 'graduate' };
const OLD_HOUSING = { family_home: ['family_home'], kyk: ['dormitory', 'state'], private_dorm: ['dormitory', 'private'], rented: ['rented'], relatives: ['other'], other: ['other'] };
function legacyFields(form = {}) {
  const p = form.personal || {};
  const f = form.family || {};
  const h = form.housing || {};
  const m = form.financial || {};
  const parent = (x = {}) => ({ name: x.name, phone: x.phone, education: OLD_EDUCATION[x.education], employment: x.alive === false ? 'deceased' : undefined, job: x.occupation });
  const mom = parent(f.mother);
  const dad = parent(f.father);
  const deadCount = [f.mother?.alive, f.father?.alive].filter((x) => x === false).length;
  let familyStatus;
  if (deadCount === 2) familyStatus = 'both_deceased';
  else if (form.special?.stateCare) familyStatus = 'state_care';
  else if (deadCount === 1) familyStatus = 'one_deceased';
  else if (f.together === false) familyStatus = 'divorced';
  else if (f.together === true) familyStatus = 'together';
  let incomeStatus;
  if (m.works === true) incomeStatus = m.workType === 'full_time' ? 'full_time' : 'part_time';
  else if (m.works === false && m.hasScholarship === true) incomeStatus = m.scholarshipType === 'loan' ? 'kyk_loan' : m.scholarshipType === 'grant' ? 'grant' : undefined;
  else if (m.works === false && m.hasScholarship === false) incomeStatus = 'none';
  const [housingType, dormType] = OLD_HOUSING[h.student] || [];
  const sib = f.siblings || {};
  return {
    phone: p.phone,
    address: p.address,
    housingType,
    familyHouseStatus: h.family === 'mortgage' ? 'owned' : h.family,
    parentInfo: {
      motherName: mom.name, motherPhone: mom.phone, motherEducation: mom.education, motherEmployment: mom.employment, motherJob: mom.job,
      fatherName: dad.name, fatherPhone: dad.phone, fatherEducation: dad.education, fatherEmployment: dad.employment, fatherJob: dad.job,
    },
    family: { size: f.supported, siblings: sib.total },
    workingStatus: m.works,
    economic: { monthlyExpenses: m.expenses, otherSupport: has(m.hasScholarship) ? { has: m.hasScholarship } : undefined },
    scholarship: {
      familyStatus,
      universitySiblings: sib.total === 0 ? 0 : sib.university,
      schoolSiblings: sib.total === 0 ? 0 : has(sib.highSchool) || has(sib.primary) ? (sib.highSchool || 0) + (sib.primary || 0) : undefined,
      dormType,
      incomeStatus,
    },
  };
}

// Burs puanı için gelirin temsil değeri: kapalı dilimde orta nokta, en üst dilimde alt sınır
function incomeValue(code) {
  const band = ALL_INCOME_BANDS.find((b) => b.code === code);
  if (!band) return undefined;
  return band.max === undefined ? band.min : (band.min + band.max) / 2;
}

const dictionary = {
  ...OPTIONS,
  steps: STEPS,
  incomeBands: Object.fromEntries(INCOME_BANDS.map((b) => [b.code, incomeBandLabel(b)])),
  // Eski cevapların okunur hâli (seçenek olarak sunulmaz)
  incomeBandsAll: Object.fromEntries(ALL_INCOME_BANDS.map((b) => [b.code, incomeBandLabel(b)])),
  cities: CITIES,
  paysRent: PAYS_RENT,
  maxScholarships: MAX_SCHOLARSHIPS,
};

module.exports = { OPTIONS, STEPS, SHAPE, MAX_SCHOLARSHIPS, CITIES, PAYS_RENT, ACCOUNT_FIELDS, withAccount, clean, missing, problems, filled, legacyFields, incomeValue, dictionary };
