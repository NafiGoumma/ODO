const mongoose = require('mongoose');
const { OPTIONS } = require('../dictionary/infoForm');

// Bilgi formuna eklenen isteğe bağlı belgeler (gelir, kira, diğer). Yalnızca öğrenci ve danışmanı görür.
// Dosya veritabanında tutulur; kaldırılan belge silinmez, "removedAt" ile listeden düşer.
const formDocumentSchema = new mongoose.Schema(
  {
    student: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    kind: { type: String, enum: { values: Object.keys(OPTIONS.documentKind), message: 'Belge türü: geçersiz seçenek' }, required: true },
    filename: { type: String, trim: true, maxlength: 120, required: true },
    mime: { type: String, enum: ['application/pdf', 'image/jpeg', 'image/png'], required: true },
    size: { type: Number, min: 1, required: true },
    // Belge kaldırılınca dosya içeriği silinir (removedAt yazılır); bu yüzden yalnızca yeni kayıtta zorunludur
    data: { type: Buffer, required() { return !this.removedAt; }, select: false },
    removedAt: Date,
  },
  { timestamps: { createdAt: true, updatedAt: false } }
);

// Kayıtlar kalıcı olarak silinemez (utils/preserve.js)
formDocumentSchema.plugin(require('../utils/preserve').preserve);

module.exports = mongoose.model('FormDocument', formDocumentSchema);
