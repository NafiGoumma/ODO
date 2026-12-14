// P15 (son kalite denetimi): her varlık için kalıcılık (oluştur → veritabanında doğrula → güncelle → sunucuyu
// yeniden başlat → doğrula → pasifleştir/arşivle → geçmiş duruyor mu), kalıcı silmenin kapalı olması,
// oturum ve güvenlik denetimleri ile tüm uçların rol erişim matrisi.
// Bu grup, sunucuyu kendisi başlatıp yeniden başlatabilmek için ayrı bir portta (5059) çalıştırır.
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { spawn } from 'node:child_process';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { assignAdvisor, check, section, db, oid, summary, createUser, setLifecycle, DEMO } from './lib.mjs';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const require = createRequire(import.meta.url);
const jwt = require('jsonwebtoken');
const PORT = 5059;
const BASE = `http://127.0.0.1:${PORT}/api`;

let server;
async function start() {
  server = spawn(process.execPath, ['src/server.js'], { cwd: ROOT, env: { ...process.env, MONGO_URI: process.env.TEST_MONGO_URI, PORT: String(PORT), HOST: '127.0.0.1' }, stdio: ['ignore', 'ignore', 'inherit'] });
  for (let i = 0; i < 150; i++) {
    try { if ((await fetch(`${BASE}/health`)).ok) return; } catch { /* açılıyor */ }
    await new Promise((r) => setTimeout(r, 300));
  }
  throw new Error('QA sunucusu açılmadı');
}
async function stop() {
  if (!server || server.exitCode !== null) return;
  const gone = new Promise((r) => server.once('exit', r));
  server.kill('SIGKILL'); // ani kapanma: kalıcılık düzgün kapanışa bağlı olmamalı
  await gone;
}

async function api(url, { token, body, method = body === undefined ? 'GET' : 'POST', headers = {} } = {}) {
  const r = await fetch(BASE + url, { method, headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}), ...headers }, body: body === undefined ? undefined : JSON.stringify(body) });
  const text = await r.text();
  let data = {};
  try { data = JSON.parse(text); } catch { /* ikili yanıt */ }
  return { status: r.status, data, text, headers: r.headers };
}
const signIn = async (email, password = DEMO, role) => (await api('/auth/login', { body: { email, password, ...(role ? { role } : {}) } })).data.token;
const d = await db();
const col = (n) => d.collection(n);
const get = (n, id) => col(n).findOne({ _id: oid(id) });

// Kalıcılık beklentileri: hemen ve sunucu yeniden başladıktan sonra aynı sonucu vermeli
const expectations = [];
async function persisted(label, response, read, ok = [200, 201]) {
  if (response && !ok.includes(response.status)) {
    check(label, false, `HTTP ${response.status} ${response.data?.message || ''}`);
    return;
  }
  const verify = async () => Boolean(await read());
  expectations.push([label, verify]);
  check(label, await verify());
}

try {
  await start();
  const A = await signIn('bolumbaskani@ods.edu.tr', DEMO, 'admin');
  const patch = (url, body, token = A) => api(url, { token, body, method: 'PATCH' });
  const put = (url, body, token = A) => api(url, { token, body, method: 'PUT' });
  const post = (url, body, token = A) => api(url, { token, body: body ?? {} });

  section('Test hesapları ve danışman ataması');
  const bm = await col('departments').findOne({ name: 'Bilgisayar Mühendisliği' });
  const mk = async (fields) => String((await createUser({ faculty: bm.faculty, department: bm._id, ...fields }, 'QaParola123'))._id);
  const ADV1 = await mk({ name: 'QA Danışman Bir', email: 'qa.danisman1@ods.edu.tr', role: 'danisman' });
  const ADV2 = await mk({ name: 'QA Danışman İki', email: 'qa.danisman2@ods.edu.tr', role: 'danisman' });
  const S1 = await mk({ name: 'QA Öğrenci Bir', email: 'qa.ogrenci1@ods.edu.tr', role: 'ogrenci', studentNo: '990000001', classYear: 2 });
  const S2 = await mk({ name: 'QA Öğrenci İki', email: 'qa.ogrenci2@ods.edu.tr', role: 'ogrenci', studentNo: '990000002' });
  // Danışman üniversite sisteminden gelir: eşitlemenin kullandığı yol (lib.assignAdvisor)
  const assign = (ids, advisorId) => assignAdvisor(null, ids, advisorId);
  let r = await assign([S1, S2], ADV1);
  await persisted('öğrenciler danışmana bağlandı', r, async () => String((await get('users', S1))?.danisman) === ADV1 && String((await get('users', S2))?.danisman) === ADV1);
  await persisted('AdvisorAssignment: etkin atama kaydı', null, () => col('advisorassignments').findOne({ studentId: oid(S1), advisorId: oid(ADV1) }));

  const T1 = await signIn('qa.danisman1@ods.edu.tr', 'QaParola123');
  const T2 = await signIn('qa.danisman2@ods.edu.tr', 'QaParola123');
  const TS = await signIn('qa.ogrenci1@ods.edu.tr', 'QaParola123');
  const TS2 = await signIn('qa.ogrenci2@ods.edu.tr', 'QaParola123');
  check('yeni hesaplar giriş yapabilir', Boolean(T1 && T2 && TS && TS2));

  section('Öğrenci profili, değişiklik geçmişi, dönem onayı');
  const notice = (await api('/meta/privacy-notice')).data.version;
  await post('/students/me/privacy-notice', { version: notice }, TS);
  await post('/students/me/privacy-notice', { version: notice }, TS2);
  r = await put('/students/me/profile', { phone: '0555 000 00 01', address: 'Konya QA adresi', housingType: 'dormitory', parentInfo: { fatherName: 'QA', familyIncome: 12000 }, family: { size: 4 }, interests: { sports: ['football', 'chess'], cultural: ['reading'] }, skills: { technical: ['Python'] } }, TS);
  await persisted('StudentProfile: oluşturuldu (iletişim, aile, ekonomi, spor, beceri)', r, async () => {
    const p = await col('studentprofiles').findOne({ student: oid(S1) });
    return p && p.phone === '0555 000 00 01' && p.parentInfo.familyIncome === 12000 && p.interests.sports.includes('chess') && p.skills.technical[0] === 'Python';
  });
  r = await put('/students/me/profile', { phone: '0555 000 00 99' }, TS);
  await persisted('StudentProfile: güncellendi; diğer alanlar korunur', r, async () => {
    const p = await col('studentprofiles').findOne({ student: oid(S1) });
    return p.phone === '0555 000 00 99' && p.address === 'Konya QA adresi' && p.skills.technical[0] === 'Python';
  });
  await persisted('ProfileChange: eski ve yeni değer saklandı', null, () => col('profilechanges').findOne({ student: oid(S1), changes: { $elemMatch: { from: '0555 000 00 01', to: '0555 000 00 99' } } }));
  r = await post('/students/me/review', {}, TS);
  await persisted('ProfileReview: dönem onayı kaydedildi', r, () => col('profilereviews').findOne({ student: oid(S1) }));
  await persisted('arama özeti güncel', null, async () => (await get('users', S1))?.search?.sports?.includes('chess'));

  section('Görüşme ve bildirim');
  const dict = (await api('/meta/dictionary')).data;
  const topic = Object.keys(dict.advising.meetingTopic)[0];
  r = await post('/advising/meetings', { studentIds: [S1], scheduledAt: new Date(Date.now() + 20 * 86400000).toISOString(), topic, title: 'QA görüşmesi' }, T1);
  const MEET = r.data.meeting?._id;
  await persisted('AdvisingMeeting: planlandı', r, () => col('advisingmeetings').findOne({ _id: oid(MEET) }));
  const mine = (await api('/notifications', { token: TS })).data.notifications;
  const NOTE = mine.find((n) => n.type === 'meeting_scheduled')?._id;
  await persisted('Notification: doğru alıcıya yazıldı', null, () => col('notifications').findOne({ _id: oid(NOTE), recipient: oid(S1) }));
  r = await patch(`/notifications/${NOTE}/read`, {}, TS);
  await persisted('Notification: okundu durumu kalıcı', r, async () => (await get('notifications', NOTE))?.read === true);
  check('başkasının bildirimi okunamaz', (await patch(`/notifications/${NOTE}/read`, {}, TS2)).status === 404);
  r = await patch(`/advising/meetings/${MEET}`, { status: 'done', summary: 'QA özeti' }, T1);
  await persisted('AdvisingMeeting: güncellendi', r, async () => (await get('advisingmeetings', MEET))?.status === 'done' && (await get('advisingmeetings', MEET))?.summary === 'QA özeti');

  // Akademik kayıt (danışmanın gördüğü) resmî kaynaktan gelir; uygulamada yazma ucu yoktur
  await col('academicsnapshots').insertOne({ student: oid(S1), term: '2026-2027 Güz', enrollmentStatus: 'active', gpa: 3.25, sourceSystem: 'QA kaynağı', syncedAt: new Date() });

  section('Fotoğraflar');
  const zlib = require('node:zlib');
  const chunk = (t, data) => { const h = Buffer.alloc(4); h.writeUInt32BE(data.length); const body = Buffer.concat([Buffer.from(t, 'latin1'), data]); const c = Buffer.alloc(4); c.writeUInt32BE(zlib.crc32(body) >>> 0); return Buffer.concat([h, body, c]); };
  const png = (side, shade) => { const ih = Buffer.alloc(13); ih.writeUInt32BE(side, 0); ih.writeUInt32BE(side, 4); ih.set([8, 2, 0, 0, 0], 8); const row = Buffer.concat([Buffer.from([0]), Buffer.alloc(side * 3, shade)]); return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', ih), chunk('IDAT', zlib.deflateSync(Buffer.concat(Array(side).fill(row)))), chunk('IEND', Buffer.alloc(0))]).toString('base64'); };
  const photo = (shade) => ({ sm: png(96, shade), md: png(256, shade), lg: png(512, shade) });
  const sha = (b) => crypto.createHash('sha256').update(b).digest('hex');
  const bytes = async (id, token) => { const res = await fetch(`${BASE}/photos/${id}?size=lg`, { headers: { Authorization: `Bearer ${token}` } }); return res.ok ? sha(Buffer.from(await res.arrayBuffer())) : null; };
  await put('/photos/me', photo(40), TS);
  r = await put('/photos/me', photo(90), TS);
  await put('/photos/me', photo(160), T1);
  const hashS = await bytes(S1, TS);
  await persisted('UserPhoto: yüklendi ve değiştirildi (tek kayıt)', r, async () => (await col('userphotos').countDocuments({ user: oid(S1) })) === 1 && Boolean(hashS) && (await bytes(S1, T1)) === hashS);

  section('Danışman değişikliği ve yaşam döngüsü: geçmiş korunur');
  r = await assign([S1], ADV2);
  await persisted('AdvisorAssignment: eski atama sonlandı, yenisi etkin', r, async () => {
    const rows = await col('advisorassignments').find({ studentId: oid(S1) }).toArray();
    return rows.length === 2 && rows.filter((x) => x.status === 'active').length === 1 && rows.some((x) => String(x.advisorId) === ADV1 && x.validTo);
  });
  check('eski danışman artık erişemez, yenisi erişir', (await api(`/danisman/students/${S1}`, { token: T1 })).status === 404 && (await api(`/danisman/students/${S1}`, { token: T2 })).status === 200);
  check('eski danışman fotoğrafı da göremez', (await bytes(S1, T1)) === null && (await bytes(S1, T2)) === hashS);
  const owned = ['studentprofiles:student', 'profilechanges:student', 'profilereviews:student', 'advisingmeetings:studentIds', 'academicsnapshots:student', 'advisorassignments:studentId', 'userphotos:user'];
  const history = async () => Object.fromEntries(await Promise.all(owned.map(async (x) => { const [c, f] = x.split(':'); return [c, await col(c).countDocuments({ [f]: oid(S1) })]; })));
  const before = await history();
  await setLifecycle(S1, 'graduated');
  await persisted('mezun öğrencinin tüm geçmişi duruyor', null, async () => JSON.stringify(await history()) === JSON.stringify(before) && Object.values(before).every((n) => n >= 1));
  check('pasif hesabın eski oturumu reddedilir ve giriş yapamaz', (await api('/auth/me', { token: TS })).status === 401 && (await api('/auth/login', { body: { email: 'qa.ogrenci1@ods.edu.tr', password: 'QaParola123' } })).status === 401);
  await setLifecycle(S1, 'active');
  await persisted('öğrenci yeniden etkinleştirildi', null, async () => (await get('users', S1))?.isActive === true);
  r = await post('/photos/me/remove', {}, TS2);
  check('fotoğrafı olmayanın kaldırma isteği 404', r.status === 404, r.status);
  await persisted('AuditLog: işlemler kayıtlı', null, async () => (await col('auditlogs').distinct('action')).length >= 5);
  await persisted('RecordHistory: danışman değişiklikleri kayıtlı', null, async () => (await col('recordhistories').countDocuments({ entityId: oid(S1), action: 'advisor' })) >= 2);

  section('Sunucu yeniden başlatma (ani kapatma)');
  const T3 = await signIn('qa.ogrenci1@ods.edu.tr', 'QaParola123');
  const pages = [
    [A, '/admin/home'], [A, '/admin/directory'], [A, `/admin/directory/${S1}`], [A, '/admin/advisor-directory'], [A, `/admin/advisor-directory/${ADV2}`],
    [T3, '/students/me/profile'], [T3, '/students/me/identity'], [T3, '/students/me/history'], [T3, '/notifications'], [T3, '/advising/meetings'], [T3, '/advising/appointments'],
    [T2, `/danisman/students/${S1}`], [T2, '/danisman/my-students'], [T2, '/advising/records'], [T2, '/advising/home'], [T2, '/danisman/scholarship'], [T2, '/danisman/reports/summary'],
  ];
  const readAll = async () => {
    const out = [];
    // Nesne anahtarlarının sırası anlam taşımaz (veritabanı gruplamaları sırayı garanti etmez); içerik karşılaştırılır
    const sorted = (v) => (Array.isArray(v) ? v.map(sorted) : v && typeof v === 'object' ? Object.fromEntries(Object.keys(v).sort().map((k) => [k, sorted(v[k])])) : v);
    for (const [token, url] of pages) { const x = await api(url, { token }); out.push(`${x.status} ${url} ${JSON.stringify(sorted(x.data))}`); }
    return out;
  };
  const snapshot = async () => {
    const out = {};
    for (const { name } of (await d.listCollections().toArray()).sort((a, b) => a.name.localeCompare(b.name))) {
      const h = crypto.createHash('sha256');
      for await (const doc of col(name).find().sort({ _id: 1 })) h.update(require('mongoose').mongo.BSON.serialize(doc));
      out[name] = `${await col(name).countDocuments()}:${h.digest('hex')}`;
    }
    return out;
  };
  await readAll(); // görüntüleme denetim kayıtları bir kez yazılsın
  const apiBefore = await readAll();
  check('yeniden başlatma öncesi tüm sayfalar yanıt veriyor', apiBefore.every((x) => x.startsWith('200')), apiBefore.filter((x) => !x.startsWith('200')));
  // Sonraki adımlarda bilerek değiştirilen değerler dışarıda kalır: kapanmadan hemen önce geçerli olanlar ölçülür
  const holding = [];
  for (const [label, verify] of expectations) if (await verify()) holding.push([label, verify]);
  const dbBefore = await snapshot();
  await stop();
  await start();
  const dbAfter = await snapshot();
  const changed = Object.keys({ ...dbBefore, ...dbAfter }).filter((k) => dbBefore[k] !== dbAfter[k]);
  check(`veritabanı birebir aynı (${Object.keys(dbBefore).length} koleksiyon)`, changed.length === 0, changed);
  check('eski oturum belirteçleri yeniden başlatmadan sonra geçerli', (await api('/auth/me', { token: T3 })).status === 200);
  const apiAfter = await readAll();
  // Farklılık olursa ilk ayrışan bölüm gösterilir
  const differ = apiAfter.flatMap((x, i) => {
    const y = apiBefore[i];
    if (x === y) return [];
    let n = 0;
    while (n < x.length && x[n] === y[n]) n++;
    return [`${x.split(' ').slice(0, 2).join(' ')} önce: ${y.slice(Math.max(0, n - 80), n + 60)} | sonra: ${x.slice(Math.max(0, n - 80), n + 60)}`];
  });
  check(`${pages.length} sayfanın yanıtı yeniden başlatmadan sonra aynı`, differ.length === 0, differ);
  let lost = 0;
  for (const [label, verify] of holding) if (!(await verify())) { lost++; console.log('    kayboldu:', label); }
  check(`${holding.length} veritabanı beklentisi yeniden başlatmadan sonra da geçerli (${expectations.length - holding.length} değer sonraki adımlarda bilerek değiştirildi)`, holding.length > 0 && lost === 0, lost);
  check('fotoğraf yeniden başlatmadan sonra aynı dosya', (await bytes(S1, T2)) === hashS);

  section('Kalıcı silme kapalı');
  // Boş koleksiyonlar sayılmaz: model dosyası yüklenince boş koleksiyon oluşabilir; kayıt silinirse sayı yine değişir
  const counts = async () => JSON.stringify((await Promise.all((await d.listCollections().toArray()).map((c) => c.name).sort().map(async (n) => [n, await col(n).countDocuments()]))).filter(([, n]) => n > 0));
  const c0 = await counts();
  const urls = [`/admin/users/${S1}`, `/admin/users/${S1}?permanent=true`, `/admin/directory/${S1}`, `/advising/meetings/${MEET}`, `/notifications/${NOTE}`, `/photos/me`, `/photos/${S1}`, `/students/me/profile`];
  const statuses = [];
  for (const url of urls) statuses.push((await api(url, { token: A, method: 'DELETE' })).status);
  check(`${urls.length} adreste DELETE isteği 405 döner`, statuses.every((s) => s === 405), statuses);
  check('hiçbir koleksiyonda kayıt sayısı değişmedi', (await counts()) === c0);
  const mongoose = require('mongoose');
  await mongoose.connect(process.env.TEST_MONGO_URI);
  const files = fs.readdirSync(path.join(ROOT, 'src', 'models'));
  const allowed = [];
  for (const file of files) {
    const M = require(`../src/models/${file}`);
    for (const attempt of [() => M.deleteMany({}), () => M.deleteOne({}), () => M.findOneAndDelete({}), () => M.bulkWrite([{ deleteMany: { filter: {} } }])]) {
      await Promise.resolve().then(attempt).then(() => allowed.push(M.modelName), () => {});
    }
  }
  check(`${files.length} modelin hiçbiri silme işlemini kabul etmez`, allowed.length === 0, [...new Set(allowed)]);
  check('model katmanı denemelerinden sonra da kayıt sayıları aynı', (await counts()) === c0);
  await mongoose.connection.close();
  const ttl = [];
  for (const { name } of await d.listCollections().toArray()) for (const i of await col(name).indexes()) if (i.expireAfterSeconds !== undefined) ttl.push(`${name}.${i.name}`);
  check('süreli (otomatik silen) dizin yok', ttl.length === 0, ttl);

  section('Oturum, başlıklar, CORS, parola');
  const secret = process.env.JWT_SECRET;
  const adminDoc = await col('users').findOne({ email: 'bolumbaskani@ods.edu.tr' });
  const me = async (token) => (await api('/auth/me', { token })).status;
  const now = Math.floor(Date.now() / 1000);
  check('süresi dolmuş oturum reddedilir', (await me(jwt.sign({ id: adminDoc._id, role: 'admin', iat: now - 7200, exp: now - 3600 }, secret))) === 401);
  check('başka anahtarla imzalanmış belirteç reddedilir', (await me(jwt.sign({ id: adminDoc._id }, 'baska-bir-anahtar-baska-bir-anahtar-123456'))) === 401);
  check('imzasız (alg=none) belirteç reddedilir', (await me(`${Buffer.from('{"alg":"none","typ":"JWT"}').toString('base64url')}.${Buffer.from(JSON.stringify({ id: String(adminDoc._id) })).toString('base64url')}.`)) === 401);
  check('bozulmuş imza reddedilir', (await me(`${A.slice(0, -3)}abc`)) === 401);
  const forged = jwt.sign({ id: S2, role: 'admin' }, secret, { expiresIn: '5m' });
  check('belirteçteki rol yetki vermez (rol veritabanından okunur)', (await api('/admin/directory', { token: forged })).status === 403);
  check('başkan olmayan için "yönetici oturumu" belirteci geçmez', (await api('/admin/directory', { token: jwt.sign({ id: S2, role: 'admin', as: 'admin' }, secret, { expiresIn: '5m' }) })).status === 401);
  const life = jwt.decode(A);
  check('oturum süresi sınırlı (en çok 8 saat)', life.exp - life.iat > 0 && life.exp - life.iat <= 8 * 3600, life.exp - life.iat);
  const h = (await api('/health')).headers;
  check('güvenlik başlıkları: nosniff, CSP, HSTS, çerçeve engeli; sunucu bilgisi gizli', h.get('x-content-type-options') === 'nosniff' && /default-src 'none'/.test(h.get('content-security-policy')) && /max-age/.test(h.get('strict-transport-security') || '') && /frame-ancestors 'none'/.test(h.get('content-security-policy')) && !h.get('x-powered-by'));
  const cors = (await api('/health', { headers: { Origin: 'http://kotu.example' } })).headers.get('access-control-allow-origin');
  check('CORS yabancı kaynağa izin vermez', cors !== 'http://kotu.example' && cors !== '*', cors);
  const hashes = await col('users').find({}, { projection: { password: 1 } }).toArray();
  check(`${hashes.length} hesabın parolası bcrypt (maliyet 12) özetidir`, hashes.every((u) => /^\$2[aby]\$12\$/.test(u.password)));
  const leaks = [await api('/admin/directory?limit=50', { token: A }), await api('/auth/me', { token: A }), await api(`/admin/directory/${S1}`, { token: A }), await api(`/danisman/students/${S1}`, { token: T2 }), await api('/danisman/my-students', { token: T2 })];
  check('yanıtlarda parola veya özet yok', leaks.every((x) => x.status === 200 && !/"password"|\$2[aby]\$/.test(x.text)));

  section('Tüm uçlar: oturumsuz ve yanlış rol erişimi');
  await stop();
  await start(); // hız sınırı sayaçları sıfırdan
  const mounts = { auth: 'auth', students: 'student', danisman: 'danisman', admin: 'admin', 'admin/directory': 'adminStudents', 'admin/advisor-directory': 'adminAdvisors', notifications: 'notification', advising: 'advising', 'danisman/my-students': 'myStudents', 'danisman/scholarship': 'scholarship', 'danisman/reports': 'advisorReports', photos: 'photo' };
  const routes = [];
  for (const [prefix, file] of Object.entries(mounts)) {
    const router = require(`../src/routes/${file}.routes`);
    for (const layer of router.stack) if (layer.route) for (const m of Object.keys(layer.route.methods)) routes.push([m.toUpperCase(), `/${prefix}${layer.route.path === '/' ? '' : layer.route.path}`]);
  }
  const people = {
    anonim: null,
    ogrenci: await signIn('ogrenci3@ods.edu.tr'),
    danisman: await signIn('h.arslan@ods.edu.tr'),
    yonetici: await signIn('bolumbaskani@ods.edu.tr', DEMO, 'admin'),
  };
  const matrix = [];
  for (const [method, route] of routes) {
    if (route === '/auth/login') continue;
    const url = route.replace(/:[A-Za-z]+/g, '0123456789abcdef01234567');
    const row = { method, route: `/api${route}` };
    for (const [who, token] of Object.entries(people)) row[who] = (await api(url, { token, method, body: method === 'GET' ? undefined : {} })).status;
    matrix.push(row);
  }
  const open = matrix.filter((x) => x.anonim !== 401);
  check(`${matrix.length} ucun tamamı oturumsuz isteği reddeder (401)`, open.length === 0, open.map((x) => `${x.method} ${x.route} ${x.anonim}`));
  const rule = (prefix, blocked) => {
    const bad = matrix.filter((x) => x.route.startsWith(prefix)).flatMap((x) => blocked.filter((who) => x[who] !== 403).map((who) => `${who} ${x.method} ${x.route} ${x[who]}`));
    check(`${prefix}: ${blocked.join(', ')} için kapalı (403)`, bad.length === 0, bad.slice(0, 6));
  };
  rule('/api/admin', ['ogrenci', 'danisman']);
  rule('/api/students', ['danisman', 'yonetici']);
  rule('/api/danisman', ['ogrenci', 'yonetici']);
  const server500 = matrix.flatMap((x) => Object.keys(people).filter((who) => x[who] >= 500).map((who) => `${who} ${x.method} ${x.route}`));
  check('boş veya geçersiz istekler sunucu hatası (500) üretmez', server500.length === 0, server500);
  if (process.env.QA_MATRIX_OUT) fs.writeFileSync(process.env.QA_MATRIX_OUT, `${JSON.stringify(matrix, null, 1)}\n`);
} finally {
  await stop();
}
await summary();
