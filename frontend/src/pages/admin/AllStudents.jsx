// Yönetici "Tüm Öğrenciler": arama, beş süzgeç, öğrenci tablosu, toplu seçim ve Excel.
// Süzme ve sayfalama sunucuda yapılır. Öğrenci silme, kişisel bilgi düzenleme ve danışman değiştirme bu sayfada yoktur:
// öğrencinin temel bilgileri ve danışmanı üniversite sisteminden gelir.
import { useCallback, useEffect, useRef, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { api } from '../../api/client';
import { useAuth } from '../../context/AuthContext';
import { Alert, Avatar, EmptyState, Modal, Spinner } from '../../components/ui';
import Icon from '../../components/icons';
import { Pager, formatCount } from '../../components/enterprise';
import { fetchFile, saveFile } from '../advisor/files';
import { FORM_STATUS, FormState } from '../shared/StudentDetail';
import FormPreview from '../../components/FormPreview';
import { BLOOD_OPTIONS, DISABILITY_OPTIONS } from '../../components/healthFilters';
import { KvkkExportNote } from '../../components/kvkk';
import { gpaEcts } from '../../utils/academic';
import { AddGraduateDialog } from './Graduates';
import AdvancedFilter, { readConditions, useFilterFields, writeConditions } from '../../components/AdvancedFilter';

const FILTERS = ['classYear', 'advisor', 'form', 'status', 'disability', 'bloodType'];
const SIZES = [10, 20, 50];
const COLUMNS = [['name', 'Öğrenci Adı'], ['studentNo', 'Öğrenci No'], ['department', 'Bölüm'], ['classYear', 'Sınıf'], ['gpa', 'GANO'], ['ects', 'AKTS'], ['nationality', 'Uyruk'], ['advisor', 'Danışman'], ['form', 'Bilgi Formu'], ['status', 'Kayıt Durumu']];
const query = (values) => {
  const p = new URLSearchParams();
  Object.entries(values).forEach(([k, v]) => { if (v) p.set(k, v); });
  const s = p.toString();
  return s ? `?${s}` : '';
};
// Seçim sayfalar arasında ve öğrenci dosyasından dönünce korunur (aynı oturumdaki aynı kullanıcı için)
const memory = { owner: null, selected: new Map() };
const remember = (s) => ({ _id: s._id, name: s.name, department: s.department?._id || null, advisor: s.advisor, status: s.status });

function Select({ title, value, all, options, onChange }) {
  return (
    <label className="block min-w-0">
      <span className="label">{title}</span>
      <select className="input" value={value} onChange={(e) => onChange(e.target.value)}>
        <option value="">{all}</option>
        {options.map(([code, text]) => <option key={code} value={code}>{text}</option>)}
      </select>
    </label>
  );
}

// Satır menüsü: tablo yatay kaydırıldığı için menü ekrana göre konumlanır, kırpılmaz
function RowMenu({ student, items }) {
  const [at, setAt] = useState(null);
  const button = useRef(null);
  const menu = useRef(null);
  useEffect(() => {
    if (!at) return undefined;
    menu.current?.querySelector('button, a')?.focus();
    const close = () => setAt(null);
    const down = (e) => !menu.current?.contains(e.target) && !button.current.contains(e.target) && close();
    const key = (e) => { if (e.key === 'Escape') { close(); button.current.focus(); } };
    document.addEventListener('mousedown', down);
    document.addEventListener('keydown', key);
    window.addEventListener('resize', close);
    window.addEventListener('scroll', close, true);
    return () => {
      document.removeEventListener('mousedown', down);
      document.removeEventListener('keydown', key);
      window.removeEventListener('resize', close);
      window.removeEventListener('scroll', close, true);
    };
  }, [at]);
  const toggle = () => {
    if (at) return setAt(null);
    const box = button.current.getBoundingClientRect();
    const up = window.innerHeight - box.bottom < 160;
    return setAt({ right: Math.max(8, window.innerWidth - box.right), ...(up ? { bottom: window.innerHeight - box.top + 4 } : { top: box.bottom + 4 }) });
  };
  return (
    <>
      <button ref={button} type="button" className="btn-ghost btn-sm" aria-haspopup="true" aria-expanded={Boolean(at)} aria-label={`${student.name}: işlemler`} onClick={toggle}>İşlemler <Icon name="caretDown" size={13} /></button>
      {at && (
        <div ref={menu} data-row-menu className="fixed z-30 w-64 overflow-hidden rounded-2xl border border-line bg-surface p-1.5 text-left shadow-2xl" style={at}>
          {items.map(([text, run]) => <button key={text} type="button" className="block w-full cursor-pointer rounded-xl px-3 py-2 text-left text-sm font-semibold text-ink hover:bg-tint focus:bg-tint" onClick={() => { setAt(null); run(); }}>{text}</button>)}
        </div>
      )}
    </>
  );
}

function ExportDialog({ selected, matched, total, filters, initial, onClose, onDone }) {
  const [scope, setScope] = useState(initial);
  const [columns, setColumns] = useState(() => COLUMNS.map(([k]) => k));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const scopes = [['selected', 'Seçilen Öğrenciler', selected.length], ['filtered', 'Filtrelenen Tüm Öğrenciler', matched], ['all', 'Tüm Öğrenciler', total]];
  const count = scopes.find(([k]) => k === scope)[2];
  const run = async () => {
    setBusy(true);
    setError('');
    try {
      const body = { scope, columns, ...(scope === 'selected' ? { ids: selected.map((s) => s._id) } : {}), ...(scope === 'filtered' ? { filters } : {}) };
      const file = await fetchFile('/admin/directory/export.xlsx', body);
      saveFile(file);
      onDone(`Excel dosyası oluşturuldu: ${formatCount(Number(file.headers.get('x-row-count')))} öğrenci`);
    } catch (e) {
      setError(e.message);
      setBusy(false);
    }
  };
  return (
    <Modal title="Excel’e Aktar" subtitle="Hangi öğrencileri dışa aktarmak istiyorsunuz?" onClose={onClose} keepOnBackdrop
      footer={
        <>
          <button type="button" className="btn-ghost" onClick={onClose}>İptal</button>
          <button type="button" className="btn-primary" disabled={busy || !columns.length || !count} onClick={run}><Icon name="xls" size={18} /> {busy ? 'Hazırlanıyor…' : 'Excel Dosyasını Oluştur'}</button>
        </>
      }>
      <div data-export className="space-y-4">
        <Alert onClose={() => setError('')}>{error}</Alert>
        <KvkkExportNote />
        <fieldset className="space-y-1.5">
          <legend className="sr-only">Aktarılacak öğrenciler</legend>
          {scopes.map(([code, text, n]) => (
            <label key={code} className="flex items-center gap-2.5 text-sm text-ink">
              <input type="radio" name="scope" className="h-[1.15rem] w-[1.15rem] accent-su-navy" value={code} checked={scope === code} disabled={!n} onChange={() => setScope(code)} />
              <span>{text} <span className="text-muted">({formatCount(n)})</span></span>
            </label>
          ))}
        </fieldset>
        <fieldset>
          <legend className="label">Excel’de Bulunacak Sütunlar</legend>
          <div className="grid grid-cols-1 gap-1.5 sm:grid-cols-2">
            {COLUMNS.map(([code, text]) => (
              <label key={code} className="flex items-center gap-2.5 text-sm text-ink">
                <input type="checkbox" className="h-[1.15rem] w-[1.15rem] accent-su-navy" data-column={code} checked={columns.includes(code)} onChange={() => setColumns((c) => (c.includes(code) ? c.filter((x) => x !== code) : [...c, code]))} />
                {text}
              </label>
            ))}
          </div>
          {!columns.length && <p className="mt-2 text-xs font-bold text-soon">En az bir sütun seçin.</p>}
        </fieldset>
      </div>
    </Modal>
  );
}

export default function AllStudents() {
  const { user } = useAuth();
  const navigate = useNavigate();
  const [params, setParams] = useSearchParams();
  const filters = Object.fromEntries(['q', 'adv', ...FILTERS].map((k) => [k, params.get(k) || '']));
  const advFields = useFilterFields('/admin/directory/filter-fields');
  const page = Number(params.get('page')) || 1;
  const limit = SIZES.includes(Number(params.get('limit'))) ? Number(params.get('limit')) : SIZES[0];
  const active = Object.fromEntries(Object.entries(filters).filter(([, v]) => v));
  const filtered = Object.keys(active).length > 0;
  const [text, setText] = useState(filters.q);
  const [draft, setDraft] = useState(() => Object.fromEntries(FILTERS.map((k) => [k, filters[k]])));
  const [data, setData] = useState(null);
  const [options, setOptions] = useState(null);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [busy, setBusy] = useState(false);
  const [selected, setSelected] = useState(() => (memory.owner === user._id ? memory.selected : new Map()));
  const [dialog, setDialog] = useState(null);
  const latest = useRef(0);
  useEffect(() => { memory.owner = user._id; memory.selected = selected; }, [user._id, selected]);

  const change = useCallback((patch) => {
    setParams(() => {
      const next = new URLSearchParams(window.location.search);
      if (!('page' in patch)) next.delete('page');
      Object.entries(patch).forEach(([k, v]) => (v ? next.set(k, v) : next.delete(k)));
      return next;
    }, { replace: true });
  }, [setParams]);

  // Arama yazarken uygulanır; açılır süzgeçler "Filtreleri Uygula" ile uygulanır
  useEffect(() => {
    if (text.trim() === filters.q) return undefined;
    const timer = setTimeout(() => change({ q: text.trim() }), 300);
    return () => clearTimeout(timer);
  }, [text, filters.q, change]);

  const url = `/admin/directory${query({ ...filters, page: page > 1 ? page : '', limit })}`;
  const load = useCallback(() => {
    const id = ++latest.current;
    return api(url)
      .then((r) => { if (id === latest.current) { setData(r); setError(''); } })
      .catch((e) => { if (id === latest.current) setError(e.message); });
  }, [url]);
  useEffect(() => { load(); }, [load]);
  const loadOptions = useCallback(() => api('/admin/directory/options').then(setOptions).catch((e) => setError(e.message)), []);
  useEffect(() => { loadOptions(); }, [loadOptions]);

  const rows = data?.students || [];
  const pageSelected = rows.length > 0 && rows.every((s) => selected.has(s._id));
  const toggle = (s) => setSelected((cur) => {
    const next = new Map(cur);
    next.has(s._id) ? next.delete(s._id) : next.set(s._id, remember(s));
    return next;
  });
  const togglePage = () => setSelected((cur) => {
    const next = new Map(cur);
    rows.forEach((s) => (pageSelected ? next.delete(s._id) : next.set(s._id, remember(s))));
    return next;
  });
  // Süzgece uyan (onlyMatching) ya da bütün öğrenciler: bütün sayfalar
  const selectMatching = async (onlyMatching = true) => {
    setBusy(true);
    setError('');
    try {
      const r = await api(`/admin/directory/selection${onlyMatching ? query(filters) : ''}`);
      // Eski seçim kalmaz: yoksa dışa aktarıma süzgece uymayan öğrenciler de giderdi
      setSelected(() => {
        const next = new Map();
        r.students.forEach((s) => next.set(s._id, remember(s)));
        return next;
      });
    } catch (e) {
      setError(e.message);
    }
    setBusy(false);
  };

  const apply = (e) => {
    e.preventDefault();
    change({ ...draft, q: text.trim() });
  };
  const clear = () => {
    const empty = Object.fromEntries(FILTERS.map((k) => [k, '']));
    setDraft(empty);
    setText('');
    change({ ...empty, q: '', adv: '' });
  };
  const set = (key) => (v) => setDraft((d) => ({ ...d, [key]: v }));
  const open = (s) => navigate(`/admin/ogrenciler/${s._id}`, { state: { search: window.location.search } });
  const chosen = [...selected.values()];
  const statuses = options?.statuses || {};

  return (
    <>
      <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1>Tüm Öğrenciler</h1>
          <p className="text-sm text-muted">Sistemde kayıtlı tüm öğrencileri görüntüleyin ve yönetin.</p>
        </div>
        <div className="card flex items-baseline gap-2 !rounded-full px-5 py-2" data-total>
          <p className="font-display text-2xl font-extrabold tabular-nums text-ink">{data ? formatCount(data.total) : '…'}</p>
          <p className="text-sm text-muted">Toplam Öğrenci</p>
        </div>
      </div>

      <form className="card mb-4 p-4" aria-label="Arama ve süzgeçler" onSubmit={apply}>
        <label className="block">
          <span className="label">Öğrenci Ara</span>
          <span className="relative block">
            <Icon name="search" size={18} className="pointer-events-none absolute left-4 top-1/2 -translate-y-1/2 text-muted" />
            <input type="search" className="input pl-11" placeholder="Ad, Soyad veya Öğrenci No ile ara..." value={text} maxLength={100} onChange={(e) => setText(e.target.value)} />
          </span>
        </label>
        <fieldset className="mt-3">
          <legend className="sr-only">Filtreler</legend>
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            <Select title="Sınıf" all="Tüm Sınıflar" value={draft.classYear} options={(options?.classYears || []).map((c) => [String(c), `${c}. Sınıf`])} onChange={set('classYear')} />
            <div className="min-w-0 max-md:col-span-2"><Select title="Danışman" all="Tüm Danışmanlar" value={draft.advisor} options={(options?.advisors || []).map((a) => [a._id, a.active ? a.name : `${a.name} (pasif)`])} onChange={set('advisor')} /></div>
            <Select title="Bilgi Formu" all="Tümü" value={draft.form} options={Object.entries(FORM_STATUS)} onChange={set('form')} />
            <div className="min-w-0 max-md:col-span-2"><Select title="Kayıt Durumu" all="Tüm Kayıt Durumları" value={draft.status} options={Object.entries(statuses)} onChange={set('status')} /></div>
            <Select title="Engel Durumu" all="Tümü" value={draft.disability} options={DISABILITY_OPTIONS} onChange={set('disability')} />
            <Select title="Kan Grubu" all="Tümü" value={draft.bloodType} options={BLOOD_OPTIONS} onChange={set('bloodType')} />
          </div>
        </fieldset>
        <AdvancedFilter className="mt-3" fields={advFields} applied={readConditions(filters.adv)} onApply={(list) => change({ adv: writeConditions(list) })} />
        <div className="mt-3 flex flex-wrap justify-end gap-2">
          <button type="button" className="btn-ghost" disabled={!filtered && !text && !FILTERS.some((k) => draft[k])} onClick={clear}>Filtreleri temizle</button>
          <button type="submit" className="btn-primary">Filtreleri Uygula</button>
        </div>
      </form>

      <Alert onClose={() => setError('')}>{error}</Alert>
      <Alert kind="success" onClose={() => setNotice('')}>{notice}</Alert>

      {chosen.length > 0 && (
        <section className="card mb-4 flex flex-wrap items-center justify-between gap-3 border-l-[5px] border-l-su-yellow px-4 py-3" aria-label="Toplu işlemler">
          <p className="text-sm font-bold text-ink">Seçilen Öğrenciler · <span data-selected>{formatCount(chosen.length)}</span> Öğrenci</p>
          <div className="flex flex-wrap gap-2">
            <button type="button" className="btn-ghost" onClick={() => setDialog({ kind: 'export', initial: 'selected' })}><Icon name="xls" size={18} /> Excel’e Aktar</button>
            <button type="button" className="btn-ghost" onClick={() => navigate('/admin/e-posta', { state: { mail: { ids: chosen.map((x) => x._id) } } })}><Icon name="mail" size={18} /> E-posta Gönder</button>
            <button type="button" className="btn text-ink hover:bg-soft" onClick={() => setSelected(new Map())}>Seçimi temizle</button>
          </div>
        </section>
      )}

      <section className="card overflow-hidden" aria-label="Öğrenci Listesi">
        <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-3">
          <h2 className="flex items-center gap-2.5 text-lg font-bold text-ink">
            Öğrenci Listesi
            {data && <span className="rounded-full bg-canvas px-3 py-0.5 font-sans text-xs font-bold text-ink" data-matched aria-live="polite">{formatCount(data.matched)} Öğrenci</span>}
          </h2>
          <div className="flex flex-wrap items-center gap-2">
            <label className="flex items-center gap-2 text-sm text-muted">Sayfada
              <select className="input w-auto !min-h-[2.125rem] py-1 text-xs" value={limit} onChange={(e) => change({ limit: Number(e.target.value) === SIZES[0] ? '' : e.target.value })}>
                {SIZES.map((n) => <option key={n} value={n}>{n}</option>)}
              </select>
            </label>
            {filtered && <button type="button" className="btn-ghost btn-sm" disabled={busy || !data?.matched} onClick={() => selectMatching(true)} data-select-matching><Icon name="checks" size={15} /> Filtrelenen Tüm Öğrencileri Seç ({formatCount(data?.matched || 0)})</button>}
            <button type="button" className="btn-ghost btn-sm" disabled={busy || !data?.total} onClick={() => selectMatching(false)} data-select-all><Icon name="checks" size={15} /> Tüm Öğrencileri Seç ({formatCount(data?.total || 0)})</button>
            <button type="button" className="btn-ghost btn-sm" disabled={!data?.total} onClick={() => setDialog({ kind: 'export', initial: filtered || !chosen.length ? 'filtered' : 'selected' })}><Icon name="xls" size={16} /> Excel’e Aktar</button>
            {filtered && <button type="button" className="btn-ghost btn-sm" disabled={!data?.matched} onClick={() => navigate('/admin/e-posta', { state: { mail: { filters: Object.fromEntries(Object.entries({ classYear: active.classYear, advisor: active.advisor, form: active.form, adv: active.adv }).filter(([, v]) => v)) } } })}><Icon name="mail" size={16} /> Filtredekilere E-posta</button>}
          </div>
        </div>

        {!data ? (error ? <p className="px-5 py-8 text-sm text-muted">Liste alınamadı. <button type="button" className="cursor-pointer font-bold text-ink underline" onClick={() => { load(); loadOptions(); }}>Tekrar dene</button></p> : <div className="px-5"><Spinner /></div>)
          : !rows.length ? <EmptyState icon="users" title="Öğrenci bulunamadı">Aramayı veya filtreleri değiştirin.</EmptyState> : (
            <div className="relative overflow-x-auto" tabIndex={0} role="group" aria-label="Öğrenci tablosu">
              {/* Telefonda her satır bir karttır; geniş ekranda birleştirilmiş sütunlu tablo */}
              <table className="w-full max-md:block md:min-w-[52rem] [&_td]:md:px-2.5 [&_th]:md:px-2.5">
                <thead className="max-md:block">
                  <tr className="max-md:block">
                    <th className="th w-9 max-md:flex max-md:w-auto max-md:items-center max-md:gap-3 max-md:border-t max-md:border-line max-md:after:content-['Bu_sayfadakileri_seç']">
                      <input type="checkbox" className="h-[1.15rem] w-[1.15rem] accent-su-navy" aria-label="Bu sayfadaki öğrencileri seç" checked={pageSelected} onChange={togglePage} />
                    </th>
                    {['Öğrenci', 'Bölüm ve Sınıf', 'Danışman', 'Bilgi Formu', 'Kayıt'].map((h) => <th key={h} className="th max-md:hidden">{h}</th>)}
                    <th className="th max-md:hidden"><span className="sr-only">İşlemler</span></th>
                  </tr>
                </thead>
                <tbody className="max-md:block">
                  {rows.map((s) => (
                    <tr key={s._id} data-student={s._id} className={`max-md:grid max-md:grid-cols-[auto_minmax(0,1fr)] max-md:gap-x-3 max-md:gap-y-1 max-md:border-t max-md:border-line max-md:px-4 max-md:py-3 ${selected.has(s._id) ? 'bg-tint' : 'md:hover:bg-soft'}`}>
                      <td className="td max-md:row-span-2 max-md:self-center max-md:border-0 max-md:p-0"><input type="checkbox" className="h-[1.15rem] w-[1.15rem] accent-su-navy" aria-label={`${s.name} seç`} checked={selected.has(s._id)} onChange={() => toggle(s)} /></td>
                      <td className="td max-md:border-0 max-md:p-0">
                        <span className="flex items-center gap-3">
                          <Avatar userId={s._id} name={s.name} size="md" />
                          <span className="min-w-0">
                            <Link to={`/admin/ogrenciler/${s._id}`} state={{ search: `?${params}` }} className="block font-bold text-ink hover:underline">{s.name}</Link>
                            <span className="block text-sm tabular-nums text-muted">{s.studentNo || '—'}</span>
                          </span>
                        </span>
                      </td>
                      <td className="td max-md:col-start-2 max-md:border-0 max-md:p-0">
                        <span className="text-ink max-md:text-muted md:block">{s.department?.name || '—'}</span>
                        <span className="md:hidden"> · </span>
                        <span className="text-muted md:block">{s.classYear ? `${s.classYear}. Sınıf` : '—'}</span>
                        {gpaEcts(s.gpa, s.ects) && <span className="block text-sm tabular-nums text-ink" data-gpa-ects>{gpaEcts(s.gpa, s.ects)}</span>}
                        {s.nationality && <span className="block text-sm text-body" data-nationality>Uyruk: {s.nationality}</span>}
                      </td>
                      <td className="td text-ink max-md:col-start-2 max-md:row-start-4 max-md:border-0 max-md:p-0 max-md:text-muted"><span className="md:hidden">Danışman: </span>{s.advisor?.name || '—'}</td>
                      <td className="td max-md:col-start-2 max-md:row-start-3 max-md:border-0 max-md:p-0"><FormState status={s.form} /></td>
                      <td className="td text-ink max-md:col-start-2 max-md:row-start-5 max-md:border-0 max-md:p-0 max-md:text-muted"><span className="md:hidden">Kayıt: </span>{statuses[s.status] || '—'}</td>
                      <td className="td max-md:col-start-2 max-md:row-start-6 max-md:border-0 max-md:p-0 max-md:pt-1.5 md:text-right">
                        <RowMenu student={s} items={[
                          ['Öğrenci Detaylarını Görüntüle', () => open(s)],
                          ['Bilgi Formunu Görüntüle', () => setDialog({ kind: 'form', student: s })],
                          ...(s.status !== 'graduated' ? [['Mezun Arşivi\'ne Al', () => setDialog({ kind: 'graduate', student: s })]] : []),
                        ]} />
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        {data?.matched > 0 && <Pager page={data.page} pages={data.pages} total={data.matched} limit={data.limit} onPage={(n) => change({ page: n > 1 ? String(n) : '' })} unit="öğrenci" />}
      </section>

      {dialog?.kind === 'form' && <FormPreview base={`/admin/directory/${dialog.student._id}`} name={dialog.student.name} onClose={() => setDialog(null)} />}
      {dialog?.kind === 'graduate' && <AddGraduateDialog student={dialog.student} onClose={() => setDialog(null)} onDone={(m) => {
        setDialog(null);
        setNotice(m);
        setSelected((cur) => { const next = new Map(cur); next.delete(dialog.student._id); return next; });
        load();
      }} />}
      {dialog?.kind === 'export' && <ExportDialog initial={dialog.initial} selected={chosen} matched={data?.matched || 0} total={data?.total || 0} filters={active} onClose={() => setDialog(null)} onDone={(m) => { setDialog(null); setNotice(m); }} />}
    </>
  );
}
