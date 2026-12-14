// Gizli ayarların şifrelenmesi (AES-256-GCM). Anahtar SETTINGS_SECRET ortam değişkeninden gelir: 32 baytlık base64
// (üretmek için: node -e "console.log(require('crypto').randomBytes(32).toString('base64'))").
// Anahtar yoksa gizli değer kaydedilemez; şifrelenmiş değer anahtarsız açılamaz. Anahtar veritabanına yazılmaz.
const crypto = require('crypto');
const AppError = require('./AppError');

const PREFIX = 'v1';

function key() {
  const raw = process.env.SETTINGS_SECRET;
  if (!raw) return null;
  const buf = Buffer.from(raw, 'base64');
  return buf.length === 32 ? buf : null;
}

const enabled = () => Boolean(key());

function seal(text) {
  const k = key();
  if (!k) throw new AppError('Gizli ayarlar kaydedilemiyor: sunucuda SETTINGS_SECRET (32 baytlık base64) tanımlı değil. Sistem yöneticisine bildirin.', 400);
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', k, iv);
  const data = Buffer.concat([cipher.update(String(text), 'utf8'), cipher.final()]);
  return [PREFIX, iv.toString('base64'), cipher.getAuthTag().toString('base64'), data.toString('base64')].join(':');
}

// Açılamazsa (anahtar yok, değişmiş ya da kayıt bozuk) undefined döner; sebebi sunucu günlüğüne yazılır
function open(sealed) {
  if (!sealed) return undefined;
  const k = key();
  try {
    const [prefix, iv, tag, data] = String(sealed).split(':');
    if (prefix !== PREFIX || !k) throw new Error(k ? 'biçim' : 'SETTINGS_SECRET yok');
    const decipher = crypto.createDecipheriv('aes-256-gcm', k, Buffer.from(iv, 'base64'));
    decipher.setAuthTag(Buffer.from(tag, 'base64'));
    return Buffer.concat([decipher.update(Buffer.from(data, 'base64')), decipher.final()]).toString('utf8');
  } catch (e) {
    console.error('Gizli ayar açılamadı:', e.message);
    return undefined;
  }
}

module.exports = { enabled, seal, open };
