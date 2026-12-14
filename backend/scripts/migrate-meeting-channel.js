// Faz 7: görüşme şekli olmayan eski görüşme ve talepleri "yüz yüze" olarak işaretler. Tekrar çalıştırmak güvenlidir
// (yalnızca alanı OLMAYAN kayıtlara yazar; hiçbir kayıt silinmez ve başka alan değişmez).
//   npm run migrate:meeting-channel            → kaç kayda yazılacağını gösterir (değişiklik yapmaz)
//   npm run migrate:meeting-channel -- --apply → yazar (önce yedek alın: BASLAT.md → Yedekleme)
require('dotenv').config({ quiet: true });
const { connectDB, disconnectDB } = require('../src/config/db');
const { migrateMeetingChannel } = require('../src/services/meetingMigration');

(async () => {
  await connectDB();
  const apply = process.argv.includes('--apply');
  const n = await migrateMeetingChannel({ apply });
  console.log(apply ? `Görüşme şekli yazıldı: ${n.meetings} görüşme, ${n.requests} talep` : `Görüşme şekli yazılacak: ${n.meetings} görüşme, ${n.requests} talep (yazmak için --apply)`);
  await disconnectDB();
})().catch(async (e) => {
  console.error(e.message);
  process.exitCode = 1;
  await disconnectDB();
});
