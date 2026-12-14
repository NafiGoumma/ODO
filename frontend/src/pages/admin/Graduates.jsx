// Yönetici "Mezun Arşivi" (Adım 47): mezun olan öğrencilerin mezuniyet anındaki bilgileri. Mezunlar üniversite
// API'sinden artık gelmediği için bilgiler arşive alındıkları an dondurulur. Kayıt silinmez; yanlışlıkla alınan öğrencinin
// kaydı iptal edilir ve öğrenci önceki durumuna döner. Öğrencinin görüşmeleri, belgeleri ve Bilgi Formu öğrenci dosyasındadır.
import { useCallback, useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { api } from '../../api/client';
import { Alert, EmptyState, Field, Modal, Spinner } from '../../components/ui';
import Icon from '../../components/icons';
import { Pager, formatCount } from '../../components/enterprise';
import DateField from '../../components/DateField';
import { campusDate, campusToday } from '../advisor/campus';
import { gpaEcts } from '../../utils/academic';

const query = (values) => {
  const p = new URLSearchParams();
  Object.entries(values).forEach(([k, v]) => { if (v) p.set(k, v); });
  const s = p.toString();
  return s ? `?${s}` : '';
};
const SOURCE = { university: 'Üniversite eşitlemesi', manual: 'Bölüm başkanı' };

function GraduateDialog({ id, onClose, onChanged }) {
  const [g, setG] = useState(null);
  const [form, setForm] = useState(null);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [cancelling, setCancelling] = useState(false);
  const [reason, setReason] = useState('');
  useEffect(() => {
    api(`/admin/graduates/${id}`).then((r) => {
      setG(r.graduate);
      setForm({ graduatedAt: r.graduate.graduatedAt ? campusToday(r.graduate.graduatedAt) : '', graduationTerm: r.graduate.graduationTerm, note: r.graduate.note });
    }).catch((e) => setError(e.message));
  }, [id]);
  const save = async (e) => {
    e.preventDefault();
    setError('');
    try {
      const body = { note: form.note, ...(form.graduationTerm.trim() ? { graduationTerm: form.graduationTerm } : {}), ...(form.graduatedAt ? { graduatedAt: form.graduatedAt } : {}) };
      const r = await api(`/admin/graduates/${id}`, { method: 'PUT', body });
      setG((x) => ({ ...x, ...r.graduate }));
      setNotice('Mezun bilgileri kaydedildi.');
      onChanged();
    } catch (err) {
      setError(err.message);
    }
  };
  const cancel = async () => {
    setError('');
    try {
      await api(`/admin/graduates/${id}/cancel`, { method: 'POST', body: { reason } });
      onChanged('Mezun kaydı iptal edildi; öğrenci önceki durumuna döndü.');
      onClose();
    } catch (err) {
      setError(err.message);
    }
  };
  const rows = g && [
    ['Öğrenci No', g.studentNo || '—'], ['E-posta', g.email || '—'], ['Fakülte', g.faculty || '—'], ['Bölüm', g.department || '—'],
    ['Program', g.program || '—'], ['Danışman', g.advisor?.name || '—'], ['Son sınıf', g.classYear ? `${g.classYear}. Sınıf` : '—'],
    ['GANO', typeof g.gpa === 'number' ? g.gpa.toLocaleString('tr-TR', { minimumFractionDigits: 2, maximumFractionDigits: 2 }) : '—'],
    ['Toplam AKTS', typeof g.ects === 'number' ? formatCount(g.ects) : '—'], ['Son öğrenim durumu', g.lastStatus || '—'],
    ['Arşive alan', SOURCE[g.source]], ['Arşive alınma', campusDate(g.recordedAt)],
    ['Görüşme kayıtları', formatCount(g.counts.meetings)], ['Belgeler', formatCount(g.counts.documents)],
  ];
  return (
    <Modal title={g?.name || 'Mezun'} subtitle="Mezuniyet anındaki bilgiler (üniversite API'sinden artık gelmez)" onClose={onClose} wide keepOnBackdrop
      footer={<><button type="button" className="btn-ghost" onClick={onClose}>Kapat</button>{form && <button type="submit" form="mezun-duzenle" className="btn-primary">Kaydet</button>}</>}>
      <div className="space-y-4" data-graduate-detail>
        <Alert onClose={() => setError('')}>{error}</Alert>
        <Alert kind="success" onClose={() => setNotice('')}>{notice}</Alert>
        {!g ? !error && <Spinner /> : (
          <>
            <dl className="grid gap-x-6 gap-y-2 text-sm sm:grid-cols-2">
              {rows.map(([k, v]) => <div key={k} className="flex justify-between gap-3 border-b border-line py-1"><dt className="text-muted">{k}</dt><dd className="text-right font-semibold text-ink">{v}</dd></div>)}
            </dl>
            <Link to={`/admin/ogrenciler/${g.studentId}`} className="inline-flex items-center gap-1 text-sm font-bold text-ink underline">Öğrenci dosyasını aç (Bilgi Formu, görüşmeler) <Icon name="chevron" size={13} /></Link>
            <form id="mezun-duzenle" onSubmit={save} className="space-y-3">
              <div className="grid gap-3 sm:grid-cols-2">
                <Field label="Mezuniyet tarihi"><DateField value={form.graduatedAt} onChange={(e) => setForm({ ...form, graduatedAt: e.target.value })} /></Field>
                <Field label="Mezuniyet dönemi"><input className="input" maxLength={40} value={form.graduationTerm} onChange={(e) => setForm({ ...form, graduationTerm: e.target.value })} /></Field>
              </div>
              <Field label="Not (mezun hakkında bilgiler)" hint="Örneğin mezuniyet sonrası durumu, iletişim için izin verdiği bilgiler. Yalnızca bölüm yönetimi görür.">
                <textarea className="input min-h-24" maxLength={2000} value={form.note} onChange={(e) => setForm({ ...form, note: e.target.value })} data-graduate-note />
              </Field>
            </form>
            <div className="rounded-2xl border border-line p-3">
              {!cancelling ? (
                <button type="button" className="cursor-pointer text-sm font-bold text-ink underline" onClick={() => setCancelling(true)}>Yanlışlıkla mı arşivlendi? Kaydı iptal et</button>
              ) : (
                <div className="space-y-2">
                  <p className="text-sm text-body">Kayıt silinmez, "iptal" olarak saklanır; öğrenci arşive alınmadan önceki durumuna döner.</p>
                  <Field label="İptal nedeni"><input className="input" maxLength={300} value={reason} onChange={(e) => setReason(e.target.value)} data-cancel-reason /></Field>
                  <div className="flex flex-wrap gap-2">
                    <button type="button" className="btn-ghost btn-sm" onClick={() => setCancelling(false)}>Vazgeç</button>
                    <button type="button" className="btn-primary btn-sm" disabled={reason.trim().length < 5} onClick={cancel}>Kaydı iptal et</button>
                  </div>
                </div>
              )}
            </div>
          </>
        )}
      </div>
    </Modal>
  );
}

export default function Graduates() {
  const [filters, setFilters] = useState({ q: '', year: '', advisor: '', page: '' });
  const [text, setText] = useState('');
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [open, setOpen] = useState(null);
  const latest = useRef(0);
  useEffect(() => {
    if (text.trim() === filters.q) return undefined;
    const timer = setTimeout(() => setFilters((f) => ({ ...f, q: text.trim(), page: '' })), 300);
    return () => clearTimeout(timer);
  }, [text, filters.q]);
  const load = useCallback(() => {
    const id = ++latest.current;
    return api(`/admin/graduates${query(filters)}`)
      .then((r) => { if (id === latest.current) { setData(r); setError(''); } })
      .catch((e) => { if (id === latest.current) setError(e.message); });
  }, [filters]);
  useEffect(() => { load(); }, [load]);
  const set = (k) => (e) => setFilters((f) => ({ ...f, [k]: e.target.value, page: '' }));
  const rows = data?.graduates || [];

  return (
    <>
      <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1>Mezun Arşivi</h1>
          <p className="text-sm text-muted">Mezun olan öğrencilerin mezuniyet anındaki bilgileri. Mezunlar üniversite sisteminden artık gelmez; bilgileri burada saklanır.</p>
        </div>
        <div className="card flex items-baseline gap-2 !rounded-full px-5 py-2" data-total>
          <p className="font-display text-2xl font-extrabold tabular-nums text-ink">{data ? formatCount(data.total) : '…'}</p>
          <p className="text-sm text-muted">Mezun</p>
        </div>
      </div>

      <section className="card mb-4 grid gap-3 p-4 sm:grid-cols-3" aria-label="Arama ve süzgeçler">
        <label className="block sm:col-span-3 lg:col-span-1">
          <span className="label">Mezun Ara</span>
          <input type="search" className="input" placeholder="Ad, Soyad veya Öğrenci No" value={text} maxLength={100} onChange={(e) => setText(e.target.value)} />
        </label>
        <label className="block">
          <span className="label">Mezuniyet Yılı</span>
          <select className="input" value={filters.year} onChange={set('year')}>
            <option value="">Tüm Yıllar</option>
            {(data?.years || []).map((y) => <option key={y} value={y}>{y}</option>)}
          </select>
        </label>
        <label className="block">
          <span className="label">Danışman</span>
          <select className="input" value={filters.advisor} onChange={set('advisor')}>
            <option value="">Tüm Danışmanlar</option>
            {(data?.advisors || []).map((a) => <option key={a._id} value={a._id}>{a.name}</option>)}
          </select>
        </label>
      </section>

      <Alert onClose={() => setError('')}>{error}</Alert>
      <Alert kind="success" onClose={() => setNotice('')}>{notice}</Alert>
      <p className="mb-3 flex items-start gap-2 rounded-2xl bg-soft px-3 py-2 text-xs text-body">
        <Icon name="info" size={16} className="mt-px shrink-0" />
        <span>Öğrenci, üniversite sisteminde "mezun" görününce ya da mezuniyet aşamasındayken üniversite listesinden çıkınca buraya kendiliğinden alınır. Diğer öğrencileri <b>Tüm Öğrenciler → İşlemler → Mezun Arşivi'ne Al</b> ile siz alabilirsiniz.</span>
      </p>

      <section className="card overflow-hidden" aria-label="Mezun listesi">
        <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-3">
          <h2 className="flex items-center gap-2.5 text-lg font-bold text-ink">
            Mezunlar
            {data && <span className="rounded-full bg-canvas px-3 py-0.5 font-sans text-xs font-bold text-ink" data-matched aria-live="polite">{formatCount(data.matched)} Mezun</span>}
          </h2>
        </div>
        {!data ? (error ? null : <div className="px-5"><Spinner /></div>)
          : !rows.length ? <EmptyState icon="cap" title="Mezun kaydı yok">{data.total ? 'Aramayı veya süzgeçleri değiştirin.' : 'Mezun olan öğrenciler burada listelenecek.'}</EmptyState> : (
            <div className="overflow-x-auto" tabIndex={0} role="group" aria-label="Mezun tablosu">
              <table className="w-full max-md:block md:min-w-[48rem]">
                <thead className="max-md:hidden">
                  <tr>{['Mezun', 'Bölüm ve Program', 'Danışman', 'Mezuniyet', 'GANO · AKTS'].map((h) => <th key={h} className="th">{h}</th>)}</tr>
                </thead>
                <tbody className="max-md:block">
                  {rows.map((g) => (
                    <tr key={g._id} data-graduate={g._id} className="max-md:block max-md:border-t max-md:border-line max-md:px-4 max-md:py-3 md:hover:bg-soft">
                      <td className="td max-md:block max-md:border-0 max-md:p-0">
                        <button type="button" className="cursor-pointer text-left font-bold text-ink underline-offset-2 hover:underline" onClick={() => setOpen(g._id)}>{g.name}</button>
                        <span className="block text-xs text-muted">{g.studentNo}</span>
                      </td>
                      <td className="td max-md:block max-md:border-0 max-md:p-0 max-md:text-xs"><span className="text-body">{g.department || '—'}</span>{g.program && g.program !== g.department && <span className="block text-xs text-muted">{g.program}</span>}</td>
                      <td className="td max-md:block max-md:border-0 max-md:p-0 max-md:text-xs">{g.advisor?.name || '—'}</td>
                      <td className="td max-md:block max-md:border-0 max-md:p-0 max-md:text-xs" data-graduated>{g.graduationTerm || '—'}<span className="block text-xs text-muted">{campusDate(g.graduatedAt)}</span></td>
                      <td className="td max-md:block max-md:border-0 max-md:p-0 max-md:text-xs">{gpaEcts(g.gpa, g.ects) || '—'}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        {data?.matched > 0 && <Pager page={data.page} pages={data.pages} total={data.matched} limit={data.limit} onPage={(n) => setFilters((f) => ({ ...f, page: n > 1 ? String(n) : '' }))} unit="mezun" />}
      </section>
      {open && <GraduateDialog id={open} onClose={() => setOpen(null)} onChanged={(m) => { if (m) setNotice(m); load(); }} />}
    </>
  );
}

// "Tüm Öğrenciler → İşlemler → Mezun Arşivi'ne Al": mezuniyet tarihi, dönemi ve not
export function AddGraduateDialog({ student, onClose, onDone }) {
  const [form, setForm] = useState({ graduatedAt: campusToday(), graduationTerm: '', note: '' });
  const [error, setError] = useState('');
  const save = async (e) => {
    e.preventDefault();
    try {
      await api('/admin/graduates', { method: 'POST', body: { studentId: student._id, graduatedAt: form.graduatedAt || undefined, graduationTerm: form.graduationTerm.trim() || undefined, note: form.note.trim() || undefined } });
      onDone(`${student.name} Mezun Arşivi'ne alındı.`);
    } catch (err) {
      setError(err.message);
    }
  };
  return (
    <Modal title="Mezun Arşivi'ne Al" subtitle={`${student.name} · ${student.studentNo || ''}`} onClose={onClose} keepOnBackdrop
      footer={<><button type="button" className="btn-ghost" onClick={onClose}>Vazgeç</button><button type="submit" form="mezun-ekle" className="btn-primary">Arşive al</button></>}>
      <form id="mezun-ekle" onSubmit={save} className="space-y-3" data-add-graduate>
        <Alert onClose={() => setError('')}>{error}</Alert>
        <p className="text-sm text-body">Öğrencinin bugünkü bilgileri (bölüm, danışman, GANO, AKTS) arşive dondurulur. Hesabı pasifleşir ve öğrenci listede görünmez; kayıtları silinmez. Yanlışlıkla alınırsa Mezun Arşivi'nden iptal edilebilir.</p>
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="Mezuniyet tarihi"><DateField value={form.graduatedAt} onChange={(e) => setForm({ ...form, graduatedAt: e.target.value })} /></Field>
          <Field label="Mezuniyet dönemi" hint="Boş bırakılırsa tarihten bulunur."><input className="input" maxLength={40} value={form.graduationTerm} onChange={(e) => setForm({ ...form, graduationTerm: e.target.value })} /></Field>
        </div>
        <Field label="Not (isteğe bağlı)"><textarea className="input min-h-20" maxLength={2000} value={form.note} onChange={(e) => setForm({ ...form, note: e.target.value })} /></Field>
      </form>
    </Modal>
  );
}
