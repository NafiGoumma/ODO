// Faz 5 — Gelişmiş süzgeç (Adım 38): "alan + koşul + değer" satırları (ör. yaş > 20), hepsi birlikte uygulanır.
// Sınananlar: her koşul türü, doğum günü bugün olan öğrencinin yaşı, beyaz liste dışı alan/koşul/değer (400),
// enjeksiyon denemeleri, kapsam (danışman kendi öğrencileri, bölüm başkanı kendi bölümü), seçim ve Excel'in yalnızca
// süzgeç sonucunu içermesi, KVKK rızalarına uyulması, özel nitelikli alan kullanımının denetim kaydı, 401/403/405.
import { call, check, createUser, db, headLogin, HEAD, login, oid, section, summary, assignAdvisor } from './lib.mjs';

const d = await db();
const users = d.collection('users');
const head = await users.findOne({ email: HEAD });
const dept = head.department;

// Kampüs takvimiyle bugünden "yıl" önce (+ gün) doğum tarihi
const ymd = (date) => new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Istanbul' }).format(date);
function born(years, plusDays = 0) {
  const [y, m, dd] = ymd(new Date()).split('-').map(Number);
  const t = new Date(Date.UTC(y - years, m - 1, dd + plusDays));
  return t.toISOString().slice(0, 10);
}

const stamp = Date.now().toString(36);
const advisor = await createUser({ role: 'danisman', name: `Süzgeç Danışman ${stamp}`, email: `suzgec-d-${stamp}@ods.edu.tr`, department: dept, faculty: head.faculty });
const consents = (sharing, special) => {
  const at = new Date();
  const v = (t) => require0.CONSENTS[t].version;
  return { aydinlatma: { granted: true, version: v('aydinlatma'), at }, acik_riza_danismanlik: { granted: sharing, version: v('acik_riza_danismanlik'), at }, acik_riza_ozel_nitelikli: { granted: special, version: v('acik_riza_ozel_nitelikli'), at }, iletisim: { granted: false, version: v('iletisim'), at } };
};
const { createRequire } = await import('node:module');
const require0 = createRequire(import.meta.url)('../src/config/consents');

async function student(key, { classYear = 3, sharing = true, special = true, personal } = {}) {
  const u = await createUser({ role: 'ogrenci', name: `Süzgeç ${key} ${stamp}`, email: `suzgec-${key}-${stamp}@ogr.ods.edu.tr`, studentNo: `9${String(Date.now()).slice(-7)}${key.charCodeAt(0)}`, classYear, department: dept, faculty: head.faculty, nationality: 'TC', consents: consents(sharing, special) });
  if (personal) await d.collection('studentprofiles').insertOne({ student: u._id, form: { personal }, createdAt: new Date(), updatedAt: new Date() });
  await assignAdvisor(null, [u._id], advisor._id);
  return String(u._id);
}
const A = await student('A', { classYear: 2, personal: { birthDate: born(20), birthPlace: 'Konya', bloodType: 'a_pos' } }); // doğum günü bugün: 20
const Bs = await student('B', { personal: { birthDate: born(20, 1), birthPlace: 'Ankara', bloodType: 'a_pos' } }); // yarın 20 olacak: 19
const C = await student('C', { sharing: false, personal: { birthDate: born(25), birthPlace: 'Konya' } }); // paylaşım rızası yok
const D = await student('D', { special: false, personal: { birthDate: born(22), birthPlace: 'İzmir', bloodType: 'a_pos' } }); // özel nitelikli rıza yok
const E = await student('E'); // formu yok

const T = await login(advisor.email);
const H = await headLogin();
const enc = (list) => encodeURIComponent(JSON.stringify(list));
const ids = (r) => new Set((r.data.students || []).map((s) => String(s._id)));
const mine = (r) => [...ids(r)].filter((x) => [A, Bs, C, D, E].includes(x)).sort().join();
const set = (...x) => x.sort().join();
const list = (conds, token = T) => call(`/danisman/my-students?limit=50&adv=${enc(conds)}`, { token });

section('Alan listesi');
let r = await call('/danisman/my-students/filter-fields', { token: T });
check('danışman alanları: yaş, burs puanı, özel nitelikli işaretli; danışman alanı yok', r.status === 200 && r.data.max === 10 && r.data.fields.some((f) => f.key === 'age' && f.ops.gt) && r.data.fields.some((f) => f.key === 'score') && r.data.fields.find((f) => f.key === 'bloodType').sensitive && !r.data.fields.some((f) => f.key === 'advisor'));
check('"boş / dolu" değersiz koşullar bildirilir', r.data.fields.find((f) => f.key === 'age').noValue.join() === 'empty,filled');
r = await call('/admin/directory/filter-fields', { token: H });
check('bölüm başkanı: danışman alanı bölümün danışmanlarıyla gelir', r.status === 200 && r.data.fields.find((f) => f.key === 'advisor').options[String(advisor._id)] === advisor.name);

section('Sayı koşulları ve doğum günü sınırı');
check('yaş > 19 → doğum günü bugün olan (20) ve 22; rızasız ve formsuz yok', mine(await list([{ field: 'age', op: 'gt', value: 19 }])) === set(A, D));
check('yaş ≥ 20 → 20 ve 22 (bugün 20 olan dahil)', mine(await list([{ field: 'age', op: 'gte', value: 20 }])) === set(A, D));
check('yaş > 20 → yalnızca 22', mine(await list([{ field: 'age', op: 'gt', value: 20 }])) === set(D));
check('yaş = 19 → doğum günü yarın olan', mine(await list([{ field: 'age', op: 'eq', value: 19 }])) === set(Bs));
check('yaş < 20 ve ≤ 19 aynı sonuç', mine(await list([{ field: 'age', op: 'lt', value: 20 }])) === set(Bs) && mine(await list([{ field: 'age', op: 'lte', value: '19' }])) === set(Bs));
check('yaş ≠ 20 → bilgisi olmayanlar eşleşmez', mine(await list([{ field: 'age', op: 'ne', value: 20 }])) === set(Bs, D));
check('yaş boş → rıza vermemiş ve formu olmayan', mine(await list([{ field: 'age', op: 'empty' }])) === set(C, E));
check('sınıf < 3', mine(await list([{ field: 'classYear', op: 'lt', value: 3 }])) === set(A));

section('Seçenek, metin, birlikte uygulama');
check('doğum yeri = Konya → rızasız Konyalı eşleşmez', mine(await list([{ field: 'birthPlace', op: 'is', value: 'Konya' }])) === set(A));
check('doğum yeri ≠ Konya → bilgisi olanlardan', mine(await list([{ field: 'birthPlace', op: 'is_not', value: 'Konya' }])) === set(Bs, D));
check('uyruk içerir "tc" (harf katlamalı)', mine(await list([{ field: 'nationality', op: 'contains', value: 'tc' }])) === set(A, Bs, C, D, E));
check('iki koşul birlikte: yaş ≥ 19 ve doğum yeri Ankara', mine(await list([{ field: 'age', op: 'gte', value: 19 }, { field: 'birthPlace', op: 'is', value: 'Ankara' }])) === set(Bs));
r = await list([{ field: 'age', op: 'gt', value: 19 }]);
check('sayfa sayıları süzgeç sonucuna göre', r.data.matched === ids(r).size);

section('KVKK: özel nitelikli alan');
const before = await d.collection('auditlogs').countDocuments({ action: 'filter.sensitive', actor: oid(advisor._id) });
check('kan grubu A Rh+ → özel nitelikli rızası olmayan (D) eşleşmez', mine(await list([{ field: 'bloodType', op: 'is', value: 'a_pos' }])) === set(A, Bs));
const log = await d.collection('auditlogs').find({ action: 'filter.sensitive', actor: oid(advisor._id) }).sort({ _id: -1 }).limit(1).toArray();
check('özel nitelikli alan kullanımı denetim kaydına (yalnızca alan adı, değer yok)', (await d.collection('auditlogs').countDocuments({ action: 'filter.sensitive', actor: oid(advisor._id) })) === before + 1 && JSON.stringify(log[0]?.meta || {}).includes('bloodType') && !JSON.stringify(log[0]?.meta || {}).includes('a_pos'));
r = await list([{ field: 'score', op: 'filled' }]);
check('burs puanı yalnızca paylaşım rızası olanlarda', r.status === 200 && !ids(r).has(C));

section('Doğrulama ve enjeksiyon');
const bad = async (raw) => (await call(`/danisman/my-students?adv=${encodeURIComponent(raw)}`, { token: T })).status;
check('bozuk JSON 400', (await bad('[{')) === 400);
check('dizi olmayan 400', (await bad('{"field":"age"}')) === 400);
check('beyaz liste dışı alan 400 ($where, password, email)', (await bad('[{"field":"$where","op":"is","value":"1"}]')) === 400 && (await bad('[{"field":"password","op":"is","value":"x"}]')) === 400 && (await bad('[{"field":"email","op":"contains","value":"a"}]')) === 400);
check('nesne değer ($gt) 400', (await bad('[{"field":"age","op":"gt","value":{"$gt":0}}]')) === 400);
check('fazladan anahtar 400', (await bad('[{"field":"age","op":"gt","value":1,"$or":[]}]')) === 400);
check('türe uymayan koşul 400 (sayıda "içerir")', (await bad('[{"field":"age","op":"contains","value":"1"}]')) === 400);
check('aralık dışı ve sayı olmayan değer 400', (await bad('[{"field":"age","op":"gt","value":1000}]')) === 400 && (await bad('[{"field":"age","op":"gt","value":"yirmi"}]')) === 400);
check('listede olmayan seçenek 400', (await bad('[{"field":"birthPlace","op":"is","value":"Atlantis"}]')) === 400);
check('danışman "Danışman" alanını kullanamaz (400)', (await bad(`[{"field":"advisor","op":"is","value":"${advisor._id}"}]`)) === 400);
check('en çok 10 koşul (11 → 400)', (await bad(JSON.stringify(Array.from({ length: 11 }, () => ({ field: 'age', op: 'gt', value: 1 }))))) === 400);
check('4000 karakterden uzun süzgeç 400', (await bad('x'.repeat(4100))) === 400);

section('Kapsam, seçim ve Excel');
r = await call(`/danisman/my-students/selection?adv=${enc([{ field: 'age', op: 'gt', value: 19 }])}`, { token: T });
check('"tümünü seç" yalnızca süzgece uyanları verir', r.status === 200 && mine(r) === set(A, D) && ids(r).size === 2);
const D2 = await login('danisman2@ods.edu.tr');
r = await list([{ field: 'age', op: 'filled' }], D2);
check('başka danışman bu öğrencileri süzgeçle de göremez', r.status === 200 && !mine(r));
r = await call(`/admin/directory?limit=50&advisor=${advisor._id}&adv=${enc([{ field: 'age', op: 'gt', value: 19 }])}`, { token: H });
check('bölüm başkanı: bölüm kapsamı + süzgeç', r.status === 200 && mine(r) === set(A, D) && r.data.matched === 2);
r = await call(`/admin/directory?limit=50&adv=${enc([{ field: 'advisor', op: 'is', value: String(advisor._id) }, { field: 'age', op: 'empty' }])}`, { token: H });
check('bölüm başkanı "Danışman" alanını kullanır', r.status === 200 && mine(r) === set(C, E));
check('başka bölümün danışmanı seçenek değildir (400)', (await call(`/admin/directory?adv=${enc([{ field: 'advisor', op: 'is', value: '64b000000000000000000001' }])}`, { token: H })).status === 400);
r = await call(`/admin/directory/selection?advisor=${advisor._id}&adv=${enc([{ field: 'birthPlace', op: 'is', value: 'Konya' }])}`, { token: H });
check('bölüm başkanı seçimi süzgece uyar', r.status === 200 && mine(r) === set(A) && ids(r).size === 1);
r = await call('/admin/directory/export.xlsx', { method: 'POST', token: H, body: { scope: 'filtered', columns: ['name', 'studentNo'], filters: { advisor: String(advisor._id), adv: JSON.stringify([{ field: 'age', op: 'gt', value: 19 }]) } } });
check('Excel yalnızca süzgeç sonucunu içerir (2 satır)', r.status === 200 && r.headers.get('x-row-count') === '2');
r = await call('/admin/directory/export.xlsx', { method: 'POST', token: H, body: { scope: 'filtered', columns: ['name'], filters: { adv: '[{"field":"password","op":"is","value":"x"}]' } } });
check('Excel isteğinde geçersiz süzgeç 400', r.status === 400);

section('Yetki');
const S = await login('ogrenci@ods.edu.tr');
check('oturumsuz 401', (await call('/danisman/my-students/filter-fields')).status === 401 && (await call('/admin/directory/filter-fields')).status === 401);
check('öğrenci 403', (await call('/danisman/my-students/filter-fields', { token: S })).status === 403 && (await call(`/admin/directory?adv=${enc([])}`, { token: S })).status === 403);
check('danışman yönetici alan listesine erişemez (403)', (await call('/admin/directory/filter-fields', { token: T })).status === 403);
check('silme yok (405)', (await call('/danisman/my-students/filter-fields', { method: 'DELETE', token: T })).status === 405);

await summary();
