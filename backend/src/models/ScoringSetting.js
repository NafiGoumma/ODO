// Bölümün burs puanlama ayarı (Genel Ayarlar): ölçüt ağırlıkları ve net asgari ücret. Bölüm başına tek kayıt;
// kimin ne zaman değiştirdiği denetim kaydında ve İşlem Geçmişi'ndedir. Eski "scholarshipsettings" kayıtlarına dokunulmaz.
const mongoose = require('mongoose');

const { ObjectId } = mongoose.Schema.Types;

const schema = new mongoose.Schema(
  {
    department: { type: ObjectId, ref: 'Department', required: true, unique: true },
    netWage: { type: Number, required: true },
    weights: { type: mongoose.Schema.Types.Mixed, required: true },
    updatedBy: { type: ObjectId, ref: 'User', required: true },
    updatedByName: String,
  },
  { versionKey: false, timestamps: true }
);

schema.plugin(require('../utils/preserve').preserve);

module.exports = mongoose.model('ScoringSetting', schema);
