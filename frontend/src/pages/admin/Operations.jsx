// Yönetici "İşlem Geçmişi": kalıcı işlem kaydı ve ayrıntısı (salt okunur). Hiçbir kayıt silinmez ya da değiştirilmez.
// Arama, süzme ve sayfalama sunucuda yapılır. Danışman değişiklikleri üniversite sisteminde yapıldığı için burada geri alma yoktur;
// 02.12.2026 öncesindeki danışman ve geri alma kayıtları tarihçe olarak görünür.
import { useCallback, useEffect, useRef, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { api } from '../../api/client';
import { Alert, EmptyState, Modal, Spinner } from '../../components/ui';
import DateField from '../../components/DateField';
import Icon from '../../components/icons';
import { Pager, formatCount } from '../../components/enterprise';
import { Notice, State } from '../../components/design';
import { campusDate, campusDateTime, campusTime } from '../advisor/campus';

const KEYS = ['q', 'type', 'actor', 'from', 'to', 'status'];
const SIZES = [10, 20, 50];
// Durum simgesi; renk yalnızca başarısız işlemde
const STATE = { success: 'checkCircle', failed: 'alert', reversed: 'undo' };
const TYPE_ICON = { advisor_change: 'userSwitch', advisor_bulk: 'link', export: 'xls', undo: 'undo', redo: 'undo', settings: 'shield' };
const state = (op) => <State icon={STATE[op.status]} warn={op.status === 'failed'}>{op.statusLabel}</State>;
const shortId = (id) => id.slice(-8).toUpperCase();

function Select({ title, value, options, onChange }) {
  return (
    <label className="block min-w-0">
      <span className="label">{title}</span>
      <select className="input" value={value} onChange={(e) => onChange(e.target.value)}>
        <option value="">Tümü</option>
        {options.map(([code, text]) => <option key={code} value={code}>{text}</option>)}
      </select>
    </label>
  );
}

const Info = ({ name, children }) => <div className="min-w-0"><dt className="text-xs text-muted">{name}</dt><dd className="break-words text-sm font-bold text-ink">{children}</dd></div>;

function Table({ label, head, rows }) {
  return (
    <div className="overflow-x-auto rounded-2xl border border-line" tabIndex={0} role="group" aria-label={label}>
      <table className="w-full min-w-[30rem]">
        <thead><tr>{head.map((h) => <th key={h} className="th">{h}</th>)}</tr></thead>
        <tbody>{rows.map((cells) => <tr key={cells.key}>{cells.values.map((v, i) => <td key={head[i]} className="td text-sm text-body">{v}</td>)}</tr>)}</tbody>
      </table>
    </div>
  );
}

function Details({ id, onClose, onOpen }) {
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  useEffect(() => {
    setData(null);
    setError('');
    api(`/admin/operations/${id}`).then(setData).catch((e) => setError(e.message));
  }, [id]);
  const op = data?.operation;
  return (
    <Modal title="İşlem Detayları" subtitle={op?.typeLabel} onClose={onClose} wide
      footer={<button type="button" className="btn-ghost mr-auto" onClick={onClose}>Kapat</button>}>
      <div data-details className="space-y-5">
        <Alert onClose={() => setError('')}>{error}</Alert>
        {!data ? !error && <Spinner label="İşlemler yükleniyor..." /> : (
          <>
            <dl className="grid grid-cols-1 gap-x-6 gap-y-3 sm:grid-cols-3">
              <Info name="İşlem ID"><span className="font-mono text-xs">{op._id}</span></Info>
              <Info name="İşlem Türü">{op.typeLabel}</Info>
              <Info name="İşlemi Yapan">{op.actorName}</Info>
              <Info name="İşlem Tarihi">{campusDateTime(op.at)}</Info>
              <Info name="Durum">{state(op)}</Info>
              <Info name="Etkilenen Kayıt">{op.affected}</Info>
            </dl>
            {op.failureReason && <Notice data-failure><b>Başarısızlık nedeni:</b> {op.failureReason}</Notice>}
            {op.students.length > 0 && (
              <section aria-label="Değişiklik ayrıntısı">
                <h3 className="mb-2 text-sm font-bold text-ink">Değişiklik Ayrıntısı</h3>
                <Table label="Öğrenci değişiklikleri" head={['Öğrenci', 'Öğrenci No', 'Önceki Danışman', 'Yeni Danışman']}
                  rows={op.students.map((s) => ({ key: s.studentId, values: [s.name, s.studentNo, s.from || '—', s.to] }))} />
              </section>
            )}
            {op.advisorTotals.length > 0 && (
              <section aria-label="Danışman öğrenci sayıları">
                <h3 className="mb-2 text-sm font-bold text-ink">İşlem Sonrası Danışman Öğrenci Sayıları</h3>
                <Table label="Danışman sayıları" head={['Danışman', 'Öğrenci Sayısı']} rows={op.advisorTotals.map((a) => ({ key: a.name, values: [a.name, formatCount(a.after)] }))} />
              </section>
            )}
            {op.type === 'settings' && op.report && (
              <section aria-label="Kaydedilen değerler" data-settings-detail>
                <h3 className="mb-2 text-sm font-bold text-ink">Kaydedilen Değerler</h3>
                <Table label="Ayar değerleri" head={['Ayar', 'Değer']} rows={op.report.filters.map((f) => ({ key: f.label, values: [f.label, f.value] }))} />
              </section>
            )}
            {op.type === 'export' && op.report && (
              <dl className="grid grid-cols-1 gap-x-6 gap-y-3 sm:grid-cols-3" data-report-detail>
                <Info name="Rapor Adı">{op.report.name}</Info>
                <Info name="Kayıt Sayısı">{formatCount(op.report.rows)}</Info>
                <Info name="Dışa Aktarma Zamanı">{campusDateTime(op.at)}</Info>
                <Info name="Kullanılan Filtreler">{op.report.filters?.length ? op.report.filters.map((f) => `${f.label}: ${f.value}`).join(' · ') : 'Filtre yok'}</Info>
              </dl>
            )}
            {data.related.length > 1 && (
              <section aria-label="İlişkili işlemler">
                <h3 className="mb-2 text-sm font-bold text-ink">İlişkili İşlem</h3>
                <ol className="divide-y divide-line rounded-2xl border border-line">
                  {data.related.map((r) => (
                    <li key={r._id} data-related={r._id} className="flex flex-wrap items-center justify-between gap-2 px-4 py-2.5 text-sm">
                      <span><b className="text-ink">{r.typeLabel}</b> <span className="text-muted">· {campusDateTime(r.at)} · {r.actorName} · {shortId(r._id)}</span></span>
                      <span className="flex items-center gap-2">{state(r)}{r._id === id ? <span className="text-xs font-semibold text-muted">Bu işlem</span> : <button type="button" className="btn-ghost btn-sm" onClick={() => onOpen(r._id)}>Aç</button>}</span>
                    </li>
                  ))}
                </ol>
              </section>
            )}
          </>
        )}
      </div>
    </Modal>
  );
}

export default function Operations() {
  const [params, setParams] = useSearchParams();
  const filters = Object.fromEntries(KEYS.map((k) => [k, params.get(k) || '']));
  const page = Number(params.get('page')) || 1;
  const limit = SIZES.includes(Number(params.get('limit'))) ? Number(params.get('limit')) : SIZES[0];
  const filtered = KEYS.some((k) => filters[k]);
  const [text, setText] = useState(filters.q);
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  const [openId, setOpenId] = useState(null);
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
    if (text.trim() === filters.q) return undefined;
    const timer = setTimeout(() => change({ q: text.trim() }), 300);
    return () => clearTimeout(timer);
  }, [text, filters.q, change]);

  const query = new URLSearchParams(Object.entries({ ...filters, page: page > 1 ? String(page) : '', limit: String(limit) }).filter(([, v]) => v)).toString();
  const load = useCallback(() => {
    const id = ++latest.current;
    return api(`/admin/operations?${query}`)
      .then((r) => { if (id === latest.current) { setData(r); setError(''); } })
      .catch((e) => { if (id === latest.current) setError(e.message); });
  }, [query]);
  useEffect(() => { load(); }, [load]);

  const rows = data?.operations || [];

  return (
    <div className="mx-auto max-w-6xl space-y-4">
      <div>
        <h1>İşlem Geçmişi</h1>
        <p className="text-sm text-muted">Sistemde gerçekleştirilen önemli işlemleri ve işlem detaylarını görüntüleyebilirsiniz.</p>
      </div>

      <div className="card grid grid-cols-2 divide-x divide-line py-3 text-center">
        {[['total', 'Toplam İşlem'], ['today', 'Bugünkü İşlemler']].map(([key, title]) => (
          <div key={key} data-stat={key} className="px-3">
            <p className="font-display text-3xl font-extrabold tabular-nums text-ink">{data ? formatCount(data.stats[key]) : '…'}</p>
            <p className="text-sm text-muted">{title}</p>
          </div>
        ))}
      </div>

      <section className="card p-4" aria-label="Arama ve süzgeçler">
        <label className="block">
          <span className="label">İşlem Ara</span>
          <span className="relative block">
            <Icon name="search" size={18} className="pointer-events-none absolute left-4 top-1/2 -translate-y-1/2 text-muted" />
            <input type="search" className="input pl-11" placeholder="İşlem, işlemi yapan, öğrenci adı veya numarası..." value={text} maxLength={100} onChange={(e) => setText(e.target.value)} />
          </span>
        </label>
        <div className="mt-3 grid grid-cols-2 gap-3 lg:grid-cols-5">
          <Select title="İşlem Türü" value={filters.type} options={Object.entries(data?.types || {})} onChange={(v) => change({ type: v })} />
          <Select title="İşlemi Yapan" value={filters.actor} options={(data?.actors || []).map((a) => [a._id, a.name])} onChange={(v) => change({ actor: v })} />
          <label className="block min-w-0"><span className="label">Başlangıç Tarihi</span><DateField value={filters.from} onChange={(e) => change({ from: e.target.value })} /></label>
          <label className="block min-w-0"><span className="label">Bitiş Tarihi</span><DateField value={filters.to} onChange={(e) => change({ to: e.target.value })} /></label>
          <Select title="Durum" value={filters.status} options={Object.entries(data?.statuses || {})} onChange={(v) => change({ status: v })} />
        </div>
        <div className="mt-3 flex justify-end">
          <button type="button" className="btn-ghost btn-sm" disabled={!filtered && !text} onClick={() => { setText(''); change(Object.fromEntries(KEYS.map((k) => [k, '']))); }}>Filtreleri sıfırla</button>
        </div>
      </section>

      {error && <div><Alert>{error}</Alert><button type="button" className="btn-ghost btn-sm" onClick={load}>Tekrar Dene</button></div>}

      <section className="card overflow-hidden" aria-label="İşlem Listesi">
        <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-3">
          <h2 className="text-lg font-bold text-ink">İşlem Listesi</h2>
          <label className="flex items-center gap-2 text-sm text-muted">Sayfada
            <select className="input w-auto !min-h-[2.125rem] py-1 text-xs" value={limit} onChange={(e) => change({ limit: Number(e.target.value) === SIZES[0] ? '' : e.target.value })}>
              {SIZES.map((n) => <option key={n} value={n}>{n}</option>)}
            </select>
          </label>
        </div>
        {!data ? (!error && <div className="px-5"><Spinner label="İşlemler yükleniyor..." /></div>)
          : !rows.length ? <EmptyState icon="history" title={data.stats.total ? 'İşlem bulunamadı.' : 'Henüz işlem bulunmuyor.'}>{data.stats.total ? 'Aramayı veya filtreleri değiştirin.' : ''}</EmptyState> : (
            <div className="overflow-x-auto" tabIndex={0} role="group" aria-label="İşlem tablosu">
              {/* Telefonda her işlem bir karttır */}
              <table className="w-full max-md:block md:min-w-[50rem] [&_td]:md:px-2.5 [&_th]:md:px-2.5">
                <thead className="max-md:sr-only">
                  <tr>
                    {['İşlem', 'İşlemi Yapan', 'Tarih', 'Etkilenen Kayıt', 'Durum'].map((h) => <th key={h} className="th">{h}</th>)}
                    <th className="th"><span className="sr-only">İşlemler</span></th>
                  </tr>
                </thead>
                <tbody className="max-md:block">
                  {rows.map((op) => (
                    <tr key={op._id} data-operation={op._id} className="hover:bg-soft max-md:grid max-md:grid-cols-[minmax(0,1fr)_auto] max-md:items-center max-md:gap-x-3 max-md:gap-y-1 max-md:border-t max-md:border-line max-md:px-4 max-md:py-3">
                      <td className="td max-md:col-span-2 max-md:border-0 max-md:p-0"><span className="flex items-center gap-3"><span className="grid h-9 w-9 shrink-0 place-items-center rounded-full bg-canvas text-ink"><Icon name={TYPE_ICON[op.type] || 'history'} size={19} /></span><span className="font-bold text-ink">{op.typeLabel}</span></span></td>
                      <td className="td text-ink max-md:col-span-2 max-md:row-start-3 max-md:border-0 max-md:p-0 max-md:text-muted">{op.actorName}</td>
                      <td className="td whitespace-nowrap max-md:col-span-2 max-md:row-start-4 max-md:border-0 max-md:p-0">
                        <span className="text-ink max-md:text-muted md:block">{campusDate(op.at)}</span>
                        <span className="md:hidden"> · </span>
                        <span className="text-muted md:block">{campusTime(op.at)}</span>
                      </td>
                      <td className="td text-ink max-md:col-span-2 max-md:row-start-2 max-md:border-0 max-md:p-0">{op.affected}</td>
                      <td className="td max-md:row-start-5 max-md:border-0 max-md:p-0">{state(op)}</td>
                      <td className="td max-md:row-start-5 max-md:border-0 max-md:p-0 md:text-right"><button type="button" className="btn-ghost btn-sm whitespace-nowrap" aria-label={`${op.typeLabel} ${op.affected}: detayları gör`} onClick={() => setOpenId(op._id)}>Detayları Gör</button></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        {data?.matched > 0 && <Pager page={data.page} pages={data.pages} total={data.matched} limit={data.limit} onPage={(n) => change({ page: n > 1 ? String(n) : '' })} unit="İşlem" />}
      </section>

      {openId && <Details id={openId} onClose={() => setOpenId(null)} onOpen={setOpenId} />}
    </div>
  );
}
