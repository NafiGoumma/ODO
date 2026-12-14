// Uygulamadaki tek avatar bileşeni: kullanıcının fotoğrafı, yoksa baş harfleri. Kırık görsel gösterilmez.
import { useEffect, useState } from 'react';
import { loadImage, request, subscribe, versionOf } from './photoStore';

const SIZES = {
  xs: ['h-6 w-6 text-[10px]', 'sm'],
  sm: ['h-8 w-8 text-xs', 'sm'],
  md: ['h-10 w-10 text-sm', 'sm'],
  lg: ['h-16 w-16 text-xl', 'md'],
  xl: ['h-24 w-24 text-3xl', 'md'],
  '2xl': ['h-32 w-32 text-4xl', 'lg'],
};

const TITLES = /(Prof\.|Doç\.|Dr\.|Öğr\.|Üyesi|Gör\.|Arş\.)\s*/g;
export const initials = (name = '') =>
  name.replace(TITLES, '').split(' ').filter(Boolean).filter((_, i, all) => i === 0 || i === all.length - 1).map((w) => w[0]).join('').toLocaleUpperCase('tr');

export default function Avatar({ userId, name, size = 'md', square = false, alt = '', className = '' }) {
  const id = userId ? String(userId) : '';
  const [, setTick] = useState(0);
  const [url, setUrl] = useState(null);
  const [box, variant] = SIZES[size];
  useEffect(() => subscribe(() => setTick((t) => t + 1)), []);
  useEffect(() => {
    if (id) request(id);
  });
  const version = id ? versionOf(id) : null;
  useEffect(() => {
    let alive = true;
    if (!version) setUrl(null);
    else loadImage(id, variant, version).then((u) => alive && setUrl(u));
    return () => {
      alive = false;
    };
  }, [id, variant, version]);
  const shape = square ? 'rounded-2xl' : 'rounded-full';
  if (url) {
    return <img src={url} alt={alt} data-avatar={id} data-photo="true" onError={() => setUrl(null)} className={`${box} ${shape} shrink-0 bg-canvas object-cover ring-1 ring-black/10 ${className}`} />;
  }
  return (
    <span data-avatar={id || undefined} role={alt ? 'img' : undefined} aria-label={alt || undefined} aria-hidden={alt ? undefined : true}
      className={`${box} ${shape} grid shrink-0 place-items-center bg-canvas font-bold text-ink ring-1 ring-black/5 ${className}`}>
      {initials(name) || '—'}
    </span>
  );
}
