// "Kalan Süre": öğrencinin yaklaşan randevularında (Ana Sayfa ve Randevularım) ortak gösterim.
import { useEffect, useState } from 'react';
import Icon from '../../components/icons';

// "2 gün 5 saat", "3 saat 20 dakika", "15 dakika". Dakika yukarı yuvarlanır.
// Renk: bir günden fazla yeşil, bir günden az turuncu, bir saatten az kırmızı
function tone(at, now) {
  const minutes = (new Date(at).getTime() - now) / 60000;
  if (minutes < 60) return 'bg-urgent-bg text-urgent';
  return minutes < 1440 ? 'bg-soon-bg text-soon' : 'bg-ok-bg text-ok';
}

function remaining(at, now) {
  const minutes = Math.ceil((new Date(at).getTime() - now) / 60000);
  if (minutes <= 0) return 'Randevu saati geldi';
  const days = Math.floor(minutes / 1440);
  const hours = Math.floor((minutes % 1440) / 60);
  const parts = days ? [[days, 'gün'], [hours, 'saat']] : [[hours, 'saat'], [minutes % 60, 'dakika']];
  return parts.filter(([n]) => n > 0).map(([n, unit]) => `${n} ${unit}`).join(' ');
}

// Süre, sayfa açıkken kendiliğinden ilerler; cihazın saatine göre hesaplanır
export default function Remaining({ at }) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const refresh = () => setNow(Date.now());
    const tick = setInterval(refresh, 15000);
    window.addEventListener('focus', refresh);
    return () => {
      clearInterval(tick);
      window.removeEventListener('focus', refresh);
    };
  }, []);
  return (
    <p className={`inline-flex items-center gap-1.5 whitespace-nowrap rounded-full px-3 py-1 text-sm font-bold ${tone(at, now)}`}>
      <Icon name="hourglass" size={17} />
      <span className="sr-only">Kalan Süre: </span>
      <span className="tabular-nums" data-remaining>{remaining(at, now)}</span>
    </p>
  );
}
