// İşlem kaydı: önemli bir yönetim işleminin ayrıntısı (İşlem Geçmişi). Değiştiren işlemle AYNI transaction içinde yazılır.
// Yalnızca eklenir: güncellenmez, silinmez. Geri alma yeni bir kayıttır ve `relatedId` ile bağlanır.
// Parola, belirteç, form içeriği, sağlık ve mali ayrıntı saklanmaz; yalnızca anlamak ve geri almak için gereken yönetim değerleri.
const mongoose = require('mongoose');

const { ObjectId } = mongoose.Schema.Types;
const TYPES = ['advisor_change', 'advisor_bulk', 'export', 'undo', 'redo', 'settings'];

const operationSchema = new mongoose.Schema(
  {
    type: { type: String, enum: TYPES, required: true },
    status: { type: String, enum: ['success', 'failed'], default: 'success' },
    actor: { type: ObjectId, ref: 'User', required: true },
    actorName: String,
    actorRole: String,
    // İşlemi yapan yöneticinin bölümü (her bölüm başkanı yalnızca kendi bölümünün kayıtlarını görür)
    department: { type: ObjectId, ref: 'Department' },
    at: { type: Date, default: Date.now },
    // Danışman işlemleri: her öğrencinin eski ve yeni danışmanı
    students: [{ _id: false, studentId: ObjectId, name: String, studentNo: String, fromId: ObjectId, fromName: String, toId: ObjectId, toName: String }],
    // İşlem sonrasında danışmanların öğrenci sayıları
    advisorTotals: [{ _id: false, advisorId: ObjectId, name: String, after: Number }],
    // Dışa aktarma: rapor adı, kayıt sayısı ve süzgeçlerin okunur hâli (öğrenci verisi saklanmaz)
    report: { name: String, rows: Number, filters: [{ _id: false, label: String, value: String }] },
    // Geri alma zinciri
    relatedId: { type: ObjectId, ref: 'Operation' },
    failureReason: { type: String, maxlength: 300 },
  },
  { versionKey: false }
);

operationSchema.index({ at: -1, _id: -1 });
operationSchema.index({ actor: 1, at: -1 });
operationSchema.index({ 'students.studentId': 1 });
// Bir işlem yalnızca bir kez geri alınabilir
operationSchema.index({ relatedId: 1 }, { unique: true, partialFilterExpression: { relatedId: { $exists: true }, status: 'success' } });

const readOnly = function deny() {
  throw new Error('İşlem kayıtları değiştirilemez');
};
['updateOne', 'updateMany', 'findOneAndUpdate', 'replaceOne', 'deleteOne', 'deleteMany', 'findOneAndDelete'].forEach((op) => operationSchema.pre(op, readOnly));
operationSchema.plugin(require('../utils/preserve').preserve);

module.exports = mongoose.model('Operation', operationSchema);
module.exports.TYPES = TYPES;
