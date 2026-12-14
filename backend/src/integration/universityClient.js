// Üniversite API istemcisi. Uçlar ve alan adları UNIVERSITE_API.md'de; gerçek belge gelince yalnızca bu dosya
// ve eşleme (services/universitySync.js) değişir.
// Ayarlar (adres, anahtar, zaman aşımı): panelden kaydedilen değer, yoksa .env (UNIVERSITY_API_URL, UNIVERSITY_API_KEY,
// UNIVERSITY_API_TIMEOUT_MS). Ayrıntı: universityConfig.js. Değişiklik bir sonraki istekte geçerli olur.
const AppError = require('../utils/AppError');
const { isSelcuk } = require('./universityProvider');
const config = require('./universityConfig');

const configured = () => Boolean(config.current().baseUrl);

class UniversityError extends AppError {
  constructor(message, status = 502) {
    super(message, status);
    this.university = true;
  }
}

// cfg: denenecek ayar (bağlantı testi); verilmezse geçerli ayar
async function call(path, { method = 'GET', body } = {}, cfg = config.current()) {
  if (!cfg.baseUrl) throw new UniversityError('Üniversite sistemi bağlantısı ayarlanmamış', 503);
  let res;
  try {
    res = await fetch(`${cfg.baseUrl}${path}`, {
      method,
      headers: { Accept: 'application/json', 'X-Api-Key': cfg.apiKey || '', ...(body ? { 'Content-Type': 'application/json' } : {}) },
      body: body ? JSON.stringify(body) : undefined,
      signal: AbortSignal.timeout(cfg.timeoutMs),
      // Yönlendirme izlenmez: izin verilen sunucudan başka bir adrese gidilmesin
      redirect: 'manual',
    });
  } catch (e) {
    throw new UniversityError(e.name === 'TimeoutError' ? 'Üniversite sistemi zamanında cevap vermedi' : 'Üniversite sistemine ulaşılamıyor', 503);
  }
  if (res.status >= 300 && res.status < 400) throw new UniversityError(`Üniversite sistemi başka bir adrese yönlendirdi (${res.status}); adresi kontrol edin`);
  if (res.status === 404) return null;
  if (res.status === 401 || res.status === 403) throw new UniversityError('Üniversite sistemi servis anahtarını kabul etmedi');
  if (!res.ok) throw new UniversityError(`Üniversite sistemi hata verdi (${res.status})`, 503);
  try {
    return await res.json();
  } catch {
    throw new UniversityError('Üniversite sisteminden okunamayan cevap geldi');
  }
}

const list = (value, key) => (Array.isArray(value?.[key]) ? value[key] : []);
const enc = encodeURIComponent;

const local = {
  units: async () => list(await call('/birimler'), 'birimler'),
  unitStaff: async (code) => list(await call(`/birimler/${enc(code)}/personel`), 'personel'),
  advisorStudents: async (staffNo) => list(await call(`/danismanlar/${enc(staffNo)}/ogrenciler`), 'ogrenciler'),
  graduation: async (studentNo) => (await call(`/ogrenciler/${enc(studentNo)}/mezuniyet`))?.mezunOlabilir ?? null,
  erasmus: async () => list(await call('/erasmus/ogrenciler'), 'ogrenciler'),
  verify: async (email, password) => (await call('/dogrulama', { method: 'POST', body: { eposta: email, sifre: password } }))?.sonuc === true,
};

// UNIVERSITY_PROVIDER=selcuk ise aynı işlevler Selçuk API'sinden beslenir
const selcuk = require('./universitySelcuk')(call);
const use = (name) => (...args) => (isSelcuk() ? selcuk : local)[name](...args);

// Bağlantı testi (kaydetmeden): Selçuk için /health, deneme servisi sözleşmesi için /birimler okunur
async function test(cfg) {
  const started = Date.now();
  if (isSelcuk()) {
    const h = await call('/health', {}, cfg);
    if (!h || typeof h.durum !== 'string') throw new UniversityError('Adres cevap verdi ama Selçuk API\'sine benzemiyor (/health bulunamadı)');
    return { ms: Date.now() - started, detail: `Servis: ${h.durum}${h.surum ? ` · sürüm ${h.surum}` : ''}` };
  }
  const b = await call('/birimler', {}, cfg);
  if (!Array.isArray(b?.birimler)) throw new UniversityError('Adres cevap verdi ama üniversite servisine benzemiyor (/birimler bulunamadı)');
  return { ms: Date.now() - started, detail: `${b.birimler.length} birim okundu` };
}

module.exports = {
  configured,
  test,
  UniversityError,
  ...Object.fromEntries(Object.keys(local).map((name) => [name, use(name)])),
};
