// Üretim koruması: geliştirme için üretilen, şifresi herkesçe bilinen örnek hesaplar bulunan bir veritabanıyla
// üretim ortamı açılmaz. Böylece örnek kayıtlar gerçek üniversite kaydı gibi yayına giremez.
const bcrypt = require('bcryptjs');
const mongoose = require('mongoose');
const User = require('../models/User');

const SAMPLE_EMAILS = ['admin@ods.edu.tr', 'rektor@ods.edu.tr', 'dekan@ods.edu.tr', 'bolumbaskani@ods.edu.tr', 'danisman@ods.edu.tr', 'ogrenci@ods.edu.tr'];
const SAMPLE_PASSWORD = 'Demo1234';

async function assertNoSampleAccounts() {
  const accounts = await User.find({ email: mongoose.trusted({ $in: SAMPLE_EMAILS }) }).select('+password email isActive').lean();
  for (const a of accounts) {
    if (a.isActive !== false && (await bcrypt.compare(SAMPLE_PASSWORD, a.password))) {
      throw new Error(`Üretim ortamında bilinen şifreli örnek hesap bulundu (${a.email}). Bu veritabanı yalnızca geliştirme içindir; üretim için boş bir veritabanı kullanın; hesaplar üniversite eşitlemesiyle gelir.`);
    }
  }
}

module.exports = { assertNoSampleAccounts };
