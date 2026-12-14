// Danışman atamalarının TEK yazma noktası. Her değişiklik eski atamayı tarihle kapatır, yenisini açar
// ve User.danisman alanını (geriye dönük uyumluluk) eşitler.
const mongoose = require('mongoose');
const User = require('../models/User');
const AdvisorAssignment = require('../models/AdvisorAssignment');
const OrganizationUnit = require('../models/OrganizationUnit');
const MeetingRequest = require('../models/MeetingRequest');
const Notification = require('../models/Notification');

const T = mongoose.trusted;

async function unitOf(student) {
  if (!student.department) return undefined;
  return (await OrganizationUnit.findOne({ legacyDepartmentId: student.department }).select('_id').lean())?._id;
}

// student: User belgesi; advisorId: yeni danışman. Danışman kaldırılamaz (etkin öğrenci danışmansız olamaz).
// Uygulamada yalnızca üniversite eşitlemesi (services/universitySync.js), örnek veri ve göç betikleri kullanır.
async function assign(student, advisorId, { actor, reason } = {}) {
  if (!advisorId) throw new Error('Danışman kaldırılamaz; yeni bir danışman belirtilmelidir');
  const now = new Date();
  const current = student.danisman ? String(student.danisman) : null;
  const next = advisorId ? String(advisorId) : null;
  if (current === next && (await AdvisorAssignment.exists({ studentId: student._id, status: 'active', ...(next ? { advisorId: next } : {}) }))) {
    return student;
  }
  await AdvisorAssignment.updateMany(
    { studentId: student._id, status: 'active' },
    { $set: { status: 'ended', validTo: now, endedBy: actor, endReason: reason || (next ? 'Danışman değişikliği' : 'Danışman ataması kaldırıldı') } }
  );
  if (next) {
    await AdvisorAssignment.create({
      studentId: student._id, advisorId: next, organizationUnitId: await unitOf(student),
      validFrom: now, assignedBy: actor, assignmentReason: reason,
    });
  }
  student.danisman = next;
  await student.save();
  // Öğrencinin kayıt tarihçesi: eski ve yeni danışmanın adı (yapan: üniversite sistemi ya da eşitlemeyi başlatan)
  if (current !== next) {
    const names = new Map((await User.find({ _id: T({ $in: [current, next].filter(Boolean) }) }).select('name').lean()).map((u) => [String(u._id), u.name]));
    await require('./historyService').record(actor ? await User.findById(actor).select('name role').lean() : { name: 'Üniversite sistemi' }, {
      entityType: 'User', entityId: student._id, entityName: student.name, action: 'advisor', reason: reason || undefined,
      changes: [{ field: 'danisman', from: current ? names.get(current) || null : null, to: names.get(next) || null }],
    });
  }
  await cancelStaleRequests(student, next);
  return student;
}

// Eski danışmana gönderilmiş, henüz karara bağlanmamış talep artık yanıtlanamaz: iptal edilir (kayıt silinmez)
async function cancelStaleRequests(student, next) {
  const filter = { studentId: student._id, status: 'pending', ...(next ? { advisorId: T({ $ne: next }) } : {}) };
  const stale = await MeetingRequest.find(filter).select('_id');
  if (!stale.length) return;
  await MeetingRequest.updateMany({ _id: T({ $in: stale.map((r) => r._id) }), status: 'pending' }, { $set: { status: 'cancelled', cancelledAt: new Date(), cancelReason: 'advisor_changed' } });
  await Notification.create({
    recipient: student._id, type: 'meeting_request_decided', link: '/ogrenci/randevularim',
    message: 'Danışmanınız değiştiği için bekleyen görüşme talebiniz iptal edildi. Yeni danışmanınızdan randevu isteyebilirsiniz.',
  });
}

async function history(studentId) {
  return AdvisorAssignment.find({ studentId }).populate('advisorId', 'name').populate('assignedBy', 'name').sort({ validFrom: -1 }).lean();
}

// Göç: User.danisman alanından etkin atama kayıtları (idempotent)
async function backfill() {
  const students = await User.find({ role: 'ogrenci', danisman: T({ $ne: null }) }).lean();
  let created = 0;
  for (const s of students) {
    if (await AdvisorAssignment.exists({ studentId: s._id, status: 'active' })) continue;
    await AdvisorAssignment.create({ studentId: s._id, advisorId: s.danisman, organizationUnitId: await unitOf(s), validFrom: s.createdAt || new Date(), assignmentReason: 'Göç: mevcut eşleştirme' });
    created++;
  }
  return { students: students.length, created };
}

module.exports = { assign, history, backfill };
