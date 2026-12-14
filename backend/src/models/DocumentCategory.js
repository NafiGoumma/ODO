// Belge kategorisi (Faz 9, Adım 42): bölüm başkanı yönetir. Kim başlatır (öğrenci / danışman talebi / ikisi), ne zaman
// yüklenebilir (her zaman / sabit tarih aralığı / dönemin ilk haftası), hangi ek alanlar doldurulur, hangi dosya türleri.
// Kategori silinmez: "active: false" ile kullanımdan kaldırılır.
const mongoose = require('mongoose');

const fieldSchema = new mongoose.Schema({
  key: { type: String, required: true, match: /^[a-z][a-z0-9_]{0,29}$/ },
  label: { type: String, required: true, trim: true, maxlength: 80 },
  type: { type: String, enum: ['text', 'date', 'select'], default: 'text' },
  required: { type: Boolean, default: false },
  options: { type: [{ type: String, trim: true, maxlength: 80 }], default: [] },
}, { _id: false });

const documentCategorySchema = new mongoose.Schema({
  department: { type: mongoose.Schema.Types.ObjectId, ref: 'Department', required: true, index: true },
  key: { type: String, trim: true, maxlength: 60 }, // hazır kategorilerin kodu
  name: { type: String, required: true, trim: true, maxlength: 80 },
  description: { type: String, trim: true, maxlength: 500, default: '' },
  initiator: { type: String, enum: ['student', 'advisor_request', 'both'], default: 'student' },
  window: {
    type: { type: String, enum: ['always', 'fixed', 'term_first_week'], default: 'always' },
    from: Date,
    to: Date,
  },
  fields: { type: [fieldSchema], default: [] },
  allowedTypes: { type: [{ type: String, enum: ['application/pdf', 'image/jpeg', 'image/png'] }], default: ['application/pdf', 'image/jpeg', 'image/png'] },
  maxSizeMB: { type: Number, min: 1, max: 5, default: 5 },
  system: { type: Boolean, default: false },
  active: { type: Boolean, default: true },
  updatedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
}, { timestamps: true });

documentCategorySchema.index({ department: 1, key: 1 }, { unique: true, partialFilterExpression: { key: { $type: 'string' } } });
documentCategorySchema.plugin(require('../utils/preserve').preserve);

module.exports = mongoose.model('DocumentCategory', documentCategorySchema);
