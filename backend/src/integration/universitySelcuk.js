// Selçuk Üniversitesi API'si (test API v2.1.0: https://tf.selcuk.edu.tr/testapi/docs) -> eşitlemenin kullandığı iç biçim.
// Uçlar: GET /ayarlar (bölümler ve bölüm başkanları), GET /birim/{birimkod}/danismanlar, GET /danisman/{eposta}
// (danışman ve öğrencileri), POST /hesap/dogrula (yalnızca test API'sinde; canlı API'de giriş yöntemi henüz belli değil).
//
// API'de sicil numarası yoktur: danışmanlar e-postayla tanınır (iç biçimde sicilNo boş, eposta anahtardır).
// API'de mezuniyet kararı ve ayrıntılı Erasmus bilgisi yoktur: mezuniyet boş kalır; "ERASMUS(GİDEN)" durumundaki
// öğrenciler Erasmus listesine (yalnızca dönem bilgisiyle) eklenir.
const { currentTerm } = require('../config/terms');

const enc = encodeURIComponent;
const rows = (value) => (Array.isArray(value) ? value : []);
const facultyCode = (name) => `F-${String(name).toLocaleUpperCase('tr').replace(/[^\p{L}\p{N}]+/gu, '-')}`.slice(0, 30);
// API, altı haneden kısa birim kodlarını altı haneye tamamlar; ÖDO da aynı biçimde saklar
const unitCode = (code) => {
  const s = typeof code === 'string' || typeof code === 'number' ? String(code).trim() : '';
  return /^\d{1,5}$/.test(s) ? s.padStart(6, '0') : s;
};
const mail = (v) => (typeof v === 'string' && v.trim() ? v.trim().toLowerCase() : null);
const EDUCATION = { NO: 'NÖ', 'NÖ': 'NÖ', 'İÖ': 'İÖ', IO: 'İÖ' };
const ERASMUS = 'ERASMUS(GİDEN)';

class NotFound extends Error {}
const required = (value, message) => {
  if (value === null || value === undefined) throw new NotFound(message);
  return value;
};

module.exports = function selcuk(call) {
  let heads = new Map(); // birim kodu -> { eposta, adSoyad } (yalnızca API başkanı bildiriyorsa)
  let erasmus = new Map(); // öğrenci no -> dönem

  return {
    // Bölümler /ayarlar'dan; fakülteler bölümlerin "fakulte" alanından çıkar
    async units() {
      const list = rows(required(await call('/ayarlar'), 'Üniversite sisteminde /ayarlar bulunamadı (404)').bolumler);
      heads = new Map();
      erasmus = new Map();
      const departments = list.filter((u) => unitCode(u.birimkod) && u.bolum && u.fakulte);
      for (const u of departments) {
        if (mail(u.bolum_baskani_eposta)) heads.set(unitCode(u.birimkod), { eposta: mail(u.bolum_baskani_eposta), adSoyad: u.bolum_baskani || u.bolum_baskani_eposta });
      }
      const faculties = [...new Set(departments.map((u) => u.fakulte))];
      return [
        ...faculties.map((name) => ({ birimKod: facultyCode(name), birimAdi: name, tur: 'fakulte' })),
        ...departments.map((u) => ({ birimKod: unitCode(u.birimkod), birimAdi: u.bolum, tur: 'bolum', ustBirimKod: facultyCode(u.fakulte) })),
      ];
    },

    // Bölümün danışmanları. E-postası olmayan danışman da döner (eposta: null): eşitleme ona hesap açmaz, uyarı yazar.
    // Bölüm başkanı /ayarlar'dan işaretlenir; başkan danışman listesinde yoksa öğrencisiz olarak eklenir (yönetici girişi için).
    // API başkan bildirmiyorsa bolumBaskani gönderilmez: eşitleme mevcut başkanlığı değiştirmez.
    async unitStaff(code) {
      const res = required(await call(`/birim/${enc(code)}/danismanlar`), `${code} kodlu birim üniversite sisteminde bulunamadı (404)`);
      const head = heads.get(code);
      const staff = rows(res.danismanlar).map((p) => ({
        sicilNo: undefined,
        adSoyad: p.unvan_ad_soyad,
        eposta: mail(p.eposta),
        ogrenciSayisi: Number.isInteger(p.ogrenci_sayisi) ? p.ogrenci_sayisi : undefined,
        ...(head ? { bolumBaskani: mail(p.eposta) === head.eposta } : {}),
      }));
      if (head && !staff.some((p) => p.eposta === head.eposta)) staff.push({ sicilNo: undefined, adSoyad: head.adSoyad, eposta: head.eposta, ogrenciSayisi: 0, bolumBaskani: true });
      return staff;
    },

    // Danışmanın öğrencileri (anahtar: danışmanın e-postası)
    async advisorStudents(key) {
      const res = required(await call(`/danisman/${enc(key)}`), `${key} e-postalı danışman üniversite sisteminde bulunamadı (404)`);
      return rows(res.ogrenciler).map((o) => {
        const no = o.ogrenci_no === undefined || o.ogrenci_no === null ? '' : String(o.ogrenci_no).trim();
        const durum = typeof o.ogrenim_durumu === 'string' ? o.ogrenim_durumu.trim() : '';
        if (no && durum.toLocaleUpperCase('tr') === ERASMUS) erasmus.set(no, currentTerm());
        return {
          ogrenciNo: no,
          adSoyad: [o.ad, o.soyad].filter((x) => typeof x === 'string' && x.trim()).map((x) => x.trim()).join(' '),
          eposta: no ? `${no}@ogr.selcuk.edu.tr` : undefined,
          bolumKod: unitCode(o.birimkod) || undefined,
          bolumAdi: o.bolum,
          sinif: o.sinif,
          cinsiyet: o.cinsiyet,
          ogretimTuru: EDUCATION[String(o.ogretim_turu || '').toLocaleUpperCase('tr')],
          okulTuru: o.okul_turu,
          gano: o.gano,
          akts: o.akts,
          ogrenciDurumu: durum,
          uyruk: o.uyruk,
        };
      });
    },

    graduation: async () => null,
    // Eşitleme sırasında "ERASMUS(GİDEN)" görülen öğrenciler (öğrenciler okunduktan sonra çağrılır)
    erasmus: async () => [...erasmus].map(([ogrenciNo, donem]) => ({ ogrenciNo, donem })),
    // Şifre yalnızca JSON gövdede gönderilir; ÖDO saklamaz
    verify: async (email, password) => (await call('/hesap/dogrula', { method: 'POST', body: { eposta: email, sifre: password } }))?.dogrulandi === true,
  };
};
