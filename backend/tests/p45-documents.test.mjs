// Faz 9 — Belge sistemi (Adım 42): kategoriler, yükleme dönemleri (kampüs saatine göre), danışman talepleri, dosya
// içeriği denetimi (uzantıya değil baytlara bakılır), boyut, zorunlu alanlar, görünürlük, inceleme, geri çekme, 401/403/405.
import { B, assignAdvisor, call, check, createUser, db, headLogin, HEAD, login, oid, section, summary } from './lib.mjs';

const d = await db();
const users = d.collection('users');
const head = await users.findOne({ email: HEAD });
const stamp = Date.now().toString(36);
const no = () => `4${String(Date.now()).slice(-7)}${Math.floor(Math.random() * 90 + 10)}`;
const advisor = await createUser({ role: 'danisman', name: `Belge Danışman ${stamp}`, email: `belge-d-${stamp}@ods.edu.tr`, department: head.department, faculty: head.faculty });
const other = await createUser({ role: 'danisman', name: `Belge Diğer ${stamp}`, email: `belge-x-${stamp}@ods.edu.tr`, department: head.department, faculty: head.faculty });
const mk = (k) => createUser({ role: 'ogrenci', name: `Belge ${k} ${stamp}`, email: `belge-${k}-${stamp}@ogr.ods.edu.tr`, studentNo: no(), classYear: 2, department: head.department, faculty: head.faculty });
const s1 = await mk('bir');
const s2 = await mk('iki');
const s3 = await mk('uc');
await assignAdvisor(null, [s1._id, s2._id], advisor._id);
await assignAdvisor(null, [s3._id], other._id);

const A = await login(advisor.email);
const X = await login(other.email);
const H = await headLogin();
const S1 = await login(s1.email);
const S2 = await login(s2.email);
const S3 = await login(s3.email);
const PDF = Buffer.concat([Buffer.from('%PDF-1.4\n'), Buffer.alloc(200, 0x20), Buffer.from('\n%%EOF')]).toString('base64');
const EXE = Buffer.concat([Buffer.from('MZ'), Buffer.alloc(300, 1)]).toString('base64');
const ymd = (n) => new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Istanbul' }).format(new Date(Date.now() + n * 86400000));
const upload = (token, body) => call('/students/me/submissions', { method: 'POST', token, body: { filename: 'belge.pdf', data: PDF, ...body } });

section('Kategoriler');
let r = await call('/admin/document-categories', { token: H });
const cat = Object.fromEntries((r.data.categories || []).map((c) => [c.key, c]));
check('hazır kategoriler: Ders Kayıt Formu, İş Başvuru Formu, Dilekçe, Diğer', ['ders_kayit_formu', 'is_basvuru_formu', 'dilekce', 'diger'].every((k) => cat[k]) && cat.ders_kayit_formu.window.type === 'term_first_week' && cat.is_basvuru_formu.initiator === 'advisor_request');
check('geçersiz kategori 400 (alan kodu, boş seçim listesi, ters tarih)', (await call('/admin/document-categories', { method: 'POST', token: H, body: { name: 'X', initiator: 'student', window: { type: 'always' }, fields: [{ key: 'Kötü Kod', label: 'a', type: 'text' }] } })).status === 400
  && (await call('/admin/document-categories', { method: 'POST', token: H, body: { name: 'X', initiator: 'student', window: { type: 'always' }, fields: [{ key: 'secim', label: 'Seçim', type: 'select' }] } })).status === 400
  && (await call('/admin/document-categories', { method: 'POST', token: H, body: { name: 'X', initiator: 'student', window: { type: 'fixed', from: ymd(5), to: ymd(1) } } })).status === 400);
r = await call('/admin/document-categories', { method: 'POST', token: H, body: { name: `Staj Defteri ${stamp}`, initiator: 'student', window: { type: 'fixed', from: ymd(-1), to: ymd(1) }, fields: [{ key: 'firma', label: 'Firma', type: 'text', required: true }, { key: 'donem', label: 'Staj dönemi', type: 'select', required: true, options: ['Yaz', 'Kış'] }, { key: 'baslangic', label: 'Başlangıç', type: 'date' }], allowedTypes: ['application/pdf'], maxSizeMB: 1 } });
check('başkan kategori ekler (sabit aralık, zorunlu alanlar, yalnız PDF, 1 MB)', r.status === 201 && r.data.category.window.open === true);
const staj = r.data.category._id;
r = await call('/admin/document-categories', { method: 'POST', token: H, body: { name: `Kapalı ${stamp}`, initiator: 'student', window: { type: 'fixed', from: ymd(3), to: ymd(9) } } });
const closed = r.data.category._id;
check('danışman ve öğrenci kategori düzenleyemez (403)', (await call('/admin/document-categories', { token: A })).status === 403 && (await call('/admin/document-categories', { token: S1 })).status === 403);

section('Yükleme dönemleri');
r = await call('/students/me/submissions', { token: S1 });
const center = Object.fromEntries(r.data.categories.map((c) => [String(c._id), c]));
check('öğrenci açık ve kapalı kategorileri görür', center[staj]?.open === true && center[closed]?.open === false && center[cat.is_basvuru_formu._id]?.open === false);
check('dönem dışında yükleme 403 ve dönem bilgisi', await (async () => { const x = await upload(S1, { categoryId: closed }); return x.status === 403 && /Yükleme dönemi/.test(x.data.message); })());
const firstWeekOpen = center[cat.ders_kayit_formu._id].window.open;
r = await upload(S1, { categoryId: cat.ders_kayit_formu._id });
check('Ders Kayıt Formu yalnızca dönemin ilk haftasında (bugüne göre doğru sonuç)', firstWeekOpen ? r.status === 201 : r.status === 403);
check('danışman talebi gerektiren kategoriye talepsiz yükleme 403', (await upload(S1, { categoryId: cat.is_basvuru_formu._id, fieldValues: { kurum: 'ABC' } })).status === 403);

section('Alanlar ve dosya denetimi');
check('zorunlu alan eksik 400', (await upload(S1, { categoryId: staj, fieldValues: { firma: 'ABC' } })).status === 400);
check('listede olmayan seçim 400; bilinmeyen alan 400; bozuk tarih 400', (await upload(S1, { categoryId: staj, fieldValues: { firma: 'ABC', donem: 'Bahar' } })).status === 400 && (await upload(S1, { categoryId: staj, fieldValues: { firma: 'ABC', donem: 'Yaz', gizli: 'x' } })).status === 400 && (await upload(S1, { categoryId: staj, fieldValues: { firma: 'ABC', donem: 'Yaz', baslangic: '15.07.2026' } })).status === 400);
check('".pdf" uzantılı çalıştırılabilir dosya reddedilir (içerik denetimi)', (await upload(S1, { categoryId: staj, filename: 'belge.pdf', data: EXE, fieldValues: { firma: 'ABC', donem: 'Yaz' } })).status === 400);
const png = Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), Buffer.alloc(100)]).toString('base64');
check('kategoride izin verilmeyen tür (PNG) 400', (await upload(S1, { categoryId: staj, data: png, fieldValues: { firma: 'ABC', donem: 'Yaz' } })).status === 400);
const big = Buffer.concat([Buffer.from('%PDF-1.4\n'), Buffer.alloc(1024 * 1024 + 10, 0x20)]).toString('base64');
check('boyut sınırı (1 MB) 413', (await upload(S1, { categoryId: staj, data: big, fieldValues: { firma: 'ABC', donem: 'Yaz' } })).status === 413);
r = await upload(S1, { categoryId: staj, filename: '../../etc/pa<ss>wd.pdf', fieldValues: { firma: 'ABC Ltd', donem: 'Yaz', baslangic: '2026-07-15' } });
check('geçerli yükleme 201; dosya adı temizlenir; dönem yazılır', JSON.stringify(r.data).slice(0, 300) && r.status === 201 && !/[/<>]/.test(r.data.submission.filename) && /Güz|Bahar|Yaz/.test(r.data.submission.term) && r.data.submission.status === 'pending', r.data);
const sub1 = r.data.submission._id;
check('danışmana bildirim', (await d.collection('notifications').countDocuments({ recipient: advisor._id, type: 'doc_submitted' })) >= 1);

section('Görünürlük');
const file = async (path, token) => { const x = await fetch(`${B}${path}`, { headers: { Authorization: `Bearer ${token}` } }); return { status: x.status, cd: x.headers.get('content-disposition'), type: x.headers.get('content-type'), nosniff: x.headers.get('x-content-type-options'), data: Buffer.from(await x.arrayBuffer()) }; };
let f = await file(`/students/me/submissions/${sub1}/file`, S1);
check('öğrenci kendi belgesini indirir (attachment, nosniff)', f.status === 200 && /^attachment/.test(f.cd) && f.nosniff === 'nosniff' && f.data.subarray(0, 5).toString() === '%PDF-');
check('başka öğrenci göremez (404)', (await file(`/students/me/submissions/${sub1}/file`, S2)).status === 404 && !JSON.stringify((await call('/students/me/submissions', { token: S2 })).data).includes(sub1));
f = await file(`/danisman/documents/${sub1}/file`, A);
check('danışmanı indirir; indirme işlem kaydına', f.status === 200 && /^attachment/.test(f.cd) && (await d.collection('auditlogs').countDocuments({ action: 'document.download', targetId: oid(sub1) })) >= 1);
check('başka danışman göremez (404) ve listesinde yok', (await file(`/danisman/documents/${sub1}/file`, X)).status === 404 && !JSON.stringify((await call('/danisman/documents', { token: X })).data).includes(sub1));
check('bölüm başkanı belge içeriğine erişemez (403)', (await file(`/danisman/documents/${sub1}/file`, H)).status === 403);
r = await call(`/danisman/documents?category=${staj}&status=pending`, { token: A });
check('danışman kategori ve duruma göre süzer', r.status === 200 && r.data.submissions.some((s) => s._id === sub1 && s.student.name === s1.name && s.fieldValues.firma === 'ABC Ltd'));

section('İnceleme ve geri çekme');
check('reddederken neden zorunlu (400)', (await call(`/danisman/documents/${sub1}/review`, { method: 'POST', token: A, body: { status: 'rejected' } })).status === 400);
r = await call(`/danisman/documents/${sub1}/review`, { method: 'POST', token: A, body: { status: 'approved', note: 'Uygun' } });
check('danışman onaylar; geçmişe yazılır; öğrenciye bildirim', r.status === 200 && r.data.submission.status === 'approved' && r.data.submission.history.map((h) => h.status).join() === 'submitted,approved' && (await d.collection('notifications').countDocuments({ recipient: s1._id, type: 'doc_reviewed' })) === 1);
check('başka danışman inceleyemez (404)', (await call(`/danisman/documents/${sub1}/review`, { method: 'POST', token: X, body: { status: 'reviewed' } })).status === 404);
check('incelenmiş belge geri çekilemez (409)', (await call(`/students/me/submissions/${sub1}/withdraw`, { method: 'POST', token: S1 })).status === 409);
r = await upload(S1, { categoryId: staj, fieldValues: { firma: 'XYZ', donem: 'Kış' } });
const sub2 = r.data.submission._id;
check('incelenmemiş belge geri çekilir; kayıt silinmez; danışman listesinden düşer', (await call(`/students/me/submissions/${sub2}/withdraw`, { method: 'POST', token: S1 })).status === 200 && (await d.collection('documentsubmissions').countDocuments({ _id: oid(sub2) })) === 1 && !JSON.stringify((await call('/danisman/documents', { token: A })).data).includes(sub2));

section('Danışman belge talebi');
check('yalnızca öğrencinin başlattığı kategori talep edilemez (400)', (await call('/danisman/documents/requests', { method: 'POST', token: A, body: { categoryId: cat.diger._id, studentIds: [String(s1._id)], from: ymd(0), to: ymd(3) } })).status === 400);
check('başka danışmanın öğrencisinden talep edilemez (403)', (await call('/danisman/documents/requests', { method: 'POST', token: A, body: { categoryId: cat.is_basvuru_formu._id, studentIds: [String(s3._id)], from: ymd(0), to: ymd(3) } })).status === 403);
check('geçmiş bitiş tarihi 400', (await call('/danisman/documents/requests', { method: 'POST', token: A, body: { categoryId: cat.is_basvuru_formu._id, studentIds: [String(s1._id)], from: ymd(-5), to: ymd(-2) } })).status === 400);
r = await call('/danisman/documents/requests', { method: 'POST', token: A, body: { categoryId: cat.is_basvuru_formu._id, studentIds: [String(s1._id)], from: ymd(0), to: ymd(3), note: 'Staj için' } });
check('talep oluşturulur; öğrenciye bildirim', r.status === 201 && (await d.collection('notifications').countDocuments({ recipient: s1._id, type: 'document_requested' })) === 1);
const req1 = r.data.request._id;
r = await call('/students/me/submissions', { token: S1 });
const job = r.data.categories.find((c) => c.key === 'is_basvuru_formu');
check('talep edilen öğrencide kategori açılır ve talep görünür', job.open === true && job.requests.some((x) => x._id === req1 && x.note === 'Staj için'));
check('talepte olmayan öğrencide kapalı; o talebi kullanamaz (404)', !(await call('/students/me/submissions', { token: S2 })).data.categories.find((c) => c.key === 'is_basvuru_formu').open && (await upload(S2, { categoryId: cat.is_basvuru_formu._id, requestId: req1, fieldValues: { kurum: 'X' } })).status === 404);
r = await upload(S1, { categoryId: cat.is_basvuru_formu._id, requestId: req1, fieldValues: { kurum: 'ABC A.Ş.' } });
check('talep süresi içinde yükleme 201', r.status === 201 && String(r.data.submission.request) === req1);
r = await call('/danisman/documents/requests', { token: A });
check('talep listesinde gönderen sayısı', r.data.requests.find((x) => x._id === req1)?.submitted === 1);
await call(`/danisman/documents/requests/${req1}/close`, { method: 'POST', token: A });
check('kapatılan talepten sonra yükleme 403', (await upload(S1, { categoryId: cat.is_basvuru_formu._id, requestId: req1, fieldValues: { kurum: 'X' } })).status === 403);
const future = await call('/danisman/documents/requests', { method: 'POST', token: A, body: { categoryId: cat.is_basvuru_formu._id, studentIds: [String(s2._id)], from: ymd(2), to: ymd(4) } });
check('henüz başlamamış talep süresinde yükleme 403', (await upload(S2, { categoryId: cat.is_basvuru_formu._id, requestId: future.data.request._id, fieldValues: { kurum: 'X' } })).status === 403);

section('Yetki');
check('oturumsuz 401', (await call('/students/me/submissions')).status === 401 && (await call('/danisman/documents')).status === 401);
check('öğrenci danışman uçlarına erişemez (403)', (await call('/danisman/documents', { token: S1 })).status === 403);
check('danışman öğrenci yükleme ucunu kullanamaz (403)', (await upload(A, { categoryId: staj })).status === 403);
check('silme yok (405)', (await call(`/students/me/submissions/${sub1}`, { method: 'DELETE', token: S1 })).status === 405);
check('eski "studentdocuments" koleksiyonuna yazılmadı', (await d.collection('studentdocuments').countDocuments({ student: s1._id })) === 0);

await summary();
