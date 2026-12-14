// Yalıtılmış test çalıştırıcı: `npm run test:all` (yalnızca bazıları için: `npm run test:all -- api p2`)
//
// Demo veritabanına (ods) DOKUNMAZ. Her test grubu için:
//   1) test veritabanına (varsayılan ods_test) demo verisi yüklenir,
//   2) API ayrı bir portta (varsayılan 5055) yeni bir süreç olarak başlatılır
//      (hız sınırı sayaçları her grupta sıfırdan başlar),
//   3) grup çalıştırılır ve sunucu kapatılır.
// Bir grup bile başarısız olursa çıkış kodu 1'dir.
const path = require('path');
const fs = require('fs');
const net = require('net');
const { spawn, spawnSync } = require('child_process');

const ROOT = path.join(__dirname, '..');
require('dotenv').config({ path: path.join(ROOT, '.env'), quiet: true });

const PORT = Number(process.env.TEST_PORT || 5055);
const baseUri = process.env.MONGO_URI || 'mongodb://127.0.0.1:27017/ods';
const TEST_URI = process.env.TEST_MONGO_URI || baseUri.replace(/\/([^/?]+)(\?.*)?$/, (_m, _db, q = '') => `/ods_test${q}`);
const testDb = TEST_URI.replace(/\?.*$/, '').split('/').pop();

if (!/_test$|_perf$/.test(testDb)) {
  console.error(`Güvenlik: test veritabanı adı "_test" ile bitmeli (şu an: ${testDb}). Demo verisi korunuyor.`);
  process.exit(2);
}

const ALL = [
  { name: 'api', file: 'tests/api.test.mjs' },
  { name: 'security', file: 'tests/security.test.mjs' },
  ...fs
    .readdirSync(path.join(ROOT, 'tests'))
    .filter((f) => /^p\d+-.*\.test\.mjs$/.test(f))
    .sort((a, b) => parseInt(a.slice(1), 10) - parseInt(b.slice(1), 10) || a.localeCompare(b))
    .map((f) => ({ name: f.replace(/\.test\.mjs$/, ''), file: `tests/${f}` })),
];
const wanted = process.argv.slice(2);
const suites = wanted.length ? ALL.filter((s) => wanted.some((w) => s.name === w || s.name.startsWith(`${w}-`))) : ALL;

const env = {
  ...process.env,
  // Mevcut gruplar küçük ve sabit örnek yapıyla çalışır; resmî yapı p11 grubunda ayrıca yüklenip sınanır
  SEED_OFFICIAL_ORG: '0',
  MONGO_URI: TEST_URI,
  PORT: String(PORT),
  HOST: '127.0.0.1',
  API_PORT: String(PORT),
  API_URL: `http://127.0.0.1:${PORT}/api`,
  TEST_MONGO_URI: TEST_URI,
  // Üniversite bağlantısı yalnızca kendi grubunda açılır (aşağıda SUITE_ENV); diğer gruplar .env'den etkilenmez
  UNIVERSITY_API_URL: '',
  UNIVERSITY_PROVIDER: '',
  UNIVERSITY_MOCK: '0',
  UNIVERSITY_SYNC_HOUR: 'off',
  // E-posta: testlerde gerçek SMTP yok (Faz 8)
  MAIL_TRANSPORT: 'json',
  // Otomatik dönem geçişi testlerde kapalı (Faz 10)
  TERM_AUTO_TRANSITION: 'off',
};
// Gruba özel ayarlar: deneme üniversite servisi aynı süreçte ayrı portta açılır, her grupta test verisinden yeniden üretilir
const SUITE_ENV = {
  // Dönem ve arşiv (Faz 10): kendi deneme üniversite servisi; otomatik dönem geçişi kapalı (geçiş testte elle yapılır)
  'p46-terms': {
    UNIVERSITY_MOCK: '1',
    UNIVERSITY_MOCK_PORT: String(PORT + 105),
    UNIVERSITY_MOCK_RESET: '1',
    UNIVERSITY_MOCK_FILE: path.join(require('os').tmpdir(), `odo-universite-donem-${PORT}.json`),
    UNIVERSITY_API_KEY: 'test-servis-anahtari',
    UNIVERSITY_API_URL: '',
    TERM_AUTO_TRANSITION: 'off',
  },
  // Adım 45–47: mezun arşivi eşitleme denemeleri için kendi deneme üniversite servisi
  'p47-yeni-istekler': {
    UNIVERSITY_MOCK: '1',
    UNIVERSITY_MOCK_PORT: String(PORT + 106),
    UNIVERSITY_MOCK_RESET: '1',
    UNIVERSITY_MOCK_FILE: path.join(require('os').tmpdir(), `odo-universite-mezun-${PORT}.json`),
    UNIVERSITY_API_KEY: 'test-servis-anahtari',
    UNIVERSITY_API_URL: '',
    TERM_AUTO_TRANSITION: 'off',
  },
  // E-posta kuyruğu: hızlı tur, kısa yeniden deneme, düşük dakikalık sınır (hız sınırı sınanır)
  'p44-mail': { MAIL_TICK_MS: '150', MAIL_RETRY_MS: '200', MAIL_RATE_PER_MIN: '12', SETTINGS_SECRET: Buffer.alloc(32, 9).toString('base64') },
  'p32-university': {
    UNIVERSITY_MOCK: '1',
    UNIVERSITY_MOCK_PORT: String(PORT + 101),
    UNIVERSITY_MOCK_RESET: '1',
    UNIVERSITY_MOCK_FILE: path.join(require('os').tmpdir(), `odo-universite-deneme-${PORT}.json`),
    UNIVERSITY_API_KEY: 'test-servis-anahtari',
    UNIVERSITY_API_URL: '',
  },
  // Selçuk test API v2.1: testin kendi açtığı yerel sahte sunucu (dışarıya istek gitmez); giriş de bu sunucuyla doğrulanır
  'p37-selcuk-v21': {
    UNIVERSITY_PROVIDER: 'selcuk',
    UNIVERSITY_API_URL: `http://127.0.0.1:${PORT + 103}`,
    UNIVERSITY_MOCK: '0',
    UNIVERSITY_SYNC_HOUR: 'off',
  },
  // Bağlantı ayarları panelden (Faz 2): .env adresi testin açtığı yerel sahte servis A; panelden B'ye geçilir
  'p38-university-settings': {
    UNIVERSITY_API_URL: `http://127.0.0.1:${PORT + 104}`,
    UNIVERSITY_API_KEY: 'env-anahtari',
    UNIVERSITY_ALLOWED_HOSTS: '',
    UNIVERSITY_SYNC_HOUR: 'off',
    // Yalnızca test için sabit şifreleme anahtarı (32 bayt)
    SETTINGS_SECRET: Buffer.alloc(32, 7).toString('base64'),
  },
};

const portBusy = (port) =>
  new Promise((resolve) => {
    const s = net.connect(port, '127.0.0.1');
    s.once('connect', () => { s.destroy(); resolve(true); });
    s.once('error', () => resolve(false));
  });

async function waitHealth(ms = 30000) {
  const end = Date.now() + ms;
  while (Date.now() < end) {
    try {
      const r = await fetch(`http://127.0.0.1:${PORT}/api/health`);
      if (r.ok) return true;
    } catch { /* henüz açılmadı */ }
    await new Promise((r) => setTimeout(r, 300));
  }
  return false;
}

function seed() {
  const r = spawnSync(process.execPath, ['src/seed.js', '--reset-demo'], { cwd: ROOT, env, encoding: 'utf8' });
  if (r.status !== 0) throw new Error(`seed başarısız:\n${r.stderr || r.stdout}`);
}

function startServer(extra = {}) {
  const child = spawn(process.execPath, ['src/server.js'], { cwd: ROOT, env: { ...env, ...extra }, stdio: ['ignore', 'pipe', 'pipe'] });
  let log = '';
  child.stdout.on('data', (d) => { log += d; });
  child.stderr.on('data', (d) => { log += d; });
  child.getLog = () => log;
  return child;
}

const stop = (child) =>
  new Promise((resolve) => {
    if (child.exitCode !== null) return resolve();
    child.once('exit', resolve);
    child.kill();
    setTimeout(resolve, 5000);
  });

function runSuite(file, extra = {}) {
  return new Promise((resolve) => {
    const child = spawn(process.execPath, [file], { cwd: ROOT, env: { ...env, ...extra }, stdio: ['ignore', 'pipe', 'pipe'] });
    let out = '';
    child.stdout.on('data', (d) => { out += d; process.stdout.write(d); });
    child.stderr.on('data', (d) => { out += d; process.stderr.write(d); });
    child.on('exit', (code) => resolve({ code, out }));
  });
}

(async () => {
  if (await portBusy(PORT)) {
    console.error(`Port ${PORT} dolu. Başka bir test çalışıyor olabilir (TEST_PORT ile değiştirilebilir).`);
    process.exit(2);
  }
  console.log(`Test veritabanı: ${testDb} · port ${PORT} · gruplar: ${suites.map((s) => s.name).join(', ')}`);
  const results = [];
  for (const suite of suites) {
    console.log(`\n════════ ${suite.name} ════════`);
    seed();
    const extra = SUITE_ENV[suite.name] || {};
    const server = startServer(extra);
    if (!(await waitHealth())) {
      console.error(`Sunucu açılmadı:\n${server.getLog()}`);
      await stop(server);
      results.push({ name: suite.name, ok: false, summary: 'sunucu açılmadı' });
      continue;
    }
    const { code, out } = await runSuite(suite.file, extra);
    await stop(server);
    const summary = (out.trim().split('\n').pop() || '').trim();
    results.push({ name: suite.name, ok: code === 0, summary });
  }
  seed(); // test veritabanını temiz bırak

  console.log('\n════════ ÖZET ════════');
  for (const r of results) console.log(`${r.ok ? '✓' : '✗'} ${r.name.padEnd(14)} ${r.summary}`);
  const failed = results.filter((r) => !r.ok).length;
  console.log(failed ? `\n${failed} grup başarısız` : `\nTüm gruplar başarılı (${new Date().toLocaleString('tr-TR')})`);
  process.exit(failed ? 1 : 0);
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
