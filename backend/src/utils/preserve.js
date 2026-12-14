// Kayıt koruma: üniversite kayıtları uygulama üzerinden KALICI OLARAK SİLİNEMEZ.
// Her model bu eklentiyi kullanır; denetleyiciler yanlışlıkla silme çağırsa bile veritabanı katmanı reddeder.
// Yaşam döngüsü işlemleri (pasifleştir, arşivle, mezun, nakil, kapat) kayıtları korur.
//
// Tek istisna demo/test verisinin sıfırlanmasıdır (seed.js, `npm run seed -- --reset-demo`).
// Not: `Model.collection.*` (yerel sürücü) bu korumayı atlar; kaynakta kullanımı testle yasaklanır (tests/p11).
const { AsyncLocalStorage } = require('async_hooks');
const AppError = require('./AppError');

const purgeScope = new AsyncLocalStorage();
const MESSAGE = 'Kayıtlar kalıcı olarak silinemez. Pasifleştirme, arşivleme veya kapatma işlemini kullanın.';

function refuse() {
  if (purgeScope.getStore() === true) return;
  throw new AppError(MESSAGE, 405);
}

function preserve(schema) {
  schema.pre('deleteOne', { document: true, query: false }, refuse);
  schema.pre('deleteOne', { document: false, query: true }, refuse);
  schema.pre('deleteMany', refuse);
  schema.pre('findOneAndDelete', refuse); // findByIdAndDelete de bunu kullanır
  schema.pre('bulkWrite', function guardBulk(...args) {
    const ops = args.find((a) => Array.isArray(a));
    if (ops?.some((o) => o.deleteOne || o.deleteMany)) refuse();
  });
}

// Yalnızca demo verisi sıfırlanırken: fn içindeki silmelere izin verir
const allowDemoReset = (fn) => purgeScope.run(true, fn);

module.exports = { preserve, allowDemoReset, MESSAGE };
