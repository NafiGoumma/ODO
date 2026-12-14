// P11: resmî akademik yapının güvenli içe aktarımı (betik) ve kalıcı silmenin kapalı olması.
import fs from 'node:fs';
import path from 'node:path';
import { execFile } from 'node:child_process';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { call, check, section, login, db, summary, headLogin } from './lib.mjs';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const require = createRequire(import.meta.url);
const d = await db();
const users = d.collection('users');
const units = d.collection('organizationunits');
const history = d.collection('recordhistories');
const A = await headLogin();
const D = await login('danisman@ods.edu.tr');
const S = await login('ogrenci@ods.edu.tr');
const u = (email) => users.findOne({ email });
const associations = async () => (await users.find({}, { projection: { faculty: 1, department: 1, danisman: 1 } }).sort({ _id: 1 }).toArray()).map((x) => `${x._id}|${x.faculty}|${x.department}|${x.danisman}`).join('\n');

section('Resmî akademik yapı: güvenli içe aktarma');
const dataset = JSON.parse(fs.readFileSync(path.join(ROOT, 'data', 'selcuk-org.json'), 'utf8'));
const flat = [];
(function walk(nodes) { nodes.forEach((n) => { flat.push(n); walk(n.children); }); })(dataset.units);
const countType = (t) => flat.filter((n) => n.unitType === t).length;
check('veri dosyası resmî sayaçlarla uyumlu (24 fakülte, 7 enstitü, 5 yüksekokul)', countType('faculty') === 24 && countType('institute') === 7 && countType('school') === 5 && countType('vocational_school') >= 22, JSON.stringify(dataset.counts));
check('her birimde Türkçe ad, resmî kaynak adresi ve doğrulama tarihi var', flat.every((n) => n.name && n.verifiedAt && n.sourceUrls.length && n.sourceUrls.every((s) => /^https:\/\/([a-z]+\.)?selcuk\.edu\.tr\//.test(s))));
// Betikler eşzamansız çalıştırılır: spawnSync test sürecini bekletince sunucunun kapattığı boştaki bağlantı fark
// edilmiyor ve yavaş makinede sonraki istek "ECONNRESET" ile düşüyordu
const script = (args, options) =>
  new Promise((resolve) => execFile(process.execPath, args, { encoding: 'utf8', maxBuffer: 32 * 1024 * 1024, ...options }, (error, stdout, stderr) => resolve({ status: error ? error.code ?? 1 : 0, stdout, stderr })));
const run = (args) => script(['scripts/import-official-org.js', ...args], { cwd: ROOT, env: { ...process.env, MONGO_URI: process.env.TEST_MONGO_URI } });
const unitsBefore = await units.countDocuments();
const linksBefore = await associations();
let r = await run([]);
check('deneme çalıştırması hiçbir şey yazmaz', r.status === 0 && /DENEME/.test(r.stdout) && (await units.countDocuments()) === unitsBefore, r.stderr);
r = await run(['--apply']);
check('uygulama hatasız tamamlanır', r.status === 0 && /hata: 0/.test(r.stdout), r.stdout.split('\n').slice(0, 6).join(' / '));
const after = await units.countDocuments();
check('binden fazla birim eklenir', after > 1000, after);
check('mevcut öğrenci, danışman ve birim ilişkileri değişmez', (await associations()) === linksBefore);
const official = async (unitType) => units.countDocuments({ official: true, unitType });
check('ağaçta tüm resmî birinci düzey birimler var', (await official('faculty')) === 24 && (await official('institute')) === 7 && (await official('school')) === 5 && (await official('vocational_school')) === countType('vocational_school') && (await official('conservatory')) === 1 && (await official('research_center')) === countType('research_center'));
check('rektörlüğe bağlı iki bölüm resmî adlarıyla var', (await official('rectorate_department')) === 2 && Boolean(await units.findOne({ name: 'Türk Dili Bölümü Başkanlığı', official: true, depth: 1 })));
check('resmî bölüm, anabilim dalı ve program sayıları veriyle aynı', (await official('department')) === countType('department') && (await official('discipline')) === countType('discipline') && (await official('program')) === countType('program'), `${await official('department')}/${await official('discipline')}/${await official('program')}`);
const demoOnly = await units.findOne({ name: 'Mühendislik Fakültesi' });
check('resmî listede olmayan mevcut birim korunur ve "doğrulanmamış" kalır', demoOnly && demoOnly.isActive && !demoOnly.official);
const iibf = await units.find({ name: 'İktisadi ve İdari Bilimler Fakültesi' }).toArray();
check('adı eşleşen mevcut birim çoğaltılmaz, doğrulanır', iibf.length === 1 && iibf[0].official && iibf[0].sourceUrls.length > 0);
r = await run(['--apply']);
check('ikinci uygulama yeni kayıt oluşturmaz (idempotent)', r.status === 0 && /yeni: 0 /.test(r.stdout) && (await units.countDocuments()) === after);
check('içe aktarma tarihçeye yazılır', (await history.countDocuments({ action: 'import_create' })) > 1000);

section('Kalıcı silme hiçbir rolde yok');
const ali = await u('ogrenci@ods.edu.tr');
const adv = await u('danisman@ods.edu.tr');
const targets = [`/admin/users/${ali._id}`, `/admin/users/${ali._id}?permanent=true`, `/admin/faculties/${ali.faculty}`, `/admin/departments/${ali.department}`, `/org/units/${iibf[0]._id}`, `/search/saved/${ali._id}`, `/advising/meetings/${ali._id}`, `/notifications/${ali._id}`];
const refused = [];
for (const token of [A, D, S]) for (const t of targets) refused.push((await call(t, { method: 'DELETE', token })).status);
check('her rol, her yolda DELETE → 405', refused.every((s) => s === 405), refused.join(','));
check('oturumsuz DELETE de reddedilir', (await call(targets[0], { method: 'DELETE' })).status === 405);
process.env.MONGO_URI = process.env.TEST_MONGO_URI;
const mongoose = require('mongoose');
await mongoose.connect(process.env.TEST_MONGO_URI);
const attempts = [];
for (const name of ['User', 'Faculty', 'Department', 'OrganizationUnit', 'StudentProfile', 'AdvisorAssignment', 'AuditLog', 'RecordHistory', 'AdvisingMeeting', 'MeetingRequest', 'Notification']) {
  const M = require(`../src/models/${name}.js`);
  const before = await M.countDocuments();
  for (const op of [() => M.deleteMany({}), () => M.deleteOne({}), () => M.findOneAndDelete({}), () => M.findByIdAndDelete(ali._id), () => M.bulkWrite([{ deleteMany: { filter: {} } }])]) {
    try { await op(); attempts.push(`${name}: silindi`); } catch { /* beklenen */ }
  }
  if ((await M.countDocuments()) !== before) attempts.push(`${name}: sayı değişti`);
}
const User = require('../src/models/User.js');
try { await (await User.findById(ali._id)).deleteOne(); attempts.push('belge.deleteOne'); } catch { /* beklenen */ }
check('veritabanı katmanı tüm modellerde silmeyi reddeder', attempts.length === 0, attempts.join('; '));
const History = require('../src/models/RecordHistory.js');
let tampered = false;
try { await History.updateOne({}, { reason: 'x' }); tampered = true; } catch { /* beklenen */ }
check('kayıt tarihçesi değiştirilemez', !tampered);
const sources = [];
(function scan(dir) { for (const f of fs.readdirSync(dir, { withFileTypes: true })) { const p = path.join(dir, f.name); if (f.isDirectory()) scan(p); else if (p.endsWith('.js')) sources.push(p); } })(path.join(ROOT, 'src'));
const offenders = sources.filter((p) => !/seed\.js$|preserve\.js$/.test(p) && /\.(deleteOne|deleteMany|findByIdAndDelete|findOneAndDelete|findByIdAndRemove|dropDatabase|drop)\(|router\.delete\(|\.delete\(c\./.test(fs.readFileSync(p, 'utf8').replace(/readOnly\)\)|\['updateOne'[^\]]*\]/g, '')));
check('uygulama kaynağında silme çağrısı veya DELETE ucu yok', offenders.length === 0, offenders.map((p) => path.basename(p)).join(','));
await mongoose.connection.close(); // yalnızca bu bağlantı (testin ortak bağlantısı açık kalır)
r = await script(['src/seed.js'], { cwd: ROOT, env: { ...process.env, MONGO_URI: process.env.TEST_MONGO_URI } });
check('demo verisi dolu veritabanının üzerine onaysız yüklenmez', r.status === 1 && (await users.countDocuments({ email: 'ogrenci@ods.edu.tr' })) === 1, r.stderr.trim().split('\n').pop());

await summary();
