// Yönetici "Danışmanlar": arama, danışman tablosu ve öğrenci sayıları. Bu sayfada hesap, yetki ya da atama işlemi yoktur.
import { useCallback, useEffect, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { api } from '../../api/client';
import { Alert, Avatar, EmptyState, Spinner } from '../../components/ui';
import Icon from '../../components/icons';
import { Pager, formatCount } from '../../components/enterprise';
import { State } from '../../components/design';

const status = (a) => <State icon={a.status === 'active' ? 'checkCircle' : 'pause'}>{a.statusLabel}</State>;
const details = (a) => (
  <Link to={`/admin/danismanlar/${a._id}`} className="btn-ghost btn-sm whitespace-nowrap" aria-label={`${a.name}: detayları gör`}>Detayları Gör <Icon name="chevron" size={13} /></Link>
);

export default function Advisors() {
  const [params, setParams] = useSearchParams();
  const q = params.get('q') || '';
  const page = Number(params.get('page')) || 1;
  const [text, setText] = useState(q);
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  const latest = useRef(0);

  const change = useCallback((patch) => {
    setParams(() => {
      const next = new URLSearchParams(window.location.search);
      if (!('page' in patch)) next.delete('page');
      Object.entries(patch).forEach(([k, v]) => (v ? next.set(k, v) : next.delete(k)));
      return next;
    }, { replace: true });
  }, [setParams]);

  useEffect(() => {
    if (text.trim() === q) return undefined;
    const timer = setTimeout(() => change({ q: text.trim() }), 300);
    return () => clearTimeout(timer);
  }, [text, q, change]);

  const load = useCallback(() => {
    const id = ++latest.current;
    const query = new URLSearchParams({ ...(q ? { q } : {}), ...(page > 1 ? { page: String(page) } : {}) }).toString();
    return api(`/admin/advisor-directory${query ? `?${query}` : ''}`)
      .then((r) => { if (id === latest.current) { setData(r); setError(''); } })
      .catch((e) => { if (id === latest.current) setError(e.message); });
  }, [q, page]);
  useEffect(() => { load(); }, [load]);

  const rows = data?.advisors || [];

  return (
    <div className="mx-auto max-w-6xl">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1>Danışmanlar</h1>
          <p className="text-sm text-muted">Sistemdeki danışmanları ve öğrenci dağılımını görüntüleyin.</p>
        </div>
        <div className="card flex flex-wrap items-baseline gap-2 !rounded-full px-5 py-2" data-total>
          <p className="font-display text-2xl font-extrabold tabular-nums text-ink">{data ? formatCount(data.total) : '…'}</p>
          <p className="text-sm text-muted">Toplam Danışman</p>
          {data && data.active !== data.total && <p className="text-sm text-muted">· {formatCount(data.active)} aktif</p>}
        </div>
      </div>

      <div className="relative mb-4">
        <Icon name="search" size={18} className="pointer-events-none absolute left-4 top-1/2 -translate-y-1/2 text-muted" />
        <input type="search" className="input pl-11" aria-label="Danışman ara" placeholder="Danışman adı ile ara..." value={text} maxLength={100} onChange={(e) => setText(e.target.value)} />
      </div>

      {error && (
        <div className="mb-4">
          <Alert>{data ? `Liste yenilenemedi: ${error}` : `Liste alınamadı: ${error}`}</Alert>
          <button type="button" className="btn-ghost btn-sm" onClick={load}>Tekrar dene</button>
        </div>
      )}

      <section className="card overflow-hidden" aria-label="Danışman Listesi">
        <h2 className="flex items-center gap-2.5 px-4 py-3 text-lg font-bold text-ink">
          Danışman Listesi
          {data && <span className="rounded-full bg-canvas px-3 py-0.5 font-sans text-xs font-bold text-ink" data-matched aria-live="polite">{formatCount(data.matched)} Danışman</span>}
        </h2>
        {!data ? (!error && <div className="px-5"><Spinner /></div>)
          : !rows.length ? <EmptyState icon="users" title="Danışman bulunamadı">Aramayı değiştirin.</EmptyState> : (
            <>
              <table className="hidden w-full md:table">
                <thead>
                  <tr>
                    {['Danışman', 'Bölüm', 'Öğrenci Sayısı', 'Durum'].map((h) => <th key={h} className="th">{h}</th>)}
                    <th className="th"><span className="sr-only">İşlemler</span></th>
                  </tr>
                </thead>
                <tbody>
                  {rows.map((a) => (
                    <tr key={a._id} data-advisor={a._id} className="hover:bg-soft">
                      <td className="td"><span className="flex items-center gap-3"><Avatar userId={a._id} name={a.name} size="md" /><span className="font-bold text-ink">{a.name}</span></span></td>
                      <td className="td text-ink">{a.department || a.faculty || '—'}</td>
                      <td className="td font-display !text-xl font-extrabold tabular-nums text-ink" data-count>{formatCount(a.studentCount)}</td>
                      <td className="td">{status(a)}</td>
                      <td className="td text-right">{details(a)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
              {/* Telefon: aynı bilgiler kart olarak */}
              <ul className="divide-y divide-line border-t border-line md:hidden">
                {rows.map((a) => (
                  <li key={a._id} data-advisor-card={a._id} className="space-y-3 p-4">
                    <div className="flex items-start gap-3">
                      <Avatar userId={a._id} name={a.name} size="md" />
                      <div className="min-w-0 flex-1">
                        <p className="font-bold text-ink">{a.name}</p>
                        <p className="text-sm text-muted">{a.department || a.faculty || '—'}</p>
                      </div>
                    </div>
                    <p className="flex items-baseline gap-2 rounded-2xl bg-soft px-4 py-2 text-sm text-muted"><b className="font-display text-2xl font-extrabold tabular-nums text-ink">{formatCount(a.studentCount)}</b> Öğrenci Sayısı</p>
                    <div className="flex items-center justify-between gap-3">
                      {status(a)}
                      {details(a)}
                    </div>
                  </li>
                ))}
              </ul>
            </>
          )}
        {data?.matched > 0 && <Pager page={data.page} pages={data.pages} total={data.matched} limit={data.limit} onPage={(n) => change({ page: n > 1 ? String(n) : '' })} unit="danışman" />}
      </section>
    </div>
  );
}
