// Arayüz duman testleri: `npm run smoke` (yalnızca bazıları: `npm run smoke -- 01`)
// Yalıtılmış yığın açılır (ods_test, API 5055, arayüz 5175), senaryolar gerçek Chrome'da çalışır.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { startStack } from './lib/stack.mjs';
import { launch, helpers } from './lib/browser.mjs';

const DIR = path.dirname(fileURLToPath(import.meta.url));
const filter = process.argv.slice(2);
const files = fs
  .readdirSync(path.join(DIR, 'scenarios'))
  .filter((f) => f.endsWith('.mjs') && (!filter.length || filter.some((x) => f.startsWith(x))))
  .sort();

const stack = await startStack();
let failed = 0;
let passed = 0;
try {
  for (const f of files) {
    const mod = await import(pathToFileURL(path.join(DIR, 'scenarios', f)).href);
    const width = mod.viewport?.width || 1366;
    const { browser, page, errors } = await launch({ width, height: mod.viewport?.height || 860 });
    const h = helpers(page, stack.base);
    console.log(`\n▸ ${f} — ${mod.title || ''}`);
    const step = async (name, fn) => {
      try {
        await fn();
        passed++;
        console.log(`  ✓  ${name}`);
      } catch (e) {
        failed++;
        console.log(`  ✗ FAIL  ${name}  → ${e.message.split('\n')[0]}`);
        await h.shot(`FAIL-${f.replace('.mjs', '')}-${passed + failed}`).catch(() => {});
        throw e;
      }
    };
    try {
      await mod.default({ page, h, step, stack });
    } catch {
      /* ilk hatada senaryo durur; diğer senaryolar devam eder */
    }
    if (errors.length) {
      failed++;
      console.log(`  ✗ FAIL  tarayıcı hataları:\n    ${errors.slice(0, 5).join('\n    ')}`);
    }
    await browser.close();
    if (files.length > 1) {
      stack.reseed();
      await stack.uni('/deneme/sifirla', { method: 'POST' });
    }
  }
} finally {
  await stack.stop();
}
console.log(`\n${passed} adım başarılı, ${failed} başarısız`);
process.exit(failed ? 1 : 0);
