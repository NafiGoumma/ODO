// DEMO: uydurma hesaplara KVKK kararları (Faz 4). Yalnızca demo / test veritabanı içindir; üretimde çalışmaz.
// - Personel (danışman, yönetici): gizlilik taahhüdü.
// - Öğrenci: daha önce aydınlatma metnini onaylamış olanlara (privacyNotice dolu) aydınlatma + üç açık rıza.
//   Aydınlatmayı hiç onaylamamış örnek öğrenci (ogrenci3) karar vermemiş olarak kalır: girişte KVKK kapısını görür.
// Zaten kararı olan hesaba dokunulmaz (tekrar çalıştırmak güvenlidir).
const mongoose = require('mongoose');
const User = require('../models/User');
const ConsentRecord = require('../models/ConsentRecord');
const { CONSENTS, forAudience } = require('../config/consents');
const { PRIVACY_NOTICE } = require('../config/privacy');

const T = mongoose.trusted;

async function grantDemo({ apply = true } = {}) {
  if (process.env.NODE_ENV === 'production') throw new Error('Üretimde demo onayları yazılamaz');
  const users = await User.find({
    consents: T({ $exists: false }),
    $or: [{ role: T({ $in: ['danisman', 'admin'] }) }, { role: 'ogrenci', 'privacyNotice.version': T({ $exists: true }) }],
  }).select('_id role').lean();
  if (!apply) return users.length;
  const at = new Date();
  for (const u of users) {
    const types = forAudience(u.role === 'ogrenci' ? 'student' : 'staff');
    const summary = Object.fromEntries(types.map((t) => [t, { granted: true, version: CONSENTS[t].version, at }]));
    await ConsentRecord.insertMany(types.map((t) => ({ user: u._id, type: t, textVersion: CONSENTS[t].version, granted: true, at })));
    await User.updateOne({ _id: u._id }, { $set: { consents: summary, ...(u.role === 'ogrenci' ? { privacyNotice: { version: PRIVACY_NOTICE.version, acceptedAt: at } } : {}) } });
  }
  return users.length;
}

module.exports = { grantDemo };
