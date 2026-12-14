require('dotenv').config();
const app = require('./app');
const { connectDB, disconnectDB } = require('./config/db');
const { seed } = require('./seed');
const User = require('./models/User');

const isProd = process.env.NODE_ENV === 'production';

if (!process.env.JWT_SECRET || process.env.JWT_SECRET.length < 32) {
  console.error('JWT_SECRET tanımlı değil veya çok kısa (en az 32 karakter). backend/.env dosyasını kontrol edin.');
  process.exit(1);
}

const PORT = process.env.PORT || 5000;
// Varsayılan olarak yalnızca bu bilgisayardan erişilir; ağa açmak için HOST=0.0.0.0
const HOST = process.env.HOST || '127.0.0.1';

(async () => {
  try {
    const { inMemory } = await connectDB();
    // Panelden kaydedilen genel ayarlar (ör. üniversite bağlantısı) belleğe alınır
    await require('./services/settingsService').load();
    // Geliştirmede kullanıcı yoksa (yeni/boş veritabanı) demo veriyi yükle.
    // Üretimde asla bilinen şifreli demo hesaplar oluşturulmaz.
    // Gerçek üniversite servisi (selcuk) kullanılırken boş veritabanına demo veri yüklenmez: her şey eşitlemeyle gelir
    if (!isProd && !require('./integration/universityProvider').isSelcuk() && (inMemory || (await User.estimatedDocumentCount()) === 0)) {
      console.log('Veritabanı boş, demo veri yükleniyor...');
      await seed();
    }
    if (isProd) await require('./services/productionGuard').assertNoSampleAccounts();
    // Eski veritabanında arama özeti eksik olan öğrenciler tamamlanır (yalnızca türetilmiş alan)
    const rebuilt = await require('./services/searchIndex').rebuild({ onlyMissing: true });
    if (rebuilt) console.log(`Arama özeti üretildi: ${rebuilt} öğrenci`);
    // Deneme üniversite servisi (UNIVERSITY_MOCK=1): gerçek API adresi gelene kadar aynı süreçte, ayrı portta çalışır
    if (process.env.UNIVERSITY_MOCK === '1') {
      if (isProd) throw new Error('Deneme üniversite servisi üretimde çalıştırılamaz (UNIVERSITY_MOCK)');
      const mock = await require('./integration/universityMock').startMock();
      process.env.UNIVERSITY_API_URL ||= mock.url;
    }
    require('./services/universitySync').startScheduler();
    // E-posta kuyruğu (Faz 8): MAIL_TRANSPORT=json iken hiçbir şey gerçekten gönderilmez
    await require('./services/mailQueue').start();
    // Dönemler (Faz 10): tanımlı değilse oluşturulur; bitmiş dönem kendiliğinden kapanır
    require('./services/termService').startScheduler();
    const server = app.listen(PORT, HOST, () => console.log(`API çalışıyor: http://${HOST}:${PORT}`));

    const shutdown = async () => {
      server.close();
      await disconnectDB();
      process.exit(0);
    };
    process.on('SIGINT', shutdown);
    process.on('SIGTERM', shutdown);
  } catch (err) {
    console.error('Sunucu başlatılamadı:', err.message);
    process.exit(1);
  }
})();
