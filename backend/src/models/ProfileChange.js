const mongoose = require('mongoose');

// Öğrencinin hangi bilgileri ne zaman, hangi değerden hangi değere değiştirdiği. Değerler kişisel veridir:
// görüntüleyene alan politikası uygulanır (yönetime gönderilmez). Özel durum beyanının DEĞERİ saklanmaz
// (rızanın geri alınabilmesi için); yalnızca değiştiği bilgisi tutulur.
const profileChangeSchema = new mongoose.Schema(
  {
    student: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    fields: [{ type: String, maxlength: 40 }],
    changes: {
      type: [new mongoose.Schema({ field: String, path: String, from: mongoose.Schema.Types.Mixed, to: mongoose.Schema.Types.Mixed }, { _id: false })],
      default: undefined,
    },
  },
  { timestamps: { createdAt: true, updatedAt: false } }
);

// Kayıtlar kalıcı olarak silinemez (utils/preserve.js)
profileChangeSchema.plugin(require('../utils/preserve').preserve);

module.exports = mongoose.model('ProfileChange', profileChangeSchema);
