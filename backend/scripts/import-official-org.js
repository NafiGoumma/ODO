// Resmî akademik yapıyı MongoDB'ye aktarır. Varsayılan DENEME çalıştırmasıdır (hiçbir şey yazılmaz).
//   npm run import:official                      → ne yapılacağını raporlar
//   npm run import:official -- --apply           → uygular (önce yedek alın)
//   npm run import:official -- --file x.json --report rapor.json
require('dotenv').config({ quiet: true });
const fs = require('fs');
const path = require('path');
const { connectDB, disconnectDB } = require('../src/config/db');
const OrganizationUnit = require('../src/models/OrganizationUnit');
const { importDataset, loadDataset, DEFAULT_FILE } = require('../src/services/orgImport');

const arg = (name) => {
  const i = process.argv.indexOf(name);
  return i > -1 ? process.argv[i + 1] : null;
};

(async () => {
  const apply = process.argv.includes('--apply');
  const file = path.resolve(arg('--file') || DEFAULT_FILE);
  const data = loadDataset(file);
  await connectDB();
  if (apply) await OrganizationUnit.syncIndexes(); // ad benzersizliği indeksi türü de kapsar
  const s = await importDataset(data, { apply });
  console.log(`\n${apply ? 'UYGULANDI' : 'DENEME (yazılmadı; uygulamak için --apply)'} · kaynak tarihi ${s.verifiedAt}`);
  console.log(`Kaynaktaki birim: ${s.total} · yeni: ${s.created} · eşleşen: ${s.matched} · güncellenen: ${s.updated} · hata: ${s.errors.length}`);
  console.log('Yeni birimler (türe göre):', s.createdByType);
  const list = (title, rows, f = (x) => x) => {
    if (!rows.length) return;
    console.log(`\n${title} (${rows.length}):`);
    rows.slice(0, 40).forEach((r) => console.log(`  - ${f(r)}`));
    if (rows.length > 40) console.log(`  … ${rows.length - 40} satır daha (--report ile tamamı)`);
  };
  list('Mevcut kayıtla eşleştirilip doğrulanan', s.matchedUnits);
  list('Resmî listede bulunamayan mevcut birimler (korundu, "doğrulanmamış" işaretli)', s.unverifiedExisting);
  list('Ad farkı (değiştirilmedi)', s.nameDifferences, (r) => `${r.current}  ≠  ${r.official}`);
  list('Tür farkı (değiştirilmedi)', s.typeDifferences, (r) => `${r.name}: ${r.current} ≠ ${r.official}`);
  list('Üst birim farkı (değiştirilmedi)', s.parentDifferences, (r) => `${r.current}  ≠  ${r.official}`);
  list('Kaynakta artık olmayan (işaretlendi)', s.missingFromSource);
  list('Hata', s.errors);
  const report = arg('--report');
  if (report) fs.writeFileSync(path.resolve(report), JSON.stringify(s, null, 2));
  await disconnectDB();
  process.exit(s.errors.length ? 1 : 0);
})().catch(async (e) => {
  console.error(e.message);
  await disconnectDB();
  process.exit(1);
});
