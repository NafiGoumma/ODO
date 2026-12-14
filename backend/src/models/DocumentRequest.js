// Danışmanın belge talebi (Faz 9): seçilen öğrencilerden, belirli tarih aralığında, belirli kategoride belge ister.
// Talep, "danışman talebiyle" yüklenen kategorilerde yüklemeyi yalnızca bu öğrencilere ve bu aralıkta açar.
const mongoose = require('mongoose');

const { ObjectId } = mongoose.Schema.Types;
const documentRequestSchema = new mongoose.Schema({
  department: { type: ObjectId, ref: 'Department', required: true },
  advisor: { type: ObjectId, ref: 'User', required: true, index: true },
  category: { type: ObjectId, ref: 'DocumentCategory', required: true },
  students: { type: [{ type: ObjectId, ref: 'User' }], validate: { validator: (v) => v.length >= 1 && v.length <= 500, message: 'Talepte 1-500 öğrenci olabilir' } },
  from: { type: Date, required: true },
  to: { type: Date, required: true },
  note: { type: String, trim: true, maxlength: 500, default: '' },
  closedAt: Date, // danışman talebi erken kapatırsa (kayıt silinmez)
}, { timestamps: true });

documentRequestSchema.index({ students: 1, to: -1 });
documentRequestSchema.plugin(require('../utils/preserve').preserve);

module.exports = mongoose.model('DocumentRequest', documentRequestSchema);
