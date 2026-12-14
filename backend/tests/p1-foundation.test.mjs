// P1: test altyapısı ve yeni katmanlar (doğrulama, yetki politikası) bozulmadan çalışıyor mu?
import { createRequire } from 'node:module';
import { call, check, section, db, summary } from './lib.mjs';

const require = createRequire(import.meta.url);

section('Yalıtılmış test ortamı');
const uri = process.env.TEST_MONGO_URI || '';
check('testler _test veritabanında çalışıyor', /\/ods_test(\?|$)/.test(uri), uri.replace(/\/\/[^@]*@/, '//***@'));
const d = await db();
check('test veritabanına doğrudan erişim (sonuç karşılaştırmaları için)', (await d.collection('users').countDocuments()) > 0);
let r = await call('/meta');
check('/api/meta yalnızca sürüm döner (demo bayrağı yok)', r.status === 200 && !('demo' in r.data) && typeof r.data.version === 'string', r.data);

section('Yetki politikası katmanı');
const policy = require('../src/policies/scope');
const refused = (fn) => { try { fn(); return false; } catch { return true; } };
check('yönetici kapsamı tek bölümdür; bölümsüz oturum herkesi açmaz', policy.scopeFilter({ department: 'b' }).department === 'b' && refused(() => policy.scopeFilter({})) && !policy.inScope({ department: 'b' }, { department: 'c' }));

section('Doğrulama katmanı (zod)');
const { z, validate } = require('../src/validation');
const schema = z.object({ page: z.coerce.number().int().min(1).max(100) }).strict();
const run = (input) =>
  new Promise((resolve) => {
    const req = { query: input };
    validate(schema, 'query')(req, {}, (err) => resolve({ err, req }));
  });
let v = await run({ page: '3' });
check('geçerli girdi dönüştürülür ve req.valid içine yazılır', !v.err && v.req.valid.query.page === 3);
v = await run({ page: '3', $where: '1' });
check('bilinmeyen alan reddedilir (400, Türkçe mesaj)', v.err?.statusCode === 400 && /izin verilmeyen alan/.test(v.err.message), v.err?.message);
v = await run({ page: '1000' });
check('sınır dışı değer reddedilir', v.err?.statusCode === 400 && /en fazla 100/.test(v.err.message), v.err?.message);

await summary();
