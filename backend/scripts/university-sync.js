// Üniversite eşitlemesini ELLE çalıştırır (uygulamada eşitleme düğmesi yoktur; sunucu açılışında ve her gece kendisi yapar).
// Deneme servisi kullanılıyorsa API'nin (start.bat) açık olması gerekir.
//   npm run university:sync
require('dotenv').config({ quiet: true });
if (!process.env.UNIVERSITY_API_URL && process.env.UNIVERSITY_MOCK === '1') {
  process.env.UNIVERSITY_API_URL = `http://127.0.0.1:${process.env.UNIVERSITY_MOCK_PORT || 5100}/api/v1`;
}
const { connectDB, disconnectDB } = require('../src/config/db');
const sync = require('../src/services/universitySync');

(async () => {
  await connectDB();
  // Panelden kaydedilen bağlantı ayarları (yoksa .env)
  await require('../src/services/settingsService').load();
  const run = await sync.run({ trigger: 'manual' });
  console.log(`Eşitleme: ${run.status}; ${run.counts.students} öğrenci, ${run.counts.advisorChanged} danışman değişikliği, ${run.problems.length} uyarı`);
  if (run.status === 'failed') process.exitCode = 1;
  await disconnectDB();
})().catch(async (e) => {
  console.error(e.message);
  process.exitCode = 1;
  await disconnectDB();
});
