import zlib from 'node:zlib';
// Aşama test grupları için ortak yardımcılar. `npm run test:all` tarafından ods_test üzerinde çalıştırılır.
import { createRequire } from 'node:module';
import mongoose from 'mongoose';

export const B = process.env.API_URL || 'http://127.0.0.1:5055/api';
export const DEMO = 'Demo1234';
let pass = 0;
let fail = 0;

export async function call(path, { method = 'GET', body, token, raw } = {}) {
  const r = await fetch(B + path, {
    method,
    headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
    body: raw ?? (body !== undefined ? JSON.stringify(body) : undefined),
  });
  return { status: r.status, data: await r.json().catch(() => ({})), headers: r.headers };
}

export function check(name, cond, extra = '') {
  cond ? pass++ : fail++;
  console.log(`${cond ? '  ✓' : '  ✗ FAIL'}  ${name}${extra !== '' && extra !== undefined ? `  → ${typeof extra === 'string' ? extra : JSON.stringify(extra)}` : ''}`);
  return cond;
}

export const section = (t) => console.log(`\n▸ ${t}`);

// Faz 4: KVKK kararı vermemiş hesap (ör. ogrenci3) kendiliğinden kapıdan geçirilir (bütün rızalar verilmiş sayılır).
// Kapının kendisini sınayan testler { keepGate: true } verir.
export async function login(email, password = DEMO, role, { keepGate = false } = {}) {
  const r = await call('/auth/login', { method: 'POST', body: { email, password, ...(role ? { role } : {}) } });
  const token = r.data.token;
  const pending = r.data.user?.consentPending || [];
  if (token && pending.length && !keepGate) {
    await call('/consents/me', { method: 'POST', token, body: { decisions: Object.fromEntries(pending.map((t) => [t, true])) } });
  }
  return token;
}

// Yönetici = bölüm başkanı (Bilgisayar Mühendisliği): danışman hesabıyla "admin" seçilerek girilir
export const HEAD = 'bolumbaskani@ods.edu.tr';
export const headLogin = () => login(HEAD, DEMO, 'admin');
// Başka bir bölümün personelini o bölümün başkanı yapar (üniversite sisteminin yaptığı gibi) ve yönetici oturumu açar
export async function makeHead(user) {
  await (await db()).collection('users').updateOne({ _id: user._id }, { $set: { headOfDepartment: user.department } });
  return login(user.email, DEMO, 'admin');
}

// Testlerin sonuçları doğrudan veritabanıyla karşılaştırabilmesi için (yalnızca _test veritabanı)
let conn;
export async function db() {
  const uri = process.env.TEST_MONGO_URI;
  if (!uri || !/_test(\?|$)/.test(uri)) throw new Error('TEST_MONGO_URI tanımlı değil veya _test ile bitmiyor');
  if (!conn) conn = await mongoose.createConnection(uri).asPromise();
  return conn.db;
}

// Öğrencinin talep edebileceği ileri tarihli ilk boş saat (skip: kaç uygun gün atlansın)
export async function freeSlot(token, skip = 0) {
  for (let n = 1, found = 0; n < 40; n++) {
    const date = new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Istanbul' }).format(new Date(Date.now() + n * 86400000));
    const { slots } = (await call(`/advising/slots?date=${date}`, { token })).data;
    if (slots?.length && found++ === skip) return new Date(`${date}T${slots[0]}:00+03:00`).toISOString();
  }
  throw new Error('boş randevu saati bulunamadı');
}

export const oid = (id) => new mongoose.Types.ObjectId(String(id));

/* Uygulamada hesap açma, pasifleştirme ya da atama kaldırma ucu yoktur; test hazırlığı doğrudan ods_test üzerinde yapılır. */
// Test hesapları KVKK kapısından geçmiş sayılır (Faz 4); kapıyı sınayan testler fields.consents: null verir
function consentsFor(role) {
  const { CONSENTS, forAudience } = createRequire(import.meta.url)('../src/config/consents');
  const at = new Date();
  return Object.fromEntries(forAudience(role === 'ogrenci' ? 'student' : 'staff').map((t) => [t, { granted: true, version: CONSENTS[t].version, at }]));
}
export async function createUser(fields, password = DEMO) {
  const require = createRequire(import.meta.url);
  const bcrypt = require('bcryptjs');
  const doc = { isActive: true, createdAt: new Date(), updatedAt: new Date(), consents: consentsFor(fields.role), ...fields, email: fields.email.toLowerCase(), password: await bcrypt.hash(password, 12) };
  if (doc.consents === null) delete doc.consents;
  // Sunucu açılışta arama anahtarı eksik öğrencileri tamamlar; test kaydı anahtarıyla yazılır
  if (doc.role === 'ogrenci') doc.search = { nameTokens: require('../src/utils/fold').tokens(doc.name) };
  const { insertedId } = await (await db()).collection('users').insertOne(doc);
  return { ...doc, _id: insertedId };
}

export async function setLifecycle(userId, status) {
  await (await db()).collection('users').updateOne({ _id: oid(userId) }, { $set: { isActive: status === 'active', lifecycle: { status, changedAt: new Date() } } });
}

export async function unassign(studentId) {
  const d = await db();
  await d.collection('users').updateOne({ _id: oid(studentId) }, { $set: { danisman: null } });
  await d.collection('advisorassignments').updateMany({ studentId: oid(studentId), status: 'active' }, { $set: { status: 'ended', validTo: new Date() } });
}

// Danışman değişikliği: 02.12.2026'dan beri yalnızca üniversite sisteminden gelir. Testlerde bunun karşılığı, eşitlemenin
// kullandığı aynı yoldur (advisorService.assign: eski atama tarihle kapanır, bekleyen eski talepler iptal edilir).
// İlk bağımsız değişken eski imzayla uyum içindir ve kullanılmaz.
let models = null;
export async function assignAdvisor(_token, studentIds, advisorId) {
  if (!models) {
    const req = createRequire(import.meta.url);
    req('../src/config/db');
    if (mongoose.connection.readyState !== 1) await mongoose.connect(process.env.TEST_MONGO_URI);
    models = { User: req('../src/models/User'), advisorService: req('../src/services/advisorService') };
  }
  for (const id of [studentIds].flat()) {
    const student = await models.User.findById(String(id));
    await models.advisorService.assign(student, String(advisorId), { reason: 'Test: üniversite sisteminde değişiklik' });
  }
  return { status: 200, data: {} };
}

export async function summary() {
  if (conn) await conn.close();
  if (models && mongoose.connection.readyState === 1) await mongoose.disconnect();
  console.log(`\n${pass} başarılı, ${fail} başarısız`);
  process.exit(fail ? 1 : 0);
}

// PDF içindeki sayfa sayısı ve metin (yazı tipi eşleme tablosuyla çözülür)
export function readPdf(buf) {
  const raw = buf.toString('latin1');
  const objects = new Map([...raw.matchAll(/(\d+) 0 obj\n([\s\S]*?)\nendobj/g)].map((m) => [Number(m[1]), m[2]]));
  const inflate = (id) => {
    const body = objects.get(id);
    const from = body.indexOf('stream\n') + 7;
    return zlib.inflateSync(Buffer.from(body.slice(from, body.lastIndexOf('\nendstream')), 'latin1')).toString('latin1');
  };
  const fonts = {};
  const resources = [...objects.values()].find((o) => o.includes('/ExtGState <<'));
  for (const [, key, id] of resources.matchAll(/\/(F\d) (\d+) 0 R/g)) {
    const cmap = inflate(Number(objects.get(Number(id)).match(/\/ToUnicode (\d+)/)[1]));
    fonts[key] = new Map([...cmap.matchAll(/<([0-9a-f]{4})> <([0-9a-f]{4})>/g)].map((m) => [m[1], String.fromCharCode(parseInt(m[2], 16))]));
  }
  const pages = [...objects.values()].filter((o) => /\/Type \/Page\b/.test(o)).map((o) => {
    const content = inflate(Number(o.match(/\/Contents (\d+)/)[1]));
    return [...content.matchAll(/\/(F\d) [\d.]+ Tf[^<]*<([0-9a-f]+)> Tj/g)].map(([, font, hex]) => hex.match(/.{4}/g).map((g) => fonts[font].get(g) || '?').join('')).join('\n');
  });
  return { pages, text: pages.join('\n') };
}
