// P14: profil fotoğrafı ve kimlik. Dosya denetimi ve üst veri temizliği, yükleme / kaldırma yetkisi,
// kimin kimin fotoğrafını görebileceği, öğrencinin kimlik kartı, üretim koruması ve örnek veri etiketleri.
import zlib from 'node:zlib';
import { createRequire } from 'node:module';
import { call, check, section, login, db, oid, summary, B } from './lib.mjs';

const require = createRequire(import.meta.url);
const { inspectImage } = require('../src/utils/imageCheck');

/* ───────── Test görselleri (kütüphanesiz üretilir) ───────── */
const pngChunk = (type, data) => {
  const head = Buffer.alloc(4);
  head.writeUInt32BE(data.length);
  const body = Buffer.concat([Buffer.from(type, 'latin1'), data]);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(zlib.crc32(body) >>> 0);
  return Buffer.concat([head, body, crc]);
};
function png(width, height, color = [40, 90, 160], extra = []) {
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr.set([8, 2, 0, 0, 0], 8);
  const row = Buffer.concat([Buffer.from([0]), Buffer.from(Array.from({ length: width }, () => color).flat())]);
  const pixels = zlib.deflateSync(Buffer.concat(Array.from({ length: height }, () => row)));
  return Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), pngChunk('IHDR', ihdr), ...extra, pngChunk('IDAT', pixels), pngChunk('IEND', Buffer.alloc(0))]);
}
const segment = (marker, data) => {
  const head = Buffer.from([0xff, marker, 0, 0]);
  head.writeUInt16BE(data.length + 2, 2);
  return Buffer.concat([head, data]);
};
const jpeg = (side) => Buffer.concat([
  Buffer.from([0xff, 0xd8]), segment(0xe1, Buffer.from('Exif\0\0GPS-KONUM-GIZLI')), segment(0xfe, Buffer.from('YORUM-GIZLI')), segment(0xdb, Buffer.alloc(65)),
  segment(0xc0, Buffer.from([8, side >> 8, side & 255, side >> 8, side & 255, 1, 1, 0x11, 0])), segment(0xda, Buffer.from([1, 1, 0, 0, 63, 0])), Buffer.from([0x12, 0x34, 0xff, 0x00, 0x56, 0xff, 0xd9]), Buffer.from('<script>EK-VERI</script>'),
]);
function webp(side) {
  const bits = Buffer.alloc(5);
  bits[0] = 0x2f;
  bits.writeUInt32LE(((side - 1) | ((side - 1) << 14)) >>> 0, 1);
  const chunk = (t, d) => {
    const h = Buffer.alloc(8);
    h.write(t, 'latin1');
    h.writeUInt32LE(d.length, 4);
    return Buffer.concat([h, d, Buffer.alloc(d.length % 2)]);
  };
  const body = Buffer.concat([Buffer.from('WEBP'), chunk('VP8L', bits), chunk('EXIF', Buffer.from('GPS-KONUM-GIZLI!'))]);
  const head = Buffer.alloc(8);
  head.write('RIFF');
  head.writeUInt32LE(body.length, 4);
  return Buffer.concat([head, body]);
}
const set = (color) => ({ sm: png(96, 96, color).toString('base64'), md: png(256, 256, color).toString('base64'), lg: png(512, 512, color).toString('base64') });
const throws = (fn) => {
  try {
    fn();
    return false;
  } catch (e) {
    return e.statusCode === 400;
  }
};

section('Dosya denetimi ve üst veri temizliği');
for (const [name, buf] of [['JPEG', jpeg(96)], ['PNG', png(96, 96, [1, 2, 3], [pngChunk('tEXt', Buffer.from('Comment\0GPS-KONUM-GIZLI')), pngChunk('eXIf', Buffer.from('GPS-KONUM-GIZLI'))])], ['WebP', webp(96)]]) {
  const out = inspectImage(buf);
  check(`${name}: tür ve ölçü okunur; konum / yorum / ek veri atılır`, out.width === 96 && out.height === 96 && !/GIZLI|EK-VERI/.test(out.data.toString('latin1')), `${out.mime} ${out.width}x${out.height}`);
}
check('görsel olmayan dosya reddedilir (SVG, HTML, PDF, GIF)', ['<svg xmlns="http://www.w3.org/2000/svg"><script/></svg>', '<html><body>merhaba dünya</body></html>', '%PDF-1.4 sahte belge içeriği burada', 'GIF89a............................'].every((t) => throws(() => inspectImage(Buffer.from(t)))));
check('yarım dosya reddedilir', throws(() => inspectImage(png(96, 96).subarray(0, 50))) && throws(() => inspectImage(jpeg(96).subarray(0, 40))));

const d = await db();
const users = d.collection('users');
const u = (email) => users.findOne({ email });
const emails = { S: 'ogrenci@ods.edu.tr', S2: 'ogrenci2@ods.edu.tr', D: 'danisman@ods.edu.tr', D2: 'danisman2@ods.edu.tr', A: 'bolumbaskani@ods.edu.tr' };
const T = {};
const U = {};
for (const [k, email] of Object.entries(emails)) {
  T[k] = await login(email, undefined, k === 'A' ? 'admin' : undefined);
  U[k] = await u(email);
}
// Başka danışmanın ve başka fakültenin öğrencisi
const other = await users.findOne({ role: 'ogrenci', danisman: U.D2._id });
const farAway = await users.findOne({ role: 'ogrenci', department: { $ne: U.A.department }, danisman: { $ne: null } });
T.O = await login(other.email);
T.F = await login(farAway.email);
const upload = (token, color) => call('/photos/me', { method: 'PUT', token, body: set(color) });
const fetchPhoto = (id, token, size = 'sm') => fetch(`${B}/photos/${id}?size=${size}`, { headers: token ? { Authorization: `Bearer ${token}` } : {} });
const versions = async (token, ids) => (await call(`/photos/versions?ids=${ids.map(String).join(',')}`, { token })).data.photos;

section('Yükleme: yalnızca kendi fotoğrafı, denetimli');
check('oturumsuz yükleme ve görüntüleme yok', (await call('/photos/me', { method: 'PUT', body: set([1, 1, 1]) })).status === 401 && (await fetchPhoto(U.S._id)).status === 401);
for (const k of ['S', 'S2', 'D', 'D2', 'A', 'O', 'F']) {
  const r = await upload(T[k], [k.length * 40, 120, 80]);
  if (r.status !== 200) console.log('    yükleme:', k, r.status, r.data.message);
}
const stored = await users.findOne({ _id: U.S._id });
check('üç rol de fotoğraf yükler; kullanıcı belgesinde yalnızca sürüm tutulur', Boolean(stored.photo?.version) && JSON.stringify(stored.photo).length < 200 && (await d.collection('userphotos').countDocuments({ removedAt: null })) === 7);
check('başkası adına yükleme yolu yok', (await call(`/photos/${U.S2._id}`, { method: 'PUT', token: T.S, body: set([9, 9, 9]) })).status === 404);
check('istekle hedef kullanıcı gönderilemez', (await call('/photos/me', { method: 'PUT', token: T.S, body: { ...set([9, 9, 9]), user: String(U.S2._id) } })).status === 400);
check('yanlış ölçü reddedilir', (await call('/photos/me', { method: 'PUT', token: T.S, body: { ...set([5, 5, 5]), md: png(255, 256).toString('base64') } })).status === 400);
check('kare olmayan görsel reddedilir', (await call('/photos/me', { method: 'PUT', token: T.S, body: { ...set([5, 5, 5]), sm: png(96, 120).toString('base64') } })).status === 400);
check('sahte tür reddedilir', (await call('/photos/me', { method: 'PUT', token: T.S, body: { ...set([5, 5, 5]), lg: Buffer.from('<svg onload=alert(1)>'.repeat(5)).toString('base64') } })).status === 400);
check('aşırı büyük gövde reddedilir', [400, 413].includes((await call('/photos/me', { method: 'PUT', token: T.S, body: { ...set([5, 5, 5]), lg: 'A'.repeat(1200000) } })).status));
check('eksik boyut reddedilir', (await call('/photos/me', { method: 'PUT', token: T.S, body: { sm: set([1, 1, 1]).sm } })).status === 400);

section('Görme yetkisi');
const see = async (viewer, target) => (await fetchPhoto(U[target]?._id || target, T[viewer])).status;
check('herkes kendi fotoğrafını görür', (await see('S', 'S')) === 200 && (await see('D', 'D')) === 200 && (await see('A', 'A')) === 200);
check('öğrenci kendi danışmanının fotoğrafını görür', (await see('S', 'D')) === 200);
check('öğrenci başka danışmanın fotoğrafını göremez', (await see('S', 'D2')) === 404);
check('öğrenci başka öğrencinin fotoğrafını göremez', (await see('S', other._id)) === 404 && (await see('S', 'S2')) === 404);
check('danışman kendi öğrencisinin fotoğrafını görür', (await see('D', 'S')) === 200 && (await see('D', 'S2')) === 200);
check('danışman kapsamı dışındaki öğrenciyi göremez', (await see('D', other._id)) === 404 && (await see('D2', 'S')) === 404);
check('bölüm başkanı kendi bölümünü görür', (await see('A', 'S')) === 200);
check('bölüm başkanı başka bölümü göremez', (await see('A', farAway._id)) === 404);
const batch = await versions(T.D, [U.S._id, U.S2._id, other._id, farAway._id, U.D._id]);
check('toplu sürüm sorgusu yalnızca yetkili kimlikleri döndürür', Object.keys(batch).sort().join() === [U.S._id, U.S2._id, U.D._id].map(String).sort().join(), Object.keys(batch).length);
check('100’den fazla kimlik ve geçersiz kimlik reddedilir', (await call(`/photos/versions?ids=${Array(101).fill(String(U.S._id)).join(',')}`, { token: T.A })).status === 400 && (await call('/photos/versions?ids=abc', { token: T.A })).status === 400);
const res = await fetchPhoto(U.S._id, T.S, 'lg');
const bytes = Buffer.from(await res.arrayBuffer());
check('dosya doğru türle, yalnızca özel önbellekle ve ölçüsünde verilir', res.headers.get('content-type') === 'image/png' && /private/.test(res.headers.get('cache-control')) && res.headers.get('x-content-type-options') === 'nosniff' && inspectImage(bytes).width === 512);
check('var olmayan ve yetkisiz istek aynı yanıtı verir', (await fetchPhoto('0123456789abcdef01234567', T.S)).status === 404);

section('Değiştirme, kaldırma, kayıt');
const v1 = (await users.findOne({ _id: U.S._id })).photo.version;
await upload(T.S, [200, 40, 40]);
const v2 = (await users.findOne({ _id: U.S._id })).photo.version;
check('yeni fotoğraf yeni sürüm alır ve tek kayıt kalır', v1 !== v2 && (await d.collection('userphotos').countDocuments({ user: U.S._id })) === 1);
check('danışman yeni sürümü görür', (await versions(T.D, [U.S._id]))[String(U.S._id)] === v2);
check('değişiklik öğrencinin güncelleme geçmişine yazılır', (await d.collection('profilechanges').countDocuments({ student: U.S._id, fields: 'profil fotoğrafı' })) >= 2);
for (const [who, token] of [['danışman', T.D], ['öğrenci', T.S], ['yönetici', T.A]]) {
  check(`${who} başkasının fotoğrafını kaldıramaz (uç yok)`, (await call(`/photos/${U.S2._id}/remove`, { method: 'POST', token, body: { reason: 'deneme' } })).status === 404);
}
check('yükleme denetim kaydındadır', (await d.collection('auditlogs').countDocuments({ action: 'photo.update', targetId: U.S._id })) >= 2);
check('kullanıcı kendi fotoğrafını kaldırır', (await call('/photos/me/remove', { method: 'POST', token: T.S })).status === 200 && !(await users.findOne({ _id: U.S._id })).photo && (await see('S', 'S')) === 404);
const cleared = await d.collection('userphotos').findOne({ user: U.S._id });
check('kaldırılan fotoğrafın dosyaları boşaltılır', !cleared.sm && !cleared.md && !cleared.lg && Boolean(cleared.removedAt));
check('olmayan fotoğraf kaldırılamaz', (await call('/photos/me/remove', { method: 'POST', token: T.S })).status === 404);
check('silme isteği kapalıdır', (await call('/photos/me', { method: 'DELETE', token: T.D })).status === 405);
const me = await call('/auth/me', { token: T.D });
const list = await call('/admin/directory?limit=10', { token: T.A });
check('kullanıcı yanıtlarında dosya veya depolama yolu yoktur', JSON.stringify(me.data).length < 2000 && !/userphotos|"sm"|"lg"/.test(JSON.stringify(list.data)));
const bad = await call('/students/me/profile', { method: 'PUT', token: T.S, body: { photoUrl: 'https://kotu.example/izle.png', phone: '0555 111 22 33' } });
check('eski "fotoğraf bağlantısı" alanı artık yazılmaz', bad.status === 200 && !(await d.collection('studentprofiles').findOne({ student: U.S._id })).photoUrl);

section('Öğrencinin kimlik kartı ve danışmanı');
const id = (await call('/students/me/identity', { token: T.S })).data;
check('kimlik kartı: numara, fakülte, bölüm, sınıf, durum', id.student.studentNo === U.S.studentNo && Boolean(id.student.faculty) && Boolean(id.student.department) && id.student.status === 'active', id.student);
check('yalnızca kendi güncel danışmanı verilir', String(id.advisor._id) === String(U.D._id) && Boolean(id.advisor.faculty) && Boolean(id.advisor.email));
check('akademik kayıtlar öğrencinin kendisine aittir; iç kimlik içermez', Array.isArray(id.academic) && !/importJobId|"student"/.test(JSON.stringify(id.academic)));
check('danışmanlık geçmişi tarihleriyle verilir', id.assignments.length >= 1 && Boolean(id.assignments[0].validFrom));
check('danışman ve yönetici bu öğrenci ucunu kullanamaz', (await call('/students/me/identity', { token: T.D })).status === 403 && (await call('/students/me/identity', { token: T.A })).status === 403);
const view = await call(`/danisman/students/${U.S._id}`, { token: T.D });
check('danışman öğrenci kartında akademik bağlılığı görür', Boolean(view.data.student.faculty?.name) && Boolean(view.data.student.department?.name) && view.data.student.classYear > 0);
check('danışman kapsam dışı öğrenciyi açamaz', (await call(`/danisman/students/${other._id}`, { token: T.D })).status === 404);
const roster = (await call(`/danisman/my-students?q=${U.S.studentNo}`, { token: T.D })).data.students[0];
check('öğrenci listesi dış fotoğraf bağlantısı taşımaz', roster?.studentNo === U.S.studentNo && !('photoUrl' in roster), roster);

section('Örnek veri etiketleri ve üretim koruması');
const names = await users.find({}, { projection: { name: 1 } }).toArray();
const labels = [...names.map((x) => x.name), ...(await d.collection('academicsnapshots').distinct('sourceSystem')), ...(await d.collection('organizationunits').distinct('source')), ...(await d.collection('notifications').distinct('message'))];
const dirty = labels.filter((x) => /demo|test user|test kullanıcı/i.test(String(x)));
check('kullanıcıya görünen verilerde "demo" etiketi yok', dirty.length === 0, dirty.slice(0, 5));
const meta = await call('/meta');
check('sunucu bilgisinde demo bayrağı yok', meta.status === 200 && !('demo' in meta.data));
const mongoose = require('mongoose');
await mongoose.connect(process.env.TEST_MONGO_URI);
const guard = require('../src/services/productionGuard');
const refused = await guard.assertNoSampleAccounts().then(() => false, (e) => /örnek hesap/.test(e.message));
check('üretim koruması bilinen şifreli örnek hesapları reddeder', refused);
await mongoose.disconnect();

await summary();
