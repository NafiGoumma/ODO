// Bölüm başkanı "Belge Kategorileri" (Faz 9, Adım 42): kim başlatır, yükleme dönemi, ek alanlar, dosya türleri, boyut.
// Kategori silinmez; "kullanımda değil" yapılır. Başkan öğrencilerin belge içeriklerini görmez.
import { useCallback, useEffect, useState } from 'react';
import { api } from '../../api/client';
import { Alert, Field, Modal, Spinner } from '../../components/ui';
import Icon from '../../components/icons';
import DateField from '../../components/DateField';

const INITIATOR = { student: 'Öğrenci gönderir', advisor_request: 'Danışman talebiyle', both: 'İkisi de' };
const WINDOW = { always: 'Her zaman', fixed: 'Sabit tarih aralığı', term_first_week: 'Dönemin ilk haftası' };
const TYPES = { 'application/pdf': 'PDF', 'image/jpeg': 'JPG', 'image/png': 'PNG' };
const FIELD_TYPES = { text: 'Metin', date: 'Tarih', select: 'Seçim' };
const ymd = (d) => (d ? new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Istanbul' }).format(new Date(d)) : '');
const keyOf = (label, i) => (label.toLocaleLowerCase('tr').replace(/ı/g, 'i').replace(/ğ/g, 'g').replace(/ü/g, 'u').replace(/ş/g, 's').replace(/ö/g, 'o').replace(/ç/g, 'c').replace(/[^a-z0-9]+/g, '_').replace(/^_+|_+$/g, '').replace(/^([^a-z])/, 'a$1').slice(0, 30)) || `alan_${i + 1}`;

function Editor({ initial, onClose, onSaved }) {
  const [c, setC] = useState(() => ({ ...initial, window: { type: initial.window?.type || 'always', from: ymd(initial.window?.from), to: ymd(initial.window?.to) }, fields: (initial.fields || []).map((f) => ({ ...f, options: f.options || [] })) }));
  const [error, setError] = useState('');
  const setField = (i, patch) => setC({ ...c, fields: c.fields.map((f, j) => (j === i ? { ...f, ...patch } : f)) });
  const save = async (e) => {
    e.preventDefault();
    setError('');
    const body = {
      name: c.name, description: c.description || '', initiator: c.initiator,
      window: c.window.type === 'fixed' ? { type: 'fixed', from: c.window.from, to: c.window.to } : { type: c.window.type },
      fields: c.fields.map((f, i) => ({ key: f.key || keyOf(f.label, i), label: f.label, type: f.type, required: Boolean(f.required), options: f.type === 'select' ? f.options.filter(Boolean) : [] })),
      allowedTypes: c.allowedTypes, maxSizeMB: Number(c.maxSizeMB), ...(c._id ? { active: c.active } : {}),
    };
    try {
      await api(c._id ? `/admin/document-categories/${c._id}` : '/admin/document-categories', { method: c._id ? 'PUT' : 'POST', body });
      onSaved('Kategori kaydedildi.');
    } catch (err) {
      setError(err.message);
    }
  };
  return (
    <Modal title={c._id ? 'Kategoriyi düzenle' : 'Yeni kategori'} onClose={onClose} wide keepOnBackdrop
      footer={<><button type="button" className="btn-ghost" onClick={onClose}>Vazgeç</button><button type="submit" form="kategori" className="btn-primary">Kaydet</button></>}>
      <form id="kategori" onSubmit={save} className="space-y-3" data-category-form>
        <Alert onClose={() => setError('')}>{error}</Alert>
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="Kategori adı"><input className="input" required maxLength={80} value={c.name} onChange={(e) => setC({ ...c, name: e.target.value })} /></Field>
          <Field label="Kim başlatır"><select className="input" value={c.initiator} onChange={(e) => setC({ ...c, initiator: e.target.value })}>{Object.entries(INITIATOR).map(([k, t]) => <option key={k} value={k}>{t}</option>)}</select></Field>
          <div className="sm:col-span-2"><Field label="Açıklama (öğrenciler görür)"><input className="input" maxLength={500} value={c.description || ''} onChange={(e) => setC({ ...c, description: e.target.value })} /></Field></div>
          <Field label="Yükleme dönemi"><select className="input" value={c.window.type} onChange={(e) => setC({ ...c, window: { ...c.window, type: e.target.value } })}>{Object.entries(WINDOW).map(([k, t]) => <option key={k} value={k}>{t}</option>)}</select></Field>
          <Field label="En büyük dosya (MB)"><input className="input" type="number" min={1} max={5} value={c.maxSizeMB} onChange={(e) => setC({ ...c, maxSizeMB: e.target.value })} /></Field>
          {c.window.type === 'fixed' && (
            <>
              <Field label="Başlangıç"><DateField required value={c.window.from} onChange={(e) => setC({ ...c, window: { ...c.window, from: e.target.value } })} /></Field>
              <Field label="Bitiş"><DateField required value={c.window.to} onChange={(e) => setC({ ...c, window: { ...c.window, to: e.target.value } })} /></Field>
            </>
          )}
        </div>
        <fieldset>
          <legend className="label">Dosya türleri</legend>
          <div className="flex gap-4">{Object.entries(TYPES).map(([k, t]) => (
            <label key={k} className="flex items-center gap-2 text-sm text-ink"><input type="checkbox" className="accent-su-blue" checked={c.allowedTypes.includes(k)} onChange={(e) => setC({ ...c, allowedTypes: e.target.checked ? [...c.allowedTypes, k] : c.allowedTypes.filter((x) => x !== k) })} /> {t}</label>
          ))}</div>
        </fieldset>
        <fieldset>
          <legend className="label">Öğrencinin dolduracağı alanlar</legend>
          <div className="space-y-2">
            {c.fields.map((f, i) => (
              <div key={i} className="grid gap-2 sm:grid-cols-[minmax(0,2fr)_minmax(0,1fr)_auto_auto] sm:items-center" data-field-row>
                <input className="input" aria-label="Alan adı" required maxLength={80} placeholder="Alan adı" value={f.label} onChange={(e) => setField(i, { label: e.target.value })} />
                <select className="input" aria-label="Alan türü" value={f.type} onChange={(e) => setField(i, { type: e.target.value })}>{Object.entries(FIELD_TYPES).map(([k, t]) => <option key={k} value={k}>{t}</option>)}</select>
                <label className="flex items-center gap-2 text-sm text-ink"><input type="checkbox" className="accent-su-blue" checked={Boolean(f.required)} onChange={(e) => setField(i, { required: e.target.checked })} /> Zorunlu</label>
                <button type="button" className="btn-ghost btn-sm" aria-label={`Alanı kaldır: ${f.label || i + 1}`} onClick={() => setC({ ...c, fields: c.fields.filter((_, j) => j !== i) })}><Icon name="x" size={14} /></button>
                {f.type === 'select' && <input className="input sm:col-span-4" aria-label="Seçenekler" placeholder="Seçenekler (virgülle)" value={f.options.join(', ')} onChange={(e) => setField(i, { options: e.target.value.split(',').map((x) => x.trim()) })} />}
              </div>
            ))}
            <button type="button" className="btn-ghost btn-sm" disabled={c.fields.length >= 10} onClick={() => setC({ ...c, fields: [...c.fields, { label: '', type: 'text', required: false, options: [] }] })}><Icon name="plus" size={14} /> Alan ekle</button>
          </div>
        </fieldset>
        {c._id && <label className="flex items-center gap-2 text-sm text-ink"><input type="checkbox" className="accent-su-blue" checked={c.active} onChange={(e) => setC({ ...c, active: e.target.checked })} /> Kullanımda (kapatılırsa yeni yükleme yapılamaz; kayıtlar silinmez)</label>}
      </form>
    </Modal>
  );
}

export default function DocumentCategories() {
  const [list, setList] = useState(null);
  const [edit, setEdit] = useState(null);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const load = useCallback(() => api('/admin/document-categories').then((r) => setList(r.categories)).catch((e) => setError(e.message)), []);
  useEffect(() => { load(); }, [load]);
  return (
    <div className="mx-auto max-w-5xl">
      <div className="mb-3 flex flex-wrap items-end justify-between gap-3">
        <div><h1>Belge Kategorileri</h1><p className="text-sm text-muted">Öğrencilerin danışmanlarına gönderebileceği belge türleri. Belge içeriklerini yalnızca öğrenci ve danışmanı görür.</p></div>
        <button type="button" className="btn-primary" onClick={() => setEdit({ name: '', description: '', initiator: 'student', window: { type: 'always' }, fields: [], allowedTypes: Object.keys(TYPES), maxSizeMB: 5, active: true })}><Icon name="plus" size={17} /> Yeni kategori</button>
      </div>
      <Alert onClose={() => setError('')}>{error}</Alert>
      <Alert kind="success" onClose={() => setNotice('')}>{notice}</Alert>
      {!list ? <Spinner /> : (
        <section className="card overflow-hidden" aria-label="Kategoriler">
          <ul className="divide-y divide-line">
            {list.map((c) => (
              <li key={c._id} className="flex flex-wrap items-center justify-between gap-2 px-4 py-3" data-category={c.key || c._id}>
                <div className="min-w-0">
                  <p className="font-bold text-ink">{c.name}{!c.active && <span className="ml-2 text-xs font-normal text-body">(kullanımda değil)</span>}</p>
                  <p className="text-xs text-body">{INITIATOR[c.initiator]} · {c.window.text} · {c.allowedTypes.map((t) => TYPES[t]).join(', ')} · en fazla {c.maxSizeMB} MB{c.fields.length ? ` · ${c.fields.length} alan` : ''}</p>
                </div>
                <button type="button" className="btn-ghost btn-sm" onClick={() => setEdit(c)}><Icon name="edit" size={15} /> Düzenle</button>
              </li>
            ))}
          </ul>
        </section>
      )}
      {edit && <Editor initial={edit} onClose={() => setEdit(null)} onSaved={(m) => { setEdit(null); setNotice(m); load(); }} />}
    </div>
  );
}
