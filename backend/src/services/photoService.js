// Profil fotoğrafı: yükleme, kaldırma ve kimin kimin fotoğrafını görebileceği.
const crypto = require('crypto');
const mongoose = require('mongoose');
const AppError = require('../utils/AppError');
const User = require('../models/User');
const UserPhoto = require('../models/UserPhoto');
const Notification = require('../models/Notification');
const ProfileChange = require('../models/ProfileChange');
const { inspectImage } = require('../utils/imageCheck');
const { scopeFilter } = require('../policies/scope');

const T = mongoose.trusted;
// Arayüzdeki kullanım yerlerine göre kare boyutlar ve dosya sınırları
const SIZES = { sm: { side: 96, max: 60 * 1024 }, md: { side: 256, max: 180 * 1024 }, lg: { side: 512, max: 500 * 1024 } };

/* ───────── Görme yetkisi ───────── */

// Verilen kimliklerden, bu kullanıcının fotoğrafını görebileceklerini döndürür.
//   herkes     → kendisi; kendisine bildirim göndermiş personel
//   yönetici   → yetki alanındaki kullanıcılar
//   danışman   → kendi etkin öğrencileri
//   öğrenci    → kendi danışmanı
async function visibleIds(viewer, ids) {
  const own = String(viewer._id);
  const wanted = [...new Set(ids.map(String))];
  const allowed = new Set(wanted.filter((x) => x === own));
  const rest = wanted.filter((x) => x !== own);
  if (!rest.length) return allowed;
  const add = (list) => list.forEach((x) => allowed.add(String(x)));
  if (viewer.role === 'admin') {
    const scope = scopeFilter(viewer);
    if (!Object.keys(scope).length) add(rest);
    else add(await User.find({ _id: T({ $in: rest }), ...scope }).distinct('_id'));
  } else if (viewer.role === 'danisman') {
    add(await User.find({ _id: T({ $in: rest }), role: 'ogrenci', isActive: true, danisman: viewer._id }).distinct('_id'));
  } else {
    if (viewer.danisman) add(rest.filter((x) => x === String(viewer.danisman._id || viewer.danisman)));
  }
  const unseen = rest.filter((x) => !allowed.has(x));
  if (unseen.length) {
    const senders = await Notification.find({ recipient: viewer._id, sender: T({ $in: unseen }) }).distinct('sender');
    if (senders.length) add(await User.find({ _id: T({ $in: senders }), role: T({ $ne: 'ogrenci' }) }).distinct('_id'));
  }
  return allowed;
}

async function versions(viewer, ids) {
  const allowed = await visibleIds(viewer, ids);
  if (!allowed.size) return {};
  const rows = await User.find({ _id: T({ $in: [...allowed] }), 'photo.version': T({ $exists: true }) }).select('photo.version').lean();
  return Object.fromEntries(rows.map((u) => [String(u._id), u.photo.version]));
}

// Yetkisiz veya fotoğrafsız her durumda aynı yanıt (404): kimin fotoğrafı olduğu sızdırılmaz
async function read(viewer, userId, size) {
  const none = () => new AppError('Fotoğraf bulunamadı', 404);
  if (!(await visibleIds(viewer, [userId])).has(String(userId))) throw none();
  const doc = await UserPhoto.findOne({ user: userId, removedAt: null }).select(`mime version +${size}`);
  if (!doc?.[size]?.length) throw none();
  return { mime: doc.mime, data: doc[size], version: doc.version };
}

/* ───────── Yükleme ve kaldırma ───────── */

function decode(name, base64) {
  const { side, max } = SIZES[name];
  const image = inspectImage(Buffer.from(base64, 'base64'));
  if (image.width !== side || image.height !== side) throw new AppError(`Fotoğraf ${side}×${side} piksel kare olmalı (${name})`, 400);
  if (image.data.length > max) throw new AppError(`Fotoğraf dosyası çok büyük (en fazla ${Math.round(max / 1024)} KB)`, 400);
  return image;
}

// Yalnızca oturum sahibinin kendi fotoğrafı yazılır (hedef kimlik istekten alınmaz)
async function save(user, input) {
  const images = Object.fromEntries(Object.keys(SIZES).map((k) => [k, decode(k, input[k])]));
  const types = new Set(Object.values(images).map((i) => i.mime));
  if (types.size !== 1) throw new AppError('Üç boyut aynı dosya türünde olmalı', 400);
  const version = crypto.randomBytes(9).toString('hex');
  await UserPhoto.updateOne(
    { user: user._id },
    { $set: { version, mime: [...types][0], sm: images.sm.data, md: images.md.data, lg: images.lg.data }, $unset: { removedAt: 1, removedBy: 1, removeReason: 1 } },
    { upsert: true }
  );
  await User.updateOne({ _id: user._id }, { $set: { photo: { version, updatedAt: new Date() } } });
  if (user.role === 'ogrenci') await ProfileChange.create({ student: user._id, fields: ['profil fotoğrafı'] });
  return { version };
}

async function clear(target, actor, reason) {
  const had = await User.exists({ _id: target._id, 'photo.version': T({ $exists: true }) });
  if (!had) throw new AppError('Kaldırılacak fotoğraf yok', 404);
  await UserPhoto.updateOne({ user: target._id }, { $unset: { sm: 1, md: 1, lg: 1 }, $set: { removedAt: new Date(), removedBy: actor._id, removeReason: reason } });
  await User.updateOne({ _id: target._id }, { $unset: { photo: 1 } });
  if (target.role === 'ogrenci') await ProfileChange.create({ student: target._id, fields: ['profil fotoğrafı'] });
}

module.exports = { SIZES, visibleIds, versions, read, save, clear };
