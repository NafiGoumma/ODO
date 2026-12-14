// Akademik dönem (Faz 10, Adım 43). config/terms.js'teki kurala göre kendiliğinden oluşturulur; bölüm başkanı tarihleri
// düzeltebilir (üniversite takvimi). Durum: planned → active → closed. Kapanmış dönemin görüşme kayıtları değiştirilemez.
const mongoose = require('mongoose');

const academicTermSchema = new mongoose.Schema({
  name: { type: String, required: true, unique: true, maxlength: 40 }, // "2026-2027 Güz"
  type: { type: String, enum: ['guz', 'bahar', 'yaz'], required: true },
  start: { type: Date, required: true },
  end: { type: Date, required: true }, // son günün sonu
  firstWeekEnd: { type: Date, required: true }, // ders kayıt haftasının son günü sonu
  status: { type: String, enum: ['planned', 'active', 'closed', 'cancelled'], default: 'planned', index: true },
  // Adım 55: bölüm başkanının eklediği dönem (yoksa kurala göre kendiliğinden oluşturuldu); henüz başlamamış dönemin iptali
  createdBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
  cancelledAt: Date,
  cancelledBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
  cancelReason: { type: String, trim: true, maxlength: 300 },
  activatedAt: Date,
  closedAt: Date,
  closedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
  studentsNotifiedAt: Date, // "Yeni dönem: bilgilerinizi kontrol edin" bildirimi (bir kez)
  officeHoursCopiedAt: Date,
  updatedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
  // Adım 51: erken (bitişten önce) yapılan geçiş 7 gün içinde geri alınabilir; geri alınan geçişin izi
  earlyClosed: Boolean,
  reopenedAt: Date,
  reopenedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
}, { timestamps: true });

academicTermSchema.plugin(require('../utils/preserve').preserve);

module.exports = mongoose.model('AcademicTerm', academicTermSchema);
