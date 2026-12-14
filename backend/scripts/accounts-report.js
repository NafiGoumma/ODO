// Sahte veriden test hesapları listesini (TEST_HESAPLARI.md) üretir. Veritabanına YAZMAZ.
// Kullanım: npm run accounts   (MONGO_URI'deki veritabanını okur)
require('dotenv').config({ quiet: true });
const fs = require('fs');
const path = require('path');
const mongoose = require('mongoose');
const User = require('../src/models/User');
require('../src/models/Faculty');
require('../src/models/Department');
require('../src/models/OrganizationUnit');
const StudentProfile = require('../src/models/StudentProfile');

const code = (s) => '`' + s + '`';

(async () => {
  await mongoose.connect(process.env.MONGO_URI);
  const users = await User.find().populate('department', 'name').populate('danisman', 'name').sort('role name').lean();
  const profiles = new Map((await StudentProfile.find().lean()).map((p) => [String(p.student), p]));
  const heads = users.filter((u) => u.headOfDepartment && u.isActive !== false);
  const advisors = users.filter((u) => u.role === 'danisman');
  const students = users.filter((u) => u.role === 'ogrenci');

  const lines = [];
  lines.push('# حسابات الاختبار — ÖDO', '');
  lines.push(`كلمة السر لجميع الحسابات: **${code('Demo1234')}**`, '');
  lines.push(`كل البيانات **تجريبية (Demo)** ولا تمثل أشخاصاً حقيقيين. يُولَّد هذا الملف بالأمر ${code('npm run accounts')}.`);
  lines.push(`لإعادة البيانات الوهمية إلى حالتها الأصلية: داخل ${code('backend')} نفّذ ${code('npm run seed -- --reset-demo')} (**يمسح القاعدة**؛ بدون هذا الخيار يرفض الأمر العمل على قاعدة فيها بيانات).`, '');
  lines.push('## حسابات سيناريو العرض', '| الغرض | الحساب |', '|---|---|');
  for (const [goal, email] of [
    ['رئيس القسم (اختر «Yönetici»): قسمه فقط — Ana Sayfa، Tüm Öğrenciler، Danışmanlar، Görüşme Saatleri، E-posta، Belge Kategorileri، Raporlar، Dönemler، Üniversite Bağlantısı، İşlem Geçmişi؛ زر «Danışman Paneline Geç»', 'bolumbaskani@ods.edu.tr'],
    ['رئيس القسم نفسه كمرشد (اختر «Danışman»)', 'bolumbaskani@ods.edu.tr'],
    ['المرشد: Anasayfa، Öğrencilerim، Görüşmelerim، Görüşme Saatlerim، E-posta، Belgeler، Burs Talebi، Raporlarım', 'danisman@ods.edu.tr'],
    ['الطالب: ملف كامل، Randevularım، Görüşmelerim، Belgelerim، KVKK ve Onaylarım', 'ogrenci@ods.edu.tr'],
    ['طالبة بملف فارغ', 'ogrenci2@ods.edu.tr'],
    ['طالب لم يتخذ قرارات KVKK: تظهر بوابة KVKK عند الدخول', 'ogrenci3@ods.edu.tr'],
  ]) lines.push(`| ${goal} | ${code(email)} |`);
  lines.push('', '## رؤساء الأقسام (Yönetici)', 'لا يوجد حساب إدارة مستقل: رئيس القسم يدخل بحساب المرشد نفسه ويختار «Yönetici». لا يمكن تغيير كلمة السر من التطبيق.', '', '| الاسم | البريد | القسم |', '|---|---|---|');
  for (const u of heads) lines.push(`| ${u.name} | ${code(u.email)} | ${u.department?.name || '—'} |`);
  lines.push('', '## المرشدون (Danışman)', '| الاسم | البريد | القسم | عدد الطلاب |', '|---|---|---|---|');
  for (const u of advisors) lines.push(`| ${u.name}${u.isActive === false ? ' (Pasif)' : ''} | ${code(u.email)} | ${u.department?.name || '—'} | ${students.filter((s) => String(s.danisman?._id) === String(u._id)).length} |`);
  lines.push('', '## الطلاب (Öğrenci)', '| الاسم | البريد | القسم | المرشد | الملف الشخصي | دخل العائلة | KVKK |', '|---|---|---|---|---|---|---|');
  for (const s of students) {
    const p = profiles.get(String(s._id));
    const profile = !p ? '❌ فارغ' : p.parentInfo?.familyIncome ? '✅ كامل' : '⚠️ ناقص';
    const income = p?.parentInfo?.familyIncome ? `${p.parentInfo.familyIncome.toLocaleString('tr-TR')} ₺` : '—';
    lines.push(`| ${s.name}${s.isActive === false ? ' (Pasif)' : ''} | ${code(s.email)} | ${s.department?.name || '—'} | ${s.danisman?.name || '**بدون مرشد**'} | ${profile} | ${income} | ${s.privacyNotice?.acceptedAt ? '✅' : '—'} |`);
  }
  const out = path.join(__dirname, '..', '..', 'TEST_HESAPLARI.md');
  fs.writeFileSync(out, `${lines.join('\n')}\n`);
  console.log(`Yazıldı: ${out} (${users.length} kullanıcı)`);
  await mongoose.disconnect();
})();
