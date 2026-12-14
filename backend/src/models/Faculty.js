const mongoose = require('mongoose');

const facultySchema = new mongoose.Schema(
  {
    name: { type: String, required: [true, 'Fakülte adı zorunludur'], unique: true, trim: true, maxlength: [160, 'Birim adı en fazla 160 karakter olabilir'] },
    // Pasif birimler seçim listelerinde görünmez, tarihçe için silinmez (OrganizationUnit ile eşitlenir)
    isActive: { type: Boolean, default: true },
    // Üniversite sistemindeki birim kodu (eşitleme bununla eşleştirir)
    code: { type: String, trim: true, maxlength: 30 },
  },
  { timestamps: true }
);

// Kayıtlar kalıcı olarak silinemez (utils/preserve.js)
facultySchema.plugin(require('../utils/preserve').preserve);

module.exports = mongoose.model('Faculty', facultySchema);
