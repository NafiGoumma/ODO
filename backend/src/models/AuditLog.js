// Denetim kaydı (P7): kim, ne zaman, hangi kayıt üzerinde hangi hassas işlemi yaptı.
// Yalnızca eklenir; güncelleme veya silme ucu yoktur. meta alanına hassas değer (telefon, gelir, not metni) yazılmaz.
const mongoose = require('mongoose');

const auditLogSchema = new mongoose.Schema(
  {
    actor: { type: mongoose.Schema.Types.ObjectId, ref: 'User', index: true },
    actorRole: String,
    action: { type: String, required: true, index: true },
    targetType: { type: String, required: true },
    targetId: { type: mongoose.Schema.Types.ObjectId, index: true },
    at: { type: Date, default: Date.now, index: true },
    ip: String,
    meta: { type: mongoose.Schema.Types.Mixed },
  },
  { versionKey: false }
);

// Değiştirme denemeleri model düzeyinde de reddedilir
const readOnly = function deny() {
  throw new Error('Denetim kayıtları değiştirilemez');
};
['updateOne', 'updateMany', 'findOneAndUpdate', 'replaceOne', 'deleteOne', 'deleteMany', 'findOneAndDelete'].forEach((op) => auditLogSchema.pre(op, readOnly));

// Kayıtlar kalıcı olarak silinemez (utils/preserve.js)
auditLogSchema.plugin(require('../utils/preserve').preserve);

module.exports = mongoose.model('AuditLog', auditLogSchema);
