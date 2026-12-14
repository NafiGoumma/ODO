// Yönetici "Tüm Öğrenciler": arama, beş süzgeç, sayfalama, toplu seçim, Excel, danışmanın değiştirilemediği,
// öğrenci dosyası (Bilgi Formu görünürlüğü) ve yetki alanı.
import zlib from 'node:zlib';
import { B, call, check, db, login, section, setLifecycle, summary, unassign, headLogin, HEAD } from './lib.mjs';

const A = await headLogin();
const D = await login('danisman@ods.edu.tr');
const S = await login('ogrenci2@ods.edu.tr');
const d = await db();
const col = (n) => d.collection(n);
const user = (email) => col('users').findOne({ email });
const students = async () => col('users').find({ role: 'ogrenci', department: (await user(HEAD)).department }).toArray();
const q = (params = {}) => new URLSearchParams(params).toString();
const list = (params = {}, token = A) => call(`/admin/directory?${q(params)}`, { token });
const selection = async (params = {}, token = A) => (await call(`/admin/directory/selection?${q(params)}`, { token })).data.students;
const post = async (path, body, token = A) => {
  const r = await fetch(B + path, { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` }, body: JSON.stringify(body) });
  const data = Buffer.from(await r.arrayBuffer());
  return { status: r.status, data, headers: r.headers, json: () => JSON.parse(data.toString('utf8')) };
};
const exporting = (body, token) => post('/admin/directory/export.xlsx', body, token);
const change = async (ids, advisorId, token = A) => {
  const r = await post('/admin/directory/advisor', { ids, advisorId }, token);
  return { status: r.status, data: r.status === 404 ? {} : r.json() };
};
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
const ids = (rows) => rows.map((s) => s._id).sort().join();
const fromDb = (rows) => rows.map((s) => String(s._id)).sort().join();

const all = await students();
const advisor = await user('danisman@ods.edu.tr');
const head = await user(HEAD);

section('Yetki ve liste');
for (const path of ['/admin/directory', '/admin/directory/options', '/admin/directory/selection', `/admin/directory/${all[0]._id}`]) {
  check(`${path.replace(String(all[0]._id), ':id')}: oturumsuz 401, danışman ve öğrenci 403`, (await call(path)).status === 401 && (await call(path, { token: D })).status === 403 && (await call(path, { token: S })).status === 403);
}
check('danışman ve öğrenci Excel alamaz', (await exporting({ scope: 'all', columns: ['name'] }, D)).status === 403 && (await exporting({ scope: 'all', columns: ['name'] }, S)).status === 403);
let r = await list();
check('toplam bütün kayıtlı öğrencilerdir; sayfada 10', r.status === 200 && r.data.total === all.length && r.data.matched === all.length && r.data.students.length === 10 && r.data.pages === Math.ceil(all.length / 10), [r.data.total, all.length]);
const row = r.data.students[0];
check('satırda tablo alanları vardır; hassas veri yoktur (GANO ve AKTS Adım 44; uyruk Adım 54)', Object.keys(row).sort().join() === '_id,advisor,classYear,department,ects,faculty,form,gpa,name,nationality,status,studentNo', Object.keys(row));
const names = [];
for (let page = 1; page <= r.data.pages; page++) names.push(...(await list({ page })).data.students);
check('sayfalar birlikte bütün öğrencileri verir, ada göre sıralı', ids(names) === fromDb(all) && names.every((s, i) => !i || names[i - 1].name.localeCompare(s.name, 'tr') <= 0));
check('sayfa boyutu 20 ve 50; başka değer reddedilir', (await list({ limit: 20 })).data.students.length === Math.min(20, all.length) && (await list({ limit: 50 })).data.students.length === Math.min(50, all.length) && (await list({ limit: 15 })).status === 400);

section('Arama');
const target = await user('ogrenci2@ods.edu.tr');
const [first, last] = [target.name.split(' ')[0], target.name.split(' ').at(-1)];
check('ad parçasıyla (sözcüğün ortasından)', (await selection({ q: first.slice(1) })).some((s) => s._id === String(target._id)), first.slice(1));
check('soyadla, Türkçe harf yazılmadan', (await selection({ q: last.toLocaleLowerCase('tr-TR').replace(/ş/g, 's').replace(/ç/g, 'c').replace(/ı/g, 'i') })).some((s) => s._id === String(target._id)), last);
check('öğrenci numarasının parçasıyla', (await selection({ q: target.studentNo.slice(2) })).some((s) => s._id === String(target._id)));
check('iki sözcük birlikte daraltır', (await selection({ q: `${first} ${last}` })).every((s) => s.name.includes(first) && s.name.includes(last)));
check('eşleşme yoksa boş liste', (await list({ q: 'qqzzxx' })).data.matched === 0);
check('özel karakterli arama hata vermez', (await list({ q: '.*(+[' })).status === 200);

section('Beş süzgeç');
const done = new Set((await col('studentprofiles').distinct('student', { 'form.submittedAt': { $ne: null } })).map(String));
check('Bölüm', ids(await selection({ department: String(advisor.department) })) === fromDb(all.filter((s) => String(s.department) === String(advisor.department))));
check('Sınıf', ids(await selection({ classYear: 4 })) === fromDb(all.filter((s) => s.classYear === 4)));
check('Danışman', ids(await selection({ advisor: String(advisor._id) })) === fromDb(all.filter((s) => String(s.danisman) === String(advisor._id))));
check('"Atanmamış" süzgeci yoktur', (await list({ advisor: 'none' })).status === 400);
check('Bilgi Formu: Tamamlandı ve Eksik', ids(await selection({ form: 'complete' })) === fromDb(all.filter((s) => done.has(String(s._id)))) && ids(await selection({ form: 'incomplete' })) === fromDb(all.filter((s) => !done.has(String(s._id)))));
const combo = { department: String(advisor.department), classYear: 4, advisor: String(advisor._id), form: 'complete', q: 'a' };
const expected = all.filter((s) => String(s.department) === String(advisor.department) && s.classYear === 4 && String(s.danisman) === String(advisor._id) && done.has(String(s._id)) && s.search?.nameTokens.some((t) => t.includes('a')));
check('arama ve süzgeçler birlikte', ids(await selection(combo)) === fromDb(expected), expected.length);
const graduate = all.find((s) => String(s.department) === String(advisor.department) && String(s.danisman) !== String(advisor._id));
await setLifecycle(graduate._id, 'graduated');
await unassign(graduate._id); // mezunun etkin danışmanlığı yoktur
check('Kayıt Durumu: Mezun ve Aktif', ids(await selection({ status: 'graduated' })) === String(graduate._id) && (await selection({ status: 'active' })).length === all.length - 1 && (await selection({ status: 'archived' })).length === 0);
// Adım 47: mezunlar Mezun Arşivi'ndedir; varsayılan listede yok, "Kayıt Durumu: Mezun" süzgeciyle görülür
check('mezun öğrenci varsayılan listede yok; süzgeçle durumu yazılı görülür', (await list()).data.total === all.length - 1 && (await list({ status: 'graduated' })).data.students[0].status === 'graduated');
check('geçersiz süzgeç değeri → 400', (await list({ status: 'x' })).status === 400 && (await list({ department: 'abc' })).status === 400 && (await list({ unknown: '1' })).status === 400);
const options = (await call('/admin/directory/options', { token: A })).data;
check('süzgeç listeleri veritabanından', options.departments.length === new Set(all.map((s) => String(s.department))).size && options.classYears.join() === [...new Set(all.map((s) => s.classYear).filter(Boolean))].sort().join() && options.advisors.length === (await col('users').countDocuments({ role: 'danisman', department: head.department })) && options.statuses.graduated === 'Mezun');

section('Excel');
const exportsBefore = await col('auditlogs').countDocuments({ action: 'export.students' });
const picked = (await list()).data.students.slice(0, 3);
r = await exporting({ scope: 'selected', ids: picked.map((s) => s._id), columns: ['studentNo', 'name', 'form'] });
let t = sheet(r.data);
check('seçilenler: yalnızca seçili sütunlar ve öğrenciler', r.status === 200 && t.length === 4 && t[0].join() === 'Öğrenci Adı,Öğrenci No,Bilgi Formu' && picked.every((s, i) => t[i + 1][0] === s.name && t[i + 1][1] === s.studentNo), t);
r = await exporting({ scope: 'filtered', filters: { advisor: String(advisor._id) }, columns: ['name', 'advisor', 'status'] });
t = sheet(r.data);
const own = all.filter((s) => String(s.danisman) === String(advisor._id)).length;
check('filtrelenen: süzgece uyan hepsi', own > 0 && t.length === own + 1 && t.slice(1).every((x) => x[1] === advisor.name) && r.headers.get('x-row-count') === String(own), t.length);
r = await exporting({ scope: 'all', filters: { advisor: String(advisor._id) }, columns: ['name', 'studentNo', 'department', 'classYear', 'advisor', 'form', 'status'] });
t = sheet(r.data);
check('tümü: süzgeç yok sayılır (mezun hariç); yedi sütun', t.length === all.length && t[0].length === 7 && t[0].at(-1) === 'Kayıt Durumu', [t.length, t[0]]);
check('hassas sütun istenemez; boş seçim ve boş sütun reddedilir', (await exporting({ scope: 'all', columns: ['phone'] })).status === 400 && (await exporting({ scope: 'selected', ids: [], columns: ['name'] })).status === 400 && (await exporting({ scope: 'all', columns: [] })).status === 400);
check('her aktarım İşlem Geçmişi’ne yazılır', (await col('auditlogs').countDocuments({ action: 'export.students' })) === exportsBefore + 3 && (await call('/admin/home', { token: A })).data.activity[0].title === 'Excel’e Aktarıldı');

section('Danışman yöneticide değiştirilemez (üniversite sisteminden gelir)');
const assignmentsBefore = await col('advisorassignments').countDocuments({});
const someone = await col('users').findOne({ role: 'ogrenci', isActive: { $ne: false }, danisman: { $ne: null } });
const other = await col('users').findOne({ role: 'danisman', _id: { $ne: someone.danisman } });
check('toplu danışman değiştirme ucu yok', (await change([String(someone._id)], String(other._id))).status === 404);
check('Danışman Atama uçları yok', (await call('/admin/assignment/advisors', { token: A })).status === 404 && (await post('/admin/assignment/apply', { changes: [] })).status === 404);
check('atama kayıtları değişmedi', (await col('advisorassignments').countDocuments({})) === assignmentsBefore && String((await col('users').findOne({ _id: someone._id })).danisman) === String(someone.danisman));

section('Öğrenci dosyası ve Bilgi Formu');
const submitted = all.find((s) => done.has(String(s._id)) && String(s._id) !== String(graduate._id));
const views = () => col('auditlogs').countDocuments({ action: 'form.view', targetId: submitted._id });
r = await call(`/admin/directory/${submitted._id}`, { token: A });
const saved = (await col('studentprofiles').findOne({ student: submitted._id })).form;
check('bölüm başkanı formu tam görür (sağlık ve veli telefonu dâhil)', r.status === 200 && r.data.form.status === 'complete' && r.data.form.answers.personal.health === saved.personal.health && r.data.form.answers.family?.mother?.phone === saved.family?.mother?.phone && r.data.form.missing.length === 0);
check('form görüntüleme denetim kaydına yazılır', (await views()) === 1);
check('dosyada şifre, belge ve arama alanı yok', !/password|"search"|documents/.test(JSON.stringify(r.data)));
check('danışman geçmişi dosyada', Array.isArray(r.data.assignments));
const blank = all.find((s) => !done.has(String(s._id)));
r = await call(`/admin/directory/${blank._id}`, { token: A });
check('eksik formda tamamlanmayan alanlar adım adım', r.data.form.status === 'incomplete' && r.data.form.missing.length > 0 && r.data.form.missing.every((m) => m.step && m.label), r.data.form.missing.length);
check('olmayan ve geçersiz kimlik', (await call('/admin/directory/0123456789abcdef01234567', { token: A })).status === 404 && (await call('/admin/directory/abc', { token: A })).status === 400);
check('formu veren başka yönetim ucu yoktur', (await call(`/admin/students/${submitted._id}`, { token: A })).status === 404);

section('Yetki alanı (başka bölüm)');
const everyone = await col('users').find({ role: 'ogrenci' }).toArray();
const out = everyone.find((s) => String(s.department) !== String(head.department) && s.isActive !== false);
check('liste yalnızca kendi bölümü (mezun hariç); üniversite toplamından küçük', (await list()).data.total === (await students()).filter((s) => s.lifecycle?.status !== 'graduated').length && (await students()).length < everyone.length);
check('başka bölüm süzgeci sonuç vermez', (await list({ department: String(out.department) })).data.matched === 0);
check('başka bölümün öğrenci dosyası açılamaz', (await call(`/admin/directory/${out._id}`, { token: A })).status === 404);
check('başka bölümden öğrenci aktarılamaz', (await exporting({ scope: 'selected', ids: [String(out._id)], columns: ['name'] }, A)).status === 404);

section('Resmî Bilgi Formu (yönetici)');
const formOf = async (id, token, query = '') => {
  const r = await fetch(`${B}/admin/directory/${id}/form.pdf${query}`, { headers: token ? { Authorization: `Bearer ${token}` } : {} });
  const data = Buffer.from(await r.arrayBuffer());
  return { status: r.status, pdf: data.subarray(0, 5).toString() === '%PDF-', size: data.length, state: r.headers.get('x-form-status'), cache: r.headers.get('cache-control') };
};
const fresh = await students();
const formStudent = fresh.find((s) => done.has(String(s._id)) && s.isActive !== false);
await col('users').updateOne({ _id: formStudent._id }, { $unset: { privacyNotice: '' } });
const viewsBefore = await col('auditlogs').countDocuments({ action: 'form.view', targetId: formStudent._id });
let f = await formOf(formStudent._id, A);
check('bölüm başkanı kendi bölümünün öğrencisinin resmî formunu görür', f.status === 200 && f.pdf && ['complete', 'incomplete'].includes(f.state) && f.cache === 'no-store', f);
const advisorCopy = await fetch(`${B}/danisman/my-students/${formStudent._id}/form.pdf`, { headers: { Authorization: `Bearer ${await login((await col('users').findOne({ _id: formStudent.danisman })).email)}` } });
check('danışmanın gördüğü belgeyle aynı boyutta (aynı içerik)', Math.abs((await advisorCopy.arrayBuffer()).byteLength - f.size) < 40, f.size);
check('görüntüleme denetim kaydına yazılır', (await col('auditlogs').countDocuments({ action: 'form.view', targetId: formStudent._id })) > viewsBefore);
check('başka bölümün öğrencisi 404', (await formOf(out._id, A)).status === 404);
check('yazdırma tamam ve eksik formda açık (uyarı arayüzde ve kâğıtta)', (await formOf(formStudent._id, A, '?mode=print')).status === 200);
check('danışman ve öğrenci yönetici ucunu kullanamaz; oturumsuz 401; geçersiz kimlik 400', (await formOf(formStudent._id, D)).status === 403 && (await formOf(formStudent._id, S)).status === 403 && (await formOf(formStudent._id)).status === 401 && (await formOf('abc', A)).status === 400);
check('aynı kişi danışman olarak girdiğinde yönetici uçları kapalıdır', (await call('/admin/directory', { token: await login(HEAD) })).status === 403);

await summary();
