// Yönetici "Danışmanlar": liste, arama, öğrenci sayıları, ayrıntı, yetki alanı ve salt okunurluk.
import { call, check, db, login, section, setLifecycle, summary, headLogin, HEAD } from './lib.mjs';

const A = await headLogin();
const D = await login('danisman@ods.edu.tr');
const S = await login('ogrenci@ods.edu.tr');
const d = await db();
const col = (n) => d.collection(n);
const user = (email) => col('users').findOne({ email });
const list = (query = '', token = A) => call(`/admin/advisor-directory${query}`, { token });
const head = await user(HEAD);
const advisors = await col('users').find({ role: 'danisman', department: head.department }).toArray();
const everyone = await col('users').find({ role: 'danisman' }).toArray();
const countOf = (id) => col('users').countDocuments({ role: 'ogrenci', danisman: id });
const advisor = await user('danisman@ods.edu.tr');

section('Yetki ve liste');
check('oturumsuz 401', (await call('/admin/advisor-directory')).status === 401 && (await call(`/admin/advisor-directory/${advisor._id}`)).status === 401);
check('danışman ve öğrenci 403', (await list('', D)).status === 403 && (await list('', S)).status === 403 && (await call(`/admin/advisor-directory/${advisor._id}`, { token: S })).status === 403);
let r = await list();
check('yalnızca bölümün danışmanları; toplam sayı', r.status === 200 && r.data.total === advisors.length && r.data.advisors.length === Math.min(20, advisors.length), [r.data.total, advisors.length]);
check('satırda yalnızca tablo alanları', Object.keys(r.data.advisors[0]).sort().join() === '_id,department,faculty,name,status,statusLabel,studentCount', Object.keys(r.data.advisors[0]));
let same = true;
for (const a of r.data.advisors) if (a.studentCount !== (await countOf(advisors.find((x) => String(x._id) === a._id)._id))) same = false;
check('öğrenci sayıları veritabanıyla aynı', same);
const mine = r.data.advisors.find((a) => a._id === String(advisor._id));
check('sayı, Tüm Öğrenciler’de danışman süzgeciyle aynı', mine.studentCount === (await call(`/admin/directory?advisor=${advisor._id}`, { token: A })).data.matched && mine.studentCount > 0, mine.studentCount);
check('ada göre sıralı', r.data.advisors.every((a, i, all) => !i || all[i - 1].name.localeCompare(a.name, 'tr') <= 0));

section('Arama');
const surname = advisor.name.split(' ').at(-1);
r = await list(`?q=${encodeURIComponent(surname.slice(1))}`);
check('soyadın parçasıyla', r.data.advisors.some((a) => a._id === String(advisor._id)) && r.data.matched < r.data.total, r.data.matched);
check('Türkçe harf yazılmadan', (await list('?q=yilmaz')).data.advisors.some((a) => a.name.includes('Yılmaz')));
check('e-postayla aranmaz', (await list(`?q=${encodeURIComponent('danisman@ods')}`)).data.matched === 0);
check('eşleşme yoksa boş; toplam değişmez', (await list('?q=qqzz')).data.matched === 0 && (await list('?q=qqzz')).data.total === advisors.length);
check('bilinmeyen parametre → 400', (await list('?role=admin')).status === 400);

section('Ayrıntı');
await col('users').updateOne({ _id: advisor._id }, { $set: { phone: '0332 000 00 00' } });
r = await call(`/admin/advisor-directory/${advisor._id}`, { token: A });
check('ad, e-posta, telefon, bölüm, durum ve öğrenci sayısı', r.status === 200 && r.data.advisor.email === advisor.email && r.data.advisor.phone === '0332 000 00 00' && r.data.advisor.department && r.data.advisor.statusLabel === 'Aktif' && r.data.studentCount === mine.studentCount, r.data);
check('parola ve yetki bilgisi gönderilmez', !/password|sensitiveAccess|privacyNotice|"role"/.test(JSON.stringify(r.data)));
check('öğrenci kimliğiyle açılmaz', (await call(`/admin/advisor-directory/${(await user('ogrenci@ods.edu.tr'))._id}`, { token: A })).status === 404);
check('olmayan 404, geçersiz 400', (await call('/admin/advisor-directory/0123456789abcdef01234567', { token: A })).status === 404 && (await call('/admin/advisor-directory/abc', { token: A })).status === 400);
for (const method of ['POST', 'PUT', 'PATCH', 'DELETE']) {
  const status = (await call(`/admin/advisor-directory/${advisor._id}`, { method, token: A, body: { name: 'x' } })).status;
  check(`${method} ucu yoktur`, status === 404 || status === 405, status);
}

section('Pasif danışman');
const victim = advisors.find((a) => String(a._id) !== String(advisor._id) && String(a._id) !== String(head._id));
await col('users').updateMany({ role: 'ogrenci', danisman: victim._id }, { $set: { danisman: null } });
await setLifecycle(victim._id, 'inactive');
const after = (await list()).data;
check('pasif danışman listede durumuyla ve sonda görünür', after.total === advisors.length && after.active === advisors.length - 1 && after.advisors.at(-1)._id === String(victim._id) && after.advisors.at(-1).statusLabel === 'Pasif', after.advisors.at(-1));

section('Yetki alanı (başka bölüm)');
const outside = everyone.find((a) => String(a.department) !== String(head.department));
check('bölüm dışı danışman listede yok ve açılamaz', advisors.length < everyone.length && (await call(`/admin/advisor-directory/${outside._id}`, { token: A })).status === 404);

await summary();
