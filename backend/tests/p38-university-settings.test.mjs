// Faz 2 — Üniversite bağlantı ayarları panelden (Adım 35). Testin kendi açtığı yerel sahte üniversite servisleriyle
// (dışarıya istek gitmez). API sunucusu bu grupta .env adresi A ile açılır (run-tests.js → SUITE_ENV); panelden B'ye
// geçilir, varsayılana dönülünce yeniden A kullanılır. Bağlantı açıkken bütün girişler bu servislerin /dogrulama ucuyla yapılır.
import http from 'node:http';
import { createRequire } from 'node:module';
import { call, check, db, DEMO, headLogin, login, makeHead, section, summary } from './lib.mjs';

const require = createRequire(import.meta.url);
const PORT = Number(process.env.API_PORT);
const SECRET = 'GIZLI-ANAHTAR-7f3a9c';

// Deneme sözleşmesindeki iki uç yeterli: /birimler (bağlantı testi) ve /dogrulama (giriş)
function fakeUniversity(port, name) {
  const seen = [];
  const server = http.createServer((req, res) => {
    let body = '';
    req.on('data', (c) => (body += c));
    req.on('end', () => {
      seen.push({ method: req.method, url: req.url, key: req.headers['x-api-key'] || '' });
      res.setHeader('Content-Type', 'application/json');
      if (req.url === '/birimler') return res.end(JSON.stringify({ birimler: [{ birimKod: name, birimAdi: name, tur: 'fakulte' }] }));
      if (req.url === '/dogrulama') return res.end(JSON.stringify({ sonuc: JSON.parse(body || '{}').sifre === DEMO }));
      res.statusCode = 404;
      res.end('{}');
    });
  });
  return new Promise((r) => server.listen(port, '127.0.0.1', () => r({ server, seen, url: `http://127.0.0.1:${port}` })));
}
const A = await fakeUniversity(PORT + 104, 'A');
const B = await fakeUniversity(PORT + 105, 'B');
// Hiç cevap vermeyen servis (zaman aşımı)
const silent = http.createServer(() => {});
await new Promise((r) => silent.listen(PORT + 106, '127.0.0.1', r));
const SILENT = `http://127.0.0.1:${PORT + 106}`;
const CLOSED = `http://127.0.0.1:${PORT + 107}`;

const d = await db();
const col = (n) => d.collection(n);
const T1 = await headLogin();
const other = await col('users').findOne({ email: 'm.celik@ods.edu.tr' });
const T2 = await makeHead(other);
const T3 = await makeHead(await col('users').findOne({ email: 'g.koc@ods.edu.tr' }));
const advisor = await login('danisman@ods.edu.tr');
const student = await login('ogrenci@ods.edu.tr');
const get = (token = T1) => call('/admin/university/settings', { token });
const put = (body, token = T1) => call('/admin/university/settings', { method: 'PUT', body, token });
const test = (body, token = T1) => call('/admin/university/settings/test', { method: 'POST', body, token });
const ok = (baseUrl, extra = {}) => ({ baseUrl, timeoutMs: 10000, syncHour: 'off', ...extra });
const doc = () => col('systemsettings').findOne({ key: 'university' });

section('Başlangıç: .env değerleri');
let r = await get();
check('adres .env\'den; sağlayıcı yalnızca gösterilir', r.status === 200 && r.data.baseUrl === A.url && r.data.source.baseUrl === 'env' && r.data.provider === 'deneme', r.data);
check('anahtar ayarlı ama kendisi gönderilmez', r.data.apiKeySet === true && !JSON.stringify(r.data).includes('env-anahtari'));
check('şifreleme açık; izin verilen sunucular listelenir', r.data.secretsEnabled === true && r.data.allowedHosts.includes('127.0.0.1'));
check('girişler .env adresindeki servisle doğrulanıyor', A.seen.some((x) => x.url === '/dogrulama'));

section('Yetki');
check('oturumsuz 401', (await call('/admin/university/settings')).status === 401);
check('danışman 403, öğrenci 403', (await get(advisor)).status === 403 && (await get(student)).status === 403 && (await put(ok(B.url), advisor)).status === 403);
check('başka bölümün başkanı da aynı (üniversite geneli) ayarı görür', (await get(T2)).data.baseUrl === A.url);
check('silme yok (405)', (await call('/admin/university/settings', { method: 'DELETE', token: T1 })).status === 405);

section('Doğrulama (400)');
const err = async (body, re) => { const x = await put(body, T2); return x.status === 400 && re.test(x.data.message || ''); };
check('ftp:// ve adres olmayan metin reddedilir', await err(ok('ftp://127.0.0.1/x'), /https:\/\//) && await err(ok('adres-degil'), /Geçerli bir adres/));
check('adreste kullanıcı:şifre reddedilir', await err(ok(`http://u:p@127.0.0.1:${PORT + 105}`), /kullanıcı adı veya şifre/));
check('adreste ? ya da # reddedilir', await err(ok(`${B.url}?x=1`), /\? veya #/));
check('izin verilmeyen sunucu reddedilir (şifreler oraya gidemez)', await err(ok('https://kotu.example.com/api'), /izin verilmiyor: kotu\.example\.com/));
check('zaman aşımı 1–30 sn, saat 0–23, fazladan alan', await err(ok(B.url, { timeoutMs: 500 }), /1 ile 30 saniye/) && await err(ok(B.url, { syncHour: 24 }), /0 ile 23/) && (await put({ ...ok(B.url), provider: 'selcuk' }, T2)).status === 400);
check('hiçbiri kaydedilmedi', !(await doc()));

section('Test et (kaydetmeden)');
r = await test(ok(B.url));
check('başarılı test: süre ve ayrıntı; kaydedilmez', r.status === 200 && r.data.ok === true && /1 birim/.test(r.data.detail) && (await get()).data.baseUrl === A.url, r.data);
check('test isteği aday adrese gitti', B.seen.some((x) => x.url === '/birimler'));
r = await test(ok(SILENT, { timeoutMs: 1000 }));
check('cevap vermeyen servis: zaman aşımı (422)', r.status === 422 && /zamanında cevap vermedi/.test(r.data.message), r.data);

section('Kaydet: önce bağlantı denenir');
r = await put(ok(CLOSED));
check('ulaşılamayan adres kaydedilmez (422)', r.status === 422 && /ulaşılamıyor/.test(r.data.message) && !(await doc()), r.data);
B.seen.length = 0;
r = await put(ok(`${B.url}/`, { apiKey: SECRET, timeoutMs: 5000, syncHour: 4 }));
check('başarılı kayıt: panel değeri .env\'in önüne geçer; sondaki / kaldırılır', r.status === 200 && r.data.baseUrl === B.url && r.data.source.baseUrl === 'panel' && r.data.timeoutMs === 5000 && r.data.syncHour === 4, r.data);
const next = new Date(r.data.nextRun);
check('gece eşitlemesi yeni saate göre yeniden kuruldu (04:00 kampüs saati)', Number(new Intl.DateTimeFormat('en-GB', { timeZone: 'Europe/Istanbul', hour: '2-digit', hourCycle: 'h23' }).format(next)) === 4, r.data.nextRun);
check('kaydetmeden önce test yeni anahtarla yapıldı', B.seen.some((x) => x.url === '/birimler' && x.key === SECRET));
check('yeniden başlatmadan: durum sayfası yeni sunucuyu gösterir', (await call('/admin/university', { token: T1 })).data.host === `127.0.0.1:${PORT + 105}`);
A.seen.length = 0;
B.seen.length = 0;
check('yeniden başlatmadan: giriş artık yeni adreste doğrulanır', Boolean(await login('danisman2@ods.edu.tr')) && B.seen.some((x) => x.url === '/dogrulama' && x.key === SECRET) && !A.seen.length);

section('Gizli anahtar hiçbir yerde görünmez');
const everywhere = [JSON.stringify(r.data), JSON.stringify((await get()).data), JSON.stringify((await get(T2)).data), JSON.stringify(await col('auditlogs').find().toArray()), JSON.stringify(await doc())];
check('cevaplarda, denetim kaydında ve veritabanında açık metin yok', everywhere.every((x) => !x.includes(SECRET)));
const saved = await doc();
check('veritabanında şifreli (v1:iv:etiket:veri)', /^v1:[^:]+:[^:]+:[^:]+$/.test(saved.secrets.apiKey));
const log = await col('auditlogs').findOne({ action: 'university.settings.update' });
check('denetim kaydı: eski ve yeni değer, anahtar yalnızca durumuyla', log?.meta?.before?.baseUrl === A.url && log.meta.after.baseUrl === B.url && log.meta.after.apiKey === 'değişti' && String(log.actor) === String((await col('users').findOne({ email: 'bolumbaskani@ods.edu.tr' }))._id), log?.meta);
check('geçmiş ayar kaydında; son değişiklik görünür', saved.history.length === 1 && (await get()).data.lastChange?.byName === 'Prof. Dr. Leyla Tan');

section('Anahtar verilmezse korunur, istenirse kaldırılır');
r = await put(ok(B.url, { timeoutMs: 6000, syncHour: 4 }));
check('anahtar alanı yoksa mevcut anahtar kalır', r.status === 200 && r.data.apiKeySet === true && r.data.source.apiKey === 'panel' && r.data.timeoutMs === 6000);
r = await put(ok(B.url, { apiKey: null, syncHour: 4 }));
check('anahtar kaldırılınca .env anahtarı geçerli olur', r.status === 200 && r.data.source.apiKey === 'env' && !(await doc()).secrets.apiKey);

section('Varsayılana dön');
r = await call('/admin/university/settings/reset', { method: 'POST', token: T2 });
check('panel değerleri kaldırılır, .env geçerli', r.status === 200 && r.data.baseUrl === A.url && Object.values(r.data.source).every((x) => x === 'env') && r.data.syncHour === 'off', r.data);
check('kayıt silinmez; geçmişe "reset" yazılır', (await doc()).history.at(-1).action === 'reset' && Boolean(await col('auditlogs').findOne({ action: 'university.settings.reset' })));
A.seen.length = 0;
check('giriş yeniden .env adresinde doğrulanır', Boolean(await login('danisman2@ods.edu.tr')) && A.seen.some((x) => x.url === '/dogrulama'));
check('danışman varsayılana döndüremez (403)', (await call('/admin/university/settings/reset', { method: 'POST', token: advisor })).status === 403);

section('Üretim kuralları ve şifreleme (sunucu kodu doğrudan)');
const config = require('../src/integration/universityConfig');
const box = require('../src/utils/secretBox');
process.env.UNIVERSITY_ALLOWED_HOSTS = '93.184.216.34,localhost,10.1.2.3';
const prodErr = async (u, re) => config.normalizeBaseUrl(u, { production: true }).then(() => false, (e) => e.statusCode === 400 && re.test(e.message));
check('üretimde http reddedilir (bu bilgisayar dâhil)', await prodErr('http://93.184.216.34/api', /https:\/\//) && await prodErr(`http://127.0.0.1:${PORT + 105}`, /https:\/\//));
check('üretimde iç ağ ve bu bilgisayar reddedilir (izinli listede olsa bile)', await prodErr('https://10.1.2.3/api', /iç ağa/) && await prodErr('https://localhost/api', /iç ağa/));
check('üretimde izinli dış adres kabul edilir', (await config.normalizeBaseUrl('https://93.184.216.34/api/', { production: true })) === 'https://93.184.216.34/api');
check('meta veri ve özel aralıklar tanınır', ['169.254.169.254', '192.168.1.5', '172.20.0.1', '::1', 'fd00::1', '::ffff:10.0.0.1'].every(config.isPrivate) && !config.isPrivate('93.184.216.34'));
const realSecret = process.env.SETTINGS_SECRET;
check('şifrele / aç', box.open(box.seal('x-y-z')) === 'x-y-z');
delete process.env.SETTINGS_SECRET;
let refused = false;
try { box.seal('a'); } catch (e) { refused = e.statusCode === 400 && /SETTINGS_SECRET/.test(e.message); }
check('SETTINGS_SECRET yoksa gizli değer kaydedilmez', refused && box.enabled() === false);
process.env.SETTINGS_SECRET = realSecret;

section('Hız sınırı');
const codes = [];
for (let i = 0; i < 11; i++) codes.push((await test(ok(B.url), T3)).status);
check('bağlantı testi dakikada 10 (11. istek 429)', codes.slice(0, 10).every((c) => c === 200) && codes[10] === 429, codes);

A.server.close();
B.server.close();
silent.close();
await summary();
