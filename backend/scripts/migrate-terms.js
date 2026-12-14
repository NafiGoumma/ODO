// Faz 10: dönemi yazılı olmayan eski görüşmelere dönemlerini (görüşme tarihinden) yazar. Tekrar çalıştırmak güvenlidir:
// yalnızca "term" alanı olmayan kayıtlara yazar; hiçbir kayıt silinmez ve başka alan değişmez.
//   npm run migrate:terms            → kaç kayda yazılacağını gösterir (değişiklik yapmaz)
//   npm run migrate:terms -- --apply → yazar (canlıda önce yedek alın: BASLAT.md → Yedekleme)
require('dotenv').config({ quiet: true });
const { connectDB, disconnectDB } = require('../src/config/db');
const { migrateTerms } = require('../src/services/termMigration');

(async () => {
  await connectDB();
  const apply = process.argv.includes('--apply');
  const n = await migrateTerms({ apply });
  console.log(apply ? `Dönem yazıldı: ${n.meetings} görüşme` : `Dönem yazılacak: ${n.meetings} görüşme (yazmak için --apply)`);
  await disconnectDB();
})().catch(async (e) => {
  console.error(e.message);
  process.exitCode = 1;
  await disconnectDB();
});
