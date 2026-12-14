// Görüşme bağlantısı denetimi (Faz 7): yalnızca https; javascript:, data:, http:, kullanıcı adı/parola içeren ve
// boşluklu adresler reddedilir. Bağlantı yalnızca gösterilir; sunucu bu adrese hiçbir istek göndermez.
function isSafeMeetingUrl(value) {
  if (typeof value !== 'string' || value.length > 500 || /\s/.test(value)) return false;
  let url;
  try {
    url = new URL(value);
  } catch {
    return false;
  }
  return url.protocol === 'https:' && !url.username && !url.password && Boolean(url.hostname) && url.hostname.includes('.');
}

module.exports = { isSafeMeetingUrl };
