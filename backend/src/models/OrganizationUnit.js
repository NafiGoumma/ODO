const mongoose = require('mongoose');
const { UNIT_TYPES } = require('../dictionary/org');

const { ObjectId } = mongoose.Schema.Types;

// Akademik birim ağacı. Faculty/Department koleksiyonları geriye dönük uyumluluk için korunur:
// birinci düzey birimin bir Faculty kaydı, ikinci düzey birimin bir Department kaydı vardır.
const organizationUnitSchema = new mongoose.Schema(
  {
    code: { type: String, trim: true, uppercase: true, maxlength: [30, 'Birim kodu en fazla 30 karakter olabilir'], match: [/^[A-Z0-9._-]+$/, 'Birim kodu yalnızca harf, rakam ve . _ - içerebilir'] },
    name: { type: String, required: [true, 'Birim adı zorunludur'], trim: true, maxlength: [160, 'Birim adı en fazla 160 karakter olabilir'] },
    unitType: { type: String, required: true, enum: { values: Object.keys(UNIT_TYPES), message: 'Geçersiz birim türü' } },
    parentUnitId: { type: ObjectId, ref: 'OrganizationUnit', default: null },
    ancestorIds: [{ type: ObjectId, ref: 'OrganizationUnit' }],
    depth: { type: Number, default: 0 },
    path: { type: String, default: '' },
    isActive: { type: Boolean, default: true },
    validFrom: { type: Date, default: Date.now },
    validTo: { type: Date, default: null },
    legacyFacultyId: { type: ObjectId, ref: 'Faculty', default: undefined },
    legacyDepartmentId: { type: ObjectId, ref: 'Department', default: undefined },
    source: { type: String, trim: true, maxlength: 300 }, // içe aktarılan resmi dosyanın kaynağı
    // Resmî kaynak bilgisi (utils: services/orgImport.js). official=false: resmî listede doğrulanmamış (örn. demo verisi)
    externalKey: { type: String, trim: true, maxlength: 400, default: undefined },
    official: { type: Boolean, default: false },
    sourceUrls: { type: [{ type: String, maxlength: 500 }], default: undefined },
    verifiedAt: Date,
    missingFromSourceSince: Date,
    // Yalnızca üniversite kökünde: son resmî içe aktarımın sayaçları ve kaynakları
    sourceMeta: { type: mongoose.Schema.Types.Mixed, default: undefined },
    degreeLevels: { type: [String], default: undefined },
    // Birleştirme sonrası yerine geçen birim (eski kayıt tarihçe için kalır)
    successorUnitId: { type: ObjectId, ref: 'OrganizationUnit' },
  },
  { timestamps: true }
);

organizationUnitSchema.index({ parentUnitId: 1 });
organizationUnitSchema.index({ ancestorIds: 1 });
organizationUnitSchema.index({ code: 1 }, { unique: true, partialFilterExpression: { code: { $type: 'string' } } });
organizationUnitSchema.index({ legacyFacultyId: 1 }, { unique: true, partialFilterExpression: { legacyFacultyId: { $type: 'objectId' } } });
organizationUnitSchema.index({ legacyDepartmentId: 1 }, { unique: true, partialFilterExpression: { legacyDepartmentId: { $type: 'objectId' } } });
// Aynı üst birim altında aynı türde aynı adla iki etkin birim olamaz (pasif birimler tarihçe için kalır).
// Aynı ad hem anabilim dalı hem program olarak resmî listede bulunabilir.
organizationUnitSchema.index({ parentUnitId: 1, unitType: 1, name: 1 }, { unique: true, partialFilterExpression: { isActive: true } });
organizationUnitSchema.index({ externalKey: 1 }, { unique: true, partialFilterExpression: { externalKey: { $type: 'string' } } });
// Tek kök (üniversite)
organizationUnitSchema.index({ unitType: 1 }, { unique: true, partialFilterExpression: { unitType: 'university' } });

// Kayıtlar kalıcı olarak silinemez (utils/preserve.js)
organizationUnitSchema.plugin(require('../utils/preserve').preserve);

module.exports = mongoose.model('OrganizationUnit', organizationUnitSchema);
