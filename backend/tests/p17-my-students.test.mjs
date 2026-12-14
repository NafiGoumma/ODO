// Öğrencilerim: arama, süzgeçler, sayfalama, toplu seçim, form PDF'i (görüntüleme/yazdırma), Excel ve toplu PDF, yetkiler.
import { createRequire } from 'node:module';
import zlib from 'node:zlib';
import { B, call, check, db, login, oid, section, summary, headLogin, readPdf } from './lib.mjs';

const require = createRequire(import.meta.url);
const { formComplete } = require('../src/dictionary/profile');

const T1 = await login('danisman@ods.edu.tr');
const T2 = await login('danisman2@ods.edu.tr');
const TS = await login('ogrenci@ods.edu.tr');
const TA = await headLogin();
const d = await db();
const col = (n) => d.collection(n);
const list = async (query = '', token = T1) => (await call(`/danisman/my-students${query}`, { token }));
const file = async (path, { token = T1, body } = {}) => {
  const r = await fetch(B + path, { method: body ? 'POST' : 'GET', headers: { Authorization: `Bearer ${token}`, ...(body ? { 'Content-Type': 'application/json' } : {}) }, body: body ? JSON.stringify(body) : undefined });
  const data = Buffer.from(await r.arrayBuffer());
  return { status: r.status, data, headers: r.headers, json: () => JSON.parse(data.toString('utf8')) };
};
// xlsx (zip) içinden çalışma sayfası satırları
function readXlsx(buf) {
  let at = 0;
  const files = {};
  while (buf.readUInt32LE(at) === 0x04034b50) {
    const size = buf.readUInt32LE(at + 18);
    const nameLength = buf.readUInt16LE(at + 26);
    const name = buf.toString('utf8', at + 30, at + 30 + nameLength);
    const data = zlib.inflateRawSync(buf.subarray(at + 30 + nameLength, at + 30 + nameLength + size));
    if ((zlib.crc32(data) >>> 0) !== buf.readUInt32LE(at + 14)) throw new Error('crc');
    files[name] = data.toString('utf8');
    at += 30 + nameLength + size;
  }
  return [...files['xl/worksheets/sheet1.xml'].matchAll(/<row [^>]*>(.*?)<\/row>/g)].map((r) => [...r[1].matchAll(/<c [^>]*?(?:\/>|>(.*?)<\/c>)/g)].map((c) => (c[1] || '').replace(/<[^>]+>/g, '')));
}

const advisor = await col('users').findOne({ email: 'danisman@ods.edu.tr' });
const second = await col('users').findOne({ email: 'danisman2@ods.edu.tr' });
const mine = await col('users').find({ role: 'ogrenci', danisman: advisor._id, isActive: { $ne: false } }).toArray();
const profiles = new Map((await col('studentprofiles').find({ student: { $in: mine.map((m) => m._id) } }).toArray()).map((p) => [String(p.student), p]));
const formOf = (m) => (formComplete(profiles.get(String(m._id))) ? 'complete' : 'incomplete');
const ids = (l) => l.map((s) => String(s._id)).sort();

section('Liste ve sütunlar');
let r = await list('?limit=50');
let all = r.data.students;
check('danışmanın tüm etkin öğrencileri', r.status === 200 && r.data.total === mine.length && JSON.stringify(ids(all)) === JSON.stringify(ids(mine)), [r.data.total, mine.length]);
check('ad sırasıyla', JSON.stringify(all.map((s) => s.name)) === JSON.stringify([...all.map((s) => s.name)].sort((a, b) => a.localeCompare(b, 'tr'))));
// Adım 44: GANO ve toplam AKTS tabloya eklendi (üniversiteden; yoksa null)
check('satırda yalnızca tablo alanları (risk, iletişim, profil yok; okul türü Faz 1; GANO ve AKTS Adım 44; uyruk Adım 54)', JSON.stringify(Object.keys(all[0]).sort()) === JSON.stringify(['_id', 'classYear', 'ects', 'educationType', 'enrollment', 'form', 'gpa', 'graduation', 'name', 'nationality', 'schoolType', 'shared', 'studentNo'].sort()), Object.keys(all[0]));
check('GANO 0–4, AKTS 0–600 ya da boş', all.every((s) => (s.gpa === null || (s.gpa >= 0 && s.gpa <= 4)) && (s.ects === null || (s.ects >= 0 && s.ects <= 600))) && all.some((s) => typeof s.gpa === 'number'));
check('form durumu veritabanındaki profille aynı', all.every((s) => s.form === formOf(mine.find((m) => String(m._id) === s._id))));
const home = (await call('/advising/home', { token: T1 })).data.students;
check('ana sayfa sayılarıyla tutarlı', home.total === r.data.total && home.complete === all.filter((s) => s.form === 'complete').length);

section('Mezun olabilir mi?');
const subject = mine.find((m) => m.email !== 'ogrenci@ods.edu.tr');
const row = async () => (await list('?limit=50')).data.students.find((s) => s._id === String(subject._id));
await col('academicsnapshots').updateMany({ student: subject._id }, { $unset: { graduationEligibility: 1 } });
check('resmî veride karar yoksa "Belirsiz"', (await row()).graduation === 'unknown');
await col('academicsnapshots').updateMany({ student: subject._id }, { $set: { gpa: 3.9 } });
check('yüksek ortalama tek başına "Evet" yapmaz', (await row()).graduation === 'unknown');
await col('academicsnapshots').insertOne({ student: subject._id, term: '2099 Test', sourceSystem: 'Test', enrollmentStatus: 'leave', graduationEligibility: 'eligible', syncedAt: new Date() });
let s = await row();
check('en güncel kayıt: "Evet" ve kayıt durumu', s.graduation === 'yes' && s.enrollment === 'leave', s);
await col('academicsnapshots').updateOne({ student: subject._id, term: '2099 Test' }, { $set: { graduationEligibility: 'not_eligible' } });
check('koşulu sağlamayan "Hayır"', (await row()).graduation === 'no');
all = (await list('?limit=50')).data.students;

section('Arama');
const target = all.find((x) => x.name === 'Ali Demir');
const found = async (q) => (await list(`?limit=50&q=${encodeURIComponent(q)}`)).data.students.map((x) => x.name);
check('ad ile', (await found('ali')).includes('Ali Demir'));
check('soyad ile', (await found('demir')).includes('Ali Demir'));
check('ad ve soyad birlikte, büyük harf ve Türkçe karakterden bağımsız', (await found('ALİ DEM')).join() === 'Ali Demir' && (await found('sahin')).includes('Elif Şahin'));
check('öğrenci numarasıyla (tam ve kısmi)', (await found(target.studentNo)).join() === 'Ali Demir' && (await found(target.studentNo.slice(-5))).includes('Ali Demir'));
check('eşleşme yoksa boş', (await found('yokboylebiri')).length === 0);
check('başka danışmanın öğrencisi aramada çıkmaz', !(await found('')).includes((await col('users').findOne({ role: 'ogrenci', danisman: second._id })).name));

section('Süzgeçler ve sayfalama');
const expect = async (query, predicate, name) => {
  const x = (await list(`?limit=50&${query}`)).data;
  check(name, JSON.stringify(ids(x.students)) === JSON.stringify(ids(all.filter(predicate))) && x.matched === all.filter(predicate).length && x.total === all.length, [x.matched, all.filter(predicate).length]);
};
const sample = all[0];
await expect(`classYear=${sample.classYear}`, (x) => x.classYear === sample.classYear, 'sınıf');
await expect('educationType=normal', (x) => x.educationType === 'normal', 'öğretim türü: normal');
await expect('educationType=second', (x) => x.educationType === 'second', 'öğretim türü: ikinci');
await expect('enrollment=active', (x) => x.enrollment === 'active', 'kayıt durumu: aktif');
await expect('enrollment=leave', (x) => x.enrollment === 'leave', 'kayıt durumu: izinli');
await expect('form=complete', (x) => x.form === 'complete', 'bilgi formu: tamamlandı');
await expect('form=incomplete', (x) => x.form === 'incomplete', 'bilgi formu: eksik');
await expect(`classYear=${sample.classYear}&educationType=${sample.educationType}&form=${sample.form}`, (x) => x.classYear === sample.classYear && x.educationType === sample.educationType && x.form === sample.form, 'birden çok süzgeç birlikte (VE)');
const p1 = (await list('?limit=2&page=1')).data;
const p2 = (await list('?limit=2&page=2')).data;
check('sayfalama: farklı kayıtlar, doğru sayfa sayısı', p1.students.length === 2 && p1.pages === Math.ceil(all.length / 2) && !ids(p1.students).some((x) => ids(p2.students).includes(x)));
check('varsayılan sayfa boyutu 10', (await list()).data.limit === 10);
check('olmayan sayfa son sayfaya iner', (await list('?limit=2&page=999')).data.page === p1.pages);
check('geçersiz süzgeç ve bilinmeyen alan (gpa, risk) 400', (await list('?form=hepsi')).status === 400 && (await list('?gpa=3')).status === 400 && (await list('?risk=high')).status === 400 && (await list('?limit=5000')).status === 400);

section('Toplu seçim');
const sel = async (q = '') => (await call(`/danisman/my-students/selection${q}`, { token: T1 })).data.students;
check('süzgeçsiz: tüm öğrenciler', JSON.stringify(ids(await sel())) === JSON.stringify(ids(all)));
check('süzgeçle: bütün sayfalardaki eşleşenler', JSON.stringify(ids(await sel('?form=incomplete'))) === JSON.stringify(ids(all.filter((x) => x.form === 'incomplete'))));

section('Form görüntüleme ve yazdırma');
const done = all.filter((x) => x.form === 'complete');
const open = all.filter((x) => x.form === 'incomplete');
check('örnek veride iki durumdan da öğrenci var', done.length >= 1 && open.length >= 1, [done.length, open.length]);
let f = await file(`/danisman/my-students/${done[0]._id}/form.pdf`);
let pdf = readPdf(f.data);
check('tamamlanmış form PDF olarak açılır', f.status === 200 && f.headers.get('content-type') === 'application/pdf' && f.data.subarray(0, 5).toString() === '%PDF-' && f.headers.get('cache-control') === 'no-store');
check('PDF öğrencinin adını, numarasını ve bölümlerini taşır', pdf.text.includes(done[0].name) && pdf.text.includes(done[0].studentNo) && pdf.text.includes('ÖĞRENCİ BİLGİ FORMU') && pdf.text.includes('TF-ÖİŞL-13') && pdf.text.includes('KARDEŞ SAYISI') && pdf.text.includes('ANNE') && pdf.text.includes('BABA') && !pdf.text.includes('EKSİK FORM'));
const printed = await col('studentprofiles').findOne({ student: (await col('users').findOne({ studentNo: done[0].studentNo }))._id });
check('basılı formda öğrencinin bütün cevapları vardır (kimlik no, okul, aile adresi, GANO başlığı)', [printed.form.personal.tcNo, printed.form.personal.previousSchool, printed.form.family.homePhone].every((v) => v && pdf.text.includes(v)), printed.form.personal.tcNo);
check('tamamlanmış form yazdırılabilir', (await file(`/danisman/my-students/${done[0]._id}/form.pdf?mode=print`)).status === 200);
f = await file(`/danisman/my-students/${open[0]._id}/form.pdf`);
pdf = readPdf(f.data);
check('eksik form görüntülenir ve her sayfasında eksik olduğu yazar', f.status === 200 && pdf.pages.every((p) => p.includes('EKSİK FORM')) && pdf.text.includes(open[0].name));
f = await file(`/danisman/my-students/${open[0]._id}/form.pdf?mode=print`);
check('eksik form da yazdırılır; durumu başlıkta, kâğıtta uyarı', f.status === 200 && f.headers.get('x-form-status') === 'incomplete' && /Bu form eksiktir/.test(readPdf(f.data).text), f.status);
const special = await col('studentprofiles').findOne({ student: { $in: mine.map((m) => m._id) }, 'specialStatus.codes.0': { $exists: true } });
if (special) {
  const text = readPdf((await file(`/danisman/my-students/${special.student}/form.pdf`)).data).text;
  // 03.12.2026: basılı formun bütün kutuları doldurulur (özel durum soruları dâhil)
  check('resmî formun özel durum soruları basılır', text.includes('ŞEHİT VEYA GAZİ ÇOCUĞU MUSUNUZ?') && text.includes('ENGEL DURUMU'));
}

section('Toplu PDF');
f = await file('/danisman/my-students/forms.pdf', { body: { ids: all.map((x) => x._id) } });
pdf = readPdf(f.data);
const counts = ['included', 'incomplete'].map((k) => Number(f.headers.get(`x-forms-${k}`)));
check('eklenen ve eksik sayıları bildirilir', f.status === 200 && counts.join() === [all.length, open.length].join(), counts);
check('seçilen bütün formlar dosyada (eksikler dâhil)', all.every((x) => pdf.text.includes(x.studentNo)));
const firsts = pdf.pages.filter((p) => /^1 \/ \d+$/m.test(p));
check('her öğrencinin formu yeni sayfada başlar; bir sayfada tek öğrenci', firsts.length === all.length && pdf.pages.every((p) => all.filter((x) => p.includes(x.studentNo)).length === 1), [firsts.length, pdf.pages.length]);
f = await file('/danisman/my-students/forms.pdf', { body: { ids: open.map((x) => x._id) } });
check('yalnızca eksik formlar seçilince de PDF üretilir', f.status === 200 && Number(f.headers.get('x-forms-incomplete')) === open.length, f.status);

section('Excel');
f = await file('/danisman/my-students/export.xlsx', { body: { ids: [done[0]._id, open[0]._id] } });
const rows = readXlsx(f.data);
check('Excel dosyası: başlık ve her öğrenci için bir satır', f.status === 200 && rows.length === 3 && rows[0][0] === 'Öğrenci No' && rows[0].includes('Bilgi Formu') && rows[0].includes('Mezun Olabilir mi?'), rows[0]);
check('satırlar doğru öğrenciler ve form durumları', rows.slice(1).map((x) => x[0]).sort().join() === [done[0].studentNo, open[0].studentNo].sort().join() && rows.slice(1).every((x) => ['Tamamlandı', 'Eksik'].includes(x[rows[0].indexOf('Bilgi Formu')])));
check('gelir, veli ve özel durum sütunu yok', !rows[0].some((h) => /gelir|anne|baba|özel|risk/i.test(h)), rows[0]);
check('Excel\'de GANO, AKTS (Adım 44) ve Uyruk (Adım 54) sütunları', rows[0].includes('GANO') && rows[0].includes('AKTS') && rows[0].includes('Uyruk'), rows[0]);
check('uyruk satırda (üniversiteden)', all.some((s) => s.nationality));

section('Yetkiler ve girdiler');
const other = String((await col('users').findOne({ role: 'ogrenci', danisman: second._id }))._id);
check('başka danışmanın öğrencisinin formu 404', (await file(`/danisman/my-students/${other}/form.pdf`)).status === 404);
check('seçimde yabancı öğrenci varsa tüm aktarım reddedilir (404)', (await file('/danisman/my-students/export.xlsx', { body: { ids: [done[0]._id, other] } })).status === 404 && (await file('/danisman/my-students/forms.pdf', { body: { ids: [done[0]._id, other] } })).status === 404);
check('boş seçimle aktarım başlamaz (400)', (await file('/danisman/my-students/export.xlsx', { body: { ids: [] } })).status === 400 && (await file('/danisman/my-students/forms.pdf', { body: { ids: [] } })).status === 400);
check('geçersiz kimlik ve fazladan alan 400', (await file('/danisman/my-students/abc/form.pdf')).status === 400 && (await file('/danisman/my-students/export.xlsx', { body: { ids: [done[0]._id], all: true } })).status === 400);
check('öğrenci ve yönetici erişemez (403), oturumsuz 401', (await list('', TS)).status === 403 && (await list('', TA)).status === 403 && (await file(`/danisman/my-students/${done[0]._id}/form.pdf`, { token: TS })).status === 403 && (await call('/danisman/my-students')).status === 401);
const t2 = (await list('?limit=50', T2)).data.students;
check('ikinci danışman yalnızca kendi öğrencilerini görür', t2.length > 0 && !ids(t2).some((x) => ids(all).includes(x)));
check('silme yok (405)', (await call(`/danisman/my-students/${done[0]._id}`, { method: 'DELETE', token: T1 })).status === 405);
const actions = await col('auditlogs').distinct('action', { actor: advisor._id });
check('görüntüleme, yazdırma ve aktarımlar denetim kaydında', ['form.view', 'form.print', 'export.forms', 'export.students'].every((a) => actions.includes(a)), actions);
await col('users').updateOne({ _id: oid(open[0]._id) }, { $set: { isActive: false } });
check('pasif öğrenci listeden ve aktarımdan çıkar', !ids((await list('?limit=50')).data.students).includes(open[0]._id) && (await file(`/danisman/my-students/${open[0]._id}/form.pdf`)).status === 404);

await summary();
