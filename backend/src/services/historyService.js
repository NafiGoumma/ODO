// Kayıt tarihçesi yazıcı. Denetleyiciler "önce" ve "sonra" durumunu verir; yalnızca değişen alanlar kaydedilir.
const RecordHistory = require('../models/RecordHistory');

const entry = (actor, e) => ({
  entityType: e.entityType, entityId: e.entityId, entityName: e.entityName, action: e.action,
  changes: e.changes || [], reason: e.reason || undefined,
  actor: actor?._id, actorName: actor?.name || 'Sistem', actorRole: actor?.role,
});

// Değişiklik yoksa (ve action zorunlu kayıt değilse) hiçbir şey yazılmaz
async function record(actor, e) {
  if (e.changes && !e.changes.length && !e.always) return null;
  return RecordHistory.create(entry(actor, e));
}

async function recordMany(actor, entries) {
  if (entries.length) await RecordHistory.insertMany(entries.map((e) => entry(actor, e)));
}

module.exports = { record, recordMany };
