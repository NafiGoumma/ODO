const mongoose = require('mongoose');

// Sorgu filtrelerindeki kullanıcı kaynaklı $operatörleri etkisizleştir ($eq ile sarılır).
// Kod içinde bilinçli kullanılan operatörler mongoose.trusted() ile işaretlenir.
mongoose.set('sanitizeFilter', true);

let memoryServer = null;

async function connectDB() {
  let uri = process.env.MONGO_URI;
  let inMemory = false;

  if (!uri) {
    // Geliştirme kolaylığı: MONGO_URI yoksa bellek içi MongoDB başlat.
    // İşlem (transaction) desteği için tek sunuculu replica set
    const { MongoMemoryReplSet } = require('mongodb-memory-server');
    memoryServer = await MongoMemoryReplSet.create({ replSet: { count: 1, storageEngine: 'wiredTiger' } });
    uri = memoryServer.getUri('ods');
    inMemory = true;
  }

  await mongoose.connect(uri);
  console.log(`MongoDB bağlandı${inMemory ? ' (bellek içi - veriler kalıcı değil)' : ''}`);
  return { inMemory };
}

async function disconnectDB() {
  await mongoose.disconnect();
  if (memoryServer) await memoryServer.stop();
}

module.exports = { connectDB, disconnectDB };
