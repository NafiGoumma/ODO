const mongoose = require('mongoose');
const { LEADER_ROLES } = require('../dictionary/org');

const { ObjectId } = mongoose.Schema.Types;

// Birim yöneticiliği görevlendirmesi (dekan, müdür, bölüm başkanı...). Tarihçe silinmez:
// görev bitince isActive=false ve validTo dolar.
const unitLeadershipSchema = new mongoose.Schema(
  {
    userId: { type: ObjectId, ref: 'User', required: true },
    organizationUnitId: { type: ObjectId, ref: 'OrganizationUnit', required: true },
    assignmentRole: { type: String, required: true, enum: { values: Object.keys(LEADER_ROLES), message: 'Geçersiz görev' } },
    validFrom: { type: Date, default: Date.now },
    validTo: { type: Date, default: null },
    isActive: { type: Boolean, default: true },
    assignedBy: { type: ObjectId, ref: 'User' },
    endedBy: { type: ObjectId, ref: 'User' },
    appointmentReference: { type: String, trim: true, maxlength: 200 },
  },
  { timestamps: true }
);

unitLeadershipSchema.index({ organizationUnitId: 1, isActive: 1 });
unitLeadershipSchema.index({ userId: 1, isActive: 1 });

// Kayıtlar kalıcı olarak silinemez (utils/preserve.js)
unitLeadershipSchema.plugin(require('../utils/preserve').preserve);

module.exports = mongoose.model('UnitLeadershipAssignment', unitLeadershipSchema);
