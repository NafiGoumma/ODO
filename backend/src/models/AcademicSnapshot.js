// Akademik durum anlık görüntüsü (P8): resmî kaynaktan dışa aktarılan dosyadan, dönem başına bir kayıt.
// Yalnızca danışmanın öğrenci penceresinde bilgi amaçlı gösterilir; hiçbir otomatik karar bu veriye dayanmaz.
const mongoose = require('mongoose');

// other: kaynağın gönderdiği ama ÖDO'nun tanımadığı durum (asıl yazı obsStatus'ta)
const STATUSES = ['active', 'leave', 'graduated', 'withdrawn', 'suspended', 'graduating', 'passive', 'frozen', 'other'];

const academicSnapshotSchema = new mongoose.Schema(
  {
    student: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    term: { type: String, required: true, trim: true, maxlength: 40 },
    program: { type: String, trim: true, maxlength: 160 },
    enrollmentStatus: { type: String, enum: STATUSES },
    // Kaynağın öğrenim durumu yazısı olduğu gibi (ör. OBS: "AKTİF-BEKLEMELİ", "ERASMUS(GİDEN)")
    obsStatus: { type: String, trim: true, maxlength: 80 },
    // Resmî kaynağın mezuniyet kararı; kaynakta yoksa boş kalır ("Belirsiz"). Sistem bunu hesaplamaz.
    graduationEligibility: { type: String, enum: ['eligible', 'not_eligible'] },
    gpa: { type: Number, min: 0, max: 4 },
    ectsCompleted: { type: Number, min: 0, max: 600 },
    ectsTerm: { type: Number, min: 0, max: 120 },
    // Erasmus hareketliliği (üniversite API'sinden); öğrenci listede yoksa boş
    erasmus: { _id: false, term: { type: String, maxlength: 40 }, country: { type: String, maxlength: 80 }, university: { type: String, maxlength: 160 } },
    sourceSystem: { type: String, required: true, trim: true, maxlength: 120 },
    sourceRecordId: { type: String, trim: true, maxlength: 80 },
    syncedAt: { type: Date, default: Date.now },
    importJobId: { type: mongoose.Schema.Types.ObjectId, ref: 'ImportJob' },
  },
  { timestamps: true }
);

academicSnapshotSchema.index({ student: 1, term: 1, sourceSystem: 1 }, { unique: true });

academicSnapshotSchema.post('insertMany', async function afterInsert(docs) {
  await require('../services/searchIndex').safeRefresh(docs.map((d) => d.student));
});

// Kayıtlar kalıcı olarak silinemez (utils/preserve.js)
academicSnapshotSchema.plugin(require('../utils/preserve').preserve);

module.exports = mongoose.model('AcademicSnapshot', academicSnapshotSchema);
module.exports.STATUSES = STATUSES;
