// Öğrenci Ana Sayfa: kimlik, bilgi formu durumu, güncel danışman, en yakın üç randevu ve yetkiler.
import { assignAdvisor, call, check, db, login, section, summary, unassign, headLogin } from './lib.mjs';


const S = await login('ogrenci@ods.edu.tr');
const S3 = await login('ogrenci3@ods.edu.tr');
// Danışmanı olmayan (kural dışı kalmış) kayıtta da ekranlar bozulmamalı
await unassign((await (await db()).collection('users').findOne({ email: 'ogrenci3@ods.edu.tr' }))._id);
const D = await login('danisman@ods.edu.tr');
const A = await headLogin();
const d = await db();
const col = (n) => d.collection(n);
const user = (email) => col('users').findOne({ email });
const ali = await user('ogrenci@ods.edu.tr');
const elif = await user('ogrenci2@ods.edu.tr');
const advisor = await user('danisman@ods.edu.tr');
const second = await user('danisman2@ods.edu.tr');
const home = async (token = S) => call('/students/me/home', { token });

section('Öğrenci bilgileri ve danışman');
let r = await home();
const dep = await col('departments').findOne({ _id: ali.department });
check('ad, numara, bölüm ve sınıf hesap kaydından', r.status === 200 && r.data.student.name === ali.name && r.data.student.studentNo === ali.studentNo && r.data.student.department === dep.name && r.data.student.classYear === ali.classYear, r.data.student);
const snap = await col('academicsnapshots').find({ student: ali._id }).sort({ term: -1, syncedAt: -1 }).limit(1).next();
check('Adım 54: uyruk (hesap kaydından)', r.data.student.nationality === (ali.nationality || ''));
check('Adım 49: GANO ve toplam AKTS (son akademik kayıttan)', r.data.student.gpa === (snap?.gpa ?? null) && r.data.student.ects === (snap?.ectsCompleted ?? null), [r.data.student.gpa, r.data.student.ects, snap?.gpa]);
check('güncel danışman: ad, bölüm, e-posta ve telefon', r.data.advisor.name === advisor.name && r.data.advisor.email === advisor.email && Boolean(r.data.advisor.department) && r.data.advisor.phone === advisor.phone && /^0332/.test(advisor.phone), r.data.advisor);
check('yanıtta parola, gelir, form içeriği ya da özel not yok', !/password|familyIncome|privateNote|specialStatus|"search"/.test(JSON.stringify(r.data)));
await col('users').updateOne({ _id: advisor._id }, { $unset: { phone: 1 } });
check('telefonu olmayan danışman: boş değer', (await home()).data.advisor.phone === '');
await col('users').updateOne({ _id: advisor._id }, { $set: { phone: advisor.phone } });
let change = await assignAdvisor(A, ali._id, second._id);
check('danışman değişince ana sayfa yeni danışmanı gösterir', change.status === 200 && (await home()).data.advisor.name === second.name);
await unassign(ali._id);
check('danışmanı olmayan öğrenci: boş', (await home()).data.advisor === null);
await assignAdvisor(A, ali._id, advisor._id);
await col('users').updateOne({ _id: advisor._id }, { $set: { isActive: false } });
check('pasif danışman gösterilmez', (await col('users').findOne({ _id: advisor._id })).isActive === false && (await home()).data.advisor === null);
await col('users').updateOne({ _id: advisor._id }, { $set: { isActive: true } });

section('Bilgi formu durumu');
const profile = await col('studentprofiles').findOne({ student: ali._id });
const expected = (p) => (p?.form?.submittedAt ? 'complete' : p?.form ? 'incomplete' : 'not_started');
check('veritabanındaki profille aynı', (await home()).data.form.status === expected(profile), [(await home()).data.form.status, Boolean(profile?.form)]);
await col('studentprofiles').updateOne({ student: ali._id }, { $unset: { 'form.submittedAt': 1 } });
check('gönderilmemiş (taslak) form → eksik', (await home()).data.form.status === 'incomplete');
check('danışman sayfasında da eksik', (await call('/danisman/my-students/selection?form=incomplete', { token: D })).data.students.some((s) => s._id === String(ali._id)));
await col('studentprofiles').updateOne({ student: ali._id }, { $set: { 'form.submittedAt': new Date() } });
check('gönderilmiş form → tamamlandı', (await home()).data.form.status === 'complete');
check('danışman sayfasındaki sayımla aynı kural', (await call('/danisman/my-students/selection?form=complete', { token: D })).data.students.some((s) => s._id === String(ali._id)));
check('formu hiç olmayan → başlanmadı', !(await col('studentprofiles').findOne({ student: elif._id })) && (await home(await login('ogrenci2@ods.edu.tr'))).data.form.status === 'not_started');

section('Yaklaşan randevular');
await col('advisingmeetings').updateMany({ studentIds: ali._id }, { $set: { status: 'cancelled' } });
r = await home();
check('randevu yoksa liste boş', r.data.upcoming.length === 0 && r.data.upcomingTotal === 0);
const inDays = (n) => new Date(Date.now() + n * 86400000).toISOString();
const plan = async (days, title, extra = {}) => (await call('/advising/meetings', { method: 'POST', token: D, body: { studentIds: [String(ali._id)], scheduledAt: inDays(days), topic: 'academic', title, privateNote: 'GIZLI-NOT', ...extra } })).data.meeting?._id;
const far = await plan(40, 'R-uzak');
const near = await plan(3, 'R-yakin');
await plan(12, 'R-grup', { studentIds: [String(ali._id), String(elif._id)] });
await plan(25, 'R-dorduncu');
await col('advisingmeetings').insertOne({ advisorId: advisor._id, studentIds: [ali._id], scheduledAt: new Date(Date.now() - 3600000), durationMin: 30, channel: 'online', topic: 'academic', title: 'R-gecmis', status: 'scheduled', createdAt: new Date(), updatedAt: new Date() });
await col('advisingmeetings').insertOne({ advisorId: advisor._id, studentIds: [elif._id], scheduledAt: new Date(Date.now() + 86400000), durationMin: 30, channel: 'online', topic: 'academic', title: 'R-baskasi', status: 'scheduled', createdAt: new Date(), updatedAt: new Date() });
r = await home();
check('en yakın üç randevu, tarih sırasıyla; toplam ayrı', r.data.upcoming.map((m) => m.subject).join() === 'R-yakin,R-grup,R-dorduncu' && r.data.upcomingTotal === 4, [r.data.upcoming.map((m) => m.subject), r.data.upcomingTotal]);
check('her randevuda tarih ve danışman', r.data.upcoming.every((m) => m.scheduledAt && m.advisor.name === advisor.name));
check('geçmiş ve başkasının randevusu yok', !JSON.stringify(r.data).match(/R-gecmis|R-baskasi/));
check('grup randevusunda diğer öğrenci ve özel not görünmez', !JSON.stringify(r.data).includes(String(elif._id)) && !JSON.stringify(r.data).includes(elif.name) && !JSON.stringify(r.data).includes('GIZLI-NOT'));
await call(`/advising/meetings/${near}`, { method: 'PATCH', token: D, body: { status: 'cancelled' } });
r = await home();
check('iptal edilen randevu listeden çıkar, sıradaki girer', r.data.upcoming.map((m) => m.subject).join() === 'R-grup,R-dorduncu,R-uzak' && r.data.upcomingTotal === 3, r.data.upcoming.map((m) => m.subject));
const asked = await call('/advising/meeting-requests', { method: 'POST', token: S, body: { topic: 'career', reason: 'Ana sayfa testi' } });
check('bekleyen talep randevu sayılmaz', asked.status === 201 && (await home()).data.upcomingTotal === 3, asked.data.message);
await call(`/advising/meeting-requests/${asked.data.request._id}/approve`, { method: 'POST', token: D, body: { scheduledAt: inDays(2) } });
r = await home();
check('onaylanan talep randevu olarak görünür', r.data.upcomingTotal === 4 && r.data.upcoming[0].subject === 'Kariyer', [r.data.upcoming[0]?.subject, far]);

section('Yetki');
check('öğrenci yalnızca kendi sayfasını alır', (await home(S3)).data.student.name !== ali.name);
for (const [who, token, want] of [['oturumsuz', null, 401], ['danışman', D, 403], ['yönetici', A, 403]]) {
  const x = await home(token);
  check(`${who} → ${want}`, x.status === want, x.status);
}

await summary();
