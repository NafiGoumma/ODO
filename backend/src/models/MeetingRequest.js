const mongoose = require('mongoose');
const D = require('../dictionary/advising');

const { ObjectId } = mongoose.Schema.Types;
const oneOf = (map, label) => ({ type: String, enum: { values: Object.keys(map), message: `${label}: geçersiz seçenek` } });

// Öğrencinin danışmanından görüşme istemesi. Danışman kabul ederse bir görüşme (AdvisingMeeting) oluşur.
const meetingRequestSchema = new mongoose.Schema(
  {
    studentId: { type: ObjectId, ref: 'User', required: true },
    advisorId: { type: ObjectId, ref: 'User', required: true },
    topic: { ...oneOf(D.meetingTopic, 'Görüşme konusu'), required: [true, 'Görüşme konusu zorunludur'] },
    // Öğrencinin yazdığı konu (eski kayıtlarda yoktur: konu adı kullanılır) ve isteğe bağlı açıklama
    subject: { type: String, trim: true, maxlength: [120, 'Görüşme konusu en fazla 120 karakter'] },
    reason: { type: String, trim: true, maxlength: [1000, 'Açıklama en fazla 1000 karakter'] },
    proposedAt: Date,
    // Öğrencinin istediği görüşme şekli (Faz 7); eski talepler yüz yüze sayılır
    channel: { type: String, enum: { values: ['in_person', 'online'], message: 'Görüşme şekli: geçersiz seçenek' }, default: 'in_person' },
    status: { ...oneOf(D.meetingRequestStatus, 'Talep durumu'), default: 'pending' },
    decidedAt: Date,
    cancelledAt: Date, // öğrenci vazgeçtiyse ya da danışman değiştiyse
    cancelReason: { type: String, enum: ['advisor_changed'] }, // boşsa öğrenci iptal etmiştir
    decisionNote: { type: String, trim: true, maxlength: [500, 'Yanıt notu en fazla 500 karakter'] },
    meetingId: { type: ObjectId, ref: 'AdvisingMeeting' },
  },
  { timestamps: true }
);

meetingRequestSchema.index({ advisorId: 1, status: 1, createdAt: 1 });
meetingRequestSchema.index({ studentId: 1, createdAt: -1 });
// Bir öğrencinin aynı danışmana aynı anda yalnızca bir bekleyen talebi olabilir
meetingRequestSchema.index({ studentId: 1, advisorId: 1 }, { unique: true, partialFilterExpression: { status: 'pending' } });

// Kayıtlar kalıcı olarak silinemez (utils/preserve.js)
meetingRequestSchema.plugin(require('../utils/preserve').preserve);

module.exports = mongoose.model('MeetingRequest', meetingRequestSchema);
