// Bir e-posta gönderimi (Faz 8): kim, hangi bölümde, kime (kitle), hangi konu. Alıcı başına bir MailMessage oluşur.
const mongoose = require('mongoose');

const { ObjectId } = mongoose.Schema.Types;
const mailJobSchema = new mongoose.Schema({
  department: { type: ObjectId, ref: 'Department', required: true, index: true },
  sender: { type: ObjectId, ref: 'User', required: true, index: true },
  senderRole: { type: String, enum: ['danisman', 'admin'], required: true },
  template: { type: ObjectId, ref: 'MailTemplate' },
  audience: { type: String, enum: ['selected', 'all', 'incomplete_form', 'filter', 'advisors', 'selected_advisors'], required: true },
  subject: { type: String, maxlength: 200, required: true },
  body: { type: String, maxlength: 5000, required: true },
  total: { type: Number, default: 0 },
  sent: { type: Number, default: 0 },
  failed: { type: Number, default: 0 },
  status: { type: String, enum: ['queued', 'sending', 'done', 'partial', 'failed', 'opened'], default: 'queued' },
  // Adım 59: 'zimbra' = ileti danışmanın Zimbra'sında açıldı (gönderimi danışman yapar; ÖDO göndermez)
  channel: { type: String, enum: ['smtp', 'zimbra'], default: 'smtp' },
  recipients: [{ type: ObjectId, ref: 'User' }],
  batches: Number,
  finishedAt: Date,
}, { timestamps: true });

mailJobSchema.plugin(require('../utils/preserve').preserve);

module.exports = mongoose.model('MailJob', mailJobSchema);
