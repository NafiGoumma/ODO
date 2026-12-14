// İçe aktarılan resmî birimlerin listesini kaynak adresi ve doğrulama tarihiyle docs/RESMI_BIRIMLER.md dosyasına yazar.
// Kullanım: npm run report:org   (veritabanına dokunmaz; data/selcuk-org.json okunur)
const fs = require('fs');
const path = require('path');
const { loadDataset } = require('../src/services/orgImport');
const { UNIT_TYPES, DEGREE_LEVELS } = require('../src/dictionary/org');

const data = loadDataset();
const OUT = path.join(__dirname, '..', '..', 'docs', 'RESMI_BIRIMLER.md');
const LIST = data.sources[0];
const own = (n) => n.sourceUrls.filter((u) => u !== LIST);
const lines = [
  `# ${data.institution}: içe aktarılan akademik birimler`, '',
  `Doğrulama tarihi: **${data.verifiedAt}** · Veri dosyası: \`backend/data/selcuk-org.json\``, '',
  '## Kaynaklar', ...data.sources.map((s) => `- ${s}`), '- Her birimin kendi sayfası (aşağıda satır yanında)', '',
  '## Sayılar', '| Tür | İçe aktarılan | Resmî sayfadaki sayaç |', '|---|---|---|',
  ...Object.entries(data.counts).map(([t, n]) => `| ${UNIT_TYPES[t]} | ${n} | ${({ faculty: data.officialCounters['Fakülte'], institute: data.officialCounters['Enstitü'], school: data.officialCounters['Yüksekokul'], vocational_school: data.officialCounters.MYO, research_center: data.officialCounters['Araştırma Merkezi'] })[t] ?? '—'} |`), '',
];
const flat = (nodes, depth) => nodes.forEach((n) => {
  const levels = n.degreeLevels?.length ? ` _(${n.degreeLevels.map((l) => DEGREE_LEVELS[l]).join(', ')})_` : '';
  const links = depth === 0 ? own(n).map((u, i) => `[kaynak${i ? ` ${i + 1}` : ''}](${encodeURI(decodeURI(u))})`).join(' ') : own(n).slice(0, 1).map((u) => `[kaynak](${encodeURI(decodeURI(u))})`).join('');
  lines.push(`${'  '.repeat(depth)}- ${n.name} — ${UNIT_TYPES[n.unitType]}${levels} ${links}`.trimEnd());
  flat(n.children, depth + 1);
});
for (const type of ['faculty', 'institute', 'school', 'vocational_school', 'conservatory', 'rectorate_department', 'research_center']) {
  const units = data.units.filter((u) => u.unitType === type);
  lines.push(`## ${UNIT_TYPES[type]} (${units.length})`, '');
  flat(units, 0);
  lines.push('');
}
lines.push('## Eksikler ve sınırlar', '');
lines.push(`- Alt birimi yayımlanmamış birimler: ${data.unitsWithoutChildren.join('; ') || 'yok'}.`);
lines.push(`- Okunamayan bölüm sayfaları (${data.failures.filter((f) => f.url.includes('/birim/')).length}); bu bölümlerin anabilim dalı / program menüleri eksik olabilir (programlar Bologna kataloğundan alınmıştır):`);
data.failures.forEach((f) => lines.push(`  - ${f.url} — ${f.error}`));
lines.push(`- Akademik birim olmadığı için alınmayan idari koordinatörlükler (${data.excluded.coordinationOffices.length}): ${data.excluded.coordinationOffices.join('; ')}.`);
lines.push(`- Bologna kataloğunda olup resmî birim listesinde yer almayan: ${data.excluded.bolognaOnlyUnits.map((u) => u.name).join('; ') || 'yok'}.`);
fs.mkdirSync(path.dirname(OUT), { recursive: true });
fs.writeFileSync(OUT, `${lines.join('\n')}\n`);
console.log(`Yazıldı: ${OUT} (${lines.length} satır)`);
