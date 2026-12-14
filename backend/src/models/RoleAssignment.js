// Yönetim görevlendirmesi (P7): rol + birim kapsamı + geçerlilik tarihleri.
// Yöneticinin yetki alanı etkin görevlendirmeden hesaplanır; görevlendirme sona erince yetki hemen düşer.
const mongoose = require('mongoose');

const { ObjectId } = mongoose.Schema.Types;
const ROLES = ['university_admin', 'dean', 'department_head', 'unit_director', 'support_officer'];

const roleAssignmentSchema = new mongoose.Schema(
  {
    userId: { type: ObjectId, ref: 'User', required: true, index: true },
    role: { type: String, enum: ROLES, required: true },
    scopeUnitId: { type: ObjectId, ref: 'OrganizationUnit', default: null }, // university_admin için boş
    validFrom: { type: Date, default: Date.now },
    validTo: { type: Date, default: null },
    isActive: { type: Boolean, default: true },
    assignedBy: { type: ObjectId, ref: 'User' },
    reference: { type: String, trim: true, maxlength: 120 }, // görevlendirme yazısı no vb.
    endedBy: { type: ObjectId, ref: 'User' },
    endedAt: Date,
    endReason: { type: String, trim: true, maxlength: 200 },
  },
  { timestamps: true }
);

roleAssignmentSchema.pre('validate', function check() {
  if (this.role !== 'university_admin' && !this.scopeUnitId) this.invalidate('scopeUnitId', 'Bu görev için birim seçilmelidir');
  if (this.validTo && this.validFrom && this.validTo <= this.validFrom) this.invalidate('validTo', 'Bitiş tarihi başlangıçtan sonra olmalıdır');
});

// Kayıtlar kalıcı olarak silinemez (utils/preserve.js)
roleAssignmentSchema.plugin(require('../utils/preserve').preserve);

module.exports = mongoose.model('RoleAssignment', roleAssignmentSchema);
module.exports.ROLES = ROLES;
