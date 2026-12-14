// Burs puanlamasının ayarları. Gelir puanı TL dilimine değil, net asgari ücrete oranla hesaplanır; her yıl yalnızca
// tutar güncellenir (MIN_NET_WAGE ortam değişkeniyle de verilebilir).
// 2026 net asgari ücret: 28.075,50 TL (Çalışma ve Sosyal Güvenlik Bakanlığı; csgb.gov.tr, 23.12.2025 duyurusu).
const MIN_NET_WAGE = Number(process.env.MIN_NET_WAGE) || 28075.5;

// Bilgi formunda öğrencinin seçtiği aile geliri dilimleri (aylık net, TL): NET ASGARİ ÜCRETE göre, asgari ücretten sonra
// yarım asgari ücret adımlarla 2 asgari ücrete kadar (03.12.2026). Kayıtta TL değil KOD tutulur; asgari ücret değişince
// tutarlar kendiliğinden güncellenir. Hoca ileride bunu verecek bir API sağlayacak; o zamana kadar MIN_NET_WAGE.
const wage = (k) => Math.round(MIN_NET_WAGE * k * 100) / 100;
const INCOME_BANDS = [
  { code: 'wage_0_1', min: 0, max: wage(1) },
  { code: 'wage_1_15', min: wage(1), max: wage(1.5) },
  { code: 'wage_15_2', min: wage(1.5), max: wage(2) },
  { code: 'wage_2_plus', min: wage(2) },
];
// Eski sabit TL dilimleri: yalnızca daha önce kaydedilmiş cevapları okumak içindir; yeni formda seçilemez
const OLD_INCOME_BANDS = [
  { code: 'band_0_20000', min: 0, max: 20000 },
  { code: 'band_20000_35000', min: 20000, max: 35000 },
  { code: 'band_35000_50000', min: 35000, max: 50000 },
  { code: 'band_50000_plus', min: 50000 },
];
const ALL_INCOME_BANDS = [...INCOME_BANDS, ...OLD_INCOME_BANDS];
const amount = (n) => n.toLocaleString('tr-TR', { minimumFractionDigits: Number.isInteger(n) ? 0 : 2, maximumFractionDigits: 2 });
const incomeBandLabel = (b) => (b.max === undefined ? `${amount(b.min)} TL ve üzeri` : `${amount(b.min)} – ${amount(b.max)} TL`);

// Burs puanlama tablosu (100 puan). Dilimler sabittir; ağırlıklar ve net asgari ücret bölüm başkanınca değiştirilebilir.
const DEFAULT_SCORING = {
  netWage: MIN_NET_WAGE,
  // A. Kişi başı gelir / net asgari ücret: "percent" asgari ücretin yüzdesi
  income: { enabled: true, max: 40, below: { percent: 25, points: 40 }, bands: [{ percent: 40, points: 30 }, { percent: 60, points: 20 }, { percent: 80, points: 10 }] },
  // B. Anne-baba durumu
  parents: { enabled: true, max: 20, points: { together: 0, divorced: 8, one_deceased: 12, both_deceased: 20, state_care: 20 } },
  // C. Barınma: aile evi kirada, öğrencinin kaldığı yer
  housing: { enabled: true, max: 15, familyRented: 6, rented: 9, privateDorm: 9, stateDorm: 5 },
  // D. Okuyan kardeşler
  siblings: { enabled: true, max: 10, universityEach: 4, universityMax: 8, schoolEach: 2, schoolMax: 6 },
  // E. Burs ve çalışma durumu
  support: { enabled: true, max: 10, points: { none: 10, kyk_loan: 7, part_time: 5, grant: 2, full_time: 0 } },
  // F. Not ortalaması: "min" ve üzeri; birinci sınıfta not yoksa firstYear
  grade: { enabled: true, max: 5, bands: [{ min: 3, points: 5 }, { min: 2.5, points: 3 }, { min: 2, points: 1 }], firstYear: 5 },
};

// Ölçütler ve adları. Bölüm başkanı "Genel Ayarlar"da her ölçütün AĞIRLIĞINI (toplamı 100) ve net asgari ücreti değiştirir.
const CRITERIA = ['income', 'parents', 'housing', 'siblings', 'support', 'grade'];
const CRITERIA_LABEL = { income: 'Kişi başı gelir', parents: 'Anne-baba durumu', housing: 'Barınma', siblings: 'Okuyan kardeş', support: 'Burs ve çalışma durumu', grade: 'Not ortalaması' };
const DEFAULT_WEIGHTS = Object.fromEntries(CRITERIA.map((c) => [c, DEFAULT_SCORING[c].max]));
const WAGE_LIMITS = { min: 1000, max: 1000000 };

// Öncelikli gruplar: her grup için ayrı ayrı eklenir; toplam 100'ü geçmez
const PRIORITY_POINTS = 30;
const MAX_SCORE = 100;

module.exports = { MIN_NET_WAGE, INCOME_BANDS, ALL_INCOME_BANDS, incomeBandLabel, DEFAULT_SCORING, CRITERIA, CRITERIA_LABEL, DEFAULT_WEIGHTS, WAGE_LIMITS, PRIORITY_POINTS, MAX_SCORE };
