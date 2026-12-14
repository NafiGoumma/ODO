const TOKEN_KEY = 'ods_token';

export const tokenStore = {
  get: () => localStorage.getItem(TOKEN_KEY),
  set: (t) => localStorage.setItem(TOKEN_KEY, t),
  clear: () => localStorage.removeItem(TOKEN_KEY),
};

// Basit fetch sarmalayıcı: JWT ekler, JSON döner, hata mesajını fırlatır.
export async function api(path, { method = 'GET', body } = {}) {
  const headers = { 'Content-Type': 'application/json' };
  const token = tokenStore.get();
  if (token) headers.Authorization = `Bearer ${token}`;

  let res;
  try {
    res = await fetch(`/api${path}`, {
      method,
      headers,
      body: body !== undefined ? JSON.stringify(body) : undefined,
    });
  } catch {
    throw new Error('Sunucuya ulaşılamıyor. start.bat ile uygulamayı başlattığınızdan emin olun.');
  }
  const data = await res.json().catch(() => null);

  // Vite proxy API'ye ulaşamazsa JSON olmayan 500/502/504 döner.
  if (data === null && res.status >= 500) {
    throw new Error('Sunucuya ulaşılamıyor (API kapalı olabilir). Önce start.bat ile uygulamayı başlatın.');
  }
  if (res.status === 401 && token) {
    tokenStore.clear();
    window.dispatchEvent(new Event('ods:logout'));
  }
  // KVKK kapısı: sunucu karar bekleyen metin bildirirse oturum bilgisi yenilenir ve kapı açılır
  if (res.status === 428 && data?.code === 'CONSENT_REQUIRED') window.dispatchEvent(new Event('ods:consent'));
  if (!res.ok) {
    const err = new Error(data?.message || `İstek başarısız (${res.status})`);
    err.status = res.status;
    err.data = data; // örn. { code: 'ADVISOR_HAS_STUDENTS', count }
    throw err;
  }
  return data || {};
}
