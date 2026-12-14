// Faz 8 — E-posta (Adım 41; Adım 58–59): şablonlar ve değişkenler, alıcı kitlesi ve yetki, önizleme (alt bilgi yok),
// Zimbra'da açma (Kime: yalnızca seçilen alıcılar — Adım 61, parçalara bölme, kişiye özel değişken kuralı, kayıt), Zimbra adresi ayarı.
// ÖDO e-posta GÖNDERMEZ: /send ve deneme gönderimi 410.
import { assignAdvisor, call, check, createUser, db, headLogin, HEAD, login, oid, section, summary } from './lib.mjs';

const d = await db();
const users = d.collection('users');
const head = await users.findOne({ email: HEAD });
const otherDept = (await d.collection('departments').findOne({ _id: { $ne: head.department } }))?._id;
const stamp = Date.now().toString(36);
const n = () => `5${String(Date.now()).slice(-7)}${Math.floor(Math.random() * 90 + 10)}`;
const advisor = await createUser({ role: 'danisman', name: `Posta Danışman ${stamp}`, email: `posta-d-${stamp}@ods.edu.tr`, department: head.department, faculty: head.faculty });
const stranger = await createUser({ role: 'danisman', name: `Posta Yabancı ${stamp}`, email: `posta-y-${stamp}@ods.edu.tr`, department: otherDept, faculty: head.faculty });
const mk = (key, email) => createUser({ role: 'ogrenci', name: `Posta ${key} ${stamp}`, email: email || `posta-${key}-${stamp}@ogr.ods.edu.tr`, studentNo: n(), classYear: 2, department: head.department, faculty: head.faculty });
const s1 = await mk('bir');
const s2 = await mk('iki');
const bad = await mk('hata', `posta-hata-${stamp}@hata.invalid`);
const outsider = await mk('dis');
const foreign = await createUser({ role: 'ogrenci', name: `Posta Yabancı Öğrenci ${stamp}`, email: `posta-f-${stamp}@ogr.ods.edu.tr`, studentNo: n(), classYear: 2, department: otherDept, faculty: head.faculty });
await assignAdvisor(null, [s1._id, s2._id, bad._id], advisor._id);
// s1'in formu tamam (gönderilmiş), s2 ve bad eksik
await d.collection('studentprofiles').insertOne({ student: s1._id, form: { submittedAt: new Date() }, createdAt: new Date(), updatedAt: new Date() });

const A = await login(advisor.email);
const Y = await login(stranger.email);
const H = await headLogin();
const S = await login(s1.email);
const post = (path, body, token = A) => call(path, { method: 'POST', token, body });
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
async function settle(jobId, token = A, base = '/danisman/mail') {
  for (let i = 0; i < 60; i++) {
    const r = await call(`${base}/jobs/${jobId}`, { token });
    if (!['queued', 'sending'].includes(r.data.job?.status)) return r.data;
    await wait(250);
  }
  return (await call(`${base}/jobs/${jobId}`, { token })).data;
}

section('Ayarlar: Zimbra adresi (Adım 59)');
let r = await call('/admin/mail/settings', { token: H });
check('varsayılan Zimbra adresi', r.status === 200 && r.data.zimbraUrl === 'https://eposta.selcuk.edu.tr' && !JSON.stringify(r.data).includes('passwordSealed'), r.data);
r = await call('/admin/mail/settings/zimbra', { method: 'PUT', token: H, body: { zimbraUrl: 'https://posta.ornek.edu.tr/' } });
check('Zimbra adresi kaydedilir (sondaki / atılır); işlem kaydında', r.status === 200 && r.data.zimbraUrl === 'https://posta.ornek.edu.tr' && (await d.collection('auditlogs').countDocuments({ action: 'mail.zimbra_update' })) === 1);
check('https olmayan ya da bozuk adres 400', (await call('/admin/mail/settings/zimbra', { method: 'PUT', token: H, body: { zimbraUrl: 'http://posta.ornek.edu.tr' } })).status === 400
  && (await call('/admin/mail/settings/zimbra', { method: 'PUT', token: H, body: { zimbraUrl: 'javascript:alert(1)' } })).status === 400
  && (await call('/admin/mail/settings/zimbra', { method: 'PUT', token: H, body: { zimbraUrl: 'https://a.b/?x="><script>' } })).status === 400);
check('danışman ayarlara erişemez (403)', (await call('/danisman/mail/settings/zimbra', { method: 'PUT', token: A, body: { zimbraUrl: 'https://x.edu.tr' } })).status === 403);
check('ÖDO göndermez: deneme gönderimi 410', (await call('/admin/mail/settings/test', { method: 'POST', token: H })).status === 410);

section('Şablonlar ve değişkenler');
r = await call('/danisman/mail/templates', { token: A });
const keys = r.data.templates?.map((t) => t.key) || [];
check('hazır şablonlar: Bilgi Formu Hatırlatma, Genel Duyuru, Görüşme Daveti, Belge Talebi', ['bilgi_formu_hatirlatma', 'genel_duyuru', 'gorusme_daveti', 'belge_talebi'].every((k) => keys.includes(k)) && Object.keys(r.data.variables).join() === 'ogrenciAdi,ogrenciNo,danismanAdi,bolum,donem,formBaglantisi');
const reminder = r.data.templates.find((t) => t.key === 'bilgi_formu_hatirlatma');
check('bilinmeyen değişkenli şablon 400', (await post('/admin/mail/templates', { name: 'Kötü', subject: 'Merhaba', body: 'Merhaba {{sifre}}' }, H)).status === 400);
check('danışmana gidecek şablonda öğrenci değişkeni 400', (await post('/admin/mail/templates', { name: 'Kötü 2', subject: 'X', body: '{{ogrenciNo}}', audience: 'advisors' }, H)).status === 400);
r = await post('/admin/mail/templates', { name: `Sınav ${stamp}`, subject: 'Sınav takvimi – {{donem}}', body: 'Sayın {{ogrenciAdi}}, sınav takvimi yayımlandı.' }, H);
check('başkan yeni şablon ekler', r.status === 201);
const custom = r.data.template._id;
check('danışman şablon ekleyemez/düzenleyemez (403)', (await post('/danisman/mail/templates', { name: 'X', subject: 'X', body: 'X' })).status === 403 && (await call(`/danisman/mail/templates/${custom}`, { method: 'PUT', token: A, body: { name: 'Y' } })).status === 403);
check('başka bölümün danışmanı bu şablonları görmez', !JSON.stringify((await call('/danisman/mail/templates', { token: Y })).data).includes(`Sınav ${stamp}`));
r = await call(`/admin/mail/templates/${custom}`, { method: 'PUT', token: H, body: { active: false } });
check('şablon silinmez, kullanımdan kaldırılır; danışman listesinde görünmez', r.status === 200 && !JSON.stringify((await call('/danisman/mail/templates', { token: A })).data).includes(`Sınav ${stamp}`) && (await d.collection('mailtemplates').countDocuments({ _id: oid(custom) })) === 1);

section('Alıcılar ve yetki');
r = await post('/danisman/mail/preview', { templateId: reminder._id, audience: { kind: 'incomplete_form' } });
// Kural: Öğrencilerim'deki "Bilgi Formu: eksik" süzgeciyle aynı küme
const rule = (await call('/danisman/my-students/selection?form=incomplete', { token: A })).data.students.map((x) => String(x._id)).sort();
const incomplete = rule.length;
check('"Bilgi Formu eksik olanlar" Öğrencilerim süzgeciyle aynı küme', r.status === 200 && r.data.count === incomplete && JSON.stringify(r.data.recipients.map((p) => p._id).sort()) === JSON.stringify(rule) && incomplete >= 2);
check('önizleme değişkenleri doldurur (çok alıcıda genel ifade), form bağlantısı var; alt bilgi yok (Adım 58)', /Sayın öğrencimiz/.test(r.data.sample.text) && !r.data.sample.text.includes('KVKK') && !r.data.sample.text.includes('6698') && r.data.sample.text.includes('/ogrenci/bilgi-formu') && !r.data.sample.text.includes('{{'));
check('başka danışmanın öğrencisine yazılamaz (403)', (await post('/danisman/mail/preview', { subject: 'X', body: 'Y', audience: { kind: 'selected', ids: [String(outsider._id)] } })).status === 403);
check('danışman "danışmanlara" ya da süzgeç kitlesi kullanamaz (403)', (await post('/danisman/mail/preview', { subject: 'X', body: 'Y', audience: { kind: 'advisors' } })).status === 403);
check('metinde bilinmeyen değişken 400', (await post('/danisman/mail/preview', { subject: 'X', body: '{{parola}}', audience: { kind: 'all' } })).status === 400);
check('konu/metin boş 400; bozuk kitle 400', (await post('/danisman/mail/preview', { subject: '', body: '', audience: { kind: 'all' } })).status === 400 && (await post('/danisman/mail/preview', { subject: 'X', body: 'Y', audience: { kind: 'herkes' } })).status === 400);
r = await post('/admin/mail/preview', { subject: 'Duyuru', body: 'Sayın {{danismanAdi}}, toplantı var.', audience: { kind: 'advisors' } }, H);
check('başkan bölüm danışmanlarına yazar; başka bölümün danışmanı alıcı değil', r.status === 200 && r.data.recipients.some((p) => p._id === String(advisor._id)) && !r.data.recipients.some((p) => p._id === String(stranger._id)));
check('başkan başka bölümün öğrencisini seçemez (403)', (await post('/admin/mail/preview', { subject: 'X', body: 'Y', audience: { kind: 'selected', ids: [String(foreign._id)] } }, H)).status === 403);
r = await post('/admin/mail/preview', { subject: 'X', body: 'Y', audience: { kind: 'filter', filters: { advisor: String(advisor._id), adv: JSON.stringify([{ field: 'form', op: 'is', value: 'incomplete' }]) } } }, H);
// Bölüm başkanı tarafı Tüm Öğrenciler'in kuralını kullanır (formu gönderilmiş = tamam): s1 hariç iki öğrenci
check('başkan Faz 5 süzgeciyle alıcı seçer (Tüm Öğrenciler kuralı)', r.status === 200 && r.data.count === 2 && !r.data.recipients.some((p) => p._id === String(s1._id)), r.data.count);

section('Zimbra\'da açma (Adım 59)');
r = await post('/danisman/mail/send', { subject: 'X', body: 'Y', audience: { kind: 'all' } });
check('ÖDO üzerinden gönderim kapalı (410)', r.status === 410 && /Zimbra/.test(r.data.message));
r = await call('/danisman/mail/people', { token: A });
check('seçim listesi: yalnızca kendi öğrencileri; Bilgi Formu eksik ve sınıf bilgisiyle; e-posta adresi yok', r.status === 200 && r.data.students.length === 3 && r.data.students.filter((x) => x.incomplete).length === incomplete
  && r.data.students.every((x) => x.classYear === 2) && !JSON.stringify(r.data).includes('@'), r.data);
r = await call('/danisman/mail/context', { token: A });
check('bağlam: gönderenin adı ve adresi, bölüm, dönem', r.data.senderEmail === advisor.email && r.data.values.danismanAdi === advisor.name && r.data.values.bolum);
r = await post('/danisman/mail/zimbra', { subject: 'Görüşme', body: 'Sayın {{ogrenciAdi}}, yarın görüşelim.\n{{danismanAdi}}', audience: { kind: 'selected', ids: [String(s1._id)] } });
const one = r.data;
const u1 = one.batches && new URL(one.batches[0].url);
check('tek alıcı: Zimbra adresi (bölüm ayarı), Kime öğrenci, kişiye özel değişken dolu, Türkçe karakter, alt bilgi yok', r.status === 201 && one.batches.length === 1 && u1.origin === 'https://posta.ornek.edu.tr' && u1.searchParams.get('view') === 'compose'
  && u1.searchParams.get('to') === s1.email && !u1.searchParams.get('bcc') && u1.searchParams.get('body').includes(`Sayın ${s1.name}`) && u1.searchParams.get('body').includes(advisor.name) && u1.searchParams.get('subject') === 'Görüşme'
  && !u1.searchParams.get('body').includes('KVKK') && one.batches[0].mailto.startsWith(`mailto:${s1.email}?`), one);
r = await post('/danisman/mail/zimbra', { subject: 'Duyuru {{ogrenciAdi}}', body: 'Sayın {{ogrenciAdi}} ({{ogrenciNo}}),\nNo: {{ogrenciNo}}\n{{danismanAdi}}', audience: { kind: 'all' } });
const gen = r.data.batches && new URL(r.data.batches[0].url).searchParams;
check('Adım 60: çok alıcıda kişiye özel değişken genel ifadeye çevrilir ("Sayın öğrencimiz,"), numara çıkar, imza gönderen', r.status === 201 && gen.get('body').startsWith('Sayın öğrencimiz,\nNo: \n') && gen.get('body').endsWith(advisor.name)
  && gen.get('subject') === 'Duyuru öğrencimiz' && !gen.get('body').includes('{{'), gen && gen.get('body'));
r = await post('/danisman/mail/preview', { subject: 'X', body: 'Sayın {{ogrenciAdi}},', audience: { kind: 'all' } });
check('önizleme de çok alıcıda genel ifadeyle', r.status === 200 && r.data.sample.many === true && r.data.sample.text === 'Sayın öğrencimiz,');
r = await post('/danisman/mail/zimbra', { subject: 'Duyuru', body: 'Sevgili öğrencilerim,\nForm: {{formBaglantisi}}\n{{danismanAdi}}', audience: { kind: 'all' } });
const many = r.data;
const u2 = many.batches && new URL(many.batches[0].url);
const bcc = u2 ? u2.searchParams.get('to').split(',') : [];
check('çok alıcı (Adım 61): Kime yalnızca seçilen öğrenciler (gönderen yok, Gizli/BCC yok); ortak değişkenler dolu', r.status === 201 && !u2.searchParams.get('bcc') && !bcc.includes(advisor.email) && bcc.length === 3 && bcc.includes(s1.email) && bcc.includes(bad.email)
  && u2.searchParams.get('body').includes('/ogrenci/bilgi-formu') && !u2.searchParams.get('body').includes('{{'), many);
const job = await d.collection('mailjobs').findOne({ _id: oid(many.job._id) });
check('kayıt: "Zimbra\'da açıldı", alıcılar; ÖDO ileti oluşturmaz/göndermez; işlem kaydı', job.channel === 'zimbra' && job.status === 'opened' && job.recipients.length === 3
  && (await d.collection('mailmessages').countDocuments({ job: job._id })) === 0 && (await d.collection('auditlogs').countDocuments({ action: 'mail.zimbra_open', actor: oid(advisor._id) })) === 3);
check('başka danışmanın öğrencisi Zimbra\'da da açılamaz (403)', (await post('/danisman/mail/zimbra', { subject: 'X', body: 'Y', audience: { kind: 'selected', ids: [String(outsider._id)] } })).status === 403);
check('alıcı kümesi çözme: e-posta adresi döndürmez', !JSON.stringify((await post('/danisman/mail/recipients', { audience: { kind: 'incomplete_form' } })).data).includes('@'));
// Çok sayıda alıcı adres satırına sığmadığında parçalara bölünür
const crowd = [];
for (let i = 0; i < 160; i++) crowd.push({ role: 'ogrenci', name: `Kalabalık ${i} ${stamp}`, email: `kalabalik-uzun-adres-${i}-${stamp}@ogr.ods.edu.tr`, studentNo: `9${String(i).padStart(3, '0')}${stamp.slice(-4)}`, classYear: 1, department: head.department, faculty: head.faculty, isActive: true });
const ins = await users.insertMany(crowd.map((c) => ({ ...c, password: 'x', createdAt: new Date(), updatedAt: new Date() })));
r = await post('/admin/mail/zimbra', { subject: 'Toplu', body: 'Sevgili öğrenciler, duyuru.', audience: { kind: 'selected', ids: Object.values(ins.insertedIds).map(String) } }, H);
check('uzun alıcı listesi parçalara bölünür; her parça adres sınırında; hiçbir alıcı atlanmaz', r.status === 201 && r.data.batches.length > 1 && r.data.batches.every((b) => b.url.length <= 7000)
  && r.data.batches.reduce((t, b) => t + b.count, 0) === 160 && new Set(r.data.batches.flatMap((b) => new URL(b.url).searchParams.get('to').split(','))).size === 160, r.data.batches?.map((b) => [b.count, b.url.length]));
r = await post('/admin/mail/zimbra', { subject: 'X', body: 'Sayın {{danismanAdi}}', audience: { kind: 'advisors' } }, H);
check('başkan danışmanlara toplu: {{danismanAdi}} → "hocam"; tek danışmana adıyla', r.status === 201 && new URL(r.data.batches[0].url).searchParams.get('body') === 'Sayın hocam'
  && new URL((await post('/admin/mail/zimbra', { subject: 'X', body: 'Sayın {{danismanAdi}}', audience: { kind: 'selected_advisors', ids: [String(advisor._id)] } }, H)).data.batches[0].url).searchParams.get('body') === `Sayın ${advisor.name}`);
r = await post('/admin/mail/zimbra', { subject: 'X', body: 'Saygılarımla,\n{{danismanAdi}}', audience: { kind: 'selected', ids: [String(s1._id), String(s2._id)] } }, H);
check('başkan öğrencilere toplu: {{danismanAdi}} → başkanın adı', r.status === 201 && new URL(r.data.batches[0].url).searchParams.get('body').endsWith(head.name));
check('başkan başka bölümün danışmanını seçemez (403)', (await post('/admin/mail/zimbra', { subject: 'X', body: 'Y', audience: { kind: 'selected_advisors', ids: [String(stranger._id)] } }, H)).status === 403);
check('çok uzun metin 400', (await post('/danisman/mail/zimbra', { subject: 'X', body: 'ş'.repeat(4000), audience: { kind: 'all' } })).status === 400);
const job1 = many.job._id;

section('Geçmiş ve görünürlük');
check('danışman kendi gönderimlerini görür', (await call('/danisman/mail/jobs', { token: A })).data.jobs.some((j) => j._id === job1));
check('başkan bölümün gönderimlerini görür', (await call('/admin/mail/jobs', { token: H })).data.jobs.some((j) => j._id === job1));
check('başka bölümün danışmanı göremez (404)', (await call(`/danisman/mail/jobs/${job1}`, { token: Y })).status === 404 && !(await call('/danisman/mail/jobs', { token: Y })).data.jobs.some((j) => j._id === job1));
check('öğrenci e-posta uçlarına erişemez (403)', (await call('/danisman/mail/jobs', { token: S })).status === 403 && (await call('/admin/mail/jobs', { token: S })).status === 403);
r = await call(`/danisman/mail/jobs/${job1}`, { token: A });
check('geçmiş: Zimbra\'da açıldı, metin ve alıcı adları', r.data.job.channel === 'zimbra' && r.data.job.body.includes('Sevgili öğrencilerim') && r.data.messages.length === 3);
check('oturumsuz 401; silme yok (405)', (await call('/danisman/mail/jobs')).status === 401 && (await call(`/danisman/mail/jobs/${job1}`, { method: 'DELETE', token: A })).status === 405);

await summary();
