// Danışman "Belgeler" (Faz 9, Adım 42): öğrencilerin gönderdiği belgeler (kategori, dönem, durum süzgeci), inceleme
// (incelendi / onaylandı / reddedildi + not) ve "Belge Talep Et" (seçilen öğrencilerden, tarih aralığında).
import { useCallback, useEffect, useState } from 'react';
import { api } from '../../api/client';
import { Alert, Field, Modal, Spinner, formatDate } from '../../components/ui';
import Icon from '../../components/icons';
import DateField from '../../components/DateField';
import { fetchFile, saveFile } from './files';
import { DOC_STATUS } from '../student/StudentDocuments';
import { campusToday } from './campus';

const qs = (o) => { const p = new URLSearchParams(Object.entries(o).filter(([, v]) => v)); const s = p.toString(); return s ? `?${s}` : ''; };

function ReviewDialog({ submission, onClose, onDone }) {
  const [status, setStatus] = useState('approved');
  const [note, setNote] = useState('');
  const [error, setError] = useState('');
  const save = async (e) => {
    e.preventDefault();
    try {
      await api(`/danisman/documents/${submission._id}/review`, { method: 'POST', body: { status, note } });
      onDone('Belge değerlendirildi; öğrenciye bildirim gönderildi.');
    } catch (err) {
      setError(err.message);
    }
  };
  return (
    <Modal title="Belgeyi değerlendir" subtitle={`${submission.student?.name} · ${submission.category?.name}`} onClose={onClose}
      footer={<><button type="button" className="btn-ghost" onClick={onClose}>Vazgeç</button><button type="submit" form="belge-incele" className="btn-primary">Kaydet</button></>}>
      <form id="belge-incele" onSubmit={save} className="space-y-3">
        <Alert onClose={() => setError('')}>{error}</Alert>
        <Field label="Sonuç"><select className="input" value={status} onChange={(e) => setStatus(e.target.value)}><option value="approved">Onaylandı</option><option value="reviewed">İncelendi</option><option value="rejected">Reddedildi</option></select></Field>
        <Field label={status === 'rejected' ? 'Ret nedeni (zorunlu)' : 'Not (isteğe bağlı)'}><textarea className="input min-h-20" maxLength={1000} value={note} onChange={(e) => setNote(e.target.value)} /></Field>
      </form>
    </Modal>
  );
}

function RequestDialog({ categories, onClose, onDone }) {
  // Önce yalnızca talep ile yüklenen türler (ör. İş Başvuru Formu), sonra öğrencinin de başlatabildikleri
  const requestable = categories.filter((c) => c.initiator !== 'student').sort((a, b) => (a.initiator === 'advisor_request' ? 0 : 1) - (b.initiator === 'advisor_request' ? 0 : 1));
  const [f, setF] = useState({ categoryId: requestable[0]?._id || '', from: campusToday(), to: '', note: '' });
  const [students, setStudents] = useState(null);
  const [chosen, setChosen] = useState(() => new Set());
  const [error, setError] = useState('');
  useEffect(() => { api('/danisman/my-students/selection').then((r) => setStudents(r.students)).catch((e) => setError(e.message)); }, []);
  const save = async (e) => {
    e.preventDefault();
    if (!chosen.size) return setError('En az bir öğrenci seçin.');
    try {
      await api('/danisman/documents/requests', { method: 'POST', body: { ...f, studentIds: [...chosen] } });
      onDone(`Belge talebi ${chosen.size} öğrenciye gönderildi.`);
    } catch (err) {
      setError(err.message);
    }
    return undefined;
  };
  const toggle = (id) => setChosen((s) => { const n = new Set(s); if (n.has(id)) n.delete(id); else n.add(id); return n; });
  const everyone = Boolean(students?.length) && students.every((s) => chosen.has(s._id));
  const toggleAll = () => setChosen(everyone ? new Set() : new Set(students.map((s) => s._id)));
  return (
    <Modal title="Belge Talep Et" subtitle="Seçilen öğrenciler bu tarih aralığında belgeyi yükleyebilir." onClose={onClose} wide keepOnBackdrop
      footer={<><button type="button" className="btn-ghost" onClick={onClose}>Vazgeç</button><button type="submit" form="belge-talep" className="btn-primary">Talep gönder ({chosen.size})</button></>}>
      <form id="belge-talep" onSubmit={save} className="space-y-3" data-request-form>
        <Alert onClose={() => setError('')}>{error}</Alert>
        <Field label="Belge türü"><select className="input" value={f.categoryId} onChange={(e) => setF({ ...f, categoryId: e.target.value })}>{requestable.map((c) => <option key={c._id} value={c._id}>{c.name}</option>)}</select></Field>
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="Başlangıç"><DateField required value={f.from} onChange={(e) => setF({ ...f, from: e.target.value })} /></Field>
          <Field label="Son gün"><DateField required value={f.to} onChange={(e) => setF({ ...f, to: e.target.value })} /></Field>
        </div>
        <Field label="Not (öğrenciler görür)"><input className="input" maxLength={500} value={f.note} onChange={(e) => setF({ ...f, note: e.target.value })} /></Field>
        <fieldset>
          <legend className="label">Öğrenciler</legend>
          {!students ? <Spinner /> : (
            <div className="rounded-2xl border border-line p-2">
            <label className="flex cursor-pointer items-center gap-2 border-b border-line px-1 pb-2 text-sm font-bold text-ink">
              <input type="checkbox" className="accent-su-blue" checked={everyone} disabled={!students.length} onChange={toggleAll} data-select-all /> Tümünü Seç ({students.length})
            </label>
            <ul className="max-h-64 space-y-1 overflow-auto pt-2">
              {students.map((s) => <li key={s._id}><label className="flex cursor-pointer items-center gap-2 text-sm text-ink"><input type="checkbox" className="accent-su-blue" checked={chosen.has(s._id)} onChange={() => toggle(s._id)} /> {s.name} ({s.studentNo})</label></li>)}
            </ul>
            </div>
          )}
        </fieldset>
      </form>
    </Modal>
  );
}

export default function AdvisorDocuments() {
  const [filters, setFilters] = useState({ category: '', term: '', status: '' });
  const [data, setData] = useState(null);
  const [categories, setCategories] = useState([]);
  const [requests, setRequests] = useState([]);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [review, setReview] = useState(null);
  const [asking, setAsking] = useState(false);
  const load = useCallback(() => {
    api(`/danisman/documents${qs({ ...filters, limit: '50' })}`).then(setData).catch((e) => setError(e.message));
    api('/danisman/documents/requests').then((r) => setRequests(r.requests)).catch(() => {});
  }, [filters]);
  useEffect(() => { load(); }, [load]);
  useEffect(() => { api('/danisman/documents/categories').then((r) => setCategories(r.categories)).catch(() => {}); }, []);
  const download = async (s) => { try { saveFile(await fetchFile(`/danisman/documents/${s._id}/file`)); } catch (e) { setError(e.message); } };
  const close = async (r) => { try { await api(`/danisman/documents/requests/${r._id}/close`, { method: 'POST' }); setNotice('Talep kapatıldı.'); load(); } catch (e) { setError(e.message); } };
  const set = (k) => (e) => setFilters({ ...filters, [k]: e.target.value });
  return (
    <div className="mx-auto max-w-6xl">
      <div className="mb-3 flex flex-wrap items-end justify-between gap-3">
        <div><h1>Belgeler</h1><p className="text-sm text-muted">Öğrencilerinizin gönderdiği belgeler. Her indirme işlem kaydına yazılır.</p></div>
        <button type="button" className="btn-primary" disabled={!categories.some((c) => c.initiator !== 'student')} onClick={() => setAsking(true)}><Icon name="plus" size={17} /> Belge Talep Et</button>
      </div>
      <Alert onClose={() => setError('')}>{error}</Alert>
      <Alert kind="success" onClose={() => setNotice('')}>{notice}</Alert>
      <section className="card mb-4 grid grid-cols-1 gap-3 p-4 sm:grid-cols-3" aria-label="Süzgeçler">
        <Field label="Belge türü"><select className="input" value={filters.category} onChange={set('category')}><option value="">Tümü</option>{categories.map((c) => <option key={c._id} value={c._id}>{c.name}</option>)}</select></Field>
        <Field label="Dönem"><select className="input" value={filters.term} onChange={set('term')}><option value="">Tümü</option>{(data?.terms || []).map((t) => <option key={t} value={t}>{t}</option>)}</select></Field>
        <Field label="Durum"><select className="input" value={filters.status} onChange={set('status')}><option value="">Tümü</option>{Object.entries(DOC_STATUS).map(([k, t]) => <option key={k} value={k}>{t}</option>)}</select></Field>
      </section>
      <section className="card mb-4 overflow-hidden" aria-label="Gelen belgeler">
        {!data ? <Spinner /> : !data.submissions.length ? <p className="p-4 text-sm text-muted">Belge yok.</p> : (
          <ul className="divide-y divide-line">
            {data.submissions.map((s) => (
              <li key={s._id} className="flex flex-wrap items-center justify-between gap-2 px-4 py-3" data-submission={s._id} data-status={s.status}>
                <div className="min-w-0">
                  <p className="break-words font-bold text-ink">{s.student?.name} ({s.student?.studentNo}) · {s.category?.name}</p>
                  <p className="break-words text-xs text-body">{formatDate(s.createdAt)} · {s.term} · {DOC_STATUS[s.status]} · {s.filename}{Object.keys(s.fieldValues).length ? ` · ${Object.values(s.fieldValues).join(' · ')}` : ''}</p>
                </div>
                <div className="flex gap-2">
                  <button type="button" className="btn-ghost btn-sm" onClick={() => download(s)}><Icon name="download" size={15} /> İndir</button>
                  <button type="button" className="btn-ghost btn-sm" onClick={() => setReview(s)}><Icon name="check" size={15} /> Değerlendir</button>
                </div>
              </li>
            ))}
          </ul>
        )}
      </section>
      <section className="card overflow-hidden" aria-label="Belge taleplerim">
        <h2 className="px-4 pt-4 text-lg font-bold text-ink">Belge taleplerim</h2>
        {!requests.length ? <p className="p-4 text-sm text-muted">Talep yok.</p> : (
          <ul className="divide-y divide-line">
            {requests.map((r) => (
              <li key={r._id} className="flex flex-wrap items-center justify-between gap-2 px-4 py-3" data-doc-request={r._id}>
                <p className="text-sm text-ink"><b>{r.category?.name}</b> · {formatDate(r.from).split(' ')[0]} – {formatDate(r.to).split(' ')[0]} · {r.submitted}/{r.students} öğrenci gönderdi · {r.open ? 'Açık' : r.closedAt ? 'Kapatıldı' : 'Süre dışında'}</p>
                {r.open && <button type="button" className="btn-ghost btn-sm" onClick={() => close(r)}>Talebi kapat</button>}
              </li>
            ))}
          </ul>
        )}
      </section>
      {review && <ReviewDialog submission={review} onClose={() => setReview(null)} onDone={(m) => { setReview(null); setNotice(m); load(); }} />}
      {asking && <RequestDialog categories={categories} onClose={() => setAsking(false)} onDone={(m) => { setAsking(false); setNotice(m); load(); }} />}
    </div>
  );
}
