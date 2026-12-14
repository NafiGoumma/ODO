// Profil fotoğrafı dosyaları (üç boyut). Kullanıcı belgesinde yalnızca sürüm bilgisi tutulur (User.photo);
// dosyalar ayrı koleksiyonda ikili olarak saklanır ve yalnızca yetkili uçtan verilir.
const mongoose = require('mongoose');

const schema = new mongoose.Schema(
  {
    user: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, unique: true },
    version: { type: String, required: true },
    mime: { type: String, enum: ['image/jpeg', 'image/png', 'image/webp'] },
    sm: { type: Buffer, select: false },
    md: { type: Buffer, select: false },
    lg: { type: Buffer, select: false },
    removedAt: Date,
    removedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
    removeReason: { type: String, trim: true, maxlength: 300 },
  },
  { timestamps: true }
);

// Kayıtlar kalıcı olarak silinemez (utils/preserve.js); kaldırma işlemi dosya alanlarını boşaltır
schema.plugin(require('../utils/preserve').preserve);

module.exports = mongoose.model('UserPhoto', schema);
