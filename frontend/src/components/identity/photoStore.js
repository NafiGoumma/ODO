// Profil fotoğraflarının tek veri kaynağı. Ekrandaki tüm avatarlar sürümleri toplu sorar (en çok 100 kimlik),
// dosyayı oturum başlığıyla bir kez indirir ve fotoğraf değişince her yerde birlikte güncellenir.
import { api, tokenStore } from '../../api/client';

const FRESH_MS = 60 * 1000;
const versions = new Map(); // kimlik → { version, at }
const images = new Map(); // "kimlik:boyut:sürüm" → Promise<adres | null>
const listeners = new Set();
let queue = new Set();
let scheduled = false;
let owner = null;

const emit = () => listeners.forEach((fn) => fn());

// Oturum değişince (çıkış, başka kullanıcı) önbellek tamamen boşaltılır: yetki kişiye özeldir
function guard() {
  const token = tokenStore.get();
  if (token === owner) return;
  owner = token;
  for (const p of images.values()) p.then((url) => url && URL.revokeObjectURL(url));
  images.clear();
  versions.clear();
  queue = new Set();
}

async function flush() {
  scheduled = false;
  const session = owner;
  const ids = [...queue].slice(0, 100);
  ids.forEach((id) => queue.delete(id));
  if (queue.size) schedule();
  try {
    const { photos } = await api(`/photos/versions?ids=${ids.join(',')}`);
    if (session !== owner) return;
    for (const id of ids) versions.set(id, { version: photos[id] || null, at: Date.now() });
    emit();
  } catch {
    /* fotoğraf alınamazsa baş harfler gösterilmeye devam eder */
  }
}

function schedule() {
  if (scheduled) return;
  scheduled = true;
  setTimeout(flush, 30);
}

export function subscribe(fn) {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

export function request(id) {
  guard();
  if (!owner) return;
  const known = versions.get(id);
  if (known && Date.now() - known.at < FRESH_MS) return;
  queue.add(id);
  schedule();
}

export const versionOf = (id) => versions.get(id)?.version || null;

export function loadImage(id, size, version) {
  guard();
  const key = `${id}:${size}:${version}`;
  if (!images.has(key)) {
    images.set(key, fetch(`/api/photos/${id}?size=${size}&v=${version}`, { headers: { Authorization: `Bearer ${tokenStore.get()}` } })
      .then((r) => (r.ok ? r.blob() : null))
      .then((b) => (b ? URL.createObjectURL(b) : null))
      .catch(() => null)
      .then((url) => {
        if (!url) images.delete(key);
        return url;
      }));
  }
  return images.get(key);
}

export function setVersion(id, version) {
  guard();
  versions.set(id, { version: version || null, at: Date.now() });
  emit();
}
