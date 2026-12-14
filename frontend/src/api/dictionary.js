import { useEffect, useState } from 'react';
import { api } from './client';

// Kodlu alanların Türkçe etiketleri sunucudaki tek kaynaktan (GET /api/meta/dictionary) okunur.
let cache = null;
let pending = null;

export function useDictionary() {
  const [dict, setDict] = useState(cache);
  useEffect(() => {
    if (cache) {
      setDict(cache);
      return undefined;
    }
    let alive = true;
    let timer;
    // Bağlantı hatasında artan aralıklarla yeniden denenir; sayfa süresiz "yükleniyor"da kalmaz
    const attempt = (wait) => {
      pending ||= api('/meta/dictionary').then((d) => (cache = d)).catch((e) => { pending = null; throw e; });
      pending.then((d) => alive && setDict(d)).catch(() => {
        if (alive) timer = setTimeout(() => attempt(Math.min(wait * 2, 15000)), wait);
      });
    };
    attempt(1000);
    return () => {
      alive = false;
      clearTimeout(timer);
    };
  }, []);
  return dict;
}

// Sözlükte olmayan serbest metin (eski Türkçe kayıtlar) olduğu gibi gösterilir; İngilizce kod hiçbir zaman ekrana yazılmaz
export const label = (map, code) => (map && map[code]) || (code && !/^[a-z][a-z0-9_]*$/.test(code) ? code : map ? '—' : '');

// Öğrenim durumu: ÖDO etiketi; tanınmayan OBS değeri "Bilinmiyor (OBS: …)", OBS'de beklemeli olan "Aktif · Beklemeli"
export function enrollmentText(dict, snapshot) {
  if (!snapshot?.enrollmentStatus) return '';
  const text = label(dict?.academic?.enrollmentStatus, snapshot.enrollmentStatus);
  if (snapshot.enrollmentStatus === 'other' && snapshot.obsStatus) return `${text} (OBS: ${snapshot.obsStatus})`;
  if (/BEKLEMEL/i.test(snapshot.obsStatus || '')) return `${text} · Beklemeli`;
  return text;
}
