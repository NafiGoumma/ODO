// Demo veritabanına ÖRNEK görüşme, akademik kayıt ve ilgi alanlarını ekler — yalnızca eksikse.
// Kullanıcıların yaptığı değişikliklere dokunmaz. seed.js tarafından kullanılır.
const mongoose = require('mongoose');
const User = require('../models/User');
const AdvisingMeeting = require('../models/AdvisingMeeting');
const AcademicSnapshot = require('../models/AcademicSnapshot');
const StudentProfile = require('../models/StudentProfile');
const { completion } = require('../dictionary/profile');

const T = mongoose.trusted;
const DAY = 86400000;
const at = (offsetDays, h) => {
  const d = new Date(Date.now() + offsetDays * DAY);
  d.setHours(h, 0, 0, 0);
  return d;
};

async function demoPeople() {
  const [adv, ali, elif] = await Promise.all([
    User.findOne({ email: 'danisman@ods.edu.tr', role: 'danisman' }),
    User.findOne({ email: 'ogrenci@ods.edu.tr', role: 'ogrenci' }),
    User.findOne({ email: 'ogrenci2@ods.edu.tr', role: 'ogrenci' }),
  ]);
  return { adv, ali, elif };
}

// danisman@ için örnek görüşmeler
async function addDemoAdvising() {
  const { adv, ali, elif } = await demoPeople();
  if (!adv || !ali || !elif) return { meetings: 0 };
  if (await AdvisingMeeting.exists({ advisorId: adv._id })) return { meetings: 0 };
  const m = await AdvisingMeeting.insertMany([
    { advisorId: adv._id, studentIds: [ali._id], scheduledAt: at(-12, 10), durationMin: 30, channel: 'in_person', topic: 'course_selection', title: 'Dönem başı ders seçimi', status: 'done', summary: 'Ders yükü ve staj planı konuşuldu.', privateNote: 'Çalıştığı için ders saatleri önemli.' },
    { advisorId: adv._id, studentIds: [ali._id, elif._id], scheduledAt: at(1, 14), durationMin: 45, channel: 'in_person', topic: 'career', title: 'Kariyer planlama (grup)', status: 'scheduled' },
    { advisorId: adv._id, studentIds: [elif._id], scheduledAt: at(3, 11), durationMin: 30, channel: 'online', topic: 'financial', title: 'Burs başvurusu ön görüşme', status: 'scheduled' },
  ]);
  return { meetings: m.length };
}

// P8: danisman@ öğrencileri için son iki döneme ait ÖRNEK akademik kayıt (resmî kaynak değildir)
async function addDemoAcademic() {
  const { adv } = await demoPeople();
  if (!adv) return { snapshots: 0 };
  if (await AcademicSnapshot.exists({ sourceSystem: 'Geliştirme verisi' })) return { snapshots: 0 };
  const mine = await User.find({ role: 'ogrenci', danisman: adv._id, isActive: T({ $ne: false }) }).sort('studentNo').lean();
  const docs = mine.flatMap((x, i) => {
    const g = Math.round((2.4 + ((i * 37) % 15) / 10) * 100) / 100;
    return [
      { student: x._id, term: '2025-2026 Bahar', program: 'Bilgisayar Mühendisliği', enrollmentStatus: 'active', gpa: Math.min(4, g), ectsCompleted: 90 + (i % 3) * 30, ectsTerm: 30, sourceSystem: 'Geliştirme verisi', syncedAt: new Date(Date.now() - 120 * DAY) },
      { student: x._id, term: '2026-2027 Güz', program: 'Bilgisayar Mühendisliği', enrollmentStatus: 'active', gpa: Math.min(4, Math.round((g + 0.08) * 100) / 100), ectsCompleted: 120 + (i % 3) * 30, ectsTerm: 30, sourceSystem: 'Geliştirme verisi', syncedAt: new Date(Date.now() - 3 * DAY) },
    ];
  });
  if (docs.length) await AcademicSnapshot.insertMany(docs);
  return { snapshots: docs.length };
}

// Arama ve filtreler için örnek spor dalları ve özel durum beyanları
async function addDemoProfiles() {
  const { adv } = await demoPeople();
  const out = { sports: 0, special: 0 };
  if (!adv) return out;
  const mine = await User.find({ role: 'ogrenci', danisman: adv._id, isActive: T({ $ne: false }) }).sort('studentNo').lean();
  const profiles = await StudentProfile.find({ student: T({ $in: mine.map((m) => m._id) }) });
  // Sunum hesapları dışındaki, profili olan öğrenciler
  const others = mine
    .filter((m) => !['ogrenci@ods.edu.tr', 'ogrenci2@ods.edu.tr'].includes(m.email))
    .map((m) => profiles.find((p) => String(p.student) === String(m._id)))
    .filter(Boolean);

  if (!profiles.some((p) => p.interests?.sports?.includes('judo'))) {
    const plan = [['judo', 'football'], ['chess', 'table_tennis'], ['judo', 'taekwondo'], ['football', 'volleyball']];
    for (const [i, p] of others.slice(0, plan.length).entries()) {
      p.set('interests.sports', [...new Set([...(p.interests?.sports || []), ...plan[i]])]);
      p.set('completion', completion(p.toObject()));
      await p.save({ timestamps: false });
      out.sports++;
    }
  }

  if (!profiles.some((p) => p.specialStatus?.codes?.length)) {
    const plan = [['martyr_relative'], ['veteran_relative'], ['disability']];
    for (const [i, p] of others.slice(0, plan.length).entries()) {
      p.set('specialStatus', { codes: plan[i], consentAt: new Date(Date.now() - 20 * DAY), unitConsent: true });
      await p.save({ timestamps: false });
      out.special++;
    }
  }
  return out;
}

module.exports = { addDemoAdvising, addDemoAcademic, addDemoProfiles };
