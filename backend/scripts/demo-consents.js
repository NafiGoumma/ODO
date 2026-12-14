// DEMO: KVKK kararı olmayan uydurma hesaplara örnek kararlar yazar (Faz 4). Faz 4'ten önce üretilmiş demo veritabanları için.
//   npm run demo:consents            → kaç hesaba yazılacağını gösterir (değişiklik yapmaz)
//   npm run demo:consents -- --apply → yazar
// Üretimde çalışmaz. Aydınlatmayı hiç onaylamamış öğrenciye dokunmaz.
require('dotenv').config({ quiet: true });
const { connectDB, disconnectDB } = require('../src/config/db');
const { grantDemo } = require('../src/services/demoConsents');

(async () => {
  await connectDB();
  const apply = process.argv.includes('--apply');
  const n = await grantDemo({ apply });
  console.log(apply ? `KVKK demo kararları yazıldı: ${n} hesap` : `KVKK demo kararı yazılacak hesap: ${n} (yazmak için --apply)`);
  await disconnectDB();
})().catch(async (e) => {
  console.error(e.message);
  process.exitCode = 1;
  await disconnectDB();
});
