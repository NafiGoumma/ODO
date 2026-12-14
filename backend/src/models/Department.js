const mongoose = require('mongoose');

const departmentSchema = new mongoose.Schema(
  {
    name: { type: String, required: [true, 'Bölüm adı zorunludur'], trim: true, maxlength: [160, 'Bölüm adı en fazla 160 karakter olabilir'] },
    isActive: { type: Boolean, default: true },
    // Üniversite sistemindeki birim kodu (eşitleme bununla eşleştirir)
    code: { type: String, trim: true, maxlength: 30 },
    faculty: { type: mongoose.Schema.Types.ObjectId, ref: 'Faculty', required: true },
  },
  { timestamps: true }
);

departmentSchema.index({ name: 1, faculty: 1 }, { unique: true });

// Kayıtlar kalıcı olarak silinemez (utils/preserve.js)
departmentSchema.plugin(require('../utils/preserve').preserve);

module.exports = mongoose.model('Department', departmentSchema);
