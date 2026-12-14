// Görüşmelerim: danışmanın görüşme kayıtları. Arama, konu / durum / tarih süzgeçleri, sayfalama ve Excel aktarımı.
// Satıra tıklayınca görüşmenin ayrıntısı, "Yeni Görüşme" ile planlama formu açılır.
import { useCallback, useEffect, useRef, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { api } from '../../api/client';
import { label, useDictionary } from '../../api/dictionary';
import { Alert, Avatar, EmptyState, Spinner } from '../../components/ui';
import Icon from '../../components/icons';
import { DateTile, PageNumbers, State, TimePill } from '../../components/design';
import { formatCount } from '../../components/enterprise';
import NewMeeting from './NewMeeting';
import { STATE_ICON, campusDate, campusTime, campusToday, pageList } from './campus';
import { fetchFile, saveFile } from './files';
import DateField from '../../components/DateField';

const PAGE = 10;
const KEYS = ['q', 'subject', 'state', 'term', 'from', 'to'];
const query = (values) => {
  const p = new URLSearchParams();
  Object.entries(values).forEach(([k, v]) => { if (v) p.set(k, v); });
  const s = p.toString();
  return s ? `?${s}` : '';
};

export default function Meetings() {
  const dict = useDictionary();
  const A = dict?.advising;
  const navigate = useNavigate();
  const [params, setParams] = useSearchParams();
  const filters = Object.fromEntries(KEYS.map((k) => [k, params.get(k) || '']));
  const page = Number(params.get('page')) || 1;
  const sort = params.get('sort') === 'asc' ? 'asc' : 'desc';
  const filtered = KEYS.some((k) => filters[k]);
  const [text, setText] = useState(filters.q);
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  const [done, setDone] = useState('');
  const [creating, setCreating] = useState(null);
  const [busy, setBusy] = useState(false);
  const latest = useRef(0);

  const change = useCallback((patch) => {
    setParams(() => {
      // Henüz yeniden çizilmemiş olsa da son adres esas alınır
      const next = new URLSearchParams(window.location.search);
      if (!('page' in patch)) next.delete('page');
      Object.entries(patch).forEach(([k, v]) => (v ? next.set(k, v) : next.delete(k)));
      return next;
    }, { replace: true });
  }, [setParams]);

  useEffect(() => {
    if (text.trim() === filters.q) return undefined;
    const timer = setTimeout(() => change({ q: text.trim() }), 250);
    return () => clearTimeout(timer);
  }, [text, filters.q, change]);

  const url = `/advising/records${query({ ...filters, sort, page: String(page), limit: String(PAGE) })}`;
  const load = useCallback(() => {
    const id = ++latest.current;
    return api(url)
      .then((r) => { if (id === latest.current) { setData(r); setError(''); } })
      .catch((e) => { if (id === latest.current) setError(e.message); });
  }, [url]);
  useEffect(() => { load(); }, [load]);

  // Başka sayfalardaki "görüşme planla" bağlantısı (?ogrenci=) formu o öğrenci seçili açar
  useEffect(() => {
    const student = params.get('ogrenci');
    if (!student) return;
    setCreating({ student });
    change({ ogrenci: '' });
  }, [params, change]);

  const exportExcel = async () => {
    setBusy(true);
    setError('');
    try {
      saveFile(await fetchFile(`/advising/records/export.xlsx${query({ ...filters, sort })}`));
    } catch (e) {
      setError(e.message);
    }
    setBusy(false);
  };

  const records = data?.records || [];
  const first = data ? (data.page - 1) * data.limit + 1 : 0;
  const states = ['upcoming', 'done', 'cancelled', ...(data?.extraStates || [])];
  if (filters.state && !states.includes(filters.state)) states.push(filters.state);

  const today = campusToday();
  const cell = 'td max-md:col-start-2 max-md:border-0 max-md:p-0 max-md:pt-0.5';

  return (
    <>
      <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1>Görüşmelerim</h1>
          <p className="text-sm text-muted" data-total>Öğrencilerinizle yaptığınız görüşmelerin kayıtları ({data ? formatCount(data.total) : '…'}).</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <button type="button" className="btn-ghost" disabled={busy || !data?.matched} onClick={exportExcel}><Icon name="xls" size={18} /> {busy ? 'Hazırlanıyor…' : 'Excel’e Aktar'}</button>
          <button type="button" className="btn-primary" onClick={() => setCreating({})}><Icon name="plus" size={16} /> Yeni Görüşme</button>
        </div>
      </div>
      <Alert kind="success" onClose={() => setDone('')}>{done}</Alert>
      <Alert onClose={() => setError('')}>{error}</Alert>

      <section className="card mb-4 p-4" aria-label="Arama ve Filtreleme">
        <h2 className="sr-only">Arama ve Filtreleme</h2>
        <div className="grid grid-cols-2 items-end gap-3 lg:grid-cols-[minmax(0,1.6fr)_repeat(5,minmax(0,1fr))]">
          <label className="col-span-2 block lg:col-span-1">
            <span className="label">Öğrenci</span>
            <span className="relative block">
              <Icon name="search" size={18} className="pointer-events-none absolute left-4 top-1/2 -translate-y-1/2 text-muted" />
              <input type="search" className="input pl-11" placeholder="Öğrenci adı, soyadı veya no" value={text} maxLength={100} onChange={(e) => setText(e.target.value)} />
            </span>
          </label>
          <label className="block min-w-0"><span className="label">Konu</span>
            <select className="input" value={filters.subject} onChange={(e) => change({ subject: e.target.value })}>
              <option value="">Tümü</option>
              {[...new Set([...(data?.subjects || []), ...(filters.subject ? [filters.subject] : [])])].map((t) => <option key={t} value={t}>{t}</option>)}
            </select>
          </label>
          <label className="block min-w-0"><span className="label">Durum</span>
            <select className="input" value={filters.state} onChange={(e) => change({ state: e.target.value })}>
              <option value="">Tümü</option>
              {states.map((c) => <option key={c} value={c}>{label(A?.recordState, c)}</option>)}
            </select>
          </label>
          {/* Dönem (Faz 10): görüşmenin ait olduğu akademik dönem */}
          <label className="block min-w-0"><span className="label">Dönem</span>
            <select className="input" value={filters.term} onChange={(e) => change({ term: e.target.value })}>
              <option value="">Tümü</option>
              {[...new Set([...(data?.terms || []), ...(filters.term ? [filters.term] : [])])].map((t) => <option key={t} value={t}>{t}</option>)}
            </select>
          </label>
          <label className="block min-w-0"><span className="label">Başlangıç</span>
            <DateField value={filters.from} max={filters.to || undefined} onChange={(e) => change({ from: e.target.value })} />
          </label>
          <label className="block min-w-0"><span className="label">Bitiş</span>
            <DateField value={filters.to} min={filters.from || undefined} onChange={(e) => change({ to: e.target.value })} />
          </label>
        </div>
      </section>

      <section className="card overflow-hidden" aria-label="Görüşme Kayıtları">
        <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-3">
          <h2 className="text-lg font-bold text-ink">Görüşme Kayıtları</h2>
          {data && <span className="text-sm text-muted" data-matched aria-live="polite">{formatCount(data.matched)} kayıt</span>}
        </div>
        {!data ? (error ? <p className="px-5 py-8 text-sm text-muted">Kayıtlar alınamadı. <button type="button" className="cursor-pointer font-bold text-ink underline" onClick={load}>Tekrar dene</button></p> : <div className="px-5"><Spinner /></div>)
          : !records.length ? <EmptyState icon="clock" title="Görüşme kaydı bulunamadı">{filtered ? 'Aramayı veya filtreleri değiştirin.' : 'Yeni Görüşme düğmesiyle ilk görüşmenizi planlayabilirsiniz.'}</EmptyState> : (
            <div className="relative overflow-x-auto" tabIndex={0} role="group" aria-label="Görüşme tablosu">
              {/* Telefonda her kayıt bir karttır: solda tarih karesi, sağda bilgiler */}
              <table className="w-full max-md:block md:min-w-[56rem] [&_td]:md:px-2.5 [&_th]:md:px-2.5">
                <thead className="max-md:block">
                  <tr className="max-md:block">
                    <th className="th max-md:block max-md:border-t max-md:border-line" aria-sort={sort === 'asc' ? 'ascending' : 'descending'}>
                      <button type="button" className="inline-flex cursor-pointer items-center gap-1 font-bold" onClick={() => change({ sort: sort === 'desc' ? 'asc' : '' })}>Tarih <span aria-hidden="true">{sort === 'asc' ? '↑' : '↓'}</span></button>
                    </th>
                    {['Öğrenci', 'Talep Eden', 'Konu', 'Özet', 'Durum', 'Paylaşım'].map((h) => <th key={h} className="th max-md:hidden">{h}</th>)}
                  </tr>
                </thead>
                <tbody className="max-md:block">
                  {records.map((r) => {
                    const [student, ...rest] = r.students;
                    const to = `/danisman/gorusmeler/${r._id}`;
                    return (
                      <tr key={r._id} data-record={r._id} className="cursor-pointer hover:bg-soft max-md:grid max-md:grid-cols-[4rem_minmax(0,1fr)] max-md:content-start max-md:gap-x-3 max-md:border-t max-md:border-line max-md:px-4 max-md:py-3" onClick={() => navigate(to)}>
                        <td className="td whitespace-nowrap max-md:row-span-6 max-md:self-start max-md:border-0 max-md:p-0">
                          <Link to={to} className="font-bold text-ink hover:underline max-md:block" onClick={(e) => e.stopPropagation()}>
                            <span className="md:hidden"><DateTile at={r.scheduledAt} /></span>
                            <span className="max-md:sr-only">{campusDate(r.scheduledAt)}</span>
                          </Link>
                          <span className="block text-sm text-muted max-md:mt-1 max-md:w-14 max-md:text-center">{campusTime(r.scheduledAt)}</span>
                        </td>
                        <td className={cell}>
                          <span className="flex items-center gap-2.5">
                            <span className="max-md:hidden"><Avatar userId={student?._id} name={student?.name} size="md" /></span>
                            <span className="min-w-0">
                              <span className="block font-bold text-ink">{student?.name}{rest.length > 0 && <span className="font-normal text-muted"> +{rest.length}</span>}</span>
                              <span className="block text-sm tabular-nums text-muted">{student?.studentNo}</span>
                            </span>
                          </span>
                        </td>
                        <td className={`${cell} text-ink max-md:row-start-3 max-md:text-muted`}><span className="md:hidden">Talep eden: </span>{label(A?.requestedBy, r.requestedBy)}</td>
                        <td className={`${cell} text-ink max-md:row-start-2 md:max-w-48`}>{r.subject}</td>
                        <td className={`${cell} text-muted md:max-w-64 ${r.summary ? '' : 'max-md:hidden'}`}><span className="line-clamp-2" title={r.summary || undefined}>{r.summary || '—'}</span></td>
                        <td className={`${cell} max-md:pt-1`}>
                          {r.state === 'upcoming' && campusToday(r.scheduledAt) === today
                            ? <TimePill soon>Bugün</TimePill>
                            : <State icon={STATE_ICON[r.state]} warn={r.state === 'no_show'}>{label(A?.recordState, r.state)}</State>}
                        </td>
                        <td className={`${cell} text-ink max-md:text-muted ${r.share === 'none' ? 'max-md:hidden' : ''}`}>{r.share === 'none' ? <span className="text-muted">—</span> : label(A?.shareState, r.share)}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        {data?.matched > 0 && (
          <nav aria-label="Sayfalama" className="flex flex-wrap items-center justify-between gap-3 border-t border-line px-4 py-3 text-sm">
            <span className="text-muted" data-range>{formatCount(data.matched)} kayıttan {formatCount(first)}–{formatCount(first + records.length - 1)} arası gösteriliyor</span>
            {data.pages > 1 && (
              <div className="flex items-center gap-1">
                <button type="button" className="btn-ghost btn-sm" aria-label="Önceki sayfa" disabled={data.page <= 1} onClick={() => change({ page: data.page > 2 ? String(data.page - 1) : '' })}><Icon name="chevron" size={14} className="rotate-180" /></button>
                <PageNumbers pages={pageList(data.page, data.pages)} page={data.page} onPage={(n) => change({ page: n > 1 ? String(n) : '' })} />
                <button type="button" className="btn-ghost btn-sm" aria-label="Sonraki sayfa" disabled={data.page >= data.pages} onClick={() => change({ page: String(data.page + 1) })}><Icon name="chevron" size={14} /></button>
              </div>
            )}
          </nav>
        )}
      </section>

      {creating && <NewMeeting preselect={creating.student} onClose={() => setCreating(null)} onSaved={(t) => { setCreating(null); setDone(t); load(); }} />}
    </>
  );
}
