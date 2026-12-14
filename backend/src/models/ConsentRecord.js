// KVKK onay kaydı (Faz 4): YALNIZCA EKLENİR. Her karar (onay, ret, geri alma) yeni bir kayıttır; kayıt değiştirilemez ve
// silinemez. Bir türün güncel durumu o türün en son kaydıdır (hızlı okuma için kullanıcı kaydında özet de tutulur:
// User.consents). Metin sürümü kayda yazılır: hangi metne onay verildiği her zaman bellidir.
const mongoose = require('mongoose');
const AppError = require('../utils/AppError');
const { TYPES } = require('../config/consents');

const schema = new mongoose.Schema(
  {
    user: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    type: { type: String, enum: TYPES, required: true },
    textVersion: { type: String, required: true, maxlength: 40 },
    granted: { type: Boolean, required: true },
    at: { type: Date, default: Date.now },
    // Kararın verildiği IP adresinin tuzlanmış özeti (adresin kendisi saklanmaz)
    ipHash: { type: String, maxlength: 64 },
  },
  { versionKey: false }
);

schema.index({ user: 1, type: 1, at: -1 });

const immutable = () => { throw new AppError('Onay kayıtları değiştirilemez; yeni bir karar eklenir.', 405); };
schema.pre('save', function onlyNew() { if (!this.isNew) immutable(); });
for (const op of ['updateOne', 'updateMany', 'findOneAndUpdate', 'replaceOne', 'findOneAndReplace']) schema.pre(op, immutable);
schema.plugin(require('../utils/preserve').preserve);

module.exports = mongoose.model('ConsentRecord', schema);
