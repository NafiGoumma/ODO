// Öğrenci arama özetini (User.search) profillerden yeniden üretir. Özet türetilmiş veridir; hiçbir kayıt silinmez.
// Yalnızca özet güncellenemediğinde ("Arama özeti güncellenemedi" günlüğü) ya da veritabanına uygulama dışından
// toplu yazıldığında gerekir. Kullanım: npm run search:rebuild
require('dotenv').config({ quiet: true });
const { connectDB, disconnectDB } = require('../src/config/db');
const searchIndex = require('../src/services/searchIndex');

(async () => {
  await connectDB();
  console.log(`Arama özeti üretildi: ${await searchIndex.rebuild()} öğrenci`);
  await disconnectDB();
})().catch(async (e) => {
  console.error(e.message);
  await disconnectDB().catch(() => {});
  process.exit(1);
});
