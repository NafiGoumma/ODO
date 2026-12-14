// ÖRNEK (deneme) öğrencilerin gönderilmiş Bilgi Formu'na sonradan eklenen soruları UYDURMA değerlerle doldurur,
// basılı formun bütün kutuları denenebilsin. Yalnızca BOŞ alanlara yazar; var olan cevap değiştirilmez ve silinmez.
// Tek istisna: eski TL gelir dilimi, aynı geliri kapsayan asgari ücret dilimine çevrilir. Taslak formlara dokunulmaz.
// Gerçek öğrenci verisi olan bir veritabanında ÇALIŞTIRMAYIN.
//   node scripts/demo-form-complete.js           deneme: ne yazılacağını sayar
//   node scripts/demo-form-complete.js --apply   uygular (önce yedek alın)
require('dotenv').config({ quiet: true });
const mongoose = require('mongoose');
const { connectDB, disconnectDB } = require('../src/config/db');
const User = require('../src/models/User');
const StudentProfile = require('../src/models/StudentProfile');
const F = require('../src/dictionary/infoForm');
const { build } = require('../src/services/demoInfoForm');
const { INCOME_BANDS } = require('../src/config/scholarship');

const APPLY = process.argv.includes('--apply');
const T = mongoose.trusted;
const OLD_TO_NEW = { band_0_20000: 'wage_0_1', band_20000_35000: 'wage_0_1', band_35000_50000: 'wage_1_15', band_50000_plus: 'wage_15_2' };
const empty = (v) => v === undefined || v === null || v === '' || (Array.isArray(v) && !v.length);
const object = (v) => v && typeof v === 'object' && !Array.isArray(v) && !(v instanceof Date);

// target içindeki boş alanları sample'dan tamamlar
function fill(target, sample) {
  let added = 0;
  for (const [key, value] of Object.entries(sample || {})) {
    if (object(value)) {
      const next = object(target[key]) ? target[key] : {};
      const n = fill(next, value);
      if (n) target[key] = next;
      added += n;
    } else if (empty(target[key]) && !empty(value)) {
      target[key] = value;
      added++;
    }
  }
  return added;
}

async function main() {
  await connectDB();
  const profiles = await StudentProfile.find({ 'form.submittedAt': T({ $ne: null }) });
  const users = new Map((await User.find({ _id: T({ $in: profiles.map((p) => p.student) }) }).select('studentNo classYear educationType email').lean()).map((u) => [String(u._id), u]));
  const out = { forms: profiles.length, changed: 0, fields: 0, bands: 0, stillMissing: 0 };
  for (const profile of profiles) {
    const user = users.get(String(profile.student));
    if (!user) continue;
    const doc = profile.toObject();
    const { savedAt, declaredAt, submittedAt, ...stored } = doc.form;
    const form = F.clean(stored);
    const sample = build(user, doc);
    // Örnek değerler öğrencinin kendi cevaplarıyla çelişmesin: vefat eden ebeveyne iş bilgisi yazılmaz
    for (const who of ['mother', 'father']) {
      if (form.family?.[who]?.alive === false) sample.family[who] = { deathYear: 2018 };
      else if (sample.family?.[who]) delete sample.family[who].deathYear;
    }
    // Koşullu alanlar
    if (form.personal?.health === true) sample.personal.healthDetail = 'Astım';
    if (form.personal?.disability && form.personal.disability !== 'none') Object.assign(sample.personal, { disabilityRate: 40, disabilityType: 'görme' });
    if (form.social?.disabledMember === true) sample.social.disabledSibling = false;
    sample.special = { stateCare: sample.special?.stateCare === true, martyrVeteran: false };
    // Burs ve çalışma ayrıntıları var olan cevaba bağlıdır; örnekten kopyalanmaz
    delete sample.financial;
    delete sample.housing;
    sample.personal.health = form.personal?.health ?? false;

    let added = fill(form, sample);
    if (OLD_TO_NEW[form.financial?.incomeBand]) {
      form.financial.incomeBand = OLD_TO_NEW[form.financial.incomeBand];
      out.bands++;
      added++;
    }
    const next = F.clean(form);
    if (!INCOME_BANDS.some((b) => b.code === next.financial?.incomeBand) || F.missing(next).length) out.stillMissing++;
    if (!added) continue;
    out.changed++;
    out.fields += added;
    if (APPLY) {
      profile.form = { ...next, savedAt, declaredAt, submittedAt };
      await profile.save();
    }
  }
  console.log(`${APPLY ? 'UYGULANDI' : 'DENEME'}: gönderilmiş ${out.forms} form; ${out.changed} formda ${out.fields} alan; ${out.bands} gelir dilimi çevrildi; hâlâ eksik: ${out.stillMissing}`);
  await disconnectDB();
}

main().catch((e) => {
  console.error(e.message);
  process.exit(1);
});
