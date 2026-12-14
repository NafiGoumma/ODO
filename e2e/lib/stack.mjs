// Test yığını: ods_test veritabanında API (5055) + o API'ye bağlı Vite arayüzü (5175).
// Demo veritabanına (ods) ve 5000/5173 portlarındaki çalışan uygulamaya dokunmaz.
import os from 'node:os';
import { spawn, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import net from 'node:net';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const BACKEND = path.join(ROOT, 'backend');
const FRONTEND = path.join(ROOT, 'frontend');

function readEnv(file) {
  const out = {};
  if (!fs.existsSync(file)) return out;
  for (const line of fs.readFileSync(file, 'utf8').split(/\r?\n/)) {
    const m = line.match(/^\s*([A-Z_][A-Z0-9_]*)\s*=\s*(.*)\s*$/);
    if (m) out[m[1]] = m[2].replace(/^['"]|['"]$/g, '');
  }
  return out;
}

const portBusy = (port, host = '127.0.0.1') =>
  new Promise((resolve) => {
    const s = net.connect(port, host);
    s.once('connect', () => { s.destroy(); resolve(true); });
    s.once('error', () => resolve(false));
  });

async function waitUrl(url, ms = 60000) {
  const end = Date.now() + ms;
  while (Date.now() < end) {
    try {
      const r = await fetch(url);
      if (r.ok) return true;
    } catch { /* bekle */ }
    await new Promise((r) => setTimeout(r, 400));
  }
  return false;
}

const stop = (child) =>
  new Promise((resolve) => {
    if (!child || child.exitCode !== null) return resolve();
    child.once('exit', resolve);
    child.kill();
    setTimeout(resolve, 5000);
  });

export async function startStack({ apiPort = 5055, uiPort = 5175 } = {}) {
  const fileEnv = readEnv(path.join(BACKEND, '.env'));
  const base = process.env.MONGO_URI || fileEnv.MONGO_URI || 'mongodb://127.0.0.1:27017/ods';
  const testUri = process.env.TEST_MONGO_URI || base.replace(/\/([^/?]+)(\?.*)?$/, (_m, _db, q = '') => `/ods_test${q}`);
  if (!/_test(\?|$)/.test(testUri)) throw new Error('Test veritabanı adı _test ile bitmeli');
  for (const p of [apiPort, uiPort]) if (await portBusy(p)) throw new Error(`Port ${p} dolu`);

  // Deneme üniversite servisi API ile aynı süreçte açılır; otomatik eşitleme kapalıdır (senaryolar elle başlatır)
  const university = { port: apiPort + 102, key: 'e2e-servis-anahtari' };
  university.url = `http://127.0.0.1:${university.port}/api/v1`;
  if (await portBusy(university.port)) throw new Error(`Port ${university.port} dolu`);
  const apiEnv = {
    ...process.env, ...fileEnv, MONGO_URI: testUri, PORT: String(apiPort), HOST: '127.0.0.1', SEED_OFFICIAL_ORG: process.env.SEED_OFFICIAL_ORG || '0',
    UNIVERSITY_MOCK: '1', UNIVERSITY_MOCK_PORT: String(university.port), UNIVERSITY_MOCK_RESET: '1', UNIVERSITY_API_URL: '', UNIVERSITY_PROVIDER: '', UNIVERSITY_SYNC_HOUR: 'off',
    UNIVERSITY_API_KEY: university.key, UNIVERSITY_MOCK_FILE: path.join(os.tmpdir(), `odo-e2e-universite-${apiPort}.json`),
    // E-posta (Faz 8): gerçek gönderim yok; gizli ayarlar için yalnızca teste özel sabit anahtar (32 bayt)
    MAIL_TRANSPORT: 'json', SETTINGS_SECRET: Buffer.alloc(32, 5).toString('base64'),
  };
  const seed = spawnSync(process.execPath, ['src/seed.js', '--reset-demo'], { cwd: BACKEND, env: apiEnv, encoding: 'utf8' });
  if (seed.status !== 0) throw new Error(`seed: ${seed.stderr || seed.stdout}`);

  const logs = { api: '', ui: '' };
  let api;
  const startApi = async (extraEnv = {}) => {
    api = spawn(process.execPath, ['src/server.js'], { cwd: BACKEND, env: { ...apiEnv, ...extraEnv }, stdio: ['ignore', 'pipe', 'pipe'] });
    api.stdout.on('data', (d) => { logs.api += d; });
    api.stderr.on('data', (d) => { logs.api += d; });
    if (!(await waitUrl(`http://127.0.0.1:${apiPort}/api/health`))) {
      await stop(api);
      throw new Error(`API açılmadı:\n${logs.api}`);
    }
  };
  await startApi();

  const ui = spawn(process.execPath, [path.join(FRONTEND, 'node_modules/vite/bin/vite.js'), '--port', String(uiPort), '--strictPort'], {
    cwd: FRONTEND,
    env: { ...process.env, API_TARGET: `http://127.0.0.1:${apiPort}`, UI_PORT: String(uiPort) },
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  ui.stdout.on('data', (d) => { logs.ui += d; });
  ui.stderr.on('data', (d) => { logs.ui += d; });
  const base2 = `http://localhost:${uiPort}`;
  if (!(await waitUrl(`${base2}/api/health`))) {
    await stop(ui);
    await stop(api);
    throw new Error(`Arayüz açılmadı:\n${logs.ui}`);
  }

  return {
    base: base2,
    testUri,
    apiUrl: `http://127.0.0.1:${apiPort}/api`,
    university,
    // Üniversite tarafında bir değişikliği taklit eder (deneme servisinin yönetim uçları)
    async uni(pathname, { method = 'GET', body } = {}) {
      const send = () => fetch(university.url + pathname, { method, headers: { 'X-Api-Key': university.key, ...(body ? { 'Content-Type': 'application/json' } : {}) }, body: body ? JSON.stringify(body) : undefined });
      // Uzun bekleme sonrası kapanmış bir bağlantı yeniden kullanılırsa (ECONNRESET) bir kez daha denenir
      const r = await send().catch(() => new Promise((ok) => setTimeout(ok, 300)).then(send));
      return { status: r.status, data: await r.json().catch(() => null) };
    },
    // Üniversite sisteminde öğrencinin danışmanını e-postası verilen personele geçirir
    async moveAtUniversity(studentNo, advisorEmail) {
      for (const unit of (await this.uni('/birimler')).data.birimler.filter((u) => u.tur === 'bolum')) {
        const p = (await this.uni(`/birimler/${unit.birimKod}/personel`)).data.personel.find((x) => x.eposta === advisorEmail);
        if (p) return (await this.uni(`/deneme/ogrenciler/${studentNo}/danisman`, { method: 'PUT', body: { sicilNo: p.sicilNo } })).status === 200;
      }
      return false;
    },
    // Eşitlemeyi sistem yöneticisi gibi komut satırından çalıştırır (arayüzde düğme yoktur)
    sync() {
      return new Promise((resolve, reject) => {
        let out = '';
        const child = spawn(process.execPath, ['scripts/university-sync.js'], { cwd: BACKEND, env: apiEnv, stdio: ['ignore', 'pipe', 'pipe'] });
        child.stdout.on('data', (d) => { out += d; });
        child.stderr.on('data', (d) => { out += d; });
        child.on('exit', () => {
          const m = out.match(/Eşitleme: (\w+); (\d+) öğrenci, (\d+) danışman değişikliği/);
          if (m) resolve({ status: m[1], students: Number(m[2]), advisorChanged: Number(m[3]) });
          else reject(new Error(`eşitleme: ${out}`));
        });
      });
    },
    reseed(extraEnv = {}) {
      const r = spawnSync(process.execPath, ['src/seed.js', '--reset-demo'], { cwd: BACKEND, env: { ...apiEnv, ...extraEnv }, encoding: 'utf8' });
      if (r.status !== 0) throw new Error(r.stderr);
    },
    logs,
    // API'yi yeniden başlatır (kalıcılık ve oturum süresi senaryoları); veritabanı yeniden yüklenmez
    async restartApi(extraEnv = {}) {
      await stop(api);
      await startApi(extraEnv);
    },
    async stop() {
      await stop(ui);
      await stop(api);
      spawnSync(process.execPath, ['src/seed.js', '--reset-demo'], { cwd: BACKEND, env: apiEnv, encoding: 'utf8' });
    },
  };
}
