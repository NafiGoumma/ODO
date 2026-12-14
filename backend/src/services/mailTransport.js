// E-posta gönderim katmanı (Faz 8). MAIL_TRANSPORT:
//   json → hiçbir şey göndermez; ileti oluşturulur ve "gönderildi" sayılır (geliştirme ve testlerde VARSAYILAN)
//   smtp → bölümün SMTP (Zimbra) ayarlarıyla gönderir (production'da varsayılan)
// Testlerde gerçek SMTP kullanılmaz. Geliştirme/test ortamında "@hata.invalid" ile biten alıcı, SMTP hatası benzetimidir.
const nodemailer = require('nodemailer');
const AppError = require('../utils/AppError');
const { open } = require('../utils/secretBox');

const mode = () => (process.env.MAIL_TRANSPORT || (process.env.NODE_ENV === 'production' ? 'smtp' : 'json')).toLowerCase();
const DEFAULT_FROM = () => process.env.MAIL_DEFAULT_FROM || 'ODO <no-reply@ods.local>';

// settings: MailSettings kaydı (lean) ya da null
function ready(settings) {
  if (mode() === 'json') return true;
  return Boolean(settings?.host && settings.fromAddress);
}

function transporter(settings) {
  if (mode() === 'json') return nodemailer.createTransport({ jsonTransport: true });
  if (!ready(settings)) throw new AppError('Bölümün e-posta (SMTP) ayarları yapılmamış. Bölüm başkanı E-posta → Ayarlar bölümünden tamamlamalıdır.', 409);
  const password = settings.passwordSealed ? open(settings.passwordSealed) : undefined;
  if (settings.passwordSealed && password === undefined) throw new AppError('SMTP parolası çözülemedi (SETTINGS_SECRET değişmiş olabilir). Parolayı yeniden girin.', 409);
  return nodemailer.createTransport({
    host: settings.host,
    port: settings.port,
    secure: settings.security === 'ssl',
    requireTLS: settings.security === 'starttls',
    ignoreTLS: settings.security === 'none',
    auth: settings.user ? { user: settings.user, pass: password || '' } : undefined,
    connectionTimeout: 15000,
    greetingTimeout: 15000,
    socketTimeout: 30000,
  });
}

const fromOf = (settings) => (settings?.fromAddress ? { name: settings.fromName || 'ÖDO', address: settings.fromAddress } : DEFAULT_FROM());

async function send(settings, { to, subject, text, html }) {
  if (process.env.NODE_ENV !== 'production' && /@hata\.invalid$/i.test(to)) throw new Error('Benzetim: SMTP sunucusu iletiyi reddetti (550)');
  const info = await transporter(settings).sendMail({ from: fromOf(settings), to, subject, text, html, ...(settings?.replyTo ? { replyTo: settings.replyTo } : {}) });
  return { messageId: info.messageId };
}

module.exports = { mode, ready, send };
