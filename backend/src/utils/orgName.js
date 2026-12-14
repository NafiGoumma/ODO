// Birim adlarını karşılaştırmak için tek kural (içe aktarma ve veri toplama aynı anahtarı kullanır).
// Görünen ad DEĞİŞMEZ; yalnızca eşleştirme anahtarı üretilir.
const cleanName = (name) =>
  String(name || '')
    .replace(/\s+/g, ' ')
    .trim()
    .replace(/^(\d{1,2}\s*[-.)]{1,2}|[a-zçğıöşü]\s*-\))\s*/i, '') // liste numarası: "1.", "2-)", "a-)"
    .trim();

function orgKey(name) {
  return cleanName(name)
    .toLocaleLowerCase('tr-TR')
    .replace(/[âà]/g, 'a')
    .replace(/[îì]/g, 'i')
    .replace(/[ûù]/g, 'u')
    .replace(/(anabilim dalı başkanlığı|anabilim dalı|ana bilim dalı|bilim dalı|a\.d\.|(^|\s)(abd|programı|bölümü)(?=\s|$))/g, ' ')
    .replace(/[^a-z0-9çğıöşü]+/g, ' ')
    .trim();
}

module.exports = { orgKey, cleanName };
