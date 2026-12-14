// E-posta kuyruğu (Faz 8): iletiler sırayla, dakikalık hız sınırıyla gönderilir; hata alan ileti aralıklarla en çok
// 3 kez denenir, sonra "failed" olur ve sebebi kaydedilir. Aynı ileti iki kez alınmaz (durum değişimi tek adımda).
// MAIL_RATE_PER_MIN (varsayılan 30), MAIL_TICK_MS (varsayılan 2000), MAIL_RETRY_MS (varsayılan 60000, deneme başına artar).
const mongoose = require('mongoose');
const MailMessage = require('../models/MailMessage');
const MailJob = require('../models/MailJob');
const MailSettings = require('../models/MailSettings');
const transport = require('./mailTransport');
const { toHtml } = require('./mailRender');

const T = mongoose.trusted;
const MAX_ATTEMPTS = 3;
const num = (v, d) => (Number.isFinite(Number(v)) && Number(v) > 0 ? Number(v) : d);
const rate = () => num(process.env.MAIL_RATE_PER_MIN, 30);
const tickMs = () => num(process.env.MAIL_TICK_MS, 2000);
const retryMs = () => num(process.env.MAIL_RETRY_MS, 60000);

let timer = null;
let running = false;

async function finishJob(jobId) {
  const [queued, sent, failed] = await Promise.all([
    MailMessage.countDocuments({ job: jobId, status: T({ $in: ['queued', 'sending'] }) }),
    MailMessage.countDocuments({ job: jobId, status: 'sent' }),
    MailMessage.countDocuments({ job: jobId, status: 'failed' }),
  ]);
  const status = queued ? 'sending' : failed === 0 ? 'done' : sent === 0 ? 'failed' : 'partial';
  await MailJob.updateOne({ _id: jobId }, { $set: { sent, failed, status, ...(queued ? {} : { finishedAt: new Date() }) } });
}

async function tick() {
  if (running) return;
  running = true;
  try {
    const sentLastMinute = await MailMessage.countDocuments({ status: 'sent', sentAt: T({ $gt: new Date(Date.now() - 60000) }) });
    let budget = rate() - sentLastMinute;
    const touched = new Set();
    const settingsOf = new Map();
    while (budget > 0) {
      const msg = await MailMessage.findOneAndUpdate(
        { status: 'queued', nextAttemptAt: T({ $lte: new Date() }) },
        { $set: { status: 'sending' }, $inc: { attempts: 1 } },
        { sort: { nextAttemptAt: 1, _id: 1 }, new: true },
      );
      if (!msg) break;
      touched.add(String(msg.job));
      try {
        const job = await MailJob.findById(msg.job).select('department').lean();
        const key = String(job?.department);
        if (!settingsOf.has(key)) settingsOf.set(key, await MailSettings.findOne({ department: job?.department }).lean());
        await transport.send(settingsOf.get(key), { to: msg.to, subject: msg.subject, text: msg.text, html: toHtml(msg.text) });
        await MailMessage.updateOne({ _id: msg._id }, { $set: { status: 'sent', sentAt: new Date(), lastError: undefined } });
        budget--;
      } catch (e) {
        const reason = String(e.message || 'Gönderilemedi').slice(0, 300);
        const last = msg.attempts >= MAX_ATTEMPTS;
        await MailMessage.updateOne({ _id: msg._id }, { $set: { status: last ? 'failed' : 'queued', lastError: reason, nextAttemptAt: new Date(Date.now() + retryMs() * msg.attempts) } });
      }
    }
    for (const id of touched) await finishJob(id);
  } catch (e) {
    console.error('E-posta kuyruğu:', e.message);
  } finally {
    running = false;
  }
}

// Sunucu açılışında: yarıda kalan ("sending") iletiler kuyruğa döner, düzenli gönderim başlar
async function start() {
  if (timer) return;
  await MailMessage.updateMany({ status: 'sending' }, { $set: { status: 'queued' } }).catch(() => {});
  timer = setInterval(tick, tickMs());
  timer.unref?.();
}
function stop() { if (timer) clearInterval(timer); timer = null; }

module.exports = { start, stop, tick, finishJob, MAX_ATTEMPTS };
