// Tek alıcıya giden e-posta (Faz 8). Her alıcıya ayrı ileti gider: bir öğrencinin adresi başkasına görünmez.
// Durum: queued → sending → sent | failed (3 denemeye kadar, aralıklı).
const mongoose = require('mongoose');

const { ObjectId } = mongoose.Schema.Types;
const mailMessageSchema = new mongoose.Schema({
  job: { type: ObjectId, ref: 'MailJob', required: true, index: true },
  recipient: { type: ObjectId, ref: 'User', required: true },
  to: { type: String, required: true, maxlength: 200 },
  subject: { type: String, required: true, maxlength: 200 },
  text: { type: String, required: true, maxlength: 12000 },
  status: { type: String, enum: ['queued', 'sending', 'sent', 'failed'], default: 'queued' },
  attempts: { type: Number, default: 0 },
  nextAttemptAt: { type: Date, default: Date.now },
  lastError: { type: String, maxlength: 300 },
  sentAt: Date,
}, { timestamps: true });

mailMessageSchema.index({ status: 1, nextAttemptAt: 1 });
mailMessageSchema.index({ sentAt: 1 });
mailMessageSchema.plugin(require('../utils/preserve').preserve);

module.exports = mongoose.model('MailMessage', mailMessageSchema);
