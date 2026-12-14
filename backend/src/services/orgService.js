// Akademik birim ağacı: örnek veri, resmî yapı içe aktarımı ve göç betikleri kullanır; uygulamada yapı düzenleme ucu yoktur.
// Ağaçta oluşturulan 1. ve 2. düzey birimler Faculty / Department kayıtlarını da oluşturur.
const mongoose = require('mongoose');
const OrganizationUnit = require('../models/OrganizationUnit');
const UnitLeadershipAssignment = require('../models/UnitLeadershipAssignment');
const Faculty = require('../models/Faculty');
const Department = require('../models/Department');
const User = require('../models/User');
const AppError = require('../utils/AppError');
const { STUDENT_TOP } = require('../dictionary/org');

const ROOT_NAME = process.env.UNIVERSITY_NAME || 'Selçuk Üniversitesi';
const sid = (v) => String(v?._id || v);
async function ensureRoot() {
  let root = await OrganizationUnit.findOne({ unitType: 'university' });
  if (!root) root = await OrganizationUnit.create({ name: ROOT_NAME, code: 'SU', unitType: 'university', depth: 0, path: ROOT_NAME });
  return root;
}

const childFields = (parent, name) => ({
  parentUnitId: parent._id,
  ancestorIds: [...parent.ancestorIds, parent._id],
  depth: parent.depth + 1,
  path: `${parent.path} / ${name}`,
});

/* ───────── Eski modelden gelen değişiklikler ───────── */

async function onFacultyCreated(faculty) {
  if (!faculty || (await OrganizationUnit.exists({ legacyFacultyId: faculty._id }))) return;
  const root = await ensureRoot();
  await OrganizationUnit.create({
    name: faculty.name, unitType: 'faculty', legacyFacultyId: faculty._id,
    isActive: faculty.isActive !== false, ...childFields(root, faculty.name),
  });
}

async function onDepartmentCreated(dep) {
  if (!dep || (await OrganizationUnit.exists({ legacyDepartmentId: dep._id }))) return;
  let parent = await OrganizationUnit.findOne({ legacyFacultyId: dep.faculty });
  if (!parent) {
    await onFacultyCreated(await Faculty.findById(dep.faculty));
    parent = await OrganizationUnit.findOne({ legacyFacultyId: dep.faculty });
  }
  if (!parent) return;
  await OrganizationUnit.create({
    name: dep.name, unitType: 'department', legacyDepartmentId: dep._id,
    isActive: dep.isActive !== false, ...childFields(parent, dep.name),
  });
}

/* ───────── Yazma ───────── */

// Bu derinlikteki bu tür için eski Faculty / Department kaydı gerekir mi?
const needsFaculty = (depth, type) => depth === 1 && STUDENT_TOP.includes(type);
const needsDepartment = (depth, type, parent) => depth === 2 && ['department', 'program'].includes(type) && Boolean(parent.legacyFacultyId);

// Betiklerden çağrılan birim oluşturma.
// Kayıt silinemediği için önce doğrulanır, sonra eski Faculty/Department kaydı ve birim yazılır.
async function createUnitUnchecked({ name, code, unitType, parent, source, extra = {} }) {
  const fields = childFields(parent, name);
  const doc = new OrganizationUnit({ name, code: code || undefined, unitType, source, ...fields, ...extra });
  await doc.validate();
  if (await OrganizationUnit.exists({ parentUnitId: parent._id, unitType, name: doc.name, isActive: true })) {
    throw new AppError('Bu üst birim altında aynı türde ve adda etkin bir birim zaten var', 409);
  }
  if (doc.code && (await OrganizationUnit.exists({ code: doc.code }))) throw new AppError('Bu birim kodu başka bir birimde kullanılıyor', 409);
  // Eski modelde ad benzersizdir: aynı adlı ve boşta bir kayıt varsa yeniden kullanılır
  if (needsFaculty(fields.depth, unitType)) {
    let faculty = await Faculty.findOne({ name: doc.name });
    if (faculty && (await OrganizationUnit.exists({ legacyFacultyId: faculty._id }))) throw new AppError('Bu ad ile bir birim kaydı zaten var', 409);
    faculty ||= await Faculty.create({ name: doc.name });
    doc.legacyFacultyId = faculty._id;
  } else if (needsDepartment(fields.depth, unitType, parent)) {
    let dep = await Department.findOne({ name: doc.name, faculty: parent.legacyFacultyId });
    if (!dep) dep = await Department.create({ name: doc.name, faculty: parent.legacyFacultyId });
    else if (await OrganizationUnit.exists({ legacyDepartmentId: dep._id })) dep = null; // aynı adlı bölüm kaydı paylaşılmaz
    if (dep) doc.legacyDepartmentId = dep._id;
  }
  return doc.save();
}

/* ───────── Göç (idempotent) ───────── */

async function migrateLegacy({ log = () => {} } = {}) {
  const before = await OrganizationUnit.countDocuments();
  await ensureRoot();
  for (const f of await Faculty.find()) await onFacultyCreated(f);
  for (const d of await Department.find()) await onDepartmentCreated(d);
  let leaders = 0;
  const scoped = await User.find({ headOfDepartment: mongoose.trusted({ $ne: null }) });
  for (const admin of scoped) {
    const unit = await OrganizationUnit.findOne({ legacyDepartmentId: admin.headOfDepartment });
    if (!unit) continue;
    const assignmentRole = 'department_head';
    if (await UnitLeadershipAssignment.exists({ userId: admin._id, organizationUnitId: unit._id, assignmentRole, isActive: true })) continue;
    await UnitLeadershipAssignment.create({ userId: admin._id, organizationUnitId: unit._id, assignmentRole, appointmentReference: 'Göç: mevcut yönetici kapsamından' });
    leaders++;
  }
  const after = await OrganizationUnit.countDocuments();
  const result = {
    before, after, created: after - before, leadersCreated: leaders,
    faculties: await Faculty.countDocuments(), departments: await Department.countDocuments(),
    topLevelUnits: await OrganizationUnit.countDocuments({ depth: 1 }), secondLevelUnits: await OrganizationUnit.countDocuments({ depth: 2 }),
  };
  log(result);
  return result;
}

module.exports = { ensureRoot, createUnitUnchecked, migrateLegacy };
