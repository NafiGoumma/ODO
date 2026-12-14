const mongoose = require('mongoose');

// Öğrencinin bir dönemde bilgilerini gözden geçirip onayladığının kaydı (değişiklik olmasa da tutulur).
// Değerler değil, yalnızca değişen alanların adları saklanır.
const profileReviewSchema = new mongoose.Schema(
  {
    student: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    term: { type: String, required: true, maxlength: 40 },
    submittedAt: { type: Date, default: Date.now },
    submittedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
    changedFields: [{ type: String, maxlength: 40 }],
    confirmedNoChange: { type: Boolean, default: false },
  },
  { timestamps: false }
);

profileReviewSchema.index({ student: 1, term: 1 });

// Kayıtlar kalıcı olarak silinemez (utils/preserve.js)
profileReviewSchema.plugin(require('../utils/preserve').preserve);

module.exports = mongoose.model('ProfileReview', profileReviewSchema);
