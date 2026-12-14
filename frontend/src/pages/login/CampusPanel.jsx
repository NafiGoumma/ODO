// Giriş sayfasının kimlik paneli: geniş ekranda sol sütun (başlık ve yerleşke fotoğrafı), dar ekranda üstte kısa bir şerit.
import { useState } from 'react';
import Icon from '../../components/icons';
import { BRAND } from './brand';

// Açılamayan görsel hiç gösterilmez (kırık görsel simgesi veya uydurma logo yerine boş bırakılır).
function BrandImage(props) {
  const [failed, setFailed] = useState(false);
  if (failed) return null;
  return <img {...props} onError={() => setFailed(true)} />;
}

export default function CampusPanel() {
  return (
    <header data-testid="kampus" className="on-navy flex flex-col gap-3 border-t-[5px] border-su-yellow bg-su-navy px-5 py-5 text-white sm:px-8 lg:sticky lg:top-0 lg:h-screen lg:gap-6 lg:px-10 lg:py-9">
      <div className="flex items-center gap-3">
        <BrandImage src={BRAND.logo} alt="Selçuk Üniversitesi resmî logosu" data-testid="resmi-logo" className="h-12 w-12 shrink-0 object-contain lg:h-16 lg:w-16" />
        <Icon name="cap" size={32} className="text-su-yellow" />
        <span className="font-display text-2xl font-extrabold">ÖDO</span>
      </div>
      <div>
        <h1>
          <span className="block text-xs font-bold uppercase tracking-[0.14em] text-nav">Selçuk Üniversitesi</span>
          <span className="mt-1 block text-xl font-extrabold leading-tight tracking-tight sm:text-2xl lg:text-[28px]">Öğrenci Danışmanlık Otomasyonu</span>
        </h1>
        <span className="mt-3 block h-1 w-14 rounded-full bg-su-yellow" aria-hidden="true" />
        <p className="mt-3 text-sm text-nav">Üniversite bilgi ve danışmanlık sistemine hoş geldiniz.</p>
      </div>
      <figure className="relative hidden min-h-40 flex-1 overflow-hidden rounded-2xl bg-white/5 lg:block">
        <BrandImage
          src={BRAND.photo}
          alt={BRAND.photoAlt}
          data-testid="kampus-foto"
          className="absolute inset-0 h-full w-full object-cover"
          style={{ objectPosition: BRAND.photoPosition }}
        />
        <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-su-navy/90 via-su-navy/20 to-transparent" aria-hidden="true" />
        <figcaption className="absolute inset-x-0 bottom-0 p-5 xl:p-6">
          <span className="block font-display text-2xl font-extrabold xl:text-3xl">Selçuk Üniversitesi</span>
          <span className="mt-1 block text-sm font-bold text-su-yellow">Konya</span>
          {BRAND.photoCredit && <span className="mt-1 block text-[11px] text-white/85">{BRAND.photoCredit}</span>}
        </figcaption>
      </figure>
    </header>
  );
}
