const mongoose = require('mongoose');

const { ObjectId } = mongoose.Schema.Types;

// Danışman atamasının tarihçesi. User.danisman alanı geriye dönük uyumluluk için etkin atamanın kopyasıdır;
// değişiklikler yalnızca services/advisorService üzerinden yapılır ve geçmiş silinmez.
const advisorAssignmentSchema = new mongoose.Schema(
  {
    studentId: { type: ObjectId, ref: 'User', required: true },
    advisorId: { type: ObjectId, ref: 'User', required: true },
    organizationUnitId: { type: ObjectId, ref: 'OrganizationUnit' },
    validFrom: { type: Date, default: Date.now },
    validTo: { type: Date, default: null },
    status: { type: String, enum: ['active', 'ended'], default: 'active' },
    assignmentReason: { type: String, trim: true, maxlength: 200 },
    assignedBy: { type: ObjectId, ref: 'User' },
    endedBy: { type: ObjectId, ref: 'User' },
    endReason: { type: String, trim: true, maxlength: 200 },
  },
  { timestamps: true }
);

advisorAssignmentSchema.index({ studentId: 1, status: 1 });
// Bir öğrencinin aynı anda tek etkin danışmanlığı olabilir
advisorAssignmentSchema.index({ studentId: 1 }, { name: 'tek_etkin_danisman', unique: true, partialFilterExpression: { status: 'active' } });
advisorAssignmentSchema.index({ advisorId: 1, status: 1 });

// Kayıtlar kalıcı olarak silinemez (utils/preserve.js)
advisorAssignmentSchema.plugin(require('../utils/preserve').preserve);

module.exports = mongoose.model('AdvisorAssignment', advisorAssignmentSchema);
