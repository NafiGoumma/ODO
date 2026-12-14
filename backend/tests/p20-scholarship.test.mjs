// Burs Talebi: puanlama kuralları, eksik bilgili öğrencilerin puanı, sıralama, ilk N seçimi, Excel ve yetkiler.
import { createRequire } from 'node:module';
import zlib from 'node:zlib';
import { B, call, check, db, login, oid, section, summary, headLogin, readPdf } from './lib.mjs';

const require = createRequire(import.meta.url);
const { evaluate } = require('../src/services/scholarshipService');
const { MIN_NET_WAGE: W } = require('../src/config/scholarship');

const student = { classYear: 3 };
const base = () => ({
  parentInfo: { familyIncome: W * 4, fatherEmployment: 'employed', motherEmployment: 'homemaker' },
  family: { size: 4, siblings: 0 }, familyHouseStatus: 'owned', housingType: 'family_home', workingStatus: false,
  scholarship: { familyStatus: 'together', incomeStatus: 'full_time' },
});
const score = (change = {}, gpa = 1.0, s = student) => evaluate(s, { ...base(), ...change }, gpa).score;
const income = (ratio) => score({ parentInfo: { familyIncome: Math.round(W * ratio * 4 * 100) / 100 } , scholarship: base().scholarship });

section('Puanlama kuralları');
check('net asgari ücret ayarı', W === 28075.5, W);
check('hiçbir ölçüt yoksa 0 puan (tam bilgiyle)', score() === 0, score());
check('A: kişi başı gelir dilimleri 40 / 30 / 20 / 10 / 0', [income(0.2), income(0.25), income(0.4), income(0.41), income(0.6), income(0.61), income(0.8), income(0.81)].join() === '40,30,30,20,20,10,10,0', [income(0.2), income(0.25), income(0.4), income(0.41), income(0.6), income(0.61), income(0.8), income(0.81)]);
const fam = (familyStatus) => score({ scholarship: { familyStatus, incomeStatus: 'full_time' } });
check('B: ayrı 8, bir vefat 12, iki vefat 20, devlet koruması 20', [fam('together'), fam('divorced'), fam('one_deceased'), fam('both_deceased'), fam('state_care')].join() === '0,8,12,20,20');
check('B: formdaki "vefat etti" bilgisi daha düşük puana izin vermez', score({ parentInfo: { ...base().parentInfo, fatherEmployment: 'deceased' } }) === 12);
check('C: aile kirada 6', score({ familyHouseStatus: 'rented' }) === 6);
check('C: özel yurt 9, devlet yurdu 5, kiralık ev 9, aile yanı 0', [score({ housingType: 'dormitory', scholarship: { ...base().scholarship, dormType: 'private' } }), score({ housingType: 'dormitory', scholarship: { ...base().scholarship, dormType: 'state' } }), score({ housingType: 'rented' }), score({ housingType: 'with_friends' }), score()].join() === '9,5,9,9,0');
check('C: en çok 15', score({ familyHouseStatus: 'rented', housingType: 'rented' }) === 15);
const sib = (universitySiblings, schoolSiblings) => score({ family: { size: 4, siblings: 6 }, scholarship: { ...base().scholarship, universitySiblings, schoolSiblings } });
check('D: üniversite 4 (en çok 8), okul 2 (en çok 6), toplam en çok 10', [sib(1, 0), sib(3, 0), sib(0, 1), sib(0, 5), sib(2, 3)].join() === '4,8,2,6,10', [sib(1, 0), sib(3, 0), sib(0, 1), sib(0, 5), sib(2, 3)]);
const sup = (incomeStatus) => score({ scholarship: { familyStatus: 'together', incomeStatus } });
check('E: yok 10, KYK kredi 7, kısmi 5, karşılıksız burs 2, tam zamanlı 0', [sup('none'), sup('kyk_loan'), sup('part_time'), sup('grant'), sup('full_time')].join() === '10,7,5,2,0');
check('E: "destek yok ve çalışmıyor" bilgisi formdan anlaşılır', score({ scholarship: { familyStatus: 'together' }, economic: { otherSupport: { has: false } } }) === 10);
check('F: not ortalaması 5 / 3 / 1 / 0; birinci sınıfta not yoksa 5', [score({}, 3.0), score({}, 2.5), score({}, 2.0), score({}, 1.99), score({}, null, { classYear: 1 })].join() === '5,3,1,0,5');
const best = evaluate(student, { parentInfo: { familyIncome: 1000 }, family: { size: 5, siblings: 4 }, familyHouseStatus: 'rented', housingType: 'rented', scholarship: { familyStatus: 'both_deceased', universitySiblings: 2, schoolSiblings: 2, incomeStatus: 'none' } }, 4);
check('en yüksek puan 100', best.score === 100, best);

section('Eksik bilgi: eksik ölçüt 0 puan, eksikler yazılır');
const miss = (profile, gpa = 3) => evaluate(student, profile, gpa);
check('formu olmayan: yalnızca not puanı', miss(undefined).missing.join() === 'Bilgi formu' && miss(undefined).score === 5 && miss(undefined, 2).score === 1, miss(undefined));
check('formu ve notu olmayan: 0 puan, ikisi de eksik', miss(undefined, null).score === 0 && miss(undefined, null).missing.join() === 'Bilgi formu,Not ortalaması', miss(undefined, null));
check('formu olmayan birinci sınıf: not ölçütü tam puan', evaluate({ classYear: 1 }, undefined, undefined).score === 5 && evaluate({ classYear: 1 }, undefined, undefined).missing.join() === 'Bilgi formu');
for (const [name, profile, gpa] of [
  ['Aile geliri', { ...base(), parentInfo: {} }], ['Hane büyüklüğü', { ...base(), family: { siblings: 0 } }], ['Anne-baba durumu', { ...base(), scholarship: { incomeStatus: 'full_time' } }],
  ['Aile evi durumu', { ...base(), familyHouseStatus: undefined }], ['Barınma türü', { ...base(), housingType: undefined }], ['Yurt türü', { ...base(), housingType: 'dormitory' }],
  ['Okuyan kardeş sayısı', { ...base(), family: { size: 4, siblings: 2 } }], ['Burs ve çalışma durumu', { ...base(), scholarship: { familyStatus: 'together' } }], ['Not ortalaması', base(), null],
]) {
  const r = miss(profile, gpa === null ? null : 3);
  check(`eksik "${name}": o ölçüt 0 puan, eksik yazılır`, r.score === (gpa === null ? 0 : 5) && r.missing.includes(name), r);
}
const full = { parentInfo: { familyIncome: 1000 }, family: { size: 5, siblings: 4 }, familyHouseStatus: 'rented', housingType: 'rented', scholarship: { familyStatus: 'both_deceased', universitySiblings: 2, schoolSiblings: 2, incomeStatus: 'none' } };
check('eksik bilgi yalnızca kendi puanını kaybettirir', miss({ ...full, parentInfo: {} }, 4).score === 60, miss({ ...full, parentInfo: {} }, 4));
check('özel durum (engellilik) puanı değiştirmez', score({ specialStatus: { codes: ['disability', 'martyr_relative'] } }) === score());

section('Sıralama ve seçim');
const T1 = await login('danisman@ods.edu.tr');
const T2 = await login('danisman2@ods.edu.tr');
const TS = await login('ogrenci@ods.edu.tr');
const TA = await headLogin();
const d = await db();
const col = (n) => d.collection(n);
const advisor = await col('users').findOne({ email: 'danisman@ods.edu.tr' });
const mine = await col('users').find({ role: 'ogrenci', danisman: advisor._id, isActive: { $ne: false } }).sort({ studentNo: 1 }).toArray();
// Bilinen veri: ilk dört öğrenci tam, beşincisi eksik, kalanlar formsuz
const ratios = [0.2, 0.5, 0.35, 0.7];
await col('studentprofiles').deleteMany({ student: { $in: mine.map((m) => m._id) } });
await col('academicsnapshots').deleteMany({ student: { $in: mine.map((m) => m._id) } });
for (let i = 0; i < 5; i++) {
  await col('studentprofiles').insertOne({ student: mine[i]._id, ...base(), parentInfo: i === 4 ? {} : { familyIncome: Math.round(W * ratios[i] * 4) } });
  await col('academicsnapshots').insertOne({ student: mine[i]._id, term: '2026 T', sourceSystem: 'Test', gpa: 3.5, syncedAt: new Date() });
}
const list = (q = '', token = T1) => call(`/danisman/scholarship${q}`, { token });
let r = await list();
const shown = Math.min(14, mine.length);
check('herkes değerlendirilir; eksik bilgili sayısı', r.status === 200 && r.data.total === mine.length && r.data.evaluated === mine.length && r.data.incomplete === mine.length - 4 && r.data.ranking.length === shown, [r.data.total, r.data.evaluated, r.data.incomplete]);
const expected = [[mine[0], 45], [mine[2], 35], [mine[1], 25], [mine[3], 15]];
check('yüksek puandan düşüğe sıralı, doğru puanlar', JSON.stringify(r.data.ranking.slice(0, 4).map((x) => [x._id, x.score, x.rank])) === JSON.stringify(expected.map(([s, p], i) => [String(s._id), p, i + 1])) && r.data.ranking.every((x, i, all) => !i || all[i - 1].score >= x.score), r.data.ranking.map((x) => x.score));
check('yanıtta gelir ve aile bilgisi yok', JSON.stringify(Object.keys(r.data.ranking[0]).sort()) === JSON.stringify(['_id', 'formComplete', 'missing', 'name', 'rank', 'score', 'selected', 'studentNo']) && !/familyIncome|perCapita|familyStatus/.test(JSON.stringify(r.data)));
const noIncome = r.data.ranking.find((x) => x._id === String(mine[4]._id));
check('eksik bilgili öğrenci puanıyla sıralamada, eksiği yazılı', noIncome?.score === 5 && noIncome.missing.join() === 'Aile geliri' && noIncome.rank === 5, noIncome);
const noForm = r.data.ranking.filter((x) => mine.slice(5).some((m) => String(m._id) === x._id));
check('formu olmayan öğrenciler de sıralamada', noForm.length === shown - 5 && noForm.every((x) => x.missing[0] === 'Bilgi formu' && !x.formComplete && Number.isInteger(x.score) && x.score <= 5), noForm);
check('sayı verilmezse en çok 12', r.data.count === Math.min(12, mine.length) && r.data.ranking.filter((x) => x.selected).length === r.data.count);
r = await list('?count=2');
check('ilk 2 öğrenci seçilir', r.data.count === 2 && r.data.ranking.map((x) => x.selected).join() === r.data.ranking.map((x, i) => i < 2).join());
check('0 ve büyük sayı sınırlanır', (await list('?count=0')).data.ranking.every((x) => !x.selected) && (await list('?count=999')).data.count === mine.length);
check('geçersiz sayı ve bilinmeyen alan 400', (await list('?count=-1')).status === 400 && (await list('?count=abc')).status === 400 && (await list('?q=ali')).status === 400 && (await list('?type=food')).status === 400);
await col('studentprofiles').updateOne({ student: mine[3]._id }, { $set: { 'parentInfo.familyIncome': 1000 } });
r = await list('?count=1');
check('bilgi değişince sıralama ve seçim güncellenir', r.data.ranking[0]._id === String(mine[3]._id) && r.data.ranking[0].selected);
await col('studentprofiles').updateOne({ student: mine[3]._id }, { $set: { 'parentInfo.familyIncome': Math.round(W * ratios[0] * 4) - 40 } });
r = await list();
check('eşit puanda kişi başı geliri düşük olan önde', r.data.ranking[0]._id === String(mine[3]._id) && r.data.ranking[0].score === r.data.ranking[1].score, r.data.ranking.map((x) => x.score));

section('Excel');
const file = async (q, token = T1) => {
  const x = await fetch(`${B}/danisman/scholarship/export.xlsx${q}`, { headers: { Authorization: `Bearer ${token}` } });
  return { status: x.status, data: Buffer.from(await x.arrayBuffer()) };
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
const f = await file('?count=3');
const t = sheet(f.data);
check('yalnızca ilk N öğrenci; istenen sütunlar', f.status === 200 && t.length === 4 && JSON.stringify(t[0]) === JSON.stringify(['Sıra', 'Ad Soyad', 'Öğrenci No', 'Bölüm', 'Sınıf', 'Toplam Puan', 'Eksik Bilgi']), [t.length, t[0]]);
const now = (await list('?count=3')).data.ranking.slice(0, 3);
check('sıra, ad, numara, bölüm, puan ekrandakiyle aynı', t.slice(1).every((row, i) => row[0] === String(i + 1) && row[1] === now[i].name && row[2] === now[i].studentNo && row[3] === 'Bilgisayar Mühendisliği' && row[5] === String(now[i].score)), t.slice(1));
check('sayı zorunlu ve en az 1', (await file('')).status === 400 && (await file('?count=0')).status === 400);
const whole = sheet((await file(`?count=${mine.length}`)).data);
check('eksik bilgili öğrenci dosyada eksik bilgisiyle', whole.length === mine.length + 1 && whole[5][6] === 'Aile geliri' && whole.slice(6).every((row) => row[6].startsWith('Bilgi formu')), whole.slice(5));
check('dışa aktarım denetim kaydında', Boolean(await col('auditlogs').findOne({ actor: advisor._id, action: 'export.scholarship' })));

section('Seçilenlerin formları tek PDF');
const forms = async (q, token = T1) => {
  const x = await fetch(`${B}/danisman/scholarship/forms.pdf${q}`, { headers: { Authorization: `Bearer ${token}` } });
  return { status: x.status, headers: x.headers, data: Buffer.from(await x.arrayBuffer()) };
};
const status = new Map((await call('/danisman/my-students/selection', { token: T1 })).data.students.map((s) => [s._id, s.form]));
const top = (await list('?count=3')).data;
const lacking = top.ranking.slice(0, 3).filter((s) => status.get(s._id) !== 'complete').length;
check('seçilenlerden eksik formluların sayısı bildirilir', top.selectedIncomplete === lacking && lacking > 0, [top.selectedIncomplete, lacking]);
const pdf = await forms('?count=3');
check('PDF iner: ilk 3 öğrenci, eksik formlar dahil', pdf.status === 200 && pdf.headers.get('content-type') === 'application/pdf' && /burs-formlari-.*\.pdf/.test(pdf.headers.get('content-disposition')) && pdf.headers.get('x-forms-included') === '3' && pdf.headers.get('x-forms-incomplete') === String(lacking), [pdf.status, pdf.headers.get('x-forms-included'), pdf.headers.get('x-forms-incomplete')]);
const { text } = readPdf(pdf.data);
const at = top.ranking.slice(0, 3).map((s) => text.indexOf(s.studentNo));
check('formlar sıralama düzeninde ve yalnızca seçilenler', at.every((x, i) => x >= 0 && (!i || x > at[i - 1])) && !text.includes(top.ranking[3].studentNo), at);
check('eksik formda uyarı basılı', text.includes('Bu form eksiktir'));
check('sayı zorunlu; öğrenci ve yönetici 403', (await forms('')).status === 400 && (await forms('?count=0')).status === 400 && (await forms('?count=1', TS)).status === 403 && (await forms('?count=1', TA)).status === 403);
check('PDF dışa aktarımı denetim kaydında', Boolean(await col('auditlogs').findOne({ actor: advisor._id, action: 'export.forms' })));

section('Yetkiler ve öğrenci bilgisi');
const other = await list('', T2);
check('başka danışman kendi öğrencilerini görür', other.status === 200 && other.data.ranking.length > 0 && !other.data.ranking.some((x) => mine.some((m) => String(m._id) === x._id)));
check('öğrenci ve yönetici 403, oturumsuz 401', (await list('', TS)).status === 403 && (await list('', TA)).status === 403 && (await file('?count=1', TS)).status === 403 && (await call('/danisman/scholarship')).status === 401);
const put = (body) => call('/students/me/profile', { method: 'PUT', token: TS, body });
let u = await put({ scholarship: { familyStatus: 'divorced', incomeStatus: 'kyk_loan', universitySiblings: 1, schoolSiblings: 0 } });
const saved = await col('studentprofiles').findOne({ student: oid(u.data.profile?.student || mine[0]._id) });
check('öğrenci burs bilgilerini sunucuya kaydedebilir', u.status === 200 && saved.scholarship.familyStatus === 'divorced', [u.status, u.data.message]);
u = await put({ scholarship: { familyStatus: 'uydurma' } });
check('geçersiz seçenek reddedilir', u.status === 400, u.status);

await summary();
