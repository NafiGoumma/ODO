// Öğrenci profili veri sözlüğü. Veritabanında yalnızca KOD tutulur, Türkçe etiket arayüzde gösterilir.
// Etiket değişirse kayıtların değişmesi gerekmez.

const PROFILE = {
  housingType: {
    dormitory: 'Öğrenci yurdu', rented: 'Kiralık ev', family_home: 'Ailesiyle evde',
    with_friends: 'Arkadaşlarıyla evde', owned: 'Kendi evi', other: 'Diğer',
  },
  familyHouseStatus: { owned: 'Kendi evi', rented: 'Kira', lodging: 'Lojman', other: 'Diğer' },
  employmentStatus: {
    employed: 'Çalışıyor (ücretli)', self_employed: 'Serbest meslek / esnaf', unemployed: 'Çalışmıyor',
    retired: 'Emekli', homemaker: 'Ev işleriyle meşgul', deceased: 'Vefat etti', other: 'Diğer', unknown: 'Bilinmiyor',
  },
  educationLevel: {
    none: 'Okur-yazar değil', literate: 'Okur-yazar', primary: 'İlkokul', secondary: 'Ortaokul',
    high_school: 'Lise', associate: 'Ön lisans', bachelor: 'Lisans', graduate: 'Yüksek lisans / doktora', unknown: 'Bilinmiyor',
  },
  // "Sportif Faaliyetler ve İlgi Alanları" bölümündeki sıra
  sports: {
    football: 'Futbol', basketball: 'Basketbol', volleyball: 'Voleybol', tennis: 'Tenis', table_tennis: 'Masa Tenisi',
    swimming: 'Yüzme', athletics: 'Atletizm', chess: 'Satranç', cycling: 'Bisiklet', martial_arts: 'Dövüş Sporları',
    fitness: 'Fitness', badminton: 'Badminton', handball: 'Hentbol',
    judo: 'Judo', karate: 'Karate', taekwondo: 'Taekwondo', wrestling: 'Güreş', archery: 'Okçuluk',
    running: 'Koşu', hiking: 'Doğa Yürüyüşü', other: 'Diğer',
  },
  // İsteğe bağlı özel durum beyanı (açık rıza ile). Yalnızca evet/hayır; tanı, oran veya rapor TOPLANMAZ.
  specialStatus: { martyr_relative: 'Şehit Yakını', veteran_relative: 'Gazi Yakını', disability: 'Engelli' },
  cultural: {
    music: 'Müzik dinleme', instrument: 'Enstrüman çalma', theatre: 'Tiyatro', cinema: 'Sinema', painting: 'Resim',
    photography: 'Fotoğrafçılık', reading: 'Kitap okuma', writing: 'Yazarlık', dance: 'Dans', handicraft: 'El sanatları',
  },
  tech: {
    software: 'Yazılım', robotics: 'Robotik', electronics: 'Elektronik', ai_data: 'Yapay zekâ / veri',
    game_dev: 'Oyun geliştirme', cyber_security: 'Siber güvenlik', design_3d: '3B tasarım',
  },
  activities: {
    student_clubs: 'Öğrenci toplulukları', volunteering: 'Gönüllülük', sports_teams: 'Spor takımları',
    cultural_events: 'Kültür etkinlikleri', research_projects: 'Araştırma projeleri', entrepreneurship: 'Girişimcilik', mentoring: 'Akran mentorluğu',
  },
  experienceType: { work: 'İş deneyimi', internship: 'Staj', volunteer: 'Gönüllülük', project: 'Proje', certificate: 'Sertifika' },
  languageLevel: { A1: 'A1', A2: 'A2', B1: 'B1', B2: 'B2', C1: 'C1', C2: 'C2', native: 'Ana dil' },
  supportType: {
    food: 'Yemek Bursu', financial: 'Maddi Burs', housing: 'Barınma Desteği', transport: 'Ulaşım Desteği',
    stationery: 'Kırtasiye Desteği', achievement: 'Başarı Ödülü', social: 'Sosyal Destek', other: 'Diğer',
  },
};

const codes = (key) => Object.keys(PROFILE[key]);

// Üst başlık seçildiğinde alt dalları da kapsayan spor grupları (arama için)
const SPORT_GROUPS = { martial_arts: ['martial_arts', 'judo', 'karate', 'taekwondo', 'wrestling'] };
// Eski serbest metin değerlerinin kod karşılıkları (göç ve geriye dönük uyumluluk)
const LEGACY = {
  housingType: { 'Öğrenci yurdu': 'dormitory', 'Kiralık ev': 'rented', 'Ailesiyle evde': 'family_home', 'Arkadaşlarıyla evde': 'with_friends', 'Kendi evi': 'owned', 'Diğer': 'other' },
  familyHouseStatus: { 'Kendi evi': 'owned', Kira: 'rented', Lojman: 'lodging', 'Diğer': 'other' },
};

// Eski hobi metinleri → ilgi alanı kodları
const HOBBY_MAP = {
  'Satranç': ['sports', 'chess'], Futbol: ['sports', 'football'], Basketbol: ['sports', 'basketball'], Voleybol: ['sports', 'volleyball'],
  'Yüzme': ['sports', 'swimming'], 'Doğa yürüyüşü': ['sports', 'hiking'], 'Kitap okumak': ['cultural', 'reading'], 'Müzik': ['cultural', 'music'],
  Gitar: ['cultural', 'instrument'], 'Fotoğrafçılık': ['cultural', 'photography'], Resim: ['cultural', 'painting'], Sinema: ['cultural', 'cinema'],
  Tiyatro: ['cultural', 'theatre'], 'Yazılım': ['tech', 'software'],
};

// Eski meslek metninden çalışma durumu tahmini (yalnızca göçte; meslek metni ayrıca korunur)
function employmentFromJob(job) {
  if (!job) return undefined;
  const j = job.toLocaleLowerCase('tr');
  if (/işsiz|çalışmıyor/.test(j)) return 'unemployed';
  if (/emekli/.test(j)) return 'retired';
  if (/ev hanımı/.test(j)) return 'homemaker';
  if (/esnaf|serbest|çiftçi/.test(j)) return 'self_employed';
  if (/vefat/.test(j)) return 'deceased';
  return 'employed';
}

const toCode = (key, value) => {
  if (value === undefined || value === null || value === '') return value;
  if (PROFILE[key][value]) return value;
  return (LEGACY[key] && LEGACY[key][value]) || value; // tanınmayan değer şemada reddedilir
};

// Yazma: eski etiketleri koda çevirir (geriye dönük uyumluluk)
function normalizeProfileInput(data) {
  if (data.housingType !== undefined) data.housingType = toCode('housingType', data.housingType);
  if (data.familyHouseStatus !== undefined) data.familyHouseStatus = toCode('familyHouseStatus', data.familyHouseStatus);
  return data;
}

// Okuma: göç edilmemiş eski kayıtlar da kodla döner
function normalizeProfileOutput(p) {
  if (!p) return p;
  const o = typeof p.toObject === 'function' ? p.toObject() : { ...p };
  o.housingType = toCode('housingType', o.housingType);
  o.familyHouseStatus = toCode('familyHouseStatus', o.familyHouseStatus);
  o.completion = completion(o);
  return o;
}

const filled = (v) => v !== undefined && v !== null && v !== '' && !(Array.isArray(v) && !v.length);

// Profil doluluğu (12 temel alan). Arayüzdeki profileCompletion ile aynı kural.
function completion(p) {
  if (!p) return 0;
  const pi = p.parentInfo || {};
  const it = p.interests || {};
  const fields = [
    p.phone, p.housingType, p.familyHouseStatus, p.address,
    pi.fatherName, pi.fatherEmployment || pi.fatherJob, pi.motherName, pi.motherEmployment || pi.motherJob,
    pi.fatherPhone || pi.motherPhone, pi.familyIncome ?? p.form?.financial?.incomeBand, p.family?.size,
    [it.sports, it.cultural, it.tech, it.activities, p.hobbies].some(filled) ? 1 : '',
  ];
  return Math.round((fields.filter(filled).length / fields.length) * 100);
}

// Bilgi formu: 12 temel alanın tamamı doluysa "tamamlandı", aksi hâlde (profil yoksa da) "eksik"
// Bilgi formu tamamlandı: öğrenci, hocanın Bilgi Formu'nu bütün zorunlu alanlarıyla gönderdi (services/infoFormService.js)
const formComplete = (p) => Boolean(p?.form?.submittedAt);

module.exports = { formComplete, PROFILE, codes, LEGACY, HOBBY_MAP, employmentFromJob, toCode, normalizeProfileInput, normalizeProfileOutput, completion, SPORT_GROUPS };
