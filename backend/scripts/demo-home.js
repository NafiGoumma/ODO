// Danışman Anasayfa için ÖRNEK veri: bugünkü ve yaklaşan görüşmeler ile bekleyen görüşme talepleri.
// Tarihler çalıştırıldığı güne göre verilir; günler geçince yeniden çalıştırılabilir.
//   npm run demo:home              deneme: ne ekleneceğini sayar, yazmaz
//   npm run demo:home -- --apply   uygular (önce yedek alın)
// Yalnızca iki örnek danışman hesabında ve boş olan bölümlere yazar; var olan kayıtları değiştirmez.
require('dotenv').config({ quiet: true });
const mongoose = require('mongoose');
const { connectDB, disconnectDB } = require('../src/config/db');
const User = require('../src/models/User');
const AdvisingMeeting = require('../src/models/AdvisingMeeting');
const MeetingRequest = require('../src/models/MeetingRequest');
const Notification = require('../src/models/Notification');
const D = require('../src/dictionary/advising');
const { campusDayStart } = require('../src/config/campusTime');

const APPLY = process.argv.includes('--apply');
const ADVISORS = ['danisman@ods.edu.tr', 'danisman2@ods.edu.tr'];
const T = mongoose.trusted;
const MIN = 60000;

// [gün farkı, saat, dakika, öğrenci sırası, konu, kanal]
const TODAY = [[0, 10, 30, 0, 'academic', 'in_person'], [0, 14, 0, 1, 'other', 'online']];
const UPCOMING = [[1, 11, 0, 2, 'course_selection', 'in_person'], [3, 11, 0, 3, 'career', 'online'], [5, 15, 30, 4, 'attendance', 'phone']];
// [öğrenci sırası, konu, neden, önerilen gün, saat, kaç saat önce gönderildi]
const REQUESTS = [
  [5, 'course_selection', 'Gelecek dönem seçmeli derslerim için görüşlerinizi almak istiyorum.', 2, 13, 20],
  [2, 'career', 'Yaz stajı başvurusu öncesinde birlikte plan yapabilir miyiz?', 4, 10, 5],
];

async function main() {
  await connectDB();
  console.log(`Veritabanı: ${mongoose.connection.db.databaseName} · ${APPLY ? 'UYGULAMA' : 'DENEME (hiçbir şey yazılmaz; uygulamak için --apply)'}`);
  const now = new Date();
  const at = (day, hour, minute = 0) => new Date(campusDayStart(now, day).getTime() + (hour * 60 + minute) * MIN);
  for (const email of ADVISORS) {
    const advisor = await User.findOne({ email, role: 'danisman' }).select('name');
    if (!advisor) { console.log(`${email}: hesap yok, atlandı`); continue; }
    const students = await User.find({ role: 'ogrenci', danisman: advisor._id, isActive: T({ $ne: false }) }).sort('studentNo').select('name').lean();
    if (!students.length) { console.log(`${email}: öğrencisi yok, atlandı`); continue; }
    const student = (i) => students[i % students.length];

    const meetings = [];
    // Bugün: aynı saatte iptal edilmemiş bir görüşme yoksa eklenir
    for (const [day, hour, minute, i, topic, channel] of TODAY) {
      const scheduledAt = at(day, hour, minute);
      if (await AdvisingMeeting.exists({ advisorId: advisor._id, scheduledAt, status: T({ $ne: 'cancelled' }) })) continue;
      meetings.push({ advisorId: advisor._id, studentIds: [student(i)._id], scheduledAt, topic, channel, status: 'scheduled' });
    }
    // Yaklaşan: önümüzdeki 5 günde planlı görüşme yoksa eklenir
    if (!(await AdvisingMeeting.exists({ advisorId: advisor._id, status: 'scheduled', scheduledAt: T({ $gte: campusDayStart(now, 1), $lt: campusDayStart(now, 6) }) }))) {
      for (const [day, hour, minute, i, topic, channel] of UPCOMING) {
        meetings.push({ advisorId: advisor._id, studentIds: [student(i)._id], scheduledAt: at(day, hour, minute), topic, channel, status: 'scheduled' });
      }
    }
    // Talepler: bekleyen talep yoksa eklenir
    const requests = [];
    if (!(await MeetingRequest.exists({ advisorId: advisor._id, status: 'pending' }))) {
      for (const [i, topic, reason, day, hour, hoursAgo] of REQUESTS) {
        const s = student(i);
        if (requests.some((r) => String(r.studentId) === String(s._id))) continue;
        const createdAt = new Date(now.getTime() - hoursAgo * 60 * MIN);
        requests.push({ _id: new mongoose.Types.ObjectId(), studentId: s._id, advisorId: advisor._id, topic, reason, proposedAt: at(day, hour), createdAt, updatedAt: createdAt, name: s.name });
      }
    }
    console.log(`${email}: görüşme +${meetings.length}, bekleyen talep +${requests.length}`);
    if (!APPLY) continue;
    for (const m of meetings) await AdvisingMeeting.create(m);
    for (const { name, ...r } of requests) {
      await MeetingRequest.create([r], { timestamps: false });
      await Notification.create({
        recipient: advisor._id, sender: r.studentId, type: 'meeting_request', link: `/danisman/gorusme-talepleri/${r._id}`,
        message: `${name} görüşme talep etti (${D.meetingTopic[r.topic]}).`,
      });
    }
  }
  await disconnectDB();
}

main().catch(async (e) => {
  console.error(e.message);
  await disconnectDB().catch(() => {});
  process.exit(1);
});
