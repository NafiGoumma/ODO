// Faz 10 geçişi: "term" alanı olmayan görüşmelere görüşme tarihinin dönemi yazılır (ham koleksiyon; idempotent).
const AdvisingMeeting = require('../models/AdvisingMeeting');
const { termAt, ensure } = require('./termService');

async function migrateTerms({ apply = false } = {}) {
  const missing = { term: { $exists: false } };
  if (!apply) return { meetings: await AdvisingMeeting.collection.countDocuments(missing) };
  await ensure();
  let meetings = 0;
  for await (const m of AdvisingMeeting.collection.find(missing, { projection: { scheduledAt: 1 } })) {
    if (!m.scheduledAt) continue;
    const r = await AdvisingMeeting.collection.updateOne({ _id: m._id, term: { $exists: false } }, { $set: { term: await termAt(m.scheduledAt) } });
    meetings += r.modifiedCount;
  }
  return { meetings };
}

module.exports = { migrateTerms };
