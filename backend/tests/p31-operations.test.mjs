// İşlem Geçmişi (salt okunur): kayıtlar, süzgeçler, ayrıntı, eski danışman kayıtlarının tarihçe olarak görünmesi,
// geri alma ucunun olmaması, değiştirilemezlik ve gizlilik.
// 02.12.2026: Danışman değişikliği üniversite sisteminden geldiği için ÖDO'da geri alma kaldırıldı; o tarihten önceki
// danışman ve geri alma kayıtları burada doğrudan veritabanına yazılarak (tarihçe) sınanır.
import { createRequire } from 'node:module';
import { call, check, db, login, oid, section, summary, headLogin, HEAD, makeHead } from './lib.mjs';

const require = createRequire(import.meta.url);
const A = await headLogin();
const D = await login('danisman@ods.edu.tr');
const d = await db();
const col = (n) => d.collection(n);
const user = (email) => col('users').findOne({ email });
const d1 = await user('danisman@ods.edu.tr');
const d2 = await user('danisman2@ods.edu.tr');
const admin = await user(HEAD);
const mine = await col('users').find({ role: 'ogrenci', danisman: d1._id }).sort({ name: 1 }).toArray();
const list = (params = {}) => call(`/admin/operations?${new URLSearchParams(params)}`, { token: A });
const detail = async (id) => (await call(`/admin/operations/${id}`, { token: A })).data;
const latest = async () => (await list()).data.operations[0];

section('Yetki ve boş durum');
let r = await list();
check('başlangıçta işlem yok', r.status === 200 && r.data.stats.total === 0 && r.data.operations.length === 0);
check('oturumsuz 401; danışman 403', (await call('/admin/operations')).status === 401 && (await call('/admin/operations', { token: D })).status === 403);
check('eski denetim ucu yoktur', (await call('/admin/audit', { token: A })).status === 404);

section('Tarihçe: eski danışman kayıtları');
const actor = { actor: admin._id, actorName: admin.name, actorRole: 'admin' };
const studentRow = (s, from, to) => ({ studentId: s._id, name: s.name, studentNo: s.studentNo, fromId: from._id, fromName: from.name, toId: to._id, toName: to.name });
const at = (days) => new Date(Date.now() - days * 86400000);
const firstId = (await col('operations').insertOne({ type: 'advisor_change', status: 'success', ...actor, at: at(3), students: [studentRow(mine[0], d1, d2)], advisorTotals: [{ advisorId: d1._id, name: d1.name, after: 4 }] })).insertedId;
const bulkId = (await col('operations').insertOne({ type: 'advisor_bulk', status: 'success', ...actor, at: at(2), students: [studentRow(mine[1], d1, d2), studentRow(mine[2], d1, d2)] })).insertedId;
const undoId = (await col('operations').insertOne({ type: 'undo', status: 'success', ...actor, at: at(1), relatedId: firstId, students: [studentRow(mine[0], d2, d1)] })).insertedId;
r = await list();
check('eski kayıtlar okunur', r.data.stats.total === 3 && r.data.operations.map((o) => o._id).join() === [undoId, bulkId, firstId].map(String).join(), r.data.operations.map((o) => o.typeLabel));
let x = await detail(firstId);
check('ayrıntı: öğrenci, numara, önceki ve yeni danışman', x.operation.students[0].from === d1.name && x.operation.students[0].to === d2.name && x.operation.students[0].studentNo === mine[0].studentNo && x.operation.advisorTotals.length === 1, x.operation);
check('geri alınmış eski kayıt "Geri Alındı"; zincir gösterilir', x.operation.statusLabel === 'Geri Alındı' && x.related.map((o) => o._id).join() === [firstId, undoId].map(String).join());
check('ayrıntıda geri alma bilgisi/izni yok', !('undo' in x), Object.keys(x));
check('toplu kayıt tek satır', (await detail(bulkId)).operation.students.length === 2 && (await list({ type: 'advisor_bulk' })).data.operations[0].affected === '2 öğrenci');

section('Dışa aktarma kaydı');
await fetch(`${process.env.API_URL}/admin/directory/export.xlsx`, { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${A}` }, body: JSON.stringify({ scope: 'all', columns: ['name'] }) });
const exported = await latest();
x = await detail(exported._id);
check('Excel: rapor adı, sayı, süzgeçler', exported.typeLabel === 'Excel Dışa Aktarma' && exported.statusLabel === 'Başarılı' && x.operation.report.rows > 0 && x.operation.report.filters.length === 1 && x.operation.students.length === 0, x.operation.report);
r = await list();
check('yeniden eskiye; toplam ve bugünkü', r.data.stats.total === 4 && r.data.stats.today === 1 && r.data.operations[0]._id === exported._id, r.data.stats);

section('Arama ve süzgeçler');
const found = async (params) => (await list(params)).data.operations.map((o) => o._id);
check('öğrenci adıyla ve numarasıyla', (await found({ q: mine[1].studentNo })).join() === String(bulkId) && (await found({ q: mine[0].name })).length === 2);
check('işlem adıyla (Türkçe harf yazılmadan)', (await found({ q: 'toplu danisman' })).join() === String(bulkId) && (await found({ q: 'excel' })).join() === exported._id);
check('durum süzgeçleri: başarılı, geri alındı, başarısız', (await found({ status: 'reversed' })).join() === String(firstId) && (await found({ status: 'success' })).length === 3 && (await found({ status: 'failed' })).length === 0);
check('eski "Geri Alınamaz" durumu yok', !('irreversible' in r.data.statuses) && (await list({ status: 'irreversible' })).status === 400);
check('tarih aralığı', (await found({ from: '2019-01-01', to: '2019-12-31' })).length === 0 && (await found({ from: '2019-01-01' })).length === 4);
check('sayfa boyutu 10/20/50; geçersiz değerler 400', (await list({ limit: 20 })).data.limit === 20 && (await list({ limit: 15 })).status === 400 && (await list({ status: 'x' })).status === 400 && (await list({ q: '.*(' })).status === 200);

section('Geri alma yok; değiştirilemez ve gizli');
const total = await col('operations').countDocuments();
const assignmentsBefore = await col('advisorassignments').countDocuments();
check('geri alma ucu yok', (await call(`/admin/operations/${bulkId}/undo`, { method: 'POST', token: A, body: {} })).status === 404 && (await col('advisorassignments').countDocuments()) === assignmentsBefore);
const statuses = [];
for (const method of ['PUT', 'PATCH', 'DELETE']) statuses.push((await call(`/admin/operations/${firstId}`, { method, token: A, body: { actorName: 'x' } })).status);
check('kayıt değiştirme ve silme ucu yok', statuses.join() === '404,404,405', statuses);
const mongoose = require('mongoose');
await mongoose.connect(process.env.TEST_MONGO_URI);
const Operation = require('../src/models/Operation');
const refused = [];
for (const op of [() => Operation.updateOne({}, { actorName: 'x' }), () => Operation.deleteMany({}), () => Operation.findOneAndUpdate({}, { actorName: 'x' })]) refused.push(await Promise.resolve().then(op).then(() => false, () => true));
check('model güncelleme ve silmeyi reddeder', refused.every(Boolean) && (await col('operations').countDocuments()) === total, refused);
await mongoose.connection.close(); // yalnızca bu bağlantı
const all = JSON.stringify(await col('operations').find().toArray());
check('kayıtlarda parola, belirteç, form ve mali/sağlık verisi yok', !/password|\$2[aby]\$|eyJ|familyIncome|disability|"form"|privateNote/.test(all));
check('olmayan ve geçersiz kimlik', (await call('/admin/operations/0123456789abcdef01234567', { token: A })).status === 404 && (await call('/admin/operations/abc', { token: A })).status === 400 && Boolean(oid));

section('Başka bölümün başkanı');
const outsider = await col('users').findOne({ role: 'danisman', department: { $ne: admin.department } });
const OTHER = await makeHead(outsider);
const theirs = (await call('/admin/operations', { token: OTHER })).data;
check('başka bölüm bu kayıtların hiçbirini görmez', theirs.stats.total === 0 && theirs.operations.length === 0, theirs.stats);
check('kimlikle de açamaz (404)', (await call(`/admin/operations/${bulkId}`, { token: OTHER })).status === 404);

await summary();
