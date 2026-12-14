// Danışman notlarının devri (Aşama 3): danışman değişince yeni danışman önceki danışmanların bütün notlarını
// (özel notlar dâhil) yazanın adıyla görür; değiştiremez; yetkisizler göremez; görüntüleme denetim kaydına yazılır.
import { assignAdvisor, call, check, db, login, section, summary, headLogin } from './lib.mjs';

const T1 = await login('danisman@ods.edu.tr');
const T2 = await login('danisman2@ods.edu.tr');
const TS = await login('ogrenci@ods.edu.tr');
const TA = await headLogin();
const d = await db();
const col = (n) => d.collection(n);
const d1 = await col('users').findOne({ email: 'danisman@ods.edu.tr' });
const d2 = await col('users').findOne({ email: 'danisman2@ods.edu.tr' });
const ali = await col('users').findOne({ email: 'ogrenci@ods.edu.tr' });
const notes = (id, token) => call(`/danisman/students/${id}/notes`, { token });
const at = (iso) => new Date(`${iso}+03:00`);

// Bilinen veri: Ali'nin birinci danışmanından iki görüşme, biri özel notlu
await col('advisingmeetings').deleteMany({ studentIds: ali._id });
const mk = async (extra) => String((await col('advisingmeetings').insertOne({ advisorId: d1._id, studentIds: [ali._id], durationMin: 30, channel: 'in_person', topic: 'academic', status: 'done', createdAt: new Date(), updatedAt: new Date(), ...extra })).insertedId);
const M1 = await mk({ scheduledAt: at('2026-10-10T10:00:00'), title: 'Dönem başı', summary: 'Ders yükü konuşuldu.', privateNote: 'ÖZEL-NOT-1: çalıştığı için saatler önemli', shared: false });
const M2 = await mk({ scheduledAt: at('2026-11-12T11:00:00'), summary: 'Staj planı.', privateNote: 'ÖZEL-NOT-2' });

section('Mevcut danışman');
let r = await notes(ali._id, T1);
check('kendi notlarını yazanın adıyla görür', r.status === 200 && r.data.notes.length === 2 && r.data.notes.every((n) => n.own && n.author.name === d1.name), r.data);
check('en yeni görüşme önce', r.data.notes[0]._id === M2 && r.data.notes[0].summary === 'Staj planı.' && r.data.notes[1].privateNote.startsWith('ÖZEL-NOT-1'));

section('Başka danışman, öğrenci ve yönetici göremez');
check('öğrencisi olmayan danışman → 404', (await notes(ali._id, T2)).status === 404);
check('öğrenci → 403; yönetici → 403; oturumsuz → 401', (await notes(ali._id, TS)).status === 403 && (await notes(ali._id, TA)).status === 403 && (await call(`/danisman/students/${ali._id}/notes`)).status === 401);
check('geçersiz kimlik → 400', (await notes('abc', T1)).status === 400);

section('Danışman değişir');
await assignAdvisor(null, ali._id, d2._id);
r = await notes(ali._id, T2);
check('yeni danışman önceki danışmanın BÜTÜN notlarını görür (özel notlar dâhil), yazanın adıyla', r.status === 200 && r.data.notes.length === 2 && r.data.notes.every((n) => !n.own && n.author.name === d1.name) && r.data.notes.some((n) => n.privateNote.startsWith('ÖZEL-NOT-1')) && r.data.notes.some((n) => n.privateNote === 'ÖZEL-NOT-2'), r.data);
check('eski danışman artık göremez (404)', (await notes(ali._id, T1)).status === 404);

section('Salt okunur');
const tryEdit = async (method, path, body) => (await call(path, { method, token: T2, body })).status;
check('yeni danışman önceki danışmanın görüşmesini göremez/değiştiremez (404)', (await tryEdit('GET', `/advising/meetings/${M1}`)) === 404 && (await tryEdit('PATCH', `/advising/meetings/${M1}`, { summary: 'DEĞİŞTİ' })) === 404);
check('not hâlâ değişmedi', (await col('advisingmeetings').findOne({ _id: (await col('advisingmeetings').findOne({ title: 'Dönem başı' }))._id })).summary === 'Ders yükü konuşuldu.');
check('notlar ucu yalnızca okur (POST/PUT/PATCH/DELETE yok)', (await call(`/danisman/students/${ali._id}/notes`, { method: 'POST', token: T2, body: {} })).status === 404 && (await call(`/danisman/students/${ali._id}/notes`, { method: 'PUT', token: T2, body: {} })).status === 404 && (await call(`/danisman/students/${ali._id}/notes`, { method: 'DELETE', token: T2 })).status === 405);
r = await call('/advising/meetings', { method: 'POST', token: T2, body: { studentIds: [String(ali._id)], scheduledAt: at('2026-12-20T10:00:00').toISOString(), topic: 'career', summary: 'Yeni danışmanın notu', status: 'scheduled' } });
check('yeni danışman kendi görüşmesini oluşturur', r.status === 201, r.data.message);
r = await notes(ali._id, T2);
check('listede önce yeni, sonra eski danışmanın notları; yazarlar ayrı', r.data.notes.length === 3 && r.data.notes[0].own && r.data.notes[0].author.name === d2.name && r.data.notes.slice(1).every((n) => n.author.name === d1.name), r.data.notes.map((n) => [n.author.name, n.own]));

section('Denetim ve gizlilik');
const logs = await col('auditlogs').find({ action: 'notes.view' }).toArray();
check('her görüntüleme denetim kaydına yazılır (yalnızca sayı)', logs.length >= 3 && logs.every((l) => typeof l.meta?.count === 'number') && !/ÖZEL-NOT|Staj/.test(JSON.stringify(logs)));
check('görüşme listesi (Görüşmelerim) hâlâ yalnızca kendi görüşmeleri', (await call('/advising/records', { token: T2 })).data.records?.every?.((x) => !/Dönem başı/.test(JSON.stringify(x))) !== false);

await summary();
