const Notification = require('../models/Notification');
const AppError = require('../utils/AppError');
const asyncHandler = require('../utils/asyncHandler');

// Kaldırılan özelliklerin eski bildirimleri listelenmez (kayıtlar veritabanında durur)
// Faz 8–10: e-posta, belge (gönderildi / değerlendirildi / talep edildi) ve yeni dönem bildirimleri. Eski
// "document_uploaded / document_reviewed" kaldırılmış özelliğe aittir: yeni belge sistemi kendi türlerini kullanır.
const SHOWN = ['profile_updated', 'meeting_scheduled', 'meeting_request', 'meeting_request_decided', 'mail_sent', 'doc_submitted', 'doc_reviewed', 'document_requested', 'term_started'];
const mine = (user, extra = {}) => ({ recipient: user._id, type: require('mongoose').trusted({ $in: SHOWN }), ...extra });

// GET /api/notifications
exports.listMine = asyncHandler(async (req, res) => {
  const notifications = await Notification.find(mine(req.user))
    .populate('sender', 'name role')
    .sort('-createdAt')
    .limit(50);
  const unread = await Notification.countDocuments(mine(req.user, { read: false }));
  res.json({ notifications, unread });
});

// PATCH /api/notifications/:id/read
exports.markRead = asyncHandler(async (req, res) => {
  const notification = await Notification.findOneAndUpdate(
    { _id: req.params.id, recipient: req.user._id },
    { read: true },
    { new: true }
  );
  if (!notification) throw new AppError('Bildirim bulunamadı', 404);
  res.json({ notification });
});

// PATCH /api/notifications/read-all
exports.markAllRead = asyncHandler(async (req, res) => {
  await Notification.updateMany(mine(req.user, { read: false }), { read: true });
  res.json({ message: 'Tüm bildirimler okundu olarak işaretlendi' });
});
