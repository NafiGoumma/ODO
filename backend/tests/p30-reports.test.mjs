// Yönetici "Raporlar": beş Excel raporu, süzgeçler, gizlilik, kayıt (İşlem Geçmişi) ve yetki alanı.
import zlib from 'node:zlib';
import { B, call, check, db, freeSlot, login, oid, section, summary, headLogin, HEAD } from './lib.mjs';

const A = await headLogin();
const D = await login('danisman@ods.edu.tr');
const S = await login('ogrenci@ods.edu.tr');
const d = await db();
const col = (n) => d.collection(n);
const user = (email) => col('users').findOne({ email });
const sheet = (buf) => {
  let i = 0;
  while (buf.readUInt32LE(i) === 0x04034b50) {
    const size = buf.readUInt32LE(i + 18);
    const n = buf.readUInt16LE(i + 26);
    if (buf.toString('utf8', i + 30, i + 30 + n) === 'xl/worksheets/sheet1.xml') {
      const xml = zlib.inflateRawSync(buf.subarray(i + 30 + n, i + 30 + n + size)).toString('utf8');
      return [...xml.matchAll(/<row [^>]*>(.*?)<\/row>/g)].map((m) => [...m[1].matchAll(/<c [^>]*?(?:\/>|>(.*?)<\/c>)/g)].map((c) => (c[1] || '').replace(/<[^>]+>/g, '')));
    }
    i += 30 + n + size;
  }
  return [];
};
const report = async (key, body = {}, token = A) => {
  const r = await fetch(`${B}/admin/reports/${key}.xlsx`, { method: 'POST', headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) }, body: JSON.stringify(body) });
  const data = Buffer.from(await r.arrayBuffer());
  const ok = r.status === 200;
  return { status: r.status, table: ok ? sheet(data) : [], message: ok ? '' : JSON.parse(data.toString('utf8')).message, file: r.headers.get('content-disposition')?.match(/filename="([^"]+)"/)?.[1], count: Number(r.headers.get('x-row-count')) };
};
const advisor = await user('danisman@ods.edu.tr');
const head = await user(HEAD);
const students = await col('users').find({ role: 'ogrenci', department: head.department }).toArray();
const everyone = await col('users').find({ role: 'ogrenci' }).toArray();
const done = new Set((await col('studentprofiles').distinct('student', { 'form.submittedAt': { $ne: null } })).map(String));

section('Yetki ve süzgeç listeleri');
check('oturumsuz 401; danışman ve öğrenci 403', (await call('/admin/reports/options')).status === 401 && (await call('/admin/reports/options', { token: D })).status === 403 && (await report('students', {}, S)).status === 403 && (await report('year', {}, D)).status === 403);
const options = (await call('/admin/reports/options', { token: A })).data;
check('bölüm, sınıf, danışman, yıl ve durum listeleri', options.departments.length === 1 && options.classYears.length >= 3 && options.advisors.length === (await col('users').countDocuments({ role: 'danisman', department: head.department })) && options.years.includes(options.currentYear) && options.meetingStatuses.pending === 'Bekliyor' && options.formStatuses.complete === 'Tamamlandı', options.years);

section('1. Tüm Öğrenciler');
let r = await report('students');
check('yedi sütun; bütün öğrenciler', r.status === 200 && r.table[0].join() === 'Öğrenci No,Ad Soyad,Bölüm,Sınıf,Danışman,Kayıt Durumu,Bilgi Formu' && r.table.length === students.length + 1 && r.count === students.length, [r.table.length, r.table[0]]);
check('dosya adı akademik yılla', r.file === `Tum_Ogrenciler_${options.currentYear}.xlsx`, r.file);
r = await report('students', { department: String(advisor.department), classYear: 4, advisor: String(advisor._id) });
const expected = students.filter((s) => String(s.department) === String(advisor.department) && s.classYear === 4 && String(s.danisman) === String(advisor._id));
check('bölüm, sınıf ve danışman birlikte', expected.length > 0 && r.table.length === expected.length + 1 && r.table.slice(1).every((x) => x[4] === advisor.name && x[3] === '4'), [r.table.length - 1, expected.length]);

section('2. Danışman Öğrenci Listesi');
check('danışman zorunlu', (await report('advisor')).status === 400);
r = await report('advisor', { advisor: String(advisor._id) });
const mine = students.filter((s) => String(s.danisman) === String(advisor._id));
check('altı sütun; danışmanın öğrencileri', r.status === 200 && r.table[0].join() === 'Öğrenci No,Ad Soyad,Bölüm,Sınıf,Kayıt Durumu,Bilgi Formu' && mine.every((s) => r.table.some((x) => x[1] === s.name)) && r.file === 'Danisman_Ogrenci_Listesi.xlsx', [r.table.length - 1, mine.length]);
r = await report('advisor', { advisor: String(advisor._id), year: '2019-2020' });
check('o yıl bağlı öğrenci yoksa "Rapor için kayıt bulunamadı"', r.status === 404 && r.message === 'Rapor için kayıt bulunamadı', r.message);
check('geçersiz akademik yıl → 400', (await report('advisor', { advisor: String(advisor._id), year: '2026-2030' })).status === 400);

section('3. Bilgi Formu Durumu');
r = await report('forms', { form: 'incomplete' });
const missing = students.filter((s) => !done.has(String(s._id)));
check('altı sütun; yalnızca eksik formlar', r.status === 200 && r.table[0].join() === 'Öğrenci No,Ad Soyad,Bölüm,Danışman,Form Durumu,Son Güncelleme Tarihi' && r.table.length === missing.length + 1 && r.table.slice(1).every((x) => x[4] === 'Eksik'), [r.table.length - 1, missing.length]);
r = await report('forms');
check('tamamlanan formda güncelleme tarihi; sağlık ve mali ayrıntı yok', r.table.slice(1).some((x) => x[4] === 'Tamamlandı' && /^\d{2}\.\d{2}\.\d{4}$/.test(x[5])) && !/TL|Engel|Sağlık|0555|band_|wage_|with_report/.test(JSON.stringify(r.table)) && r.file === 'Bilgi_Formu_Durumu.xlsx');

section('4. Görüşme Listesi');
const asking = await login('ogrenci2@ods.edu.tr');
const asked = await call('/advising/meeting-requests', { method: 'POST', token: asking, body: { topic: 'career', subject: 'Rapor bekleyen talep', reason: 'GIZLI-TALEP-NOTU', preferredAt: await freeSlot(asking) } });
await col('advisingmeetings').updateOne({ advisorId: advisor._id }, { $set: { privateNote: 'GIZLI-OZEL-NOT', summary: 'GIZLI-OZET' } });
r = await report('meetings');
check('yedi sütun ve dosya adı', r.status === 200 && r.table[0].join() === 'Öğrenci,Öğrenci No,Danışman,Tarih,Saat,Konu,Durum' && r.file === 'Gorusme_Listesi.xlsx', r.table[0]);
const states = new Set(r.table.slice(1).map((x) => x[6]));
check('bekleyen, onaylanan ve yapılan ayrılır', states.has('Yapıldı') && states.has('Onaylandı') && (asked.status !== 201 || r.table.some((x) => x[5] === 'Rapor bekleyen talep' && x[6] === 'Bekliyor')), [...states]);
check('özet, açıklama ve özel not yazılmaz', !/GIZLI/.test(JSON.stringify(r.table)));
r = await report('meetings', { advisor: String(advisor._id), status: 'done' });
check('danışman ve durum süzgeci', r.table.slice(1).every((x) => x[2] === advisor.name && x[6] === 'Yapıldı') && r.table.length > 1, r.table.length - 1);
check('tarih aralığı: kayıt yoksa ileti; ters aralık 400', (await report('meetings', { from: '2019-01-01', to: '2019-01-31' })).message === 'Rapor için kayıt bulunamadı' && (await report('meetings', { from: '2026-02-01', to: '2026-01-01' })).status === 400 && (await report('meetings', { from: '01.01.2026' })).status === 400);

section('5. Akademik Yıl Raporu');
r = await report('year');
const value = (name) => r.table.find((x) => x[1] === name)?.[2];
check('toplamlar veritabanıyla aynı', r.status === 200 && Number(value('Toplam öğrenci')) === students.length && Number(value('Danışman sayısı')) === (await col('users').countDocuments({ role: 'danisman', department: head.department, isActive: { $ne: false } })) && Number(value('Formu tamamlayan')) + Number(value('Formu tamamlamayan')) === students.length && value('Akademik Yıl') === options.currentYear, r.table.slice(0, 8));
const groups = (title) => r.table.filter((x) => x[0] === title).reduce((n, x) => n + Number(x[2]), 0);
check('bölüm, sınıf ve danışman dağılımları', groups('Bölümlere göre öğrenci') === students.length && groups('Sınıflara göre öğrenci') === students.length && groups('Danışman başına öğrenci') === students.filter((s) => s.danisman).length && r.file === 'Akademik_Yil_Raporu.xlsx');
check('sayıların hangi tarihe ait olduğu yazılır', r.table.some((x) => x[0] === 'Not' && /rapor tarihindeki/.test(x[1])));
r = await report('year', { department: String(advisor.department) });
check('bölüm süzgeci', Number(value('Toplam öğrenci')) >= 0 && Number(r.table.find((x) => x[1] === 'Toplam öğrenci')[2]) === students.filter((s) => String(s.department) === String(advisor.department)).length);

section('Kayıt');
const before = { ops: await col('operations').countDocuments({ type: 'export' }), logs: await col('auditlogs').countDocuments({ action: 'export.report' }) };
await report('students', { classYear: 4 });
const op = await col('operations').findOne({ type: 'export' }, { sort: { at: -1 } });
check('her aktarım: rapor adı, kayıt sayısı, süzgeçler, zaman', (await col('operations').countDocuments({ type: 'export' })) === before.ops + 1 && op.report.name === 'Tüm Öğrenciler' && op.report.rows > 0 && op.report.filters[0].label === 'Sınıf' && op.report.filters[0].value === '4. Sınıf' && op.at, op.report);
check('kayıtta öğrenci verisi yok', !students.some((s) => JSON.stringify(op).includes(s.name)));
await report('students', { department: '0123456789abcdef01234567' });
check('sonuçsuz rapor kaydedilmez', (await col('operations').countDocuments({ type: 'export' })) === before.ops + 1 && (await col('auditlogs').countDocuments({ action: 'export.report' })) === before.logs + 1);
check('Ana Sayfa’da rapor adıyla görünür', (await call('/admin/home', { token: A })).data.activity[0].text === 'Tüm Öğrenciler raporu dışa aktarıldı');
check('bilinmeyen süzgeç ve geçersiz kimlik → 400', (await report('students', { role: 'admin' })).status === 400 && (await report('meetings', { advisor: 'abc' })).status === 400);

section('Yetki alanı (başka bölüm)');
r = await report('students');
check('yalnızca kendi bölümü', r.table.length === students.length + 1 && students.length < everyone.length, [r.table.length - 1, students.length]);
const outsider = await col('users').findOne({ role: 'danisman', department: { $ne: head.department } });
check('kapsam dışındaki danışmanla rapor alınamaz', (await report('advisor', { advisor: String(outsider._id) })).status === 404 && (await report('meetings', { advisor: String(outsider._id) })).status === 404);
r = await report('meetings');
check('görüşme raporu da kapsamla sınırlı', r.table.slice(1).every((x) => students.some((s) => s.name === x[0])), r.table.length - 1);
check('işlem kaydı yapanı ve bölümünü yazar', await col('operations').findOne({ actor: oid(head._id) }).then((o) => o?.actorName === head.name && String(o.department) === String(head.department)));

await summary();
