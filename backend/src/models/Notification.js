const mongoose = require('mongoose');

// Eski kayıtlar okunabilsin diye kaldırılan özelliklerin türleri de listede kalır
const TYPES = ['profile_updated', 'update_requested', 'recommendation_created', 'recommendation_decided', 'meeting_scheduled', 'invitation', 'request_completed', 'document_uploaded', 'document_reviewed', 'tournament', 'meeting_request', 'meeting_request_decided', 'mail_sent', 'document_requested', 'term_started', 'doc_submitted', 'doc_reviewed'];

const notificationSchema = new mongoose.Schema(
  {
    recipient: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    sender: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
    type: { type: String, enum: TYPES, required: true },
    message: { type: String, required: true, maxlength: 600 },
    read: { type: Boolean, default: false },
    // Arayüzde bildirimin açacağı sayfa (yalnızca uygulama içi yol)
    link: { type: String, maxlength: 200 },
    // Aynı olayın bir kişiye ikinci kez bildirilmesini engelleyen anahtar
    eventKey: { type: String, maxlength: 200 },
    count: Number, // günlük toplu bildirimde biriken olay sayısı
  },
  { timestamps: true }
);

notificationSchema.index({ recipient: 1, createdAt: -1 });
notificationSchema.index({ recipient: 1, eventKey: 1 }, { unique: true, partialFilterExpression: { eventKey: { $type: 'string' } } });

// Kayıtlar kalıcı olarak silinemez (utils/preserve.js)
notificationSchema.plugin(require('../utils/preserve').preserve);

module.exports = mongoose.model('Notification', notificationSchema);
