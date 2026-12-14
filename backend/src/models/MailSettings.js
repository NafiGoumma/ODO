// Bölümün e-posta (SMTP / Zimbra) ayarları (Faz 8, Adım 41). Bölüm başkanı düzenler. Parola SETTINGS_SECRET ile
// şifrelenmiş saklanır (utils/secretBox) ve hiçbir cevapta geri gönderilmez.
const mongoose = require('mongoose');

const mailSettingsSchema = new mongoose.Schema({
  department: { type: mongoose.Schema.Types.ObjectId, ref: 'Department', required: true, unique: true },
  host: { type: String, trim: true, maxlength: 253, default: '' },
  port: { type: Number, min: 1, max: 65535, default: 587 },
  security: { type: String, enum: ['starttls', 'ssl', 'none'], default: 'starttls' },
  user: { type: String, trim: true, maxlength: 200, default: '' },
  passwordSealed: { type: String, default: '' },
  fromName: { type: String, trim: true, maxlength: 120, default: '' },
  fromAddress: { type: String, trim: true, lowercase: true, maxlength: 200, default: '' },
  replyTo: { type: String, trim: true, lowercase: true, maxlength: 200, default: '' },
  // Adım 59: e-postalar Zimbra'da açılır; bölümün Zimbra web adresi (boşsa ZIMBRA_URL ya da https://eposta.selcuk.edu.tr)
  zimbraUrl: { type: String, trim: true, maxlength: 200, default: '' },
  updatedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
}, { timestamps: true });

mailSettingsSchema.plugin(require('../utils/preserve').preserve);

module.exports = mongoose.model('MailSettings', mailSettingsSchema);
