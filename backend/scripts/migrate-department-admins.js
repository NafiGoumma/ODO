// 03.12.2026 kararı: yönetici yalnızca bölüm başkanıdır ve danışmanla AYNI hesaptır. Mevcut veritabanını buna taşır:
//   - bölüm düzeyindeki yönetici → danışman hesabı + bölüm başkanlığı (aynı e-posta ve şifre);
//   - üniversite ve fakülte yöneticisi → pasifleştirilir (SİLİNMEZ);
//   - deneme üniversite servisinin veri dosyası varsa bölüm başkanı personel listesine işlenir;
//   - öğrenci cinsiyeti hesaba ve deneme servisinin veri dosyasına yazılır (artık üniversiteden gelir).
//   node scripts/migrate-department-admins.js           deneme: ne yapılacağını yazar
//   node scripts/migrate-department-admins.js --apply   uygular (önce yedek alın; API kapalıyken çalıştırın)
require('dotenv').config({ quiet: true });
const fs = require('fs');
const path = require('path');
const mongoose = require('mongoose');
const { connectDB, disconnectDB } = require('../src/config/db');
const User = require('../src/models/User');
const Department = require('../src/models/Department');
const StudentProfile = require('../src/models/StudentProfile');
const { genderOf } = require('../src/services/demoGender');
const RoleAssignment = require('../src/models/RoleAssignment');

const APPLY = process.argv.includes('--apply');
const REASON = 'Üniversite ve fakülte yöneticiliği kaldırıldı (03.12.2026)';

async function main() {
  await connectDB();
  const admins = await User.find({ role: 'admin' });
  const heads = [];
  for (const user of admins) {
    const department = user.department && user.isActive !== false ? await Department.findById(user.department) : null;
    if (department) {
      console.log(`bölüm başkanı: ${user.email} → ${department.name}`);
      heads.push({ user, department });
      if (APPLY) {
        Object.assign(user, { role: 'danisman', headOfDepartment: department._id, faculty: department.faculty });
        await user.save();
      }
    } else if (user.isActive !== false) {
      console.log(`pasifleştirilecek: ${user.email}`);
      if (APPLY) {
        Object.assign(user, { isActive: false, deactivatedAt: new Date(), lifecycle: { status: 'inactive', reason: REASON, changedAt: new Date() } });
        await user.save();
      }
    }
  }
  if (APPLY && admins.length) {
    await RoleAssignment.updateMany({ userId: mongoose.trusted({ $in: admins.map((a) => a._id) }), isActive: true }, { $set: { isActive: false, validTo: new Date(), endedAt: new Date(), endReason: REASON } });
  }
  // Daha önce taşınmış bölüm başkanları da veri dosyasında bulunmalı
  for (const user of await User.find({ headOfDepartment: mongoose.trusted({ $ne: null }) })) {
    if (!heads.some((h) => String(h.user._id) === String(user._id))) heads.push({ user, department: await Department.findById(user.headOfDepartment) });
  }

  // Cinsiyet artık hesapta tutulur ve üniversiteden gelir
  const students = await User.find({ role: 'ogrenci', gender: mongoose.trusted({ $exists: false }) }).select('name studentNo').lean();
  let filled = 0;
  for (const s of students) {
    const profile = await StudentProfile.findOne({ student: s._id }).select('form.personal.gender').lean();
    const gender = profile?.form?.personal?.gender || genderOf(s.name);
    if (!gender) continue;
    filled++;
    if (APPLY) await User.updateOne({ _id: s._id }, { $set: { gender } }, { timestamps: false });
  }
  console.log(`cinsiyet: ${filled}/${students.length} öğrenci hesabına yazılacak`);
  const genders = new Map((await User.find({ role: 'ogrenci' }).select('name studentNo gender').lean()).map((s) => [s.studentNo, s.gender || genderOf(s.name)]));

  const file = process.env.UNIVERSITY_MOCK_FILE || path.join(__dirname, '..', 'data', 'universite-deneme', `${mongoose.connection.name}.json`);
  if (fs.existsSync(file)) {
    const data = JSON.parse(fs.readFileSync(file, 'utf8'));
    let next = Math.max(100000, ...data.personel.map((p) => Number(p.sicilNo) || 0));
    for (const { user, department } of heads) {
      // Bölüm kodu: aynı bölümün personelinden ya da birim listesinden
      const colleague = await User.findOne({ role: 'danisman', department: department._id, _id: mongoose.trusted({ $ne: user._id }) }).lean();
      const code = data.personel.find((p) => p.eposta === user.email)?.birimKod
        || data.personel.find((p) => p.eposta === colleague?.email)?.birimKod
        || data.birimler.find((b) => b.tur === 'bolum' && (b.birimKod === department.code || b.birimAdi === department.name))?.birimKod;
      if (!code) { console.log(`deneme servisinde bölüm kodu bulunamadı: ${department.name}`); continue; }
      let person = data.personel.find((p) => p.eposta === user.email);
      if (!person) data.personel.push((person = { sicilNo: user.staffNo || String(++next), adSoyad: user.name, eposta: user.email, unvan: 'Öğretim Üyesi', birimKod: code, aktif: true }));
      person.bolumBaskani = true;
      console.log(`deneme servisi: ${user.email} → ${code} bölüm başkanı (sicil ${person.sicilNo})`);
    }
    for (const o of data.ogrenciler) {
      const gender = genders.get(o.ogrenciNo);
      if (!o.cinsiyet && gender) o.cinsiyet = gender === 'female' ? 'K' : 'E';
    }
    if (APPLY) fs.writeFileSync(file, JSON.stringify(data, null, 1));
  }
  console.log(APPLY ? 'UYGULANDI' : 'DENEME: hiçbir şey değiştirilmedi');
  await disconnectDB();
}

main().catch(async (e) => {
  console.error(e.message);
  process.exitCode = 1;
  await disconnectDB();
});
