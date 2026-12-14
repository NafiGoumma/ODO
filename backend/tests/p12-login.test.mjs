// P12: giriş sayfasındaki kullanıcı türü seçimi. Seçim yetki vermez; sunucu hesabın kayıtlı rolüyle karşılaştırır.
import { call, check, section, db, summary, DEMO } from './lib.mjs';

const users = (await db()).collection('users');
const signIn = (body) => call('/auth/login', { method: 'POST', body });
const ACCOUNTS = { ogrenci: 'ogrenci@ods.edu.tr', danisman: 'danisman@ods.edu.tr', admin: 'bolumbaskani@ods.edu.tr' };
const before = JSON.stringify(await users.find({}, { projection: { email: 1, role: 1, password: 1, isActive: 1 } }).sort({ _id: 1 }).toArray());

section('Seçilen tür hesabın rolüyle eşleşince giriş yapılır');
for (const [role, email] of Object.entries(ACCOUNTS)) {
  const r = await signIn({ email, password: DEMO, role });
  check(`${role}: 200, token ve hesabın kendi rolü döner`, r.status === 200 && Boolean(r.data.token) && r.data.user.role === role, r.status);
  const me = await call('/auth/me', { token: r.data.token });
  check(`${role}: oturum bilgisi aynı rolü verir`, me.status === 200 && me.data.user.role === role);
}

section('Uyuşmayan tür: oturum açılmaz');
for (const [actual, email] of Object.entries(ACCOUNTS)) {
  for (const selected of Object.keys(ACCOUNTS).filter((x) => x !== actual && !(actual === 'admin' && x === 'danisman'))) {
    const r = await signIn({ email, password: DEMO, role: selected });
    check(`${actual} hesabı "${selected}" seçimiyle reddedilir`, r.status === 403 && !r.data.token && !r.data.user && /kullanıcı türüne ait değil/.test(r.data.message), r.status);
    check(`${actual}→${selected}: iletide hesabın gerçek rolü yazmaz`, !JSON.stringify(r.data).includes(`"${actual}"`));
  }
}

const both = await signIn({ email: ACCOUNTS.admin, password: DEMO, role: 'danisman' });
check('bölüm başkanı aynı hesapla danışman olarak da girer', both.status === 200 && both.data.user.role === 'danisman', both.status);

section('Seçim yetki vermez');
const s = await signIn({ email: ACCOUNTS.ogrenci, password: DEMO, role: 'ogrenci', isAdmin: true });
check('öğrenci oturumu yönetici uçlarına erişemez', (await call('/admin/directory', { token: s.data.token })).status === 403);
check('öğrenci oturumu danışman uçlarına erişemez', (await call('/danisman/my-students', { token: s.data.token })).status === 403);

section('Hatalı bilgiler');
const wrong = await signIn({ email: ACCOUNTS.ogrenci, password: 'yanlis-parola-1', role: 'ogrenci' });
check('yanlış şifre: 401', wrong.status === 401 && !wrong.data.token, wrong.status);
const wrongOther = await signIn({ email: ACCOUNTS.ogrenci, password: 'yanlis-parola-1', role: 'admin' });
check('yanlış şifrede tür uyuşmazlığı açıklanmaz (aynı 401 iletisi)', wrongOther.status === 401 && wrongOther.data.message === wrong.data.message);
const unknown = await signIn({ email: 'yok@ods.edu.tr', password: 'yanlis-parola-1', role: 'admin' });
check('olmayan hesap: aynı 401 iletisi', unknown.status === 401 && unknown.data.message === wrong.data.message);
for (const bad of ['root', '', 5, ['admin'], { $ne: null }, null]) {
  const r = await signIn({ email: ACCOUNTS.admin, password: DEMO, role: bad });
  check(`geçersiz tür ${JSON.stringify(bad)}: 400, token yok`, r.status === 400 && !r.data.token, r.status);
}
check('e-posta veya şifre eksik: 400', (await signIn({ email: ACCOUNTS.admin, role: 'admin' })).status === 400);

section('Geriye uyumluluk ve veriler');
const legacy = await signIn({ email: ACCOUNTS.danisman, password: DEMO });
check('tür gönderilmeden giriş eskisi gibi çalışır', legacy.status === 200 && legacy.data.user.role === 'danisman', legacy.status);
const after = JSON.stringify(await users.find({}, { projection: { email: 1, role: 1, password: 1, isActive: 1 } }).sort({ _id: 1 }).toArray());
check('hiçbir hesabın rolü, şifresi veya durumu değişmedi', before === after);

await summary();
