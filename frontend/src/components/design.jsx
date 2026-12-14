// Sade tasarımın ortak parçaları. İçerikte renk yalnızca kalan süre ve dikkat gerektiren durumlarda kullanılır.
import { Link } from 'react-router-dom';
import Icon from './icons';

const part = (at, options) => new Date(at).toLocaleDateString('tr-TR', { timeZone: 'Europe/Istanbul', ...options });

// Tarih karesi: gün ve ay (kampüs saati). Tarih ayrıca yazıyla gösterildiği için ekran okuyuculara okunmaz.
export function DateTile({ at, large }) {
  return (
    <span aria-hidden="true" className={`grid shrink-0 place-content-center rounded-2xl bg-canvas text-center text-ink [font-feature-settings:normal] ${large ? 'h-[5.25rem] w-20' : 'h-[3.75rem] w-14'}`}>
      {at ? (
        <>
          <span className={`font-display font-extrabold leading-none ${large ? 'text-4xl' : 'text-2xl'}`}>{part(at, { day: 'numeric' })}</span>
          <span className="mt-1 text-xs font-bold leading-none">{part(at, { month: 'short' }).toLocaleUpperCase('tr-TR')}</span>
        </>
      ) : <span className="text-xl font-bold">—</span>}
    </span>
  );
}

// Durum: simge ve yazı. "warn" yalnızca eksik ya da başarısız kayıt içindir.
export function State({ icon, warn, children }) {
  return (
    <span className={`inline-flex items-center gap-1.5 whitespace-nowrap text-sm ${warn ? 'font-bold text-soon' : 'font-semibold text-muted'}`}>
      <Icon name={icon} size={18} />{children}
    </span>
  );
}

// Zaman hapı: "soon" bugün ya da yaklaşan süre (turuncu), "plain" renksiz
export function TimePill({ soon, icon = 'clock', children }) {
  return (
    <span className={`inline-flex items-center gap-1.5 whitespace-nowrap rounded-full px-3 py-1 text-xs font-bold tabular-nums ${soon ? 'bg-soon-bg text-soon' : 'bg-canvas text-ink'}`}>
      <Icon name={icon} size={15} />{children}
    </span>
  );
}

// Tıklanabilir satırın sağındaki yuvarlak ok
export function RoundArrow() {
  return (
    <span aria-hidden="true" className="grid h-9 w-9 shrink-0 place-items-center rounded-full border-[1.5px] border-outline text-ink">
      <Icon name="chevron" size={14} />
    </span>
  );
}

// Üst sayfaya dönüş bağlantısı
export function BackLink({ to, children }) {
  return (
    <Link to={to} className="mb-3 inline-flex items-center gap-1 rounded-full py-1 pr-2 text-sm font-bold text-ink hover:underline">
      <Icon name="chevron" size={13} className="rotate-180" />{children}
    </Link>
  );
}

// Küçük bilgi satırı: simge ve değer (alan adı ekran okuyucular için)
export function Fact({ icon, name, children }) {
  return (
    <span className="flex items-center gap-1.5 text-sm text-muted">
      <Icon name={icon} size={17} /><span className="sr-only">{name}: </span><span className="min-w-0">{children}</span>
    </span>
  );
}

// Alan adı ve değeri (açıklama listesi içinde)
export function Datum({ name, wide, children }) {
  return (
    <div className={`min-w-0 ${wide ? 'sm:col-span-2' : ''}`}>
      <dt className="text-xs text-muted">{name}</dt>
      <dd className="mt-0.5 break-words text-sm font-bold text-ink">{children}</dd>
    </div>
  );
}

// Sayfa numaraları: seçili sayfa sarı
export function PageNumbers({ pages, page, onPage }) {
  return pages.map((n) => (typeof n === 'string' ? <span key={n} className="px-1 text-muted">…</span> : (
    <button key={n} type="button" aria-current={n === page ? 'page' : undefined} onClick={() => onPage(n)}
      className={`grid h-9 min-w-9 cursor-pointer place-items-center rounded-full px-2 text-sm font-bold tabular-nums ${n === page ? 'bg-su-yellow text-on-yellow' : 'text-ink hover:bg-soft'}`}>
      {n}
    </button>
  )));
}

// Sayaçlar tek kartta. items: [anahtar, ad, değer]
const COLS = { 2: 'grid-cols-2', 3: 'grid-cols-3' };
export function Counters({ items }) {
  return (
    <dl className={`card grid divide-x divide-line py-3 ${COLS[items.length]}`}>
      {items.map(([key, name, value]) => (
        <div key={key} data-stat={key} className="flex min-w-0 flex-col-reverse items-center justify-center gap-x-2 px-2 text-center sm:flex-row-reverse sm:items-baseline">
          <dt className="text-sm text-muted">{name}</dt>
          <dd className="font-display text-xl font-extrabold tabular-nums text-ink sm:text-2xl">{value}</dd>
        </div>
      ))}
    </dl>
  );
}

// Dikkat isteyen bilgi kutusu (sakin zemin, turuncu simge)
export function Notice({ children, className = '', ...props }) {
  return (
    <div role="status" className={`card flex items-start gap-3 px-4 py-3 text-sm text-ink ${className}`} {...props}>
      <Icon name="alert" size={22} className="text-soon" />
      <div className="min-w-0 flex-1">{children}</div>
    </div>
  );
}
