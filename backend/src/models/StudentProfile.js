const mongoose = require('mongoose');
const { codes } = require('../dictionary/profile');
const S = require('../dictionary/scholarship');

const str = (max, label) => ({ type: String, trim: true, maxlength: [max, `${label} en fazla ${max} karakter olabilir`] });
const PHONE_RE = /^[0-9+()\s-]*$/;
const phone = (label) => ({ ...str(30, label), match: [PHONE_RE, `${label} yalnızca rakam ve + ( ) - içerebilir`] });
const oneOf = (key, label) => ({ type: String, enum: { values: codes(key), message: `${label}: geçersiz seçenek` } });
const manyOf = (key, label, max = 15) => ({
  type: [{ type: String, enum: { values: codes(key), message: `${label}: geçersiz seçenek` } }],
  default: undefined,
  validate: { validator: (v) => !v || v.length <= max, message: `${label} en fazla ${max} seçim olabilir` },
});
const num = (min, max, label) => ({ type: Number, min: [min, `${label} en az ${min} olabilir`], max: [max, `${label} geçersiz`] });

const experienceSchema = new mongoose.Schema(
  {
    type: { ...oneOf('experienceType', 'Deneyim türü'), required: [true, 'Deneyim türü zorunludur'] },
    title: { ...str(120, 'Deneyim başlığı'), required: [true, 'Deneyim başlığı zorunludur'] },
    organization: str(120, 'Kurum'),
    startDate: Date,
    endDate: {
      type: Date,
      validate: { validator(v) { return !v || !this.startDate || v >= this.startDate; }, message: 'Bitiş tarihi başlangıçtan önce olamaz' },
    },
  },
  { _id: false }
);

// Bilgi Formu alt şeması
const F = require('../dictionary/infoForm').OPTIONS;
const { ALL_INCOME_BANDS } = require('../config/scholarship');
const pick1 = (map, label) => ({ type: String, enum: { values: Object.keys(map), message: `${label}: geçersiz seçenek` } });
const sub = (def) => new mongoose.Schema(def, { _id: false });
const money = (label) => num(0, 10000000, label);
const parentSchema = sub({
  name: str(100, 'Ad soyad'), alive: Boolean, education: pick1(F.education, 'Eğitim durumu'),
  occupation: str(100, 'Meslek'), disability: pick1(F.disability, 'Engel durumu'), phone: phone('Telefon'),
  insured: Boolean, workplace: str(120, 'İş yeri adı'), income: money('Aylık gelir'), deathYear: num(1950, 2100, 'Vefat yılı'),
});
const formSchema = sub({
  personal: sub({
    birthPlace: str(40, 'Doğum yeri'), birthDate: Date, gender: pick1(F.gender, 'Cinsiyet'), educationType: pick1(F.educationType, 'Öğrenim türü'),
    phone: phone('Telefon'), email: { ...str(254, 'E-posta'), match: [/^[^\s@]+@[^\s@]+\.[^\s@]+$/, 'Geçerli bir e-posta girin'] },
    address: str(300, 'Adres'), health: Boolean, disability: pick1(F.disability, 'Engel durumu'),
    bloodType: pick1(F.bloodType, 'Kan grubu'),
    tcNo: { type: String, match: [/^[1-9]\d{10}$/, 'T.C. kimlik numarası 11 rakam olmalı'] }, previousSchool: str(120, 'Önceki okul'),
    healthDetail: str(120, 'Hastalık adı'), disabilityRate: num(1, 100, 'Engel oranı'), disabilityType: str(120, 'Engel türü'),
  }),
  family: sub({
    mother: parentSchema, father: parentSchema, together: Boolean, separation: pick1(F.separation, 'Aile durumu'), preDeathSeparation: pick1(F.preDeathSeparation, 'Vefattan önceki aile durumu'), city: str(40, 'Ailenin yaşadığı il'),
    address: str(300, 'Ailenin ev adresi'), homePhone: phone('Ailenin telefonu'), assets: { type: [{ type: String, enum: Object.keys(F.assets) }], default: undefined },
    siblings: sub({ total: num(0, 20, 'Kardeş sayısı'), university: num(0, 20, 'Üniversitede okuyan'), universityOutside: num(0, 20, 'Kent dışında okuyan'), highSchool: num(0, 20, 'Lisede okuyan'), primary: num(0, 20, 'İlköğretimde okuyan') }),
    supported: num(1, 30, 'Gelirden yararlanan kişi sayısı'),
  }),
  housing: sub({ student: pick1(F.studentHousing, 'Konaklama türü'), studentCost: money('Kira / yurt ücreti'), family: pick1(F.familyHouse, 'Ailenin evi'), familyRent: money('Ailenin kira gideri') }),
  financial: sub({
    incomeBand: { type: String, enum: { values: ALL_INCOME_BANDS.map((b) => b.code), message: 'Aile geliri: geçersiz seçenek' } },
    earners: num(0, 20, 'Gelir getiren kişi sayısı'), familySupports: pick1(F.familySupports, 'Aile desteği'), expenses: money('Aylık gider'),
    works: Boolean, workType: pick1(F.workType, 'Çalışma türü'), studentIncome: money('Kişisel gelir'),
    hasScholarship: Boolean, institution: pick1(F.institution, 'Burs kurumu'), institutionOther: str(100, 'Burs veren kurum'),
    scholarshipType: pick1(F.scholarshipType, 'Burs türü'), scholarshipAmount: money('Burs tutarı'),
    // Birden çok burs: kurum, tür ve aylık tutar satır satır (eski tek burs alanları listeden türetilir)
    scholarships: { type: [new mongoose.Schema({
      institution: pick1(F.institution, 'Burs kurumu'), institutionOther: str(100, 'Burs veren kurum'),
      type: pick1(F.scholarshipType, 'Burs türü'), amount: money('Burs tutarı'),
    }, { _id: false })], default: undefined },
  }),
  social: sub({ careDependent: Boolean, disabledMember: Boolean, disabledSibling: Boolean, chronicIllness: Boolean }),
  special: sub({ stateCare: Boolean, martyrVeteran: Boolean, disaster: Boolean, nationalAthlete: Boolean }),
  savedAt: Date,
  declaredAt: Date,
  submittedAt: Date,
});

const studentProfileSchema = new mongoose.Schema(
  {
    student: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, unique: true },

    // İletişim ve barınma
    phone: phone('Telefon'),
    photoUrl: {
      ...str(500, 'Fotoğraf bağlantısı'),
      // Yalnızca http(s): javascript:, data: vb. şemalar engellenir
      validate: { validator: (v) => !v || /^https?:\/\/[^\s]+$/i.test(v), message: 'Fotoğraf bağlantısı http:// veya https:// ile başlamalıdır' },
    },
    address: str(300, 'Adres'),
    housingType: oneOf('housingType', 'Barınma türü'),
    familyHouseStatus: oneOf('familyHouseStatus', 'Aile evi durumu'),
    contactVerifiedAt: Date,
    emergencyContact: {
      name: str(100, 'Acil durum kişisi'),
      relation: str(50, 'Yakınlık'),
      phone: phone('Acil durum telefonu'),
    },

    // Aile
    parentInfo: {
      fatherName: str(100, 'Baba adı'),
      fatherJob: str(100, 'Baba mesleği'),
      fatherPhone: phone('Baba telefonu'),
      fatherEmployment: oneOf('employmentStatus', 'Baba çalışma durumu'),
      fatherEducation: oneOf('educationLevel', 'Baba eğitim durumu'),
      motherName: str(100, 'Anne adı'),
      motherJob: str(100, 'Anne mesleği'),
      motherPhone: phone('Anne telefonu'),
      motherEmployment: oneOf('employmentStatus', 'Anne çalışma durumu'),
      motherEducation: oneOf('educationLevel', 'Anne eğitim durumu'),
      familyIncome: { type: Number, min: [0, 'Aile geliri negatif olamaz'], max: [100000000, 'Aile geliri geçersiz'] },
    },
    family: {
      size: num(1, 30, 'Hane büyüklüğü'),
      siblings: num(0, 25, 'Kardeş sayısı'),
      dependents: num(0, 30, 'Bakmakla yükümlü kişi sayısı'),
    },

    // Ekonomik durum (öğrencinin harcaması aile gelirinden ayrı tutulur)
    economic: {
      monthlyExpenses: num(0, 10000000, 'Aylık harcama'),
      incomeMeasuredAt: Date,
      otherSupport: {
        has: Boolean,
        supportType: oneOf('supportType', 'Destek türü'),
        provider: str(100, 'Destek veren kurum'),
        until: Date,
      },
    },
    workingStatus: { type: Boolean, default: false },

    // Burs puanlaması için ek bilgiler (seçenekler: dictionary/scholarship.js)
    scholarship: {
      familyStatus: { type: String, enum: { values: Object.keys(S.familyStatus), message: 'Anne-baba durumu: geçersiz seçenek' } },
      universitySiblings: num(0, 20, 'Üniversitede okuyan kardeş sayısı'),
      schoolSiblings: num(0, 20, 'Okulda okuyan kardeş sayısı'),
      dormType: { type: String, enum: { values: Object.keys(S.dormType), message: 'Yurt türü: geçersiz seçenek' } },
      incomeStatus: { type: String, enum: { values: Object.keys(S.incomeStatus), message: 'Burs ve çalışma durumu: geçersiz seçenek' } },
    },

    // Özel durum beyanı: yalnızca öğrenci yazar, açık rıza zorunludur; yalnızca öğrenci ve danışmanı görür
    specialStatus: {
      codes: manyOf('specialStatus', 'Özel durum'),
      consentAt: Date,
      unitConsent: Boolean, // yetkili üniversite destek birimleriyle paylaşım rızası
    },

    // İlgi alanları (kodlu çoklu seçim) + sözlüğe eklenmesi için önerilen diğerleri
    interests: {
      sports: manyOf('sports', 'Spor', 25),
      sportsOther: str(120, 'Diğer spor dalları'),
      cultural: manyOf('cultural', 'Kültür-sanat'),
      tech: manyOf('tech', 'Teknoloji'),
      activities: manyOf('activities', 'Etkinlik'),
      otherRequested: {
        type: [str(50, 'İlgi alanı')],
        default: undefined,
        validate: { validator: (v) => !v || v.length <= 10, message: 'En fazla 10 öneri girilebilir' },
      },
    },
    // Eski serbest metin hobiler (okuma ve geriye dönük uyumluluk için)
    hobbies: {
      type: [str(50, 'Hobi')],
      validate: { validator: (v) => v.length <= 20, message: 'En fazla 20 hobi girilebilir' },
    },

    // Deneyim ve beceriler
    experiences: {
      type: [experienceSchema],
      default: undefined,
      validate: { validator: (v) => !v || v.length <= 30, message: 'En fazla 30 deneyim girilebilir' },
    },
    skills: {
      languages: {
        type: [new mongoose.Schema({ language: { ...str(40, 'Dil'), required: true }, level: oneOf('languageLevel', 'Dil düzeyi') }, { _id: false })],
        default: undefined,
        validate: { validator: (v) => !v || v.length <= 10, message: 'En fazla 10 dil girilebilir' },
      },
      technical: {
        type: [str(40, 'Beceri')],
        default: undefined,
        validate: { validator: (v) => !v || v.length <= 20, message: 'En fazla 20 beceri girilebilir' },
      },
    },

    // Öğrenci Bilgi Formu (hocanın formu). Kurallar: dictionary/infoForm.js. Gönderilince submittedAt yazılır.
    // Sağlık ve engel bilgisi yalnızca evet/hayır ve üç seçeneklidir; yalnızca öğrenci ve danışmanı görür.
    form: { type: formSchema, default: undefined },

    // Profil doluluğu (0-100), her kayıtta sunucu hesaplar; arama ve sıralama için dizinli
    completion: { type: Number, min: 0, max: 100 },

    // Dönemlik gözden geçirme (yalnızca sunucu yazar)
    lastReviewedAt: Date,
    lastReviewTerm: { type: String, maxlength: 40 },
  },
  { timestamps: true } // updatedAt otomatik tutulur
);

studentProfileSchema.index({ housingType: 1 });
studentProfileSchema.index({ lastReviewTerm: 1 });
studentProfileSchema.index({ workingStatus: 1 });
studentProfileSchema.index({ completion: 1 });
studentProfileSchema.index({ updatedAt: 1 });
studentProfileSchema.index({ 'parentInfo.familyIncome': 1 });

// Her yazmada öğrencinin arama özeti yenilenir (services/searchIndex.js)
const sync = (ids) => require('../services/searchIndex').safeRefresh(ids);
studentProfileSchema.post('save', async function afterSave() { await sync(this.student); });
studentProfileSchema.post('insertMany', async function afterInsert(docs) { await sync(docs.map((d) => d.student)); });
studentProfileSchema.post('findOneAndUpdate', async function afterFind(doc) { if (doc) await sync(doc.student); });
studentProfileSchema.post('updateOne', async function afterUpdate() {
  const doc = await this.model.findOne(this.getQuery()).select('student').lean();
  if (doc) await sync(doc.student);
});

// Kayıtlar kalıcı olarak silinemez (utils/preserve.js)
studentProfileSchema.plugin(require('../utils/preserve').preserve);

module.exports = mongoose.model('StudentProfile', studentProfileSchema);
