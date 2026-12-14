// Docker deneme kurulumunun açılışı (docker-compose.yml). Elle kurulumda kullanılmaz; orada "npm start" yeterlidir.
// 1) JWT anahtarı verilmemişse bu açılışa özel rastgele bir anahtar üretilir (yeniden başlatınca oturumlar kapanır).
// 2) Ayar şifreleme anahtarı (SETTINGS_SECRET) verilmemişse BİR KEZ üretilip kalıcı klasöre (secrets birimi) yazılır;
//    her açılışta oradan okunur. Böylece panelden kaydedilen gizli ayarlar yeniden başlatınca da açılabilir.
// 3) Veritabanı boşsa demo veri ve bugüne göre örnek görüşmeler yüklenir; KVKK kararı olmayan demo hesaplara örnek karar yazılır.
//    ODO_DEMO_DATA=0 (Selçuk test API'si kurulumu, docker-compose.selcuk.yml) iken demo veri HİÇ yüklenmez:
//    kullanıcılar ve öğrenciler yalnızca üniversite eşitlemesinden gelir.
// 4) Sunucu başlar.
const { spawnSync } = require('child_process');
const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
const mongoose = require('mongoose');

process.env.JWT_SECRET ||= crypto.randomBytes(48).toString('hex');

if (!process.env.SETTINGS_SECRET) {
  const file = process.env.SETTINGS_SECRET_FILE || path.join(__dirname, 'secrets', 'settings.key');
  try {
    if (!fs.existsSync(file)) {
      fs.mkdirSync(path.dirname(file), { recursive: true });
      fs.writeFileSync(file, crypto.randomBytes(32).toString('base64'), { mode: 0o600, flag: 'wx' });
    }
    process.env.SETTINGS_SECRET = fs.readFileSync(file, 'utf8').trim();
  } catch (e) {
    console.error(`Ayar şifreleme anahtarı hazırlanamadı (${e.message}); gizli ayarlar kaydedilemeyecek.`);
  }
}

const run = (args) => {
  const { status } = spawnSync(process.execPath, args, { stdio: 'inherit', env: process.env });
  if (status !== 0) throw new Error(`${args.join(' ')} başarısız (kod ${status})`);
};

(async () => {
  const demo = process.env.ODO_DEMO_DATA !== '0';
  if (process.env.NODE_ENV !== 'production' && !demo) {
    run(['scripts/migrate-meeting-channel.js', '--apply']);
  } else if (process.env.NODE_ENV !== 'production') {
    await mongoose.connect(process.env.MONGO_URI);
    const empty = (await mongoose.connection.db.collection('users').countDocuments()) === 0;
    await mongoose.disconnect();
    if (empty) {
      run(['src/seed.js']);
      run(['scripts/demo-home.js', '--apply']);
    }
    // Hazır demo verisi (ods.archive.gz) Faz 4'ten önce üretildi: KVKK kararı olmayan demo hesaplara örnek karar yazılır
    run(['scripts/demo-consents.js', '--apply']);
    run(['scripts/migrate-meeting-channel.js', '--apply']);
  }
  require('./src/server');
})().catch((e) => {
  console.error('Kurulum başlatılamadı:', e.message);
  process.exit(1);
});
