// Arama anahtarı: Türkçe küçük harf + aksan sadeleştirme. "Şahin", "sahin" ve "ŞAHİN" aynı anahtara düşer.
const MAP = { ç: 'c', ğ: 'g', ı: 'i', ö: 'o', ş: 's', ü: 'u', â: 'a', î: 'i', û: 'u' };

const fold = (value) =>
  String(value || '')
    .toLocaleLowerCase('tr-TR')
    .replace(/[çğıöşüâîû]/g, (c) => MAP[c])
    .replace(/\s+/g, ' ')
    .trim();

const tokens = (value) => [...new Set(fold(value).split(/[^a-z0-9]+/).filter(Boolean))];

module.exports = { fold, tokens };
