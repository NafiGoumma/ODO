// Üniversite API eşitlemesinin kaydı: ne zaman, kim başlattı, kaç kayıt geldi, ne değişti, hata var mı.
// Yalnızca eklenir ve sonucu yazılır; silinmez.
const mongoose = require('mongoose');

const { ObjectId } = mongoose.Schema.Types;

const universitySyncSchema = new mongoose.Schema(
  {
    trigger: { type: String, enum: ['auto', 'manual', 'startup'], required: true },
    actor: { type: ObjectId, ref: 'User' },
    actorName: String,
    startedAt: { type: Date, default: Date.now },
    finishedAt: Date,
    status: { type: String, enum: ['running', 'success', 'partial', 'failed'], default: 'running' },
    counts: {
      _id: false,
      units: { type: Number, default: 0 },
      staff: { type: Number, default: 0 },
      students: { type: Number, default: 0 },
      created: { type: Number, default: 0 },
      updated: { type: Number, default: 0 },
      advisorChanged: { type: Number, default: 0 },
      erasmus: { type: Number, default: 0 },
      notInSource: { type: Number, default: 0 },
      // Faz 10: otomatik arşive alınan ve arşivden çıkan öğrenciler
      archived: { type: Number, default: 0 },
      unarchived: { type: Number, default: 0 },
      // Adım 47: Mezun Arşivi'ne alınan ve (mezun olmayan durumla yeniden görülüp) çıkan öğrenciler
      graduated: { type: Number, default: 0 },
      graduateReturned: { type: Number, default: 0 },
    },
    // Danışmanı üniversite sisteminde değişen öğrenciler (en çok 500)
    changes: [{ _id: false, studentId: ObjectId, name: String, studentNo: String, fromId: ObjectId, fromName: String, toId: ObjectId, toName: String }],
    problems: [{ type: String, maxlength: 300 }],
    // Bir bölümü ilgilendiren uyarılar (o bölümün başkanı yalnızca bunları görür)
    departmentProblems: [{ _id: false, departmentId: ObjectId, message: { type: String, maxlength: 300 } }],
  },
  { versionKey: false }
);

universitySyncSchema.index({ startedAt: -1 });

universitySyncSchema.plugin(require('../utils/preserve').preserve);

module.exports = mongoose.model('UniversitySync', universitySyncSchema);
