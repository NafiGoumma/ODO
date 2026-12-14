// Güvenlik saldırı testleri. Çalışan API gerektirir ve veriyi DEĞİŞTİRİR.
// Kullanım: npm run test:security   (sonra: npm run seed)
// Her test bir saldırıyı dener; "✓" = saldırı engellendi, "✗ AÇIK" = zafiyet var.
import os from 'node:os';
import net from 'node:net';
import crypto from 'node:crypto';
import { db, headLogin } from './lib.mjs';

// Güvenlik: bu dosya yalnızca yalıtılmış test sunucusuna (npm run test:all → port 5055, ods_test) karşı çalışır
if (!process.env.TEST_MONGO_URI || !/_test(\?|$)/.test(process.env.TEST_MONGO_URI)) {
  console.error('Bu test yalnızca "npm run test:all" ile çalıştırılır (canlı veritabanı korunuyor).');
  process.exit(2);
}
const PORT = Number(process.env.API_PORT || 5055);
const B = process.env.API_URL || `http://127.0.0.1:${PORT}/api`;
let pass = 0;
let fail = 0;

async function call(path, { method = 'GET', body, token, headers = {}, base = B } = {}) {
  const t0 = performance.now();
  const r = await fetch(base + path, {
    method,
    headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}), ...headers },
    body: typeof body === 'string' ? body : body ? JSON.stringify(body) : undefined,
  }).catch((e) => ({ status: 0, headers: new Headers(), json: async () => ({ error: e.cause?.code || e.message }) }));
  const ms = performance.now() - t0;
  return { status: r.status, headers: r.headers, data: await r.json().catch(() => ({})), ms };
}
function check(name, blocked, extra = '') {
  blocked ? pass++ : fail++;
  console.log(`${blocked ? '  ✓' : '  ✗ AÇIK'}  ${name}${extra ? `  → ${extra}` : ''}`);
}
const section = (t) => console.log(`\n▸ ${t}`);
const login = async (email, password = 'Demo1234') =>
  (await call('/auth/login', { method: 'POST', body: { email, password } })).data.token;
const tcpOpen = (host, port) =>
  new Promise((res) => {
    const s = net.connect({ host, port, timeout: 1500 }, () => (s.destroy(), res(true)));
    s.on('error', () => res(false));
    s.on('timeout', () => (s.destroy(), res(false)));
  });
const lanIps = Object.values(os.networkInterfaces()).flat().filter((i) => i.family === 'IPv4' && !i.internal).map((i) => i.address);

/* ───────── 1. Ağ maruziyeti ───────── */
section('Ağ maruziyeti (aynı Wi-Fi/ağdaki saldırgan)');
for (const ip of lanIps) {
  check(`MongoDB ${ip}:27017 dışarıdan erişilemez`, !(await tcpOpen(ip, 27017)));
  check(`API ${ip}:${PORT} dışarıdan erişilemez`, !(await tcpOpen(ip, PORT)));
}

const A = await headLogin();
const D = await login('danisman@ods.edu.tr');
const D2 = await login('danisman2@ods.edu.tr');
const S = await login('ogrenci@ods.edu.tr');
if (!A || !D || !S) {
  console.log('Demo hesaplarıyla giriş yapılamadı. Önce `npm run seed` çalıştırın.');
  process.exit(1);
}
const users = (await (await db()).collection('users').find({}).toArray()).map((u) => ({ ...u, _id: String(u._id) }));
const byEmail = (e) => users.find((u) => u.email === e);
const ali = byEmail('ogrenci@ods.edu.tr');
const can = byEmail('ogrenci3@ods.edu.tr');

/* ───────── 2. Güvenlik başlıkları ───────── */
section('HTTP güvenlik başlıkları');
let r = await call('/health');
check('X-Powered-By gizli (teknoloji ifşası yok)', !r.headers.get('x-powered-by'), r.headers.get('x-powered-by') || '');
check('X-Content-Type-Options: nosniff', r.headers.get('x-content-type-options') === 'nosniff');
check('X-Frame-Options / frame-ancestors (clickjacking)', Boolean(r.headers.get('x-frame-options')) || /frame-ancestors/.test(r.headers.get('content-security-policy') || ''));
check('Strict-Transport-Security / Referrer-Policy mevcut', Boolean(r.headers.get('referrer-policy')));
r = await call('/health', { headers: { Origin: 'https://kotu-site.com' } });
check('CORS: yabancı origin\'e izin verilmez', r.headers.get('access-control-allow-origin') !== 'https://kotu-site.com' && r.headers.get('access-control-allow-origin') !== '*');

/* ───────── 3. Kimlik doğrulama ───────── */
section('Kimlik doğrulama saldırıları');
// Kaba kuvvet
let limited = false;
for (let i = 0; i < 25; i++) {
  r = await call('/auth/login', { method: 'POST', body: { email: 'rektor@ods.edu.tr', password: `yanlis${i}` } });
  if (r.status === 429) { limited = true; break; }
}
check('Kaba kuvvet (25 hatalı deneme) hız sınırına takılır', limited, limited ? '429 döndü' : '25 deneme de işlendi');

// Zamanlama ile kullanıcı keşfi
const avg = async (email) => {
  let t = 0;
  for (let i = 0; i < 6; i++) t += (await call('/auth/login', { method: 'POST', body: { email, password: 'yanlisSifre1' }})).ms;
  return t / 6;
};
const tExisting = await avg('danisman2@ods.edu.tr');
const tMissing = await avg(`yok${Date.now()}@ods.edu.tr`);
check('Zamanlama ile kullanıcı varlığı tespit edilemez', Math.abs(tExisting - tMissing) < Math.max(40, tExisting * 0.35), `mevcut ${tExisting.toFixed(0)}ms / yok ${tMissing.toFixed(0)}ms`);

// JWT
const [h, p] = A.split('.');
const forge = (header, payload, secret) => {
  const enc = (o) => Buffer.from(JSON.stringify(o)).toString('base64url');
  const data = `${enc(header)}.${enc(payload)}`;
  return `${data}.${secret ? crypto.createHmac('sha256', secret).update(data).digest('base64url') : ''}`;
};
const payload = JSON.parse(Buffer.from(p, 'base64url').toString());
r = await call('/auth/me', { token: forge({ alg: 'none', typ: 'JWT' }, payload) });
check('alg=none sahte token reddedilir', r.status === 401);
r = await call('/auth/me', { token: forge({ alg: 'HS256', typ: 'JWT' }, { ...payload, role: 'admin' }, 'secret') });
check('Zayıf/tahmin edilen anahtarla imzalanmış token reddedilir', r.status === 401);
r = await call('/auth/me', { token: forge(JSON.parse(Buffer.from(h, 'base64url')), { ...payload, exp: Math.floor(Date.now() / 1000) - 60 }, null) });
check('Süresi dolmuş/imzasız token reddedilir', r.status === 401);
r = await call('/auth/register', { method: 'POST', body: { name: 'x', email: `x${Date.now()}@x.com`, password: 'Abcdefg1', role: 'admin' } });
check('Herkese açık kayıtla admin olunamaz (kayıt ucu yok)', r.status === 404, String(r.status));

// Şifre hiçbir rol tarafından değiştirilemez (üniversitenin ana sisteminde yönetilir)
const owner = 'ogrenci2@ods.edu.tr';
const session = await login(owner);
for (const method of ['PUT', 'POST', 'PATCH']) {
  r = await call('/auth/password', { method, token: session, body: { currentPassword: 'Demo1234', newPassword: 'YeniSifre456' } });
  check(`Şifre değiştirme ucu yok (${method})`, r.status === 404, String(r.status));
}
check('Şifre değişmemiştir', Boolean(await login(owner)));

/* ───────── 4. NoSQL enjeksiyonu ───────── */
section('NoSQL operatör enjeksiyonu');
r = await call('/auth/login', { method: 'POST', body: { email: { $ne: null }, password: { $ne: null } } });
check('Giriş: {$ne:null} ile kimlik atlatılamaz', r.status !== 200);
r = await call('/admin/directory?status[$ne]=active', { token: A });
check('Sorgu parametresinde operatör çalışmaz', r.status === 400, String(r.status));
r = await call('/advising/meetings', { method: 'POST', token: D, body: { studentIds: [{ $ne: null }], scheduledAt: new Date(Date.now() + 86400000).toISOString(), topic: 'academic' } });
check('Gövdedeki ID alanına operatör verilemez', r.status === 400 || r.status === 404, String(r.status));
r = await call('/admin/directory/advisor', { method: 'POST', token: A, body: { ids: [can._id], advisorId: { $gt: '' } } });
check('Atama: danışman kimliği operatörü reddedilir', r.status === 400 || r.status === 404, String(r.status));
r = await call('/danisman/my-students?form[$in][]=complete&form[$in][]=incomplete', { token: D });
check('Durum filtresinde $in operatörü çalışmaz', r.status === 400, String(r.status));

/* ───────── 5. Yetki (IDOR / dikey yetki) ───────── */
section('Yetkisiz erişim (IDOR)');
r = await call(`/danisman/students/${ali._id}`, { token: D2 });
check('Başka danışmanın öğrencisinin aile bilgileri okunamaz', r.status === 404 || r.status === 403);
r = await call(`/admin/directory/${ali._id}`, { token: D });
check('Danışman admin uçlarına erişemez', r.status === 403);
const aliNotif = (await call('/notifications', { token: S })).data.notifications?.[0];
if (aliNotif) {
  r = await call(`/notifications/${aliNotif._id}/read`, { method: 'PATCH', token: D2 });
  check('Başkasının bildirimi değiştirilemez', r.status === 404);
}
r = await call('/students/me/profile', { method: 'PUT', token: S, body: { student: can._id, phone: '0500' } });
check('Öğrenci başka öğrencinin profilini yazamaz', String(r.data.profile?.student) === String(ali._id));
r = await call('/admin/directory/advisor', { method: 'POST', token: D, body: { ids: [can._id], advisorId: ali._id } });
check('Danışman öğrenci atayamaz', r.status === 403);

/* ───────── 6. Girdi doğrulama / DoS ───────── */
section('Girdi doğrulama ve kaynak tüketimi');
r = await call('/students/me/profile', { method: 'PUT', token: S, body: { photoUrl: 'javascript:alert(document.cookie)' } });
check('eski photoUrl alanı artık yazılmaz (javascript: bağlantısı saklanmaz)', r.status === 200 && !r.data.profile?.photoUrl?.startsWith('javascript'), r.data.message);
r = await call('/students/me/profile', { method: 'PUT', token: S, body: { hobbies: Array.from({ length: 5000 }, (_, i) => `h${i}`) } });
check('5000 elemanlı hobi dizisi reddedilir', r.status === 400 || r.status === 413);
r = await call('/students/me/profile', { method: 'PUT', token: S, body: { phone: 'x'.repeat(50000) } });
check('50.000 karakterlik telefon reddedilir', r.status === 400 || r.status === 413);
r = await call('/advising/meeting-requests', { method: 'POST', token: S, body: { topic: 'academic', reason: 'y'.repeat(60000) } });
check('60.000 karakterlik görüşme talebi notu reddedilir', r.status === 400 || r.status === 413, String(r.status));
r = await call('/auth/login', { method: 'POST', body: JSON.stringify({ email: 'a', pad: 'z'.repeat(300 * 1024) }) });
check('300 KB istek gövdesi reddedilir', r.status === 413, String(r.status));
let spamLimited = false;
for (let i = 0; i < 40; i++) {
  r = await call('/advising/meeting-requests', { method: 'POST', token: S, body: { topic: 'academic' } });
  if (r.status === 429) { spamLimited = true; break; }
}
check('Bildirim spam\'i (40 talep) sınırlandırılır', spamLimited);

/* ───────── 7. Hata ifşası ───────── */
section('Hata mesajlarında bilgi sızıntısı');
r = await call('/admin/users/zzz', { method: 'DELETE', token: A });
const leak = JSON.stringify(r.data);
check('Hata yanıtında yığın izi / dosya yolu yok', !/at |\\src\\|node_modules|stack/i.test(leak), leak.slice(0, 80));

console.log(`\n${pass} engellendi, ${fail} açık`);
process.exit(fail ? 1 : 0);
