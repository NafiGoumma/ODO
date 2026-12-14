// Uygulama geneli ayarlar (Faz 2): anahtar başına tek kayıt. value: gizli olmayan değerler; secrets: AES-256-GCM ile
// şifrelenmiş değerler (utils/secretBox). Kaydı olmayan ya da boş bırakılan değer için .env'deki değer geçerlidir.
// history: son değişiklikler (gizli değerler yalnızca "ayarlı / değişti / kaldırıldı" olarak).
const mongoose = require('mongoose');

const { ObjectId } = mongoose.Schema.Types;
const MAX_HISTORY = 50;

const schema = new mongoose.Schema(
  {
    key: { type: String, required: true, unique: true, trim: true, maxlength: 60 },
    value: { type: mongoose.Schema.Types.Mixed, default: {} },
    secrets: { type: mongoose.Schema.Types.Mixed, default: {} },
    updatedBy: { type: ObjectId, ref: 'User' },
    updatedByName: String,
    history: [{
      _id: false,
      at: { type: Date, default: Date.now },
      by: { type: ObjectId, ref: 'User' },
      byName: String,
      action: { type: String, enum: ['update', 'reset'] },
      before: mongoose.Schema.Types.Mixed,
      after: mongoose.Schema.Types.Mixed,
    }],
  },
  { versionKey: false, timestamps: true, minimize: false }
);

schema.plugin(require('../utils/preserve').preserve);

module.exports = mongoose.model('SystemSetting', schema);
module.exports.MAX_HISTORY = MAX_HISTORY;
