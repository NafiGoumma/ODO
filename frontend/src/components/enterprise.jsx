// Ekranların ortak parçaları: sayı biçimi, sayfalama ve yükleniyor iskeleti.
import { useState } from 'react';
import Icon from './icons';

export const formatCount = (n) => (typeof n === 'number' ? n.toLocaleString('tr-TR') : n);

export function Pager({ page, pages, total, limit, onPage, unit = 'kayıt' }) {
  const [jump, setJump] = useState('');
  if (!total) return null;
  const go = (n) => onPage(Math.min(pages, Math.max(1, n)));
  return (
    <nav aria-label="Sayfalama" className="flex flex-wrap items-center justify-between gap-3 border-t border-line px-4 py-3 text-sm">
      <span className="text-muted">{formatCount((page - 1) * limit + 1)}–{formatCount(Math.min(page * limit, total))} / {formatCount(total)} {unit}</span>
      {pages > 1 && (
        <div className="flex items-center gap-1.5">
          <button type="button" className="btn-ghost btn-sm" disabled={page <= 1} onClick={() => go(1)}>İlk</button>
          <button type="button" className="btn-ghost btn-sm" disabled={page <= 1} onClick={() => go(page - 1)} aria-label="Önceki sayfa"><Icon name="chevron" size={14} className="rotate-180" /></button>
          <span className="px-1 text-body">Sayfa {formatCount(page)} / {formatCount(pages)}</span>
          <button type="button" className="btn-ghost btn-sm" disabled={page >= pages} onClick={() => go(page + 1)} aria-label="Sonraki sayfa"><Icon name="chevron" size={14} /></button>
          <button type="button" className="btn-ghost btn-sm" disabled={page >= pages} onClick={() => go(pages)}>Son</button>
          {pages > 5 && (
            <form className="flex items-center gap-1" onSubmit={(e) => { e.preventDefault(); if (jump) go(Number(jump)); setJump(''); }}>
              <input className="input w-20 py-1.5 text-xs" type="number" min="1" max={pages} value={jump} onChange={(e) => setJump(e.target.value)} placeholder="Sayfa" aria-label="Sayfaya git" />
              <button className="btn-ghost btn-sm">Git</button>
            </form>
          )}
        </div>
      )}
    </nav>
  );
}

export function Skeleton({ rows = 6 }) {
  return (
    <div className="space-y-2 p-4" role="status" aria-label="Yükleniyor">
      {Array.from({ length: rows }, (_, i) => <div key={i} className="h-9 animate-pulse rounded-xl bg-soft" />)}
    </div>
  );
}
