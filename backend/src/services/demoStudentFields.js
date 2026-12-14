// Öğrencilerim sayfası için ÖRNEK değerler: öğretim türü, kayıt durumu ve mezuniyet bilgisi.
// Yalnızca boş olan alanlara yazar. Gerçek kurulumda bu bilgiler üniversitenin resmî kaynağından gelmelidir.
const mongoose = require('mongoose');
const User = require('../models/User');
const AcademicSnapshot = require('../models/AcademicSnapshot');
const StudentProfile = require('../models/StudentProfile');
const { completion } = require('../dictionary/profile');

const T = mongoose.trusted;
const SOURCE = 'Geliştirme verisi';
// Numaraya bağlı sabit seçim: her çalıştırmada aynı öğrenci aynı değeri alır
const pick = (studentNo, n) => Number(String(studentNo || '0').slice(-3)) % n;
const type = (u) => (pick(u.studentNo, 3) === 0 ? 'second' : 'normal');
// Son sınıfta "Evet" ya da "Hayır", alt sınıflarda "Hayır"; her yedinci öğrencide bilgi yok ("Belirsiz")
const eligibility = (u) => (pick(u.studentNo, 7) === 5 ? undefined : u.classYear >= 4 && pick(u.studentNo, 2) === 1 ? 'eligible' : 'not_eligible');

// Burs puanlaması için örnek seçimler; formda geliri veya hanesi boş olan öğrenci "değerlendirme eksik" kalır
const scholarshipFor = (u, profile) => {
  const status = ['together', 'together', 'together', 'divorced', 'together', 'one_deceased'][pick(u.studentNo, 6)];
  const out = { familyStatus: status, incomeStatus: profile.workingStatus ? 'part_time' : ['none', 'kyk_loan', 'grant', 'none'][pick(u.studentNo, 4)] };
  if (profile.housingType === 'dormitory') out.dormType = pick(u.studentNo, 3) === 1 ? 'private' : 'state';
  if (profile.family?.siblings !== 0) Object.assign(out, { universitySiblings: pick(u.studentNo, 5) % 3 === 1 ? 1 : 0, schoolSiblings: pick(u.studentNo, 3) });
  return out;
};

// advisors: verilirse bu danışmanların hiç akademik kaydı olmayan öğrencilerine de örnek dönem kaydı açılır
async function addDemoStudentFields({ advisors = [], apply = true } = {}) {
  const out = { educationType: 0, graduation: 0, snapshots: 0, scholarship: 0, household: 0, grades: 0 };
  const students = await User.find({ role: 'ogrenci' }).select('studentNo classYear educationType danisman').lean();
  const byId = new Map(students.map((s) => [String(s._id), s]));

  for (const u of students.filter((s) => !s.educationType)) {
    out.educationType++;
    if (apply) await User.updateOne({ _id: u._id }, { $set: { educationType: type(u) } }, { timestamps: false });
  }

  const snapshots = await AcademicSnapshot.find({ sourceSystem: SOURCE }).sort({ term: 1, syncedAt: 1 }).select('student graduationEligibility').lean();
  const latest = new Map(snapshots.map((s) => [String(s.student), s]));
  for (const [id, snapshot] of latest) {
    const u = byId.get(id);
    const value = u && eligibility(u);
    if (!value || snapshot.graduationEligibility) continue;
    out.graduation++;
    if (apply) await AcademicSnapshot.updateOne({ _id: snapshot._id }, { $set: { graduationEligibility: value } });
  }

  if (advisors.length) {
    const ids = await User.find({ role: 'danisman', email: T({ $in: advisors }) }).distinct('_id');
    const mine = students.filter((s) => ids.some((a) => String(a) === String(s.danisman)));
    const known = new Set((await AcademicSnapshot.find({ student: T({ $in: mine.map((s) => s._id) }) }).distinct('student')).map(String));
    for (const u of mine.filter((s) => !known.has(String(s._id)))) {
      // Her beşinci öğrenci izinli görünür
      const status = pick(u.studentNo, 5) === 4 ? 'leave' : 'active';
      out.snapshots++;
      if (apply) await AcademicSnapshot.create({ student: u._id, term: '2026-2027 Güz', enrollmentStatus: status, graduationEligibility: eligibility(u), sourceSystem: SOURCE });
    }
  }

  const profiles = await StudentProfile.find({ student: T({ $in: students.map((s) => s._id) }) }).lean();
  for (const p of profiles.filter((x) => !x.scholarship || !Object.values(x.scholarship).some((v) => v !== undefined && v !== null))) {
    out.scholarship++;
    if (apply) await StudentProfile.updateOne({ _id: p._id }, { $set: { scholarship: scholarshipFor(byId.get(String(p.student)), p) } }, { timestamps: false });
  }

  // Eski örnek verilerde hane büyüklüğü yoktur (burs puanı için gerekir). Yalnızca örnek veri betiği doldurur;
  // her yedinci öğrenci "değerlendirme eksik" örneği olarak boş bırakılır.
  if (advisors.length) {
    const noHousehold = await StudentProfile.find({ student: T({ $in: students.map((s) => s._id) }), 'family.size': null }).lean();
    for (const p of noHousehold) {
      const u = byId.get(String(p.student));
      if (pick(u.studentNo, 7) === 4) continue;
      const siblings = p.family?.siblings ?? pick(u.studentNo, 4);
      out.household++;
      if (!apply) continue;
      const family = { ...p.family, size: siblings + 3, siblings };
      await StudentProfile.updateOne({ _id: p._id }, { $set: { family, completion: completion({ ...p, family }) } }, { timestamps: false });
    }
  }

  const missingGrade = await AcademicSnapshot.find({ sourceSystem: SOURCE, gpa: null }).select('student').lean();
  for (const snapshot of missingGrade) {
    const u = byId.get(String(snapshot.student));
    if (!u) continue;
    out.grades++;
    if (apply) await AcademicSnapshot.updateOne({ _id: snapshot._id }, { $set: { gpa: Math.round((1.9 + pick(u.studentNo, 20) / 10) * 100) / 100 } });
  }
  return out;
}

module.exports = { addDemoStudentFields };
