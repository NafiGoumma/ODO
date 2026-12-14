// Eski profil değerlerini sözlük kodlarına çevirir. Tekrar çalıştırmak güvenlidir.
//   - barınma / aile evi: "Öğrenci yurdu" → dormitory ...
//   - anne/baba çalışma durumu: meslek metninden (meslek metni korunur)
//   - ilgi alanları: bilinen hobiler kodlanır, tanınmayanlar "otherRequested" listesine girer (hobbies korunur)
// Kullanım: npm run migrate:profiles   (farklı veritabanı: MONGO_URI=... npm run migrate:profiles)
require('dotenv').config({ quiet: true });
const { connectDB, disconnectDB } = require('../src/config/db');
const StudentProfile = require('../src/models/StudentProfile');
const { PROFILE, LEGACY, HOBBY_MAP, employmentFromJob, completion } = require('../src/dictionary/profile');

(async () => {
  await connectDB();
  const coll = StudentProfile.collection; // ham koleksiyon: eski değerler şema doğrulamasına takılmadan okunur
  const stats = { total: 0, updated: 0, housing: 0, familyHouse: 0, employment: 0, interests: 0, unknown: {} };
  const unknown = (k, v) => { stats.unknown[`${k}=${v}`] = (stats.unknown[`${k}=${v}`] || 0) + 1; };

  for await (const p of coll.find({})) {
    stats.total++;
    const set = {};
    for (const [key, counter] of [['housingType', 'housing'], ['familyHouseStatus', 'familyHouse']]) {
      const v = p[key];
      if (v && !PROFILE[key][v]) {
        if (LEGACY[key][v]) {
          set[key] = LEGACY[key][v];
          stats[counter]++;
        } else unknown(key, v);
      }
    }
    const pi = p.parentInfo || {};
    for (const who of ['father', 'mother']) {
      if (pi[`${who}Job`] && !pi[`${who}Employment`]) {
        set[`parentInfo.${who}Employment`] = employmentFromJob(pi[`${who}Job`]);
        stats.employment++;
      }
    }
    if (!p.interests && Array.isArray(p.hobbies) && p.hobbies.length) {
      const interests = { sports: [], cultural: [], tech: [], activities: [], otherRequested: [] };
      for (const h of p.hobbies) {
        const m = HOBBY_MAP[h];
        if (m) interests[m[0]].includes(m[1]) || interests[m[0]].push(m[1]);
        else if (interests.otherRequested.length < 10) interests.otherRequested.push(String(h).slice(0, 50));
      }
      set.interests = interests;
      stats.interests++;
    }
    // Doluluk (arama ve sıralama için saklanır)
    const merged = JSON.parse(JSON.stringify(p));
    for (const [k, v] of Object.entries(set)) {
      const keys = k.split('.');
      let o = merged;
      keys.slice(0, -1).forEach((x) => { o = o[x] ||= {}; });
      o[keys.at(-1)] = v;
    }
    const c = completion(merged);
    if (p.completion !== c) set.completion = c;
    if (Object.keys(set).length) {
      await coll.updateOne({ _id: p._id }, { $set: set });
      stats.updated++;
    }
  }

  console.log('Profil göçü tamamlandı');
  console.log(`  profil: ${stats.total}, güncellenen: ${stats.updated}`);
  console.log(`  barınma ${stats.housing}, aile evi ${stats.familyHouse}, çalışma durumu ${stats.employment}, ilgi alanı ${stats.interests}`);
  const unk = Object.entries(stats.unknown);
  console.log(unk.length ? `  tanınmayan değerler (elle gözden geçirin): ${unk.map(([k, n]) => `${k} (${n})`).join(', ')}` : '  tanınmayan değer yok');
  await disconnectDB();
})().catch(async (e) => {
  console.error(e);
  await disconnectDB();
  process.exit(1);
});
