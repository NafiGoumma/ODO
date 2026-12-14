// "Engel durumu" ve "Kan grubu" süzgeçleri (Bilgi Formu cevapları). Danışman yalnızca kendi öğrencilerinde,
// bölüm başkanı yalnızca kendi bölümünde kullanır; kapsam her zaman önce uygulanır.
const F = require('../dictionary/infoForm');

const DISABILITY = { any: ['with_report', 'without_report'], with_report: ['with_report'], without_report: ['without_report'], none: ['none'] };

module.exports = { DISABILITY, DISABILITY_KEYS: Object.keys(DISABILITY), BLOOD_KEYS: Object.keys(F.OPTIONS.bloodType) };
