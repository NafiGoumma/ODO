// Bölümün e-posta şablonları (Faz 8). Hazır şablonlar ilk kullanımda oluşturulur (system: true); bölüm başkanı düzenler
// ve yenilerini ekler. Şablon silinmez: "active: false" ile kullanımdan kaldırılır.
const mongoose = require('mongoose');

const mailTemplateSchema = new mongoose.Schema({
  department: { type: mongoose.Schema.Types.ObjectId, ref: 'Department', required: true, index: true },
  key: { type: String, trim: true, maxlength: 60 }, // hazır şablonların kodu
  name: { type: String, trim: true, required: true, maxlength: 80 },
  subject: { type: String, trim: true, required: true, maxlength: 200 },
  body: { type: String, required: true, maxlength: 5000 },
  audience: { type: String, enum: ['students', 'advisors'], default: 'students' },
  system: { type: Boolean, default: false },
  active: { type: Boolean, default: true },
  updatedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
}, { timestamps: true });

mailTemplateSchema.index({ department: 1, key: 1 }, { unique: true, partialFilterExpression: { key: { $type: 'string' } } });
mailTemplateSchema.plugin(require('../utils/preserve').preserve);

module.exports = mongoose.model('MailTemplate', mailTemplateSchema);
