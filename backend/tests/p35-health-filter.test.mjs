// "Engel durumu" ve "Kan grubu" süzgeçleri: danışman ve bölüm başkanı kendi kapsamında; Excel yalnızca süzülenleri içerir.
import { call, check, db, login, section, summary, headLogin } from './lib.mjs';

const T = await login('danisman@ods.edu.tr');
const A = await headLogin();
const d = await db();
const col = (n) => d.collection(n);
const advisor = await col('users').findOne({ email: 'danisman@ods.edu.tr' });
const head = await col('users').findOne({ email: 'bolumbaskani@ods.edu.tr' });
const mine = await col('users').find({ role: 'ogrenci', danisman: advisor._id, isActive: { $ne: false } }).toArray();
const dept = await col('users').find({ role: 'ogrenci', department: head.headOfDepartment }).toArray();

// Bilinen veri: herkes engelsiz ve A Rh+; iki öğrenci farklı
await col('studentprofiles').updateMany({}, { $set: { 'form.personal.disability': 'none', 'form.personal.bloodType': 'a_pos' } });
const [x, y] = mine;
for (const [s, disability, bloodType] of [[x, 'with_report', 'ab_neg'], [y, 'without_report', 'a_pos']]) {
  await col('studentprofiles').updateOne({ student: s._id }, { $set: { 'form.personal.disability': disability, 'form.personal.bloodType': bloodType } }, { upsert: true });
}
const ids = (list) => list.map((s) => String(s._id)).sort().join();

section('Danışman');
const sel = async (q) => (await call(`/danisman/my-students/selection?${q}`, { token: T })).data.students || [];
check('engelli (tümü): raporlu ve raporsuz', ids(await sel('disability=any')) === ids([x, y]));
check('engelli (raporlu)', ids(await sel('disability=with_report')) === ids([x]));
check('kan grubu', ids(await sel('bloodType=ab_neg')) === ids([x]));
check('iki süzgeç birlikte', (await sel('disability=without_report&bloodType=ab_neg')).length === 0);
check('liste sayısı süzgece uyar', (await call('/danisman/my-students?disability=any', { token: T })).data.matched === 2);
check('geçersiz değer → 400', (await call('/danisman/my-students?bloodType=zzz', { token: T })).status === 400);

section('Bölüm başkanı');
const profiles = await col('studentprofiles').find({ 'form.personal.disability': { $in: ['with_report', 'without_report'] } }).toArray();
const expected = dept.filter((s) => profiles.some((p) => String(p.student) === String(s._id)));
let r = await call('/admin/directory/selection?disability=any', { token: A });
check('yalnızca kendi bölümünün engelli öğrencileri', r.status === 200 && ids(r.data.students) === ids(expected), r.data);
const exportRows = async (filters) => Number((await fetch(`${process.env.API_URL || 'http://127.0.0.1:5055/api'}/admin/directory/export.xlsx`, { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${A}` }, body: JSON.stringify({ scope: 'filtered', filters, columns: ['name'] }) })).headers.get('x-row-count'));
check('Excel (filtrelenen) yalnızca süzülenleri içerir', (await exportRows({ disability: 'any' })) === expected.length && expected.length < dept.length);
r = await call('/admin/directory?bloodType=ab_neg', { token: A });
check('kan grubu süzgeci', r.data.matched === dept.filter((s) => String(s._id) === String(x._id)).length, r.data);

await summary();
