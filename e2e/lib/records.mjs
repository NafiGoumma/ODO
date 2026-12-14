// Geçmiş tarihli görüşme API ile oluşturulamaz; senaryoların gerektirdiği geçmiş kayıtlar doğrudan test veritabanına yazılır
import { createRequire } from 'node:module';

const require = createRequire(new URL('../../backend/package.json', import.meta.url));

// Kural dışı kalmış bir kaydı taklit eder: uygulamada danışman kaldırma ucu yoktur
export async function removeAdvisor(stack, studentEmail) {
  if (!/_test(\?|$)/.test(stack.testUri)) throw new Error('Yalnızca _test veritabanı');
  const mongoose = require('mongoose');
  const conn = await mongoose.createConnection(stack.testUri).asPromise();
  try {
    const student = await conn.db.collection('users').findOne({ email: studentEmail });
    await conn.db.collection('users').updateOne({ _id: student._id }, { $set: { danisman: null } });
    await conn.db.collection('advisorassignments').updateMany({ studentId: student._id, status: 'active' }, { $set: { status: 'ended', validTo: new Date() } });
  } finally {
    await conn.close();
  }
}

export async function addPastMeetings(stack, advisorEmail, meetings) {
  if (!/_test(\?|$)/.test(stack.testUri)) throw new Error('Yalnızca _test veritabanı');
  const mongoose = require('mongoose');
  const AdvisingMeeting = require('./src/models/AdvisingMeeting');
  const conn = await mongoose.createConnection(stack.testUri).asPromise();
  try {
    const advisor = await conn.db.collection('users').findOne({ email: advisorEmail });
    const Meeting = conn.model('AdvisingMeeting', AdvisingMeeting.schema);
    const created = await Meeting.create(meetings.map((m) => ({ topic: 'academic', ...m, advisorId: advisor._id })));
    return created.map((m) => String(m._id));
  } finally {
    await conn.close();
  }
}
