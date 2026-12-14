// Öğrencinin gönderdiği belge (Faz 9). Yalnızca öğrenci ve gönderildiği danışman görür. Dosya veritabanında saklanır;
// öğrenci geri çekerse kayıt silinmez ("removedAt"), danışman listesinden düşer. Her inceleme geçmişe yazılır.
// Not: veritabanındaki eski "studentdocuments" koleksiyonu kaldırılmış bir özelliğe aittir; bu model onu kullanmaz.
const mongoose = require('mongoose');

const { ObjectId } = mongoose.Schema.Types;
const STATUSES = ['pending', 'reviewed', 'approved', 'rejected'];
const documentSubmissionSchema = new mongoose.Schema({
  student: { type: ObjectId, ref: 'User', required: true, index: true },
  advisor: { type: ObjectId, ref: 'User', index: true },
  department: { type: ObjectId, ref: 'Department' },
  category: { type: ObjectId, ref: 'DocumentCategory', required: true },
  request: { type: ObjectId, ref: 'DocumentRequest' },
  term: { type: String, required: true, maxlength: 40 },
  fieldValues: { type: Map, of: String, default: {} },
  filename: { type: String, trim: true, maxlength: 120, required: true },
  mime: { type: String, enum: ['application/pdf', 'image/jpeg', 'image/png'], required: true },
  size: { type: Number, min: 1, required: true },
  data: { type: Buffer, required: true, select: false },
  status: { type: String, enum: STATUSES, default: 'pending' },
  reviewerNote: { type: String, trim: true, maxlength: 1000, default: '' },
  history: [{ _id: false, status: { type: String, enum: [...STATUSES, 'submitted', 'withdrawn'] }, by: { type: ObjectId, ref: 'User' }, at: { type: Date, default: Date.now }, note: { type: String, maxlength: 1000 } }],
  removedAt: Date,
}, { timestamps: true });

documentSubmissionSchema.index({ advisor: 1, createdAt: -1 });
documentSubmissionSchema.plugin(require('../utils/preserve').preserve);

module.exports = mongoose.model('DocumentSubmission', documentSubmissionSchema);
module.exports.STATUSES = STATUSES;
