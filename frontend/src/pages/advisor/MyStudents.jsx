// Danışman Paneli / Öğrencilerim: arama, süzgeçler, öğrenci tablosu, form görüntüleme-yazdırma ve toplu aktarım.
// Süzme ve sayfalama sunucuda yapılır. Yazdırma ve toplu PDF kuralları da sunucuda denetlenir.
import { useCallback, useEffect, useRef, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { api } from '../../api/client';
import { label, useDictionary } from '../../api/dictionary';
import { Alert, Avatar, EmptyState, Modal, Spinner } from '../../components/ui';
import Icon from '../../components/icons';
import { State } from '../../components/design';
import { Pager, formatCount } from '../../components/enterprise';
import { fetchFile, printFile, saveFile } from './files';
import { BLOOD_OPTIONS, DISABILITY_OPTIONS } from '../../components/healthFilters';
import FormPreview, { INCOMPLETE_ONE, IncompleteWarning } from '../../components/FormPreview';
import { KvkkExportNote } from '../../components/kvkk';
import { gpaEcts } from '../../utils/academic';
import AdvancedFilter, { readConditions, useFilterFields, writeConditions } from '../../components/AdvancedFilter';

const PAGE = 10;
const KEYS = ['q', 'classYear', 'educationType', 'schoolType', 'enrollment', 'form', 'disability', 'bloodType', 'adv'];
const query = (filters, extra = {}) => {
  const p = new URLSearchParams();
  Object.entries({ ...filters, ...extra }).forEach(([k, v]) => { if (v !== '' && v !== undefined) p.set(k, v); });
  const s = p.toString();
  return s ? `?${s}` : '';
};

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

export default function MyStudents({ renderStudent }) {
  const dict = useDictionary();
  const advFields = useFilterFields('/danisman/my-students/filter-fields');
  const navigate = useNavigate();
  const [params, setParams] = useSearchParams();
  // Süzgeçler adreste tutulur: ana sayfadaki kartlar ve geri tuşu aynı listeyi açar
  const filters = Object.fromEntries(KEYS.map((k) => [k, params.get(k) || '']));
  const page = Number(params.get('page')) || 1;
  const filtered = KEYS.some((k) => filters[k]);
  const [text, setText] = useState(filters.q);
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  const [selected, setSelected] = useState(() => new Map()); // kimlik → form durumu
  const [busy, setBusy] = useState('');
  const [result, setResult] = useState(null);
  const [preview, setPreview] = useState(null);
  const [openId, setOpenId] = useState(null);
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

  // Yazarken kısa bekleme: her tuşta istek gitmez
  useEffect(() => {
    if (text.trim() === filters.q) return undefined;
    const timer = setTimeout(() => change({ q: text.trim() }), 250);
    return () => clearTimeout(timer);
  }, [text, filters.q, change]);

  const url = `/danisman/my-students${query(filters, { page, limit: PAGE })}`;
  const load = useCallback(() => {
    const id = ++latest.current;
    return api(url)
      .then((r) => { if (id === latest.current) { setData(r); setError(''); } })
      .catch((e) => { if (id === latest.current) setError(e.message); });
  }, [url]);
  useEffect(() => { load(); }, [load]);

  const toggle = (s) => setSelected((cur) => {
    const next = new Map(cur);
    next.has(s._id) ? next.delete(s._id) : next.set(s._id, s.form);
    return next;
  });
  const rows = data?.students || [];
  const pageSelected = rows.length > 0 && rows.every((s) => selected.has(s._id));
  const togglePage = () => setSelected((cur) => {
    const next = new Map(cur);
    rows.forEach((s) => (pageSelected ? next.delete(s._id) : next.set(s._id, s.form)));
    return next;
  });
  // Süzgece uyan (ya da süzgeçsiz tüm) öğrenciler: bütün sayfalar
  const selectAll = async (onlyMatching) => {
    setBusy('select');
    setError('');
    try {
      const r = await api(`/danisman/my-students/selection${onlyMatching ? query(filters) : ''}`);
      // Eski seçim kalmaz: yoksa dışa aktarıma süzgece uymayan öğrenciler de giderdi
      setSelected(() => {
        const next = new Map();
        r.students.forEach((s) => next.set(s._id, s.form));
        return next;
      });
    } catch (e) {
      setError(e.message);
    }
    setBusy('');
  };

  const incomplete = [...selected.values()].filter((f) => f !== 'complete').length;
  const [warn, setWarn] = useState(null); // { text, action, run }
  const exportFile = async (kind) => {
    setBusy(kind);
    setError('');
    try {
      const f = await fetchFile(`/danisman/my-students/${kind === 'excel' ? 'export.xlsx' : 'forms.pdf'}`, { ids: [...selected.keys()] });
      saveFile(f);
      setResult(kind === 'excel'
        ? { title: 'Excel aktarımı başarılı', rows: [['Aktarılan öğrenci', selected.size]] }
        : { title: 'PDF aktarımı başarılı', note: 'Seçilen formlar tek PDF dosyasında birleştirildi. Eksik formların üzerinde uyarı yazar.', rows: [['Seçilen öğrenciler', selected.size], ['PDF’ye eklenenler', f.headers.get('x-forms-included')], ['Bunlardan eksik olanlar', f.headers.get('x-forms-incomplete')]] });
    } catch (e) {
      setError(e.message);
    }
    setBusy('');
  };
  const printNow = async (s) => {
    setError('');
    try {
      printFile(await fetchFile(`/danisman/my-students/${s._id}/form.pdf?mode=print`));
    } catch (e) {
      setError(e.message);
      load();
    }
  };

  const typeText = (c) => (c === 'unknown' ? 'Belirtilmemiş' : label(dict?.students?.educationType, c));
  const enrollText = (c) => (c === 'unknown' ? 'Belirtilmemiş' : label(dict?.academic?.enrollmentStatus, c));
  const schoolText = (c) => (c === 'unknown' ? 'Belirtilmemiş' : label(dict?.students?.schoolType, c));
  // Okul türü süzgeci yalnızca üniversite bu bilgiyi gönderiyorsa; mezuniyet sütunu yalnızca kaynak karar gönderiyorsa
  const hasSchool = (data?.options.schoolType || []).some((c) => c !== 'unknown') || Boolean(filters.schoolType);
  const showGraduation = data?.graduationAvailable !== false;
  const withCurrent = (list, value) => (value && !list.includes(value) ? [...list, value] : list);
  const options = (key, format) => withCurrent((data?.options[key] || []).map(String), filters[key]).map((c) => [c, format(c)]);

  return (
    <>
      <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1>Öğrencilerim</h1>
          <p className="text-sm text-muted">Danışman Paneli / Öğrencilerim</p>
        </div>
        <div className="card flex items-baseline gap-2 !rounded-full px-5 py-2" data-total>
          <p className="font-display text-2xl font-extrabold tabular-nums text-ink">{data ? formatCount(data.total) : '…'}</p>
          <p className="text-sm text-muted">Toplam Öğrenci</p>
        </div>
      </div>

      <section className="card mb-4 p-4" aria-label="Arama ve süzgeçler">
        <div className="relative">
          <Icon name="search" size={18} className="pointer-events-none absolute left-4 top-1/2 -translate-y-1/2 text-muted" />
          <input type="search" className="input pl-11" aria-label="Öğrenci ara" placeholder="Ad, Soyad veya Öğrenci No ile ara..." value={text} maxLength={100} onChange={(e) => setText(e.target.value)} />
        </div>
        <div className="mt-3 grid grid-cols-2 items-end gap-3 lg:grid-cols-4">
          <Select title="Sınıf" all="Tüm Sınıflar" value={filters.classYear} options={options('classYear', (c) => `${c}. Sınıf`)} onChange={(v) => change({ classYear: v })} />
          <Select title="Öğretim Türü" all="Tümü" value={filters.educationType} options={options('educationType', typeText)} onChange={(v) => change({ educationType: v })} />
          {hasSchool && <Select title="Okul Türü" all="Tümü" value={filters.schoolType} options={options('schoolType', schoolText)} onChange={(v) => change({ schoolType: v })} />}
          <Select title="Kayıt Durumu" all="Tümü" value={filters.enrollment} options={options('enrollment', enrollText)} onChange={(v) => change({ enrollment: v })} />
          <Select title="Bilgi Formu" all="Tümü" value={filters.form} options={Object.entries(dict?.students?.formStatus || {})} onChange={(v) => change({ form: v })} />
          <Select title="Engel Durumu" all="Tümü" value={filters.disability} options={DISABILITY_OPTIONS} onChange={(v) => change({ disability: v })} />
          <Select title="Kan Grubu" all="Tümü" value={filters.bloodType} options={BLOOD_OPTIONS} onChange={(v) => change({ bloodType: v })} />
          <button type="button" className={`btn-ghost ${hasSchool ? 'max-lg:col-span-2' : 'col-span-2'}`} disabled={!filtered && !text} onClick={() => { setText(''); change(Object.fromEntries(KEYS.map((k) => [k, '']))); }}>Filtreleri Temizle</button>
        </div>
        <AdvancedFilter className="mt-3" fields={advFields} applied={readConditions(filters.adv)} onApply={(list) => change({ adv: writeConditions(list) })} />
      </section>

      <Alert onClose={() => setError('')}>{error}</Alert>

      {selected.size > 0 && (
        <section className="card mb-4 flex flex-wrap items-center justify-between gap-3 border-l-[5px] border-l-su-yellow px-4 py-3" aria-label="Toplu işlemler">
          <div>
            <p className="text-sm font-bold text-ink">Toplu İşlemler · <span data-selected>{formatCount(selected.size)}</span> Öğrenci Seçildi</p>
            <p className="text-xs text-muted">
              {incomplete ? `Seçilenlerin ${formatCount(incomplete)} tanesinin formu eksik; PDF’ye uyarıyla eklenir.` : 'Seçilen formların hepsi tamamlanmış.'}
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            <button type="button" className="btn-ghost" disabled={Boolean(busy)} onClick={() => exportFile('excel')}><Icon name="xls" size={18} /> {busy === 'excel' ? 'Hazırlanıyor…' : 'Excel’e Aktar'}</button>
            <button type="button" className="btn-primary" disabled={Boolean(busy)} onClick={() => (incomplete
              ? setWarn({ text: `Seçilen ${formatCount(selected.size)} öğrencinin ${formatCount(incomplete)} tanesinin formu eksik. Eksik formlar üzerlerinde uyarıyla dosyaya eklenir. Devam edilsin mi?`, action: 'Yine de Aktar', run: () => exportFile('pdf') })
              : exportFile('pdf'))}><Icon name="pdf" size={18} /> {busy === 'pdf' ? 'Hazırlanıyor…' : 'PDF’ye Formları Aktar'}</button>
            <button type="button" className="btn-ghost" onClick={() => navigate('/danisman/e-posta', { state: { mail: { ids: [...selected.keys()] } } })}><Icon name="mail" size={18} /> E-posta Gönder</button>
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
          <div className="flex flex-wrap gap-2">
            {filtered && <button type="button" className="btn-ghost btn-sm" disabled={Boolean(busy) || !data?.matched} onClick={() => selectAll(true)} data-select-matching><Icon name="checks" size={15} /> Filtreye Uyan Tüm Öğrencileri Seç ({formatCount(data?.matched || 0)})</button>}
            <button type="button" className="btn-ghost btn-sm" disabled={Boolean(busy) || !data?.total} onClick={() => selectAll(false)} data-select-all><Icon name="checks" size={15} /> Tüm Öğrencileri Seç ({formatCount(data?.total || 0)})</button>
          </div>
        </div>

        {!data ? (error ? <p className="px-5 py-8 text-sm text-muted">Liste alınamadı. <button type="button" className="cursor-pointer font-bold text-ink underline" onClick={load}>Tekrar dene</button></p> : <div className="px-5"><Spinner /></div>)
          : !rows.length ? <EmptyState icon="users" title="Öğrenci bulunamadı">Aramayı veya filtreleri değiştirin.</EmptyState> : (
            <div className="relative overflow-x-auto" tabIndex={0} role="group" aria-label="Öğrenci tablosu">
              {/* Telefonda her satır bir karttır; geniş ekranda birleştirilmiş sütunlu tablo */}
              <table className="w-full max-md:block md:min-w-[46rem] [&_td]:md:px-3 [&_th]:md:px-3">
                <thead className="max-md:block">
                  <tr className="max-md:block">
                    <th className="th w-9 max-md:flex max-md:w-auto max-md:items-center max-md:gap-3 max-md:border-t max-md:border-line max-md:after:content-['Bu_sayfadakileri_seç']">
                      <input type="checkbox" className="h-[1.15rem] w-[1.15rem] accent-su-navy" aria-label="Bu sayfadaki öğrencileri seç" checked={pageSelected} onChange={togglePage} />
                    </th>
                    {['Öğrenci', 'Sınıf ve Öğretim', 'Kayıt Durumu', 'Bilgi Formu', ...(showGraduation ? ['Mezun Olabilir mi?'] : [])].map((h) => <th key={h} className="th max-md:hidden">{h}</th>)}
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
                            <button type="button" className="block cursor-pointer text-left font-bold text-ink hover:underline" onClick={() => setOpenId(s._id)}>{s.name}</button>
                            <span className="block text-sm tabular-nums text-muted">{s.studentNo || '—'}</span>
                            {s.shared === false && <span className="mt-0.5 inline-block rounded-full bg-soft px-2 py-0.5 text-xs font-bold text-body" data-no-share title="Öğrenci, Bilgi Formu'nun paylaşılmasına açık rıza vermedi (KVKK)">Form paylaşılmıyor</span>}
                          </span>
                        </span>
                      </td>
                      <td className="td max-md:col-start-2 max-md:border-0 max-md:p-0 md:whitespace-nowrap">
                        <span className="text-ink max-md:text-muted md:block">{s.classYear ? `${s.classYear}. Sınıf` : '—'}</span>
                        <span className="md:hidden"> · </span>
                        <span className="text-muted md:block">{typeText(s.educationType)}</span>
                        {gpaEcts(s.gpa, s.ects) && <span className="block text-sm tabular-nums text-ink" data-gpa-ects>{gpaEcts(s.gpa, s.ects)}</span>}
                        {s.nationality && <span className="block text-sm text-body" data-nationality>Uyruk: {s.nationality}</span>}
                      </td>
                      <td className="td text-ink max-md:col-start-2 max-md:row-start-4 max-md:border-0 max-md:p-0">{enrollText(s.enrollment)}</td>
                      <td className="td max-md:col-start-2 max-md:row-start-3 max-md:border-0 max-md:p-0"><State icon={s.form === 'complete' ? 'checkCircle' : 'alert'} warn={s.form !== 'complete'}>{label(dict?.students?.formStatus, s.form)}</State></td>
                      {showGraduation && <td className="td text-ink max-md:col-start-2 max-md:row-start-5 max-md:border-0 max-md:p-0 max-md:text-muted"><span className="md:hidden">Mezuniyet: </span>{label(dict?.students?.graduation, s.graduation)}</td>}
                      <td className="td max-md:col-start-2 max-md:row-start-6 max-md:border-0 max-md:p-0 max-md:pt-1.5">
                        <div className="flex gap-2 md:justify-end">
                          <button type="button" className="btn-ghost btn-sm" aria-label={`${s.name}: formu görüntüle`} onClick={() => setPreview(s)}><Icon name="eye" size={16} /> Görüntüle</button>
                          <button type="button" className="btn-ghost btn-sm md:w-[2.125rem] md:px-0" aria-label={`${s.name}: formu yazdır`} title={s.form === 'complete' ? 'Yazdır' : 'Yazdır (form eksik)'} onClick={() => (s.form === 'complete' ? printNow(s) : setWarn({ text: INCOMPLETE_ONE, run: () => printNow(s) }))}>
                            <Icon name="printer" size={16} /><span className="md:hidden">Yazdır</span>
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        {data?.matched > 0 && <Pager page={data.page} pages={data.pages} total={data.matched} limit={data.limit} onPage={(n) => change({ page: n > 1 ? String(n) : '' })} unit="öğrenci" />}
      </section>

      {warn && <IncompleteWarning text={warn.text} action={warn.action} onConfirm={warn.run} onClose={() => setWarn(null)} />}
      {preview && <FormPreview base={`/danisman/my-students/${preview._id}`} name={preview.name} onClose={() => setPreview(null)} />}
      {result && (
        <Modal title={result.title} subtitle={result.note} onClose={() => setResult(null)} footer={<button type="button" className="btn-primary" onClick={() => setResult(null)}>Tamam</button>}>
          <KvkkExportNote />
          <dl className="mt-3 divide-y divide-line">
            {result.rows.map(([k, v]) => <div key={k} className="flex justify-between gap-4 py-2 text-sm"><dt className="text-body">{k}</dt><dd className="font-bold tabular-nums text-ink">{v}</dd></div>)}
          </dl>
        </Modal>
      )}
      {openId && renderStudent(openId, () => setOpenId(null), load)}
    </>
  );
}
