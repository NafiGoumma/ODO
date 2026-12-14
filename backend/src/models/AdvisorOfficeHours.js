// Danışmanın dönemlik haftalık görüşme saatleri (Faz 6, Adım 39). Danışman "Görüşme Saatlerim" sayfasında düzenler;
// tanımlamamışsa genel saatler (config/officeHours.js) geçerlidir. Randevu saatleri buradan üretilir.
// Kayıt silinmez: danışman saatlerini boşaltırsa "slots: []" saklanır (o dönem randevu verilmez).
const mongoose = require('mongoose');

const slotSchema = new mongoose.Schema({
  day: { type: Number, min: 1, max: 5, required: true }, // 1 Pazartesi … 5 Cuma
  from: { type: String, match: /^([01]\d|2[0-3]):[0-5]\d$/, required: true },
  to: { type: String, match: /^([01]\d|2[0-3]):[0-5]\d$/, required: true },
  mode: { type: String, enum: ['in_person', 'online'], default: 'in_person' },
  location: { type: String, trim: true, maxlength: 120, default: '' },
}, { _id: false });

const officeHoursSchema = new mongoose.Schema({
  advisor: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  term: { type: String, required: true, maxlength: 40 },
  slots: { type: [slotSchema], default: [] },
  note: { type: String, trim: true, maxlength: 500, default: '' },
  updatedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
}, { timestamps: true });

officeHoursSchema.index({ advisor: 1, term: 1 }, { unique: true });

// Kayıtlar kalıcı olarak silinemez (utils/preserve.js)
officeHoursSchema.plugin(require('../utils/preserve').preserve);

module.exports = mongoose.model('AdvisorOfficeHours', officeHoursSchema);
