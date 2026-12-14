// Mezun arşivi kaydı (Adım 47): mezun olan öğrencinin mezuniyet anındaki bilgileri. Mezunlar üniversite API'sinden artık
// gelmediği için bilgiler burada dondurulur (ad, numara, bölüm, danışman, program, GANO, AKTS, mezuniyet dönemi ve tarihi).
// Kayıt silinmez (preserve); yanlışlıkla arşivlenen öğrenci için kayıt "iptal" edilir ve öğrencinin önceki durumu geri
// yüklenir. Bölüm başkanı yalnızca kendi bölümünün kayıtlarını görür; notu ve mezuniyet bilgilerini düzeltebilir.
const mongoose = require('mongoose');

const { ObjectId } = mongoose.Schema.Types;

const schema = new mongoose.Schema(
  {
    student: { type: ObjectId, ref: 'User', required: true, unique: true },
    status: { type: String, enum: ['graduate', 'cancelled'], default: 'graduate' },
    // Dondurulan bilgiler (arşive alındığı an)
    name: { type: String, required: true, trim: true, maxlength: 160 },
    studentNo: { type: String, trim: true, maxlength: 40 },
    email: { type: String, trim: true, maxlength: 160 },
    department: { type: ObjectId, ref: 'Department' },
    departmentName: { type: String, trim: true, maxlength: 160 },
    faculty: { type: ObjectId, ref: 'Faculty' },
    facultyName: { type: String, trim: true, maxlength: 160 },
    advisor: { type: ObjectId, ref: 'User' },
    advisorName: { type: String, trim: true, maxlength: 160 },
    program: { type: String, trim: true, maxlength: 160 },
    classYear: { type: Number, min: 1, max: 8 },
    educationType: { type: String, trim: true, maxlength: 20 },
    gpa: { type: Number, min: 0, max: 4 },
    ects: { type: Number, min: 0, max: 600 },
    lastStatus: { type: String, trim: true, maxlength: 80 },
    // Mezuniyet
    graduationTerm: { type: String, trim: true, maxlength: 40 },
    graduatedAt: Date,
    // university: üniversite eşitlemesi (durum "mezun" ya da mezuniyet aşamasındayken listeden çıktı); manual: bölüm başkanı
    source: { type: String, enum: ['university', 'manual'], required: true },
    recordedAt: { type: Date, default: Date.now },
    recordedBy: { type: ObjectId, ref: 'User' },
    note: { type: String, trim: true, maxlength: 2000 },
    // Arşive alınmadan önceki hesap durumu (iptalde geri yüklenir)
    previous: { _id: false, isActive: Boolean, status: String, reason: String },
    cancelledAt: Date,
    cancelledBy: { type: ObjectId, ref: 'User' },
    cancelReason: { type: String, trim: true, maxlength: 300 },
    // Arama için: ad ve numaranın Türkçe karaktersiz küçük harfli hâli
    searchText: { type: String, maxlength: 400 },
  },
  { timestamps: true, versionKey: false }
);

schema.index({ department: 1, status: 1, graduatedAt: -1 });
schema.plugin(require('../utils/preserve').preserve);

module.exports = mongoose.model('GraduateRecord', schema);
