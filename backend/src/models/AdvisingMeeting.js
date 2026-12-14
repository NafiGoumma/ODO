const mongoose = require('mongoose');
const D = require('../dictionary/advising');

const { ObjectId } = mongoose.Schema.Types;
const oneOf = (map, label) => ({ type: String, enum: { values: Object.keys(map), message: `${label}: geçersiz seçenek` } });

// Danışmanlık görüşmesi. "summary" öğrenciyle paylaşılır; "privateNote" yalnızca danışmanındır
// (yöneticiler görüşme içeriğini değil, yalnızca toplu sayıları görür).
const advisingMeetingSchema = new mongoose.Schema(
  {
    advisorId: { type: ObjectId, ref: 'User', required: true },
    studentIds: {
      type: [{ type: ObjectId, ref: 'User' }],
      validate: { validator: (v) => v.length >= 1 && v.length <= 200, message: 'Görüşmede 1-200 öğrenci olabilir' },
    },
    scheduledAt: { type: Date, required: [true, 'Görüşme zamanı zorunludur'] },
    durationMin: { type: Number, min: [5, 'Süre en az 5 dakika'], max: [480, 'Süre en fazla 480 dakika'], default: 30 },
    channel: { ...oneOf(D.meetingChannel, 'Görüşme kanalı'), default: 'in_person' },
    topic: { ...oneOf(D.meetingTopic, 'Görüşme konusu'), required: [true, 'Görüşme konusu zorunludur'] },
    title: { type: String, trim: true, maxlength: [120, 'Başlık en fazla 120 karakter'] },
    // Görüşmenin amacı (planlanırken yazılır; katılan öğrenciler görür)
    description: { type: String, trim: true, maxlength: [2000, 'Açıklama en fazla 2000 karakter'] },
    status: { ...oneOf(D.meetingStatus, 'Görüşme durumu'), default: 'scheduled' },
    // Çevrim içi görüşme (Faz 7): platform ve https bağlantısı; yalnızca danışman ve katılan öğrenciler görür
    platform: oneOf(D.meetingPlatform, 'Platform'),
    meetingUrl: {
      type: String, trim: true, maxlength: [500, 'Bağlantı en fazla 500 karakter'],
      validate: { validator: (v) => !v || require('../utils/safeUrl').isSafeMeetingUrl(v), message: 'Görüşme bağlantısı https:// ile başlayan geçerli bir adres olmalı' },
    },
    // Görüşme Formu: "summary" = görüşülen konular (öğrenciyle paylaşılır); kararlar ve yapılacaklar da paylaşım ayarına uyar
    summary: { type: String, trim: true, maxlength: [2000, 'Özet en fazla 2000 karakter'] },
    decisions: { type: String, trim: true, maxlength: [2000, 'Kararlar en fazla 2000 karakter'] },
    actions: {
      type: [{
        _id: false,
        task: { type: String, trim: true, required: true, maxlength: [300, 'Yapılacak iş en fazla 300 karakter'] },
        owner: { ...oneOf(D.actionOwner, 'Sorumlu'), default: 'student' },
        due: Date,
      }],
      validate: { validator: (v) => v.length <= 20, message: 'En çok 20 yapılacak iş eklenebilir' },
    },
    privateNote: { type: String, trim: true, maxlength: [2000, 'Not en fazla 2000 karakter'] },
    nextMeetingAt: Date,
    // Akademik dönem (Faz 10): görüşme zamanından; eski kayıtlar için npm run migrate:terms
    term: { type: String, maxlength: 40, index: true },
    // Görüşmeyi kim istedi. Alanı olmayan eski kayıtlarda bağlı görüşme talebine bakılır.
    requestedBy: { type: String, enum: ['advisor', 'student'] },
    // false ise özet öğrenciye gösterilmez
    shared: { type: Boolean, default: true },
  },
  { timestamps: true }
);

advisingMeetingSchema.index({ advisorId: 1, scheduledAt: -1 });

// Dönem görüşme zamanından yazılır (tanımlı dönem tarihleri, yoksa kural)
// Modelin kendi bağlantısı kullanılır (aynı şema başka bir bağlantıda da kullanılabilir)
advisingMeetingSchema.pre('save', async function setTerm() {
  if (!(this.isNew || this.isModified('scheduledAt') || !this.term) || !this.scheduledAt) return;
  const at = this.scheduledAt;
  const t = await this.constructor.db.collection('academicterms').findOne({ start: { $lte: at }, end: { $gte: at } }, { projection: { name: 1 } });
  this.term = t?.name || require('../config/terms').currentTerm(at);
});
advisingMeetingSchema.index({ studentIds: 1, scheduledAt: -1 });

// Kayıtlar kalıcı olarak silinemez (utils/preserve.js)
advisingMeetingSchema.plugin(require('../utils/preserve').preserve);

module.exports = mongoose.model('AdvisingMeeting', advisingMeetingSchema);
