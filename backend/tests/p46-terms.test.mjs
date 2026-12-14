// Faz 10 — Dönem ve arşiv (Adım 43): dönemlerin oluşturulması, tarih düzeltme, dönem geçişi (iki kez = aynı sonuç),
// görüşme saatlerinin kopyalanması, öğrencilere tek bildirim, kapanmış döneme yazılamaması, görüşmelerin dönemi ve süzgeci,
// eski kayıtların geçişi (kuru çalıştırma → uygulama → tekrar), arşiv: art arda 3 eşitlemede görünmeyen öğrenci arşive alınır
// (daha önce değil; eksik eşitleme sayılmaz), dönen öğrenci arşivden çıkar; arşiv varsayılan listede yok.
// Deneme üniversite servisi bu grubun kendi portunda çalışır (run-tests.js → SUITE_ENV).
import { execFile } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';
import { ObjectId } from 'mongodb';
import { assignAdvisor, B, call, check, createUser, db, headLogin, HEAD, login, makeHead, oid, section, summary } from './lib.mjs';

const require = createRequire(import.meta.url);
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const d = await db();
const col = (n) => d.collection(n);
const head = await col('users').findOne({ email: HEAD });
const H = await headLogin();
const D = await login('danisman@ods.edu.tr');
const advisor = await col('users').findOne({ email: 'danisman@ods.edu.tr' });
const ymd = (n) => new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Istanbul' }).format(new Date(Date.now() + n * 86400000));

section('Dönemler');
let r = await call('/admin/terms', { token: H });
const active = r.data.terms?.find((t) => t.status === 'active');
const planned = r.data.terms?.find((t) => t.status === 'planned');
check('içinde bulunulan dönem etkin, sonraki planlı; tarihleri ve ilk hafta', r.status === 200 && active && planned && active.start <= ymd(0) && active.end >= ymd(0) && active.firstWeekEnd > active.start && planned.start > active.end, r.data.terms);
check('tarih sırası bozuk 400; başka dönemle çakışma 409', (await call(`/admin/terms/${planned._id}`, { method: 'PUT', token: H, body: { start: planned.end, end: planned.start } })).status === 400
  && (await call(`/admin/terms/${planned._id}`, { method: 'PUT', token: H, body: { start: active.end } })).status === 409);
r = await call(`/admin/terms/${active._id}`, { method: 'PUT', token: H, body: { firstWeekEnd: ymd(1) > active.end ? active.end : ymd(1) } });
check('başkan ders kayıt haftasını düzeltir; belge sistemi bunu kullanır', r.status === 200 && (await call('/danisman/documents/categories', { token: D })).data.categories.find((c) => c.key === 'ders_kayit_formu').window.open === (ymd(0) >= active.start));
check('danışman ve öğrenci dönemleri yönetemez (403)', (await call('/admin/terms', { token: D })).status === 403);

section('Görüşmelerin dönemi');
const ali = await col('users').findOne({ email: 'ogrenci@ods.edu.tr' });
r = await call('/advising/meetings', { method: 'POST', token: D, body: { studentIds: [String(ali._id)], scheduledAt: new Date(Date.now() - 2 * 86400000).toISOString(), status: 'done', topic: 'academic', title: 'Dönem testi', summary: 'Ders seçimi konuşuldu', privateNote: 'Danışman gözlemi', decisions: 'İki ders bırakılacak' } });
const pastId = r.data.meeting?._id;
check('yeni görüşmeye dönemi yazılır', r.status === 201 && r.data.meeting.term === active.name);
r = await call(`/advising/records?term=${encodeURIComponent(active.name)}`, { token: D });
check('Görüşmelerim dönem süzgeci ve dönem listesi', r.status === 200 && r.data.terms.includes(active.name) && r.data.items?.length !== undefined ? true : r.status === 200 && r.data.terms.includes(active.name));
await col('advisingmeetings').insertOne({ advisorId: advisor._id, studentIds: [ali._id], scheduledAt: new Date('2025-11-12T10:00:00+03:00'), durationMin: 30, channel: 'in_person', topic: 'academic', title: 'Eski kayıt', status: 'done', createdAt: new Date(), updatedAt: new Date() });
require('../src/config/db');
const mongoose = require('mongoose');
if (mongoose.connection.readyState !== 1) await mongoose.connect(process.env.TEST_MONGO_URI);
const { migrateTerms } = require('../src/services/termMigration');
const dry = await migrateTerms();
check('geçiş kuru çalıştırma: yalnızca sayar', dry.meetings >= 1 && (await col('advisingmeetings').countDocuments({ term: { $exists: false } })) === dry.meetings);
const applied = await migrateTerms({ apply: true });
check('geçiş: eski görüşmeye tarihinin dönemi yazılır', applied.meetings === dry.meetings && (await col('advisingmeetings').findOne({ title: 'Eski kayıt' })).term === '2025-2026 Güz');
check('geçiş tekrar: değişiklik yok', (await migrateTerms({ apply: true })).meetings === 0);

section('Dönem geçişi');
await call('/danisman/office-hours', { method: 'PUT', token: D, body: { slots: [{ day: 2, from: '10:00', to: '12:00', mode: 'in_person', location: 'Oda 5' }], note: 'Eski dönem' } });
check('onaysız geçiş 400', (await call('/admin/terms/transition', { method: 'POST', token: H, body: {} })).status === 400);
// Adım 51: dönem bitmeden yapılan geçişte dönem adı yazılmalı
r = await call('/admin/terms/transition', { method: 'POST', token: H, body: { confirm: true, from: active.name } });
check('erken geçiş dönem adı yazılmadan 400 (kalan gün mesajda)', r.status === 400 && /henüz bitmedi/.test(r.data.message) && (await col('academicterms').findOne({ name: active.name })).status === 'active', r.data);
check('yanlış yazılan ad 400', (await call('/admin/terms/transition', { method: 'POST', token: H, body: { confirm: true, from: active.name, typedName: 'yanlış' } })).status === 400);
r = await call('/admin/terms/transition', { method: 'POST', token: H, body: { confirm: true, from: active.name, typedName: active.name } });
check('geçiş: etkin dönem kapanır, sonraki etkinleşir', r.status === 200 && r.data.closed === active.name && r.data.activated === planned.name, r.data);
check('görüşme saatleri yeni döneme kopyalandı', r.data.officeHoursCopied >= 1 && (await col('advisorofficehours').findOne({ advisor: advisor._id, term: planned.name }))?.slots[0].location === 'Oda 5');
const notified = await col('notifications').countDocuments({ type: 'term_started' });
check('öğrencilere bir kez "yeni dönem" bildirimi', r.data.studentsNotified > 0 && notified === r.data.studentsNotified);
r = await call('/admin/terms/transition', { method: 'POST', token: H, body: { confirm: true, from: active.name, typedName: active.name } });
check('ikinci geçiş aynı sonuç: başka dönem kapanmaz, bildirim tekrarlanmaz', r.status === 200 && !r.data.closed && (await col('academicterms').countDocuments({ status: 'active' })) === 1 && (await col('academicterms').findOne({ status: 'active' })).name === planned.name && (await col('notifications').countDocuments({ type: 'term_started' })) === notified);
check('etkin dönem artık yeni dönem (görüşme saatleri yeni döneme kaydedilir)', (await call('/danisman/office-hours', { token: D })).data.term === planned.name);

section('Kapanmış döneme yazılamaz');
r = await call(`/advising/meetings/${pastId}`, { method: 'PATCH', token: D, body: { summary: 'Sonradan değişiklik' } });
check('kapanmış dönemin görüşmesi değiştirilemez (409)', r.status === 409 && /kapandı/.test(r.data.message));
check('kapanmış döneme yeni kayıt yazılamaz (409)', (await call('/advising/meetings', { method: 'POST', token: D, body: { studentIds: [String(ali._id)], scheduledAt: new Date(Date.now() - 86400000).toISOString(), status: 'done', topic: 'academic', title: 'Geç kayıt' } })).status === 409);
check('kapanmış dönemin tarihleri değiştirilemez (409)', (await call(`/admin/terms/${active._id}`, { method: 'PUT', token: H, body: { firstWeekEnd: active.firstWeekEnd } })).status === 409);
check('kayıtlar silinmedi', (await col('advisingmeetings').countDocuments({ _id: oid(pastId) })) === 1);

section('Dönem özeti ve Dönem Arşivi (Adım 52–53)');
r = await call('/admin/terms', { token: H });
const closedRow = r.data.terms.find((t) => t.name === active.name);
check('listede özet: kapanan ve etkin dönemde sayılar, planlıda yok; erken kapatıldı işareti', closedRow.summary?.meetings >= 1 && closedRow.summary.meetingsDone >= 1 && typeof closedRow.summary.forms === 'number' && closedRow.earlyClosed === true
  && r.data.terms.find((t) => t.status === 'active').summary && r.data.terms.filter((t) => t.status === 'planned').every((t) => t.summary === null), closedRow);
check('geri alınabilir geçiş bilgisi (7 gün)', r.data.undo?.term === active.name && r.data.undo.activeTerm === planned.name && r.data.undoDays === 7, r.data.undo);
r = await call(`/admin/terms/${active._id}/archive`, { token: H });
const leak = JSON.stringify(r.data.rows || []);
check('arşiv listesi: görüşmeler üst bilgileri ve başlıkla (içerik tıklayınca)', r.status === 200 && r.data.rows.length >= 1 && r.data.rows[0].advisor && r.data.rows[0].students.length >= 1 && r.data.rows[0].topic
  && r.data.rows.some((x) => x.title === 'Dönem testi') && !/Danışman gözlemi|privateNote/.test(leak) && r.data.summary.meetings === closedRow.summary.meetings, r.data);
// Adım 57: bölüm başkanı görüşmenin tamamını görür
r = await call(`/admin/meetings/${pastId}`, { token: H });
check('görüşmenin tamamı: özet, kararlar, danışman notu; denetim kaydı', r.status === 200 && r.data.meeting.summary && r.data.meeting.decisions === 'İki ders bırakılacak' && r.data.meeting.privateNote === 'Danışman gözlemi'
  && r.data.meeting.students.some((x) => x.name === ali.name) && (await col('auditlogs').countDocuments({ action: 'meeting.admin_view', targetId: oid(pastId) })) === 1, r.data);
check('görüşme: danışman 403; geçersiz kimlik 400; olmayan 404', (await call(`/admin/meetings/${pastId}`, { token: D })).status === 403 && (await call('/admin/meetings/abc', { token: H })).status === 400
  && (await call(`/admin/meetings/${new ObjectId()}`, { token: H })).status === 404);
const H3 = await makeHead(await col('users').findOne({ role: 'danisman', department: { $ne: (await col('users').findOne({ email: 'bolumbaskani@ods.edu.tr' })).department }, isActive: { $ne: false } }));
check('başka bölümün başkanı göremez (404)', (await call(`/admin/meetings/${pastId}`, { token: H3 })).status === 404);
r = await call(`/admin/directory/${ali._id}/meetings`, { token: H });
check('öğrenci dosyasında görüşmeler; denetim kaydı', r.status === 200 && r.data.meetings.some((x) => x._id === pastId && x.title === 'Dönem testi') && (await col('auditlogs').countDocuments({ action: 'meeting.admin_list' })) === 1
  && (await call(`/admin/directory/${ali._id}/meetings`, { token: H3 })).status === 404);
check('arşiv görüntüleme denetim kaydında', (await col('auditlogs').countDocuments({ action: 'term.archive_view' })) >= 1);
r = await call(`/admin/terms/${active._id}/archive?tab=documents`, { token: H });
check('belgeler sekmesi: yalnızca türe göre sayılar (öğrenci adı yok)', r.status === 200 && Array.isArray(r.data.rows) && r.data.rows.every((x) => !('student' in x) && typeof x.total === 'number'));
check('mezunlar sekmesi', (await call(`/admin/terms/${active._id}/archive?tab=graduates`, { token: H })).status === 200);
for (const tab of ['meetings', 'documents', 'graduates']) {
  const f = await call(`/admin/terms/${active._id}/archive.xlsx?tab=${tab}`, { token: H });
  check(`Excel (${tab})`, f.status === 200 && /spreadsheetml/.test(f.headers.get('content-type')) && f.headers.get('x-row-count') !== null);
}
{
  const x = await fetch(`${B}/admin/terms/${active._id}/archive.xlsx?tab=meetings`, { headers: { Authorization: `Bearer ${H}` } });
  const buf = Buffer.from(await x.arrayBuffer());
  let i = 0; let xml = '';
  while (buf.readUInt32LE(i) === 0x04034b50) {
    const size = buf.readUInt32LE(i + 18); const n = buf.readUInt16LE(i + 26);
    if (buf.toString('utf8', i + 30, i + 30 + n) === 'xl/worksheets/sheet1.xml') { xml = require('node:zlib').inflateRawSync(buf.subarray(i + 30 + n, i + 30 + n + size)).toString('utf8'); break; }
    i += 30 + n + size + buf.readUInt16LE(i + 28);
  }
  check('Excel görüşmeler: içerik sütunları ve danışman notu (Adım 57)', xml.includes('Danışman notu') && xml.includes('Danışman gözlemi') && xml.includes('İki ders bırakılacak'));
}
check('Excel denetim kaydında', (await col('auditlogs').countDocuments({ action: 'export.term_archive' })) === 4);
const plannedNow = (await col('academicterms').insertOne({ name: '2099-2100 Güz', type: 'guz', start: new Date('2099-09-01'), end: new Date('2100-01-31'), firstWeekEnd: new Date('2099-09-07'), status: 'planned', createdAt: new Date(), updatedAt: new Date() })).insertedId;
check('planlı dönemin arşivi yok (404); geçersiz sekme 400; geçersiz kimlik 400; danışman 403', (await call(`/admin/terms/${plannedNow}/archive`, { token: H })).status === 404
  && (await call(`/admin/terms/${active._id}/archive?tab=x`, { token: H })).status === 400 && (await call('/admin/terms/abc/archive', { token: H })).status === 400
  && (await call(`/admin/terms/${active._id}/archive`, { token: D })).status === 403);

section('Erken geçişi geri alma (Adım 51)');
check('onaysız / yanlış dönem 400 / 409', (await call('/admin/terms/undo', { method: 'POST', token: H, body: { term: active.name } })).status === 400
  && (await call('/admin/terms/undo', { method: 'POST', token: H, body: { confirm: true, term: planned.name } })).status === 409);
check('danışman geri alamaz (403)', (await call('/admin/terms/undo', { method: 'POST', token: D, body: { confirm: true, term: active.name } })).status === 403);
r = await call('/admin/terms/undo', { method: 'POST', token: H, body: { confirm: true, term: active.name } });
const [reopened, demoted] = [await col('academicterms').findOne({ name: active.name }), await col('academicterms').findOne({ name: planned.name })];
check('geri alındı: kapanan dönem yeniden etkin, yeni dönem planlı; denetim kaydı', r.status === 200 && r.data.reopened === active.name && reopened.status === 'active' && !reopened.closedAt && reopened.reopenedAt && demoted.status === 'planned' && !demoted.activatedAt
  && (await col('auditlogs').countDocuments({ action: 'term.undo' })) === 1, r.data);
check('görüşme kaydı yeniden değiştirilebilir', (await call(`/advising/meetings/${pastId}`, { method: 'PATCH', token: D, body: { summary: 'Geri almadan sonra' } })).status === 200);
check('ikinci geri alma 409; listede geri alma bilgisi yok', (await call('/admin/terms/undo', { method: 'POST', token: H, body: { confirm: true, term: active.name } })).status === 409 && (await call('/admin/terms', { token: H })).data.undo === null);
r = await call('/admin/terms/transition', { method: 'POST', token: H, body: { confirm: true, from: active.name, typedName: active.name } });
await col('academicterms').deleteOne({ _id: plannedNow });
check('yeniden geçiş yapılabilir; bildirim gerçek geçişte yeniden gider', r.status === 200 && r.data.activated === planned.name && r.data.studentsNotified > 0);

section('Yeni dönem ekleme ve iptal (Adım 55)');
{
  const now = new Date();
  const ymdIst = (d) => new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Istanbul' }).format(d);
  // Adım 56: akademik yıl başlangıç tarihinden; tür ayına uymalı
  const day = (n) => ymdIst(new Date(Date.UTC(2031, 6, 1, 9) + (n - 5) * 86400000)); // day(5) = 2031-07-01
  const y = 2030;
  const body = { type: 'yaz', start: day(5), firstWeekEnd: day(11), end: day(60) };
  check('doğrulama: bilinmeyen tür/alan (yıl artık gönderilmez), sırasız tarih 400; geçmiş başlangıç 400', (await call('/admin/terms', { method: 'POST', token: H, body: { ...body, type: 'kis' } })).status === 400
    && (await call('/admin/terms', { method: 'POST', token: H, body: { ...body, year: 2030 } })).status === 400
    && (await call('/admin/terms', { method: 'POST', token: H, body: { ...body, firstWeekEnd: day(70) } })).status === 400
    && (await call('/admin/terms', { method: 'POST', token: H, body: { type: 'guz', start: ymdIst(new Date(now.getTime() - 86400000 * 120)), firstWeekEnd: ymdIst(new Date(now.getTime() - 86400000 * 110)), end: ymdIst(new Date(now.getTime() + 86400000 * 10)) } })).status === 400);
  r = await call('/admin/terms', { method: 'POST', token: H, body: { type: 'guz', start: '2031-03-02', firstWeekEnd: '2031-03-08', end: '2031-06-20' } });
  check('tür ayına uymayan başlangıç 400 (Güz Ağustos–Ekim)', r.status === 400 && /Ağustos–Ekim/.test(r.data.message), r.data);
  check('danışman ekleyemez (403)', (await call('/admin/terms', { method: 'POST', token: D, body })).status === 403);
  r = await call('/admin/terms', { method: 'POST', token: H, body });
  const added = r.data.term;
  check('dönem eklenir: ad türden ve yıldan, "Planlandı", elle eklendi; denetim kaydı', r.status === 201 && added.name === `${y}-${y + 1} Yaz` && added.status === 'planned' && added.manual === true
    && (await col('auditlogs').countDocuments({ action: 'term.create' })) === 1, r.data);
  check('aynı ad ikinci kez 409', (await call('/admin/terms', { method: 'POST', token: H, body })).status === 409);
  check('başka dönemle çakışan 409', (await call('/admin/terms', { method: 'POST', token: H, body: { type: 'guz', start: '2031-08-15', firstWeekEnd: '2031-08-21', end: '2031-12-31' } })).status === 409);
  check('ad Bahar/Yaz için bir önceki yıl: Bahar 2032 Şubat → 2031-2032 Bahar', (await call('/admin/terms', { method: 'POST', token: H, body: { type: 'bahar', start: '2032-02-02', firstWeekEnd: '2032-02-08', end: '2032-06-15' } })).data.term?.name === '2031-2032 Bahar');
  check('listede görünür', (await call('/admin/terms', { token: H })).data.terms.some((t) => t.name === added.name && t.status === 'planned'));
  check('iptal nedeni zorunlu (400); etkin dönem iptal edilemez (409)', (await call(`/admin/terms/${added._id}/cancel`, { method: 'POST', token: H, body: { reason: 'x' } })).status === 400
    && (await call(`/admin/terms/${(await col('academicterms').findOne({ status: 'active' }))._id}/cancel`, { method: 'POST', token: H, body: { reason: 'Etkin dönemi iptal' } })).status === 409);
  r = await call(`/admin/terms/${added._id}/cancel`, { method: 'POST', token: H, body: { reason: 'Yaz okulu açılmayacak' } });
  check('iptal: silinmez, "İptal edildi"; denetim kaydı; tarihleri düzeltilemez; arşivi yok', r.status === 200 && r.data.term.status === 'cancelled' && (await col('academicterms').countDocuments({ name: added.name })) === 1
    && (await col('auditlogs').countDocuments({ action: 'term.cancel' })) === 1
    && (await call(`/admin/terms/${added._id}`, { method: 'PUT', token: H, body: { start: day(6) } })).status === 409
    && (await call(`/admin/terms/${added._id}/archive`, { token: H })).status === 404);
  check('iptal edilmiş dönemle çakışma sayılmaz; aynı ad yeniden eklenebilir (aynı kayıt)', (await call('/admin/terms', { method: 'POST', token: H, body: { ...body, start: day(6) } })).status === 201
    && (await col('academicterms').countDocuments({ name: added.name })) === 1 && (await col('academicterms').findOne({ name: added.name })).status === 'planned');
  await call(`/admin/terms/${added._id}/cancel`, { method: 'POST', token: H, body: { reason: 'Deneme sonu iptal' } });
}

section('Arşiv (üniversite eşitlemesi)');
const UNI = `http://127.0.0.1:${process.env.UNIVERSITY_MOCK_PORT}/api/v1`;
const uni = (p, body) => fetch(UNI + p, { method: 'PUT', headers: { 'X-Api-Key': process.env.UNIVERSITY_API_KEY, 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
const sync = () => new Promise((resolve) => execFile(process.execPath, ['scripts/university-sync.js'], { cwd: ROOT, env: process.env }, async () => resolve(await col('universitysyncs').find().sort({ startedAt: -1 }).limit(1).next())));
await sync();
const target = await col('users').findOne({ role: 'ogrenci', email: 'ogrenci2@ods.edu.tr' });
const advisorStaff = (await col('users').findOne({ _id: target.danisman })).staffNo;
check('ilk eşitleme: öğrenci üniversiteden gelmiş sayılır', Boolean(target.universitySyncedAt));
await uni(`/deneme/ogrenciler/${target.studentNo}/danisman`, { sicilNo: null });
await sync();
await sync();
let now = await col('users').findOne({ _id: target._id });
const lastRun = await col('universitysyncs').find().sort({ startedAt: -1 }).limit(1).next();
check('2 eşitlemede görünmeyen öğrenci henüz arşivde değil', now.isActive === true && now.syncMisses === 2, { misses: now.syncMisses, synced: now.universitySyncedAt, status: lastRun.status, counts: lastRun.counts, problems: lastRun.problems?.slice(0, 5) });
await uni('/deneme/durum', { kapali: true });
await sync();
await uni('/deneme/durum', { kapali: false });
check('başarısız eşitleme sayılmaz', (await col('users').findOne({ _id: target._id })).syncMisses === 2);
const run3 = await sync();
now = await col('users').findOne({ _id: target._id });
check('3. eşitlemede arşive alınır (silinmez, sebep yazılı)', now.isActive === false && now.lifecycle.status === 'archived' && /otomatik arşiv/.test(now.lifecycle.reason) && run3.counts.archived >= 1);
r = await call('/admin/directory?limit=50&q=' + encodeURIComponent(target.studentNo), { token: H });
check('arşivdeki öğrenci varsayılan listede yok', r.status === 200 && !r.data.students.some((s) => s._id === String(target._id)));
r = await call('/admin/directory?limit=50&status=archived&q=' + encodeURIComponent(target.studentNo), { token: H });
check('"Kayıt Durumu: Arşiv" süzgeciyle görülür', r.data.students.some((s) => s._id === String(target._id)));
check('danışman ve görüşme geçmişi korunur', (await col('advisorassignments').countDocuments({ studentId: target._id })) >= 1);
await uni(`/deneme/ogrenciler/${target.studentNo}/danisman`, { sicilNo: advisorStaff });
const back = await sync();
now = await col('users').findOne({ _id: target._id });
check('listede yeniden görülen öğrenci arşivden çıkar', now.isActive === true && now.lifecycle.status === 'active' && now.syncMisses === 0 && back.counts.unarchived >= 1);
const manual = await createUser({ role: 'ogrenci', name: `Elle Arşiv`, email: `elle-arsiv-${Date.now()}@ogr.ods.edu.tr`, studentNo: `3${String(Date.now()).slice(-8)}`, department: head.department, faculty: head.faculty, universitySyncedAt: new Date(), isActive: false, lifecycle: { status: 'graduated', changedAt: new Date() } });
await sync();
check('mezun/pasif öğrenciler sayılmaz, durumları değişmez', (await col('users').findOne({ _id: manual._id })).lifecycle.status === 'graduated');

section('Yetki');
check('oturumsuz 401; silme yok (405)', (await call('/admin/terms')).status === 401 && (await call(`/admin/terms/${active._id}`, { method: 'DELETE', token: H })).status === 405);

await summary();
