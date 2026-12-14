const mongoose = require('mongoose');
const bcrypt = require('bcryptjs');

const ROLES = ['admin', 'danisman', 'ogrenci'];
// Kayıt yaşam döngüsü. Hiçbir kullanıcı silinmez; etkin olmayan her durum giriş ve seçim listelerini kapatır.
const LIFECYCLE = { active: 'Aktif', inactive: 'Pasif', graduated: 'Mezun', transferred: 'Nakil', archived: 'Arşiv' };

// En az 8 karakter, en az bir harf ve bir rakam. bcrypt yalnızca ilk 72 baytı
// kullandığı için daha uzun şifreler reddedilir (aksi halde sessizce kesilir).
const passwordValidator = {
  validator: (v) => typeof v === 'string' && /[A-Za-zÇĞİÖŞÜçğıöşü]/.test(v) && /\d/.test(v) && Buffer.byteLength(v, 'utf8') <= 72,
  message: 'Şifre en az bir harf ve bir rakam içermeli, en fazla 72 karakter olmalıdır',
};

const userSchema = new mongoose.Schema(
  {
    name: { type: String, required: [true, 'Ad soyad zorunludur'], trim: true, maxlength: [100, 'Ad soyad en fazla 100 karakter olabilir'] },
    email: {
      type: String,
      required: [true, 'E-posta zorunludur'],
      unique: true,
      lowercase: true,
      trim: true,
      maxlength: [254, 'E-posta çok uzun'],
      match: [/^[^\s@]+@[^\s@]+\.[^\s@]+$/, 'Geçerli bir e-posta girin'],
    },
    password: {
      type: String,
      required: [true, 'Şifre zorunludur'],
      minlength: [8, 'Şifre en az 8 karakter olmalıdır'],
      validate: passwordValidator,
      select: false,
    },
    // Yalnızca öğrencilerde bulunur, boş olan kayıtlar benzersizlik denetimine girmez.
    studentNo: { type: String, trim: true, maxlength: [20, 'Öğrenci numarası çok uzun'], match: [/^[0-9]+$/, 'Öğrenci numarası yalnızca rakam içerebilir'], index: { unique: true, sparse: true } },
    // Yalnızca personel: üniversitenin personel sicil numarası (üniversite API'sinden gelir)
    staffNo: { type: String, trim: true, maxlength: [20, 'Sicil numarası çok uzun'], match: [/^[0-9A-Za-z-]+$/, 'Sicil numarası yalnızca harf, rakam ve - içerebilir'], index: { unique: true, sparse: true } },
    // Yalnızca öğrenci: uyruk (üniversite API'sinden gelir)
    nationality: { type: String, trim: true, maxlength: [60, 'Uyruk çok uzun'] },
    // Kaydın üniversite sistemiyle en son eşitlendiği an; boşsa kayıt yalnızca ÖDO'da oluşturulmuştur
    universitySyncedAt: Date,
    // Faz 10: üniversite listesinde art arda görünmediği eşitleme sayısı (görülünce sıfırlanır)
    syncMisses: { type: Number, default: 0 },
    // Şifre değiştiğinde önceki oturumları (token'ları) geçersiz kılmak için
    passwordChangedAt: { type: Date, select: false },
    role: { type: String, enum: { values: ROLES, message: 'Geçersiz rol' }, required: [true, 'Rol zorunludur'] },
    faculty: { type: mongoose.Schema.Types.ObjectId, ref: 'Faculty' },
    department: { type: mongoose.Schema.Types.ObjectId, ref: 'Department' },
    // Yalnızca personel: başkanı olduğu bölüm (üniversite sisteminden gelir). Doluysa aynı hesapla yönetici olarak da oturum açılır.
    headOfDepartment: { type: mongoose.Schema.Types.ObjectId, ref: 'Department' },
    // Sadece öğrenciler için: bağlı olduğu danışman (bir öğrencinin tek danışmanı olur)
    danisman: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
    // Pasif hesap: giriş yapamaz, listelerde görünmez; geçmiş kayıtlardaki adı ve bağlantıları korunur
    isActive: { type: Boolean, default: true },
    lifecycle: {
      status: { type: String, enum: { values: Object.keys(LIFECYCLE), message: 'Geçersiz durum' }, default: 'active' },
      reason: { type: String, trim: true, maxlength: 300 },
      changedAt: Date,
      changedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
    },
    // Kurum telefonu (isteğe bağlı). Öğrenci, kendi danışmanının telefonunu Ana Sayfa'da görür.
    phone: { type: String, trim: true, maxlength: [30, 'Telefon çok uzun'], match: [/^[0-9+() -]*$/, 'Telefon yalnızca rakam, boşluk ve + ( ) - içerebilir'] },
    // Yalnızca öğrenci: kayıtlı olduğu program (akademik birim ağacından, isteğe bağlı)
    programUnit: { type: mongoose.Schema.Types.ObjectId, ref: 'OrganizationUnit' },
    classYear: { type: Number, min: [1, 'Sınıf en az 1 olabilir'], max: [8, 'Sınıf en fazla 8 olabilir'] },
    // Yalnızca öğrenci: cinsiyet (üniversite API'sinden gelir; bilinmiyorsa boş)
    gender: { type: String, enum: { values: ['female', 'male'], message: 'Geçersiz cinsiyet' } },
    // Yalnızca öğrenci: öğretim türü (resmî kaynaktan; bilinmiyorsa boş)
    educationType: { type: String, enum: { values: Object.keys(require('../dictionary/students').educationType), message: 'Geçersiz öğretim türü' } },
    // Yalnızca öğrenci: ortaöğretim kökeni — GOK (genel) / MTOK (mesleki ve teknik); üniversite API'sinden, bilinmiyorsa boş
    schoolType: { type: String, enum: { values: Object.keys(require('../dictionary/students').schoolType), message: 'Geçersiz okul türü' } },
    // Yalnızca yönetici: özel durum verisine (şehit/gazi yakını, engellilik) kurumsal erişim yetkisi
    sensitiveAccess: {
      granted: Boolean,
      reason: { type: String, trim: true, maxlength: 300 },
      grantedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
      grantedAt: Date,
    },
    // Arama için profil özeti (StudentProfile'dan sunucu üretir; services/searchIndex.js). API'ye gönderilmez.
    search: { type: mongoose.Schema.Types.Mixed, select: false },
    // Profil fotoğrafının tek kaynağı: yalnızca sürüm tutulur, dosyalar UserPhoto koleksiyonundadır
    photo: { version: String, updatedAt: Date },
    deactivatedAt: Date,
    deactivatedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
    // KVKK aydınlatma metninin hangi sürümünün ne zaman onaylandığı (P7)
    privacyNotice: { version: String, acceptedAt: Date },
    // KVKK onaylarının özeti (Faz 4): { tür: { granted, version, at } }. Kaydın kendisi ConsentRecord'dadır (yalnızca eklenir)
    consents: { type: mongoose.Schema.Types.Mixed, default: undefined },
  },
  { timestamps: true }
);

// Arama ve kapsam sorguları için (explain ile doğrulandı: scripts/perf-search.js)
userSchema.index({ role: 1, faculty: 1, department: 1 });
userSchema.index({ danisman: 1 });
userSchema.index({ headOfDepartment: 1 }, { sparse: true });
userSchema.index({ role: 1, name: 1 });
// Büyük ölçekli arama (≈64.000 öğrenci): kapsam + sıralama ve süzülen alanlar
userSchema.index({ role: 1, isActive: 1, name: 1, _id: 1 });
userSchema.index({ role: 1, faculty: 1, isActive: 1, name: 1 });
userSchema.index({ role: 1, department: 1, isActive: 1, name: 1 });
userSchema.index({ role: 1, programUnit: 1, name: 1 }, { sparse: true });
userSchema.index({ role: 1, 'lifecycle.status': 1, name: 1 });
userSchema.index({ role: 1, 'search.nameTokens': 1 });
userSchema.index({ role: 1, 'search.sports': 1, name: 1 });
userSchema.index({ role: 1, 'search.interests': 1, name: 1 });
userSchema.index({ role: 1, 'search.special': 1, name: 1 });
userSchema.index({ role: 1, 'search.housing': 1, name: 1 });
userSchema.index({ role: 1, 'search.familyEmployment': 1, name: 1 });
userSchema.index({ role: 1, isActive: 1, 'search.income': 1, _id: 1 });
userSchema.index({ role: 1, isActive: 1, 'search.completion': 1, _id: 1 });
userSchema.index({ role: 1, isActive: 1, 'search.updatedAt': 1, _id: 1 });
userSchema.index({ role: 1, isActive: 1, studentNo: 1, _id: 1 });
userSchema.index({ role: 1, isActive: 1, classYear: 1, _id: 1 });

userSchema.pre('save', async function hashPassword() {
  if (!this.isModified('password')) return;
  this.password = await bcrypt.hash(this.password, 12);
  if (!this.isNew) this.passwordChangedAt = new Date();
});

// Ad değişince arama anahtarı yenilenir (services/searchIndex.js)
userSchema.pre('save', function markName() {
  this.$locals.refreshSearch = this.role === 'ogrenci' && (this.isNew || this.isModified('name') || this.isModified('role'));
});
userSchema.post('save', async function syncSearch() {
  if (this.$locals.refreshSearch) await require('../services/searchIndex').safeRefresh(this._id);
});

userSchema.methods.comparePassword = function comparePassword(candidate) {
  return bcrypt.compare(candidate, this.password);
};

userSchema.set('toJSON', {
  transform: (_doc, ret) => {
    delete ret.password;
    delete ret.passwordChangedAt;
    delete ret.search;
    delete ret.__v;
    return ret;
  },
});

// Kayıtlar kalıcı olarak silinemez (utils/preserve.js)
userSchema.plugin(require('../utils/preserve').preserve);

module.exports = mongoose.model('User', userSchema);
module.exports.ROLES = ROLES;
module.exports.LIFECYCLE = LIFECYCLE;
