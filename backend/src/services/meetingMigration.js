// Faz 7 geçişi: "channel" alanı olmayan eski görüşme ve talepler yüz yüze sayılır. İdempotent: yalnızca alanı olmayan
// kayıtlara yazar. Ham koleksiyon kullanılır (şema varsayılanı eski kayıtlara okurken uygulanır, diske yazılmaz).
const AdvisingMeeting = require('../models/AdvisingMeeting');
const MeetingRequest = require('../models/MeetingRequest');

async function migrateMeetingChannel({ apply = false } = {}) {
  const missing = { channel: { $exists: false } };
  if (!apply) {
    return { meetings: await AdvisingMeeting.collection.countDocuments(missing), requests: await MeetingRequest.collection.countDocuments(missing) };
  }
  const [m, r] = await Promise.all([
    AdvisingMeeting.collection.updateMany(missing, { $set: { channel: 'in_person' } }),
    MeetingRequest.collection.updateMany(missing, { $set: { channel: 'in_person' } }),
  ]);
  return { meetings: m.modifiedCount, requests: r.modifiedCount };
}

module.exports = { migrateMeetingChannel };
