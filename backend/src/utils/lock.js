// Aynı anahtar için işlemleri sıraya koyar (ör. bir danışmanın görüşme planlaması): "boş mu?" denetimi ile kayıt
// arasına başka bir istek giremez. Sunucu tek süreç olarak çalışır; birden çok sunucuda veritabanı düzeyinde kilit gerekir.
const tails = new Map();

async function withLock(key, task) {
  const previous = tails.get(key) || Promise.resolve();
  const run = previous.catch(() => {}).then(task);
  const tail = run.catch(() => {});
  tails.set(key, tail);
  try {
    return await run;
  } finally {
    if (tails.get(key) === tail) tails.delete(key);
  }
}

module.exports = { withLock };
