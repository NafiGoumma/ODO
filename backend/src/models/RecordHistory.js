// Kayıt tarihçesi: kim, ne zaman, neyi, eski ve yeni değeriyle, hangi gerekçeyle değiştirdi.
// Yalnızca eklenir. Güncelleme ve silme model düzeyinde reddedilir; API'de de yazma ucu yoktur.
const mongoose = require('mongoose');
const { preserve } = require('../utils/preserve');

const changeSchema = new mongoose.Schema(
  { field: { type: String, required: true, maxlength: 60 }, from: { type: mongoose.Schema.Types.Mixed }, to: { type: mongoose.Schema.Types.Mixed } },
  { _id: false }
);

const recordHistorySchema = new mongoose.Schema(
  {
    entityType: { type: String, required: true, enum: ['User', 'OrganizationUnit', 'SupportCampaign', 'SavedFilter', 'Assignment', 'Tournament'] },
    entityId: { type: mongoose.Schema.Types.ObjectId, required: true },
    entityName: { type: String, maxlength: 200 },
    action: { type: String, required: true, maxlength: 40 },
    changes: { type: [changeSchema], default: [] },
    reason: { type: String, trim: true, maxlength: 300 },
    actor: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
    actorName: { type: String, maxlength: 120 },
    actorRole: String,
    at: { type: Date, default: Date.now },
  },
  { versionKey: false }
);

recordHistorySchema.index({ entityType: 1, entityId: 1, at: -1 });
recordHistorySchema.index({ at: -1 });

const readOnly = function deny() {
  throw new Error('Kayıt tarihçesi değiştirilemez');
};
['updateOne', 'updateMany', 'findOneAndUpdate', 'replaceOne'].forEach((op) => recordHistorySchema.pre(op, readOnly));
recordHistorySchema.plugin(preserve);

module.exports = mongoose.model('RecordHistory', recordHistorySchema);
