// Görüşmelerim: kayıt listesi, arama, konu / durum / tarih süzgeçleri, sayfalama, paylaşım, talep eden, Excel ve yetkiler.
import zlib from 'node:zlib';
import { B, call, check, db, login, oid, section, summary, headLogin } from './lib.mjs';

const T1 = await login('danisman@ods.edu.tr');
const T2 = await login('danisman2@ods.edu.tr');
const TS = await login('ogrenci@ods.edu.tr');
const TA = await headLogin();
const d = await db();
const col = (n) => d.collection(n);
const advisor = await col('users').findOne({ email: 'danisman@ods.edu.tr' });
const ali = await col('users').findOne({ email: 'ogrenci@ods.edu.tr' });
const elif = await col('users').findOne({ email: 'ogrenci2@ods.edu.tr' });
const list = (query = '', token = T1) => call(`/advising/records${query}`, { token });
const post = (path, body, token = T1) => call(path, { method: 'POST', body, token });
const patch = (path, body, token = T1) => call(path, { method: 'PATCH', body, token });
const at = (iso) => new Date(`${iso}+03:00`);

// Bilinen veri: önceki kayıtlar başka danışmana devredilmez, yalnızca bu testte kullanılacak tarih aralığı seçilir
await col('advisingmeetings').updateMany({ advisorId: advisor._id }, { $set: { scheduledAt: at('2020-01-01T10:00:00'), status: 'cancelled' } });
const base = await col('advisingmeetings').countDocuments({ advisorId: advisor._id });
const add = async (iso, status, extra = {}) => String((await col('advisingmeetings').insertOne({ advisorId: advisor._id, studentIds: [ali._id], scheduledAt: at(iso), durationMin: 30, channel: 'in_person', topic: 'academic', status, createdAt: new Date(), updatedAt: new Date(), ...extra })).insertedId);
const M = {
  future: await add('2099-12-05T14:00:00', 'scheduled'),
  done: await add('2026-11-20T10:00:00', 'done', { summary: 'Dönem değerlendirildi.', topic: 'personal', studentIds: [elif._id] }),
  hidden: await add('2026-11-18T23:59:00', 'done', { summary: 'GIZLI-OZET', shared: false }),
  empty: await add('2026-11-18T00:00:00', 'done'),
  cancelled: await add('2026-11-15T13:30:00', 'cancelled', { summary: 'İptal notu', topic: 'other' }),
  stale: await add('2026-11-09T12:00:00', 'scheduled'),
};
const idsOf = (r) => r.data.records.map((x) => x._id);
const inRange = '&from=2026-01-01&to=2099-12-31';

section('Kayıtlar ve sütun verileri');
let r = await list(`?limit=50${inRange}`);
check('toplam: danışmanın bütün kayıtları', r.status === 200 && r.data.total === base + 6 && r.data.matched === 6, [r.data.total, r.data.matched]);
check('varsayılan sıra: yeniden eskiye', JSON.stringify(idsOf(r)) === JSON.stringify([M.future, M.done, M.hidden, M.empty, M.cancelled, M.stale]));
check('eskiden yeniye sıralanabilir', JSON.stringify(idsOf(await list(`?limit=50&sort=asc${inRange}`))) === JSON.stringify([M.stale, M.cancelled, M.empty, M.hidden, M.done, M.future]));
const row = Object.fromEntries(r.data.records.map((x) => [x._id, x]));
check('satır alanları; özel not yok', JSON.stringify(Object.keys(row[M.done]).sort()) === JSON.stringify(['_id', 'requestedBy', 'scheduledAt', 'share', 'state', 'students', 'subject', 'summary']) && row[M.done].students[0].name === elif.name && row[M.done].students[0].studentNo === elif.studentNo, Object.keys(row[M.done]));
check('durumlar: yaklaşan, gerçekleşti, iptal; zamanı geçmiş sonuçsuz ayrı', row[M.future].state === 'upcoming' && row[M.done].state === 'done' && row[M.cancelled].state === 'cancelled' && row[M.stale].state === 'pending');
check('paylaşım: yalnız yapılmış ve özetli görüşmede', row[M.done].share === 'shared' && row[M.hidden].share === 'not_shared' && row[M.empty].share === 'none' && row[M.future].share === 'none' && row[M.cancelled].share === 'none');
check('sonuçsuz kayıt varsa süzgeçte ek durum', r.data.extraStates.includes('pending'));

section('Arama ve süzgeçler');
const only = async (query, expected, name) => {
  const x = await list(`?limit=50${query}`);
  check(name, x.status === 200 && JSON.stringify(idsOf(x).sort()) === JSON.stringify([...expected].sort()) && x.data.matched === expected.length, [x.status, x.data.matched]);
};
await only(`&q=${encodeURIComponent('elif')}${inRange}`, [M.done], 'öğrenci adıyla');
await only(`&q=${encodeURIComponent('SAHİN')}${inRange}`, [M.done], 'soyadıyla (büyük harf, Türkçe karakter)');
await only(`&q=${ali.studentNo}${inRange}`, [M.future, M.hidden, M.empty, M.cancelled, M.stale], 'öğrenci numarasıyla');
await only(`&q=yokboylebiri`, [], 'eşleşme yoksa boş');
await only(`&subject=${encodeURIComponent('Kişisel')}${inRange}`, [M.done], 'konu');
await only(`&state=upcoming${inRange}`, [M.future], 'durum: yaklaşan');
await only(`&state=done${inRange}`, [M.done, M.hidden, M.empty], 'durum: gerçekleşti');
await only(`&state=cancelled${inRange}`, [M.cancelled], 'durum: iptal edildi');
await only(`&state=pending${inRange}`, [M.stale], 'durum: sonuç bekliyor');
await only('&from=2026-11-18&to=2026-11-18', [M.hidden, M.empty], 'tarih aralığı: gün başı ve gün sonu dâhil (kampüs saati)');
await only('&from=2026-11-19&to=2026-11-20', [M.done], 'başlangıç ve bitiş birlikte');
await only(`&q=ali&state=done&subject=${encodeURIComponent('Akademik Başarı')}${inRange}`, [M.hidden, M.empty], 'arama ve süzgeçler birlikte');
check('geçersiz tarih, durum ve alan 400', (await list('?from=20-11-2026')).status === 400 && (await list('?from=2026-13-40')).status === 400 && (await list('?state=hepsi')).status === 400 && (await list('?advisorId=1')).status === 400);

section('Sayfalama');
const p1 = await list(`?limit=4&page=1${inRange}`);
const p2 = await list(`?limit=4&page=2${inRange}`);
check('sayfalar: 4 + 2, çakışma yok', p1.data.records.length === 4 && p2.data.records.length === 2 && p1.data.pages === 2 && !idsOf(p1).some((x) => idsOf(p2).includes(x)));
check('varsayılan sayfa boyutu 10', (await list()).data.limit === 10);

section('Talep eden ve paylaşım');
const created = await post('/advising/meetings', { studentIds: [String(ali._id)], scheduledAt: at('2099-01-02T10:00:00').toISOString(), topic: 'career', summary: 'Danışman planladı' });
const mine = (await list('?limit=50&from=2099-01-02&to=2099-01-02')).data.records[0];
check('danışmanın oluşturduğu görüşme: talep eden "Danışman"', created.status === 201 && mine.requestedBy === 'advisor', mine);
const req = await post('/advising/meeting-requests', { topic: 'academic', reason: 'Görüşmek istiyorum' }, TS);
const ok = await post(`/advising/meeting-requests/${req.data.request._id}/approve`, { scheduledAt: at('2099-01-03T10:00:00').toISOString() });
const fromStudent = (await list('?limit=50&from=2099-01-03&to=2099-01-03')).data.records[0];
check('talepten oluşan görüşme: talep eden "Öğrenci"', ok.status === 200 && fromStudent.requestedBy === 'student', fromStudent);
await col('advisingmeetings').updateOne({ _id: oid(fromStudent._id) }, { $unset: { requestedBy: 1 } });
check('eski kayıtta talep eden bağlı talepten bulunur', (await list('?limit=50&from=2099-01-03&to=2099-01-03')).data.records[0].requestedBy === 'student');
check('istemci "talep eden" yazamaz', (await post('/advising/meetings', { studentIds: [String(ali._id)], scheduledAt: new Date(Date.now() + 86400000).toISOString(), topic: 'career', requestedBy: 'student' })).status === 400);
const seen = async () => (await call('/advising/meetings', { token: TS })).data.meetings;
check('paylaşılmayan özet öğrenciye gitmez; paylaşılan gider', !JSON.stringify(await seen()).includes('GIZLI-OZET') && JSON.stringify(await seen()).includes('Danışman planladı'));
await patch(`/advising/meetings/${M.hidden}`, { shared: true });
check('paylaşım açılınca öğrenci görür ve sütun "Paylaşıldı" olur', JSON.stringify(await seen()).includes('GIZLI-OZET') && (await list(`?limit=50&from=2026-11-18&to=2026-11-18`)).data.records.find((x) => x._id === M.hidden).share === 'shared');
await patch(`/advising/meetings/${M.hidden}`, { shared: false });
check('paylaşım kapatılınca yeniden gizlenir', !JSON.stringify(await seen()).includes('GIZLI-OZET'));
const detail = await call(`/advising/meetings/${M.hidden}`, { token: T1 });
check('ayrıntıda talep eden ve paylaşım', detail.data.meeting.requestedBy === 'advisor' && detail.data.meeting.share === 'not_shared');

section('Excel');
const file = async (query, token = T1) => {
  const x = await fetch(`${B}/advising/records/export.xlsx${query}`, { headers: { Authorization: `Bearer ${token}` } });
  return { status: x.status, type: x.headers.get('content-type'), data: Buffer.from(await x.arrayBuffer()) };
};
const sheet = (buf) => {
  let i = 0;
  while (buf.readUInt32LE(i) === 0x04034b50) {
    const size = buf.readUInt32LE(i + 18);
    const n = buf.readUInt16LE(i + 26);
    if (buf.toString('utf8', i + 30, i + 30 + n) === 'xl/worksheets/sheet1.xml') {
      const xml = zlib.inflateRawSync(buf.subarray(i + 30 + n, i + 30 + n + size)).toString('utf8');
      return [...xml.matchAll(/<row [^>]*>(.*?)<\/row>/g)].map((row_) => [...row_[1].matchAll(/<c [^>]*?(?:\/>|>(.*?)<\/c>)/g)].map((c) => (c[1] || '').replace(/<[^>]+>/g, '')));
    }
    i += 30 + n + size;
  }
  return [];
};
let f = await file('?state=done&from=2026-01-01&to=2026-12-31');
let t = sheet(f.data);
check('süzülen kayıtlar aktarılır; sütunlar tabloyla aynı', f.status === 200 && f.type.includes('spreadsheetml') && JSON.stringify(t[0]) === JSON.stringify(['Tarih', 'Öğrenci', 'Öğrenci No', 'Talep Eden', 'Konu', 'Özet', 'Durum', 'Paylaşım']) && t.length === 4, [t.length, t[0]]);
check('satır değerleri Türkçe etiketlerle; tarih kampüs saatiyle', t[1][0].includes('20.11.2026') && t[1][0].includes('10:00') && t[1][1] === elif.name && t[1][3] === 'Danışman' && t[1][4] === 'Kişisel' && t[1][6] === 'Gerçekleşti' && t[1][7] === 'Paylaşıldı', t[1]);
check('özel not dosyada yok', !JSON.stringify(sheet((await file('')).data)).includes('Özel not'));
check('sonuç yoksa dosya üretilmez (400)', (await file('?q=yokboylebiri')).status === 400);
check('dışa aktarım denetim kaydında', Boolean(await col('auditlogs').findOne({ actor: advisor._id, action: 'export.meetings' })));

section('Yetkiler');
const other = await list('?limit=50', T2);
check('başka danışman bu kayıtları görmez ve aktaramaz', other.status === 200 && !idsOf(other).some((x) => Object.values(M).includes(x)) && !JSON.stringify(sheet((await file(`?q=${ali.studentNo}`, T2)).data)).includes(ali.name));
check('öğrenci ve yönetici 403, oturumsuz 401', (await list('', TS)).status === 403 && (await list('', TA)).status === 403 && (await file('', TS)).status === 403 && (await call('/advising/records')).status === 401);
check('silme yok (405)', (await call(`/advising/records/${M.done}`, { method: 'DELETE', token: T1 })).status === 405);

await summary();
