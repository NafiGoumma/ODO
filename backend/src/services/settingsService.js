// Genel ayar deposu (SystemSetting) için bellek önbelleği. Değerler sunucu açılışında okunur (load) ve her kayıttan
// sonra güncellenir; böylece okuyan kod (ör. üniversite istemcisi) eşzamanlı çalışır ve değişiklik yeniden başlatma
// gerektirmez. Gizli değerler önbellekte de şifreli tutulur, yalnızca kullanılacağı an açılır.
const SystemSetting = require('../models/SystemSetting');
const box = require('../utils/secretBox');

const cache = new Map();

async function load() {
  cache.clear();
  for (const doc of await SystemSetting.find().lean()) cache.set(doc.key, doc);
}

const doc = (key) => cache.get(key) || null;
const value = (key) => ({ ...(doc(key)?.value || {}) });
const hasSecret = (key, name) => Boolean(doc(key)?.secrets?.[name]);
const secret = (key, name) => box.open(doc(key)?.secrets?.[name]);
const meta = (key) => {
  const d = doc(key);
  const last = d?.history?.[d.history.length - 1];
  return last ? { at: last.at, byName: last.byName, action: last.action } : null;
};

// value: tamamen yenisiyle değiştirilir. secrets: { ad: metin } şifrelenip yazılır, { ad: null } kaldırılır,
// verilmeyen ad olduğu gibi kalır. entry: geçmişe eklenecek { action, before, after }.
async function set(key, { value: next = {}, secrets = {} }, actor, entry) {
  const current = doc(key);
  const sealed = { ...(current?.secrets || {}) };
  for (const [name, plain] of Object.entries(secrets)) {
    if (plain === undefined) continue;
    if (plain === null || plain === '') delete sealed[name];
    else sealed[name] = box.seal(plain);
  }
  const saved = await SystemSetting.findOneAndUpdate(
    { key },
    {
      $set: { value: next, secrets: sealed, updatedBy: actor?._id, updatedByName: actor?.name },
      $push: { history: { $each: [{ ...entry, at: new Date(), by: actor?._id, byName: actor?.name }], $slice: -SystemSetting.MAX_HISTORY } },
    },
    { upsert: true, new: true, setDefaultsOnInsert: true }
  ).lean();
  cache.set(key, saved);
  return saved;
}

module.exports = { load, value, hasSecret, secret, meta, set, secretsEnabled: box.enabled };
