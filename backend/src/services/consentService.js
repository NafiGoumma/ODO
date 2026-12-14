// KVKK onayları (Faz 4): kararların kaydı, güncel durum, giriş kapısı ve personele gösterilecek verinin süzülmesi.
//
// - Kararlar ConsentRecord'a eklenir (değiştirilemez); hızlı okuma için kullanıcı kaydında özet tutulur (User.consents).
// - Giriş kapısı: kişinin kitlesindeki her metin için GÜNCEL sürüme karar vermiş olması gerekir; zorunlu metinler
//   (aydınlatma, personel gizlilik taahhüdü) kabul edilmiş olmalıdır. Eksikse 428 CONSENT_REQUIRED.
// - Bilgi Formu'nun paylaşılması (acik_riza_danismanlik) verilmemişse personel form cevaplarını göremez; özel nitelikli veri
//   rızası (acik_riza_ozel_nitelikli) yoksa sağlık / engel / kan grubu / özel durum cevapları gösterilmez, toplanmaz,
//   rıza geri alınırsa kayıttan silinir. Kişisel iletişim rızası (iletisim) yoksa kişisel telefon personele gösterilmez.
const crypto = require('crypto');
const AppError = require('../utils/AppError');
const User = require('../models/User');
const ConsentRecord = require('../models/ConsentRecord');
const StudentProfile = require('../models/StudentProfile');
const { CONSENTS, forAudience, audienceOf } = require('../config/consents');
const { PRIVACY_NOTICE } = require('../config/privacy');

/* ───────── Durum ───────── */

const summaryOf = (user, type) => user?.consents?.[type] || null;

// Kitledeki her metin için { type, granted, version, at, current }
function state(user) {
  return forAudience(audienceOf(user.role)).map((type) => {
    const s = summaryOf(user, type);
    return { type, granted: s ? s.granted === true : null, version: s?.version || null, at: s?.at || null, current: Boolean(s && s.version === CONSENTS[type].version) };
  });
}

// Karar bekleyen metinler: hiç karar yok, metin sürümü değişmiş ya da zorunlu metin kabul edilmemiş
function pending(user) {
  return state(user).filter((s) => !s.current || (CONSENTS[s.type].required && s.granted !== true)).map((s) => s.type);
}

const granted = (user, type) => summaryOf(user, type)?.granted === true;
const sharing = (user) => granted(user, 'acik_riza_danismanlik');
const special = (user) => granted(user, 'acik_riza_ozel_nitelikli');
const contact = (user) => granted(user, 'iletisim');

/* ───────── Özel nitelikli alanlar ───────── */

const SENSITIVE = {
  personal: ['health', 'healthDetail', 'disability', 'disabilityRate', 'disabilityType', 'bloodType'],
  parent: ['disability'],
  social: ['careDependent', 'disabledMember', 'disabledSibling', 'chronicIllness'],
  special: ['stateCare', 'martyrVeteran', 'disaster', 'nationalAthlete'],
};
// Veritabanından silinecek yollar (rıza geri alınınca)
const SENSITIVE_PATHS = [
  ...SENSITIVE.personal.map((k) => `form.personal.${k}`),
  ...['mother', 'father'].flatMap((who) => SENSITIVE.parent.map((k) => `form.family.${who}.${k}`)),
  'form.social', 'form.special',
];

// Formun kopyası: özel nitelikli cevaplar çıkarılmış
function stripSensitive(form) {
  if (!form) return form;
  const out = { ...form, personal: { ...form.personal }, family: form.family ? { ...form.family } : form.family };
  for (const k of SENSITIVE.personal) delete out.personal[k];
  for (const who of ['mother', 'father']) {
    if (out.family?.[who]) {
      out.family[who] = { ...out.family[who] };
      for (const k of SENSITIVE.parent) delete out.family[who][k];
    }
  }
  delete out.social;
  delete out.special;
  return out;
}

// Personelin göreceği profil: paylaşım rızası yoksa null; özel nitelikli rıza yoksa o cevaplar çıkarılır;
// iletişim rızası yoksa kişisel telefon çıkarılır. Öğrencinin KENDİ görünümünde kullanılmaz.
function forStaff(profile, student) {
  if (!profile) return profile;
  if (!sharing(student)) return null;
  const out = { ...profile };
  if (out.form && !special(student)) out.form = stripSensitive(out.form);
  if (!contact(student)) {
    delete out.phone;
    if (out.form?.personal) out.form = { ...out.form, personal: { ...out.form.personal, phone: undefined } };
  }
  return out;
}

// Personel cevaplarında öğrencinin rıza durumu (yalnızca evet / hayır)
const flags = (student) => ({ sharing: sharing(student), special: special(student), contact: contact(student) });

/* ───────── Kayıt ───────── */

const ipHash = (ip) => crypto.createHash('sha256').update(`${process.env.JWT_SECRET || ''}|${ip || ''}`).digest('hex').slice(0, 32);

// decisions: { tür: true | false }. Yalnızca kişinin kitlesindeki türler; zorunlu türler yalnızca true.
// Aynı karar tekrar gelirse (sürüm aynıysa) yeni kayıt yazılmaz.
async function record(req, decisions) {
  const user = await User.findById(req.user._id);
  const audience = audienceOf(req.user.role);
  const allowed = forAudience(audience);
  const entries = Object.entries(decisions || {});
  if (!entries.length) throw new AppError('En az bir karar gönderin', 400);
  for (const [type, value] of entries) {
    if (!allowed.includes(type)) throw new AppError(`Bu metin size ait değil: ${type}`, 400);
    if (typeof value !== 'boolean') throw new AppError(`Geçersiz karar (${type}): evet ya da hayır olmalı`, 400);
    if (CONSENTS[type].required && value !== true) throw new AppError(`${CONSENTS[type].title} kabul edilmeden ÖDO kullanılamaz`, 400);
  }
  const before = { special: special(user) };
  const now = new Date();
  const summary = { ...(user.consents || {}) };
  const written = [];
  for (const [type, value] of entries) {
    const prev = summary[type];
    const version = CONSENTS[type].version;
    if (prev && prev.version === version && prev.granted === value) continue;
    written.push({ user: user._id, type, textVersion: version, granted: value, at: now, ipHash: ipHash(req.ip) });
    summary[type] = { granted: value, version, at: now };
  }
  if (written.length) {
    await ConsentRecord.insertMany(written);
    const set = { consents: summary };
    // Eski aydınlatma onayı alanı (mevcut 428 denetimleri) güncel tutulur
    if (summary.aydinlatma?.granted && summary.aydinlatma.version === CONSENTS.aydinlatma.version) set.privacyNotice = { version: PRIVACY_NOTICE.version, acceptedAt: now };
    await User.updateOne({ _id: user._id }, { $set: set });
  }
  // Özel nitelikli rıza yok ya da geri alındı: varsa eski cevaplar kayıttan silinir (KVKK m.7; eski değer saklanmaz)
  let cleared = false;
  if (audience === 'student' && summary.acik_riza_ozel_nitelikli?.granted === false) {
    const r = await StudentProfile.updateOne({ student: user._id }, { $unset: Object.fromEntries(SENSITIVE_PATHS.map((p) => [p, ''])) });
    cleared = Boolean(r.modifiedCount) && before.special !== false;
  }
  return { written: written.map((w) => ({ type: w.type, granted: w.granted })), cleared, summary };
}

async function history(userId) {
  return ConsentRecord.find({ user: userId }).sort({ at: -1, _id: -1 }).limit(100).select('type textVersion granted at -_id').lean();
}

module.exports = { state, pending, sharing, special, contact, flags, forStaff, stripSensitive, SENSITIVE, SENSITIVE_PATHS, record, history };
