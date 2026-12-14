// KVKK Aydınlatma Metni (TASLAK). Hukuk birimi onayından önce gerçek veriyle KULLANILMAMALIDIR.
// Faz 4'ten itibaren metnin tek kaynağı config/consents.js'teki "aydinlatma"dır; bu dosya eski uçlar ve basılı formlar
// için aynı metni aynı sürümle verir. Sürüm değişirse herkes bir sonraki girişte metni yeniden onaylar.
const { CONSENTS, DRAFT } = require('./consents');

const PRIVACY_NOTICE = {
  version: CONSENTS.aydinlatma.version,
  status: DRAFT,
  title: `${CONSENTS.aydinlatma.title} (Taslak)`,
  sections: CONSENTS.aydinlatma.sections,
};

module.exports = { PRIVACY_NOTICE };
