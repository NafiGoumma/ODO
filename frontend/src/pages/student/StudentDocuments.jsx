// "Belgelerim" (Faz 9, Adım 42): kategoriye göre belge yükleme. Yalnızca yükleme dönemi açık kategoriler ve danışmanın
// açık talepleri yüklenebilir; dönemler ve talepler sunucuda denetlenir. Belgeyi yalnızca öğrenci ve danışmanı görür.
import { useCallback, useEffect, useState } from 'react';
import { api } from '../../api/client';
import { Alert, ConfirmDialog, Field, Modal, Spinner, formatDate } from '../../components/ui';
import Icon from '../../components/icons';
import DateField from '../../components/DateField';
import { fetchFile, saveFile } from '../advisor/files';

export const DOC_STATUS = { pending: 'İnceleme bekliyor', reviewed: 'İncelendi', approved: 'Onaylandı', rejected: 'Reddedildi' };
const TYPE_TEXT = { 'application/pdf': 'PDF', 'image/jpeg': 'JPG', 'image/png': 'PNG' };
const readBase64 = (file) => new Promise((resolve, reject) => {
  const r = new FileReader();
  r.onload = () => resolve(String(r.result).split(',')[1] || '');
  r.onerror = () => reject(new Error('Dosya okunamadı'));
  r.readAsDataURL(file);
});

function UploadDialog({ category, onClose, onDone }) {
  const [values, setValues] = useState({});
  const [requestId, setRequestId] = useState(category.requests[0]?._id || '');
  const [file, setFile] = useState(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const needsRequest = category.initiator === 'advisor_request' || (category.initiator === 'both' && !category.window.open);
  const submit = async (e) => {
    e.preventDefault();
    setError('');
    if (!file) return setError('Dosya seçin.');
    if (file.size > category.maxSizeMB * 1024 * 1024) return setError(`Dosya en fazla ${category.maxSizeMB} MB olabilir.`);
    setBusy(true);
    try {
      const data = await readBase64(file);
      await api('/students/me/submissions', { method: 'POST', body: { categoryId: category._id, ...(needsRequest || requestId ? { requestId: requestId || undefined } : {}), fieldValues: values, filename: file.name, data } });
      onDone(`"${category.name}" danışmanınıza gönderildi.`);
    } catch (err) {
      setError(err.message);
      setBusy(false);
    }
    return undefined;
  };
  return (
    <Modal title={`${category.name} gönder`} subtitle={category.description} onClose={onClose} keepOnBackdrop
      footer={<><button type="button" className="btn-ghost" onClick={onClose}>Vazgeç</button><button type="submit" form="belge-yukle" className="btn-primary" disabled={busy}>{busy ? 'Gönderiliyor…' : 'Gönder'}</button></>}>
      <form id="belge-yukle" onSubmit={submit} className="space-y-4" data-upload-form>
        <Alert onClose={() => setError('')}>{error}</Alert>
        {category.requests.length > 0 && (
          <Field label="Danışman talebi">
            <select className="input" value={requestId} onChange={(e) => setRequestId(e.target.value)}>
              {!needsRequest && <option value="">Talep olmadan gönder</option>}
              {category.requests.map((r) => <option key={r._id} value={r._id}>{`${r.advisor} · ${formatDate(r.from).split(' ')[0]} – ${formatDate(r.to).split(' ')[0]}${r.note ? ` · ${r.note}` : ''}`}</option>)}
            </select>
          </Field>
        )}
        {category.fields.map((f) => (
          <Field key={f.key} label={`${f.label}${f.required ? '' : ' (isteğe bağlı)'}`}>
            {f.type === 'select' ? (
              <select className="input" required={f.required} value={values[f.key] || ''} onChange={(e) => setValues({ ...values, [f.key]: e.target.value })}>
                <option value="">Seçiniz</option>
                {f.options.map((o) => <option key={o} value={o}>{o}</option>)}
              </select>
            ) : f.type === 'date' ? (
              <DateField required={f.required} value={values[f.key] || ''} onChange={(e) => setValues({ ...values, [f.key]: e.target.value })} />
            ) : (
              <input className="input" required={f.required} maxLength={300} value={values[f.key] || ''} onChange={(e) => setValues({ ...values, [f.key]: e.target.value })} />
            )}
          </Field>
        ))}
        <Field label="Dosya" hint={`${category.allowedTypes.map((t) => TYPE_TEXT[t]).join(', ')} · en fazla ${category.maxSizeMB} MB`}>
          <input className="input" type="file" accept={category.allowedTypes.join(',')} onChange={(e) => setFile(e.target.files[0] || null)} data-file-input />
        </Field>
        <p className="text-xs text-muted">KVKK: Belgeniz yalnızca danışmanınızla paylaşılır; danışmanlık amacıyla kullanılır.</p>
      </form>
    </Modal>
  );
}

export default function StudentDocuments() {
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [upload, setUpload] = useState(null);
  const [withdraw, setWithdraw] = useState(null);
  const load = useCallback(() => api('/students/me/submissions').then(setData).catch((e) => setError(e.message)), []);
  useEffect(() => { load(); }, [load]);
  const download = async (s) => { try { saveFile(await fetchFile(`/students/me/submissions/${s._id}/file`)); } catch (e) { setError(e.message); } };
  const doWithdraw = async () => {
    try {
      await api(`/students/me/submissions/${withdraw._id}/withdraw`, { method: 'POST' });
      setNotice('Belge geri çekildi.');
      load();
    } catch (e) {
      setError(e.message);
    }
    setWithdraw(null);
  };
  if (!data) return error ? <Alert>{error}</Alert> : <Spinner />;
  return (
    <div className="mx-auto max-w-5xl">
      <h1>Belgelerim</h1>
      <p className="mb-3 text-sm text-muted">Danışmanınıza belge gönderin. Her belge türü yalnızca kendi yükleme döneminde ya da danışmanınızın talebi süresince gönderilebilir. Dönem: {data.term}</p>
      {!data.hasAdvisor && <Alert>Size atanmış bir danışman olmadığı için belge gönderilemez.</Alert>}
      <Alert onClose={() => setError('')}>{error}</Alert>
      <Alert kind="success" onClose={() => setNotice('')}>{notice}</Alert>

      <section className="mb-4 grid grid-cols-1 gap-3 md:grid-cols-2" aria-label="Belge türleri">
        {data.categories.map((c) => (
          <article key={c._id} className="card flex flex-col gap-2 p-4" data-category={c.key || c._id} data-open={c.open}>
            <div className="flex items-start justify-between gap-2">
              <h2 className="text-base font-bold text-ink">{c.name}</h2>
              <span className={`shrink-0 rounded-full px-3 py-0.5 text-xs font-bold ${c.open ? 'bg-tint text-ink' : 'bg-soft text-body'}`}>{c.open ? 'Açık' : 'Kapalı'}</span>
            </div>
            {c.description && <p className="text-sm text-body">{c.description}</p>}
            <p className="text-xs text-body">{c.initiator === 'advisor_request' ? 'Danışman talebiyle yüklenir' : `Yükleme dönemi: ${c.window.text}`}</p>
            {c.requests.map((r) => <p key={r._id} className="rounded-2xl bg-soft px-3 py-2 text-xs text-ink" data-request>Danışman talebi: {r.advisor} · son gün {formatDate(r.to).split(' ')[0]}{r.note ? ` · ${r.note}` : ''}</p>)}
            <div className="mt-auto flex justify-end"><button type="button" className="btn-primary btn-sm" disabled={!c.open} onClick={() => setUpload(c)}><Icon name="send" size={15} /> Belge gönder</button></div>
          </article>
        ))}
      </section>

      <section className="card overflow-hidden" aria-label="Gönderdiğim belgeler">
        <h2 className="px-4 pt-4 text-lg font-bold text-ink">Gönderdiğim belgeler</h2>
        {!data.submissions.length ? <p className="p-4 text-sm text-muted">Henüz belge göndermediniz.</p> : (
          <ul className="divide-y divide-line">
            {data.submissions.map((s) => (
              <li key={s._id} className="flex flex-wrap items-center justify-between gap-2 px-4 py-3" data-submission={s._id} data-status={s.removedAt ? 'withdrawn' : s.status}>
                <div className="min-w-0">
                  <p className="break-words font-bold text-ink">{s.category?.name} · {s.filename}</p>
                  <p className="text-xs text-body">{formatDate(s.createdAt)} · {s.term} · {s.removedAt ? 'Geri çekildi' : DOC_STATUS[s.status]}{s.reviewerNote ? ` · Not: ${s.reviewerNote}` : ''}</p>
                </div>
                <div className="flex gap-2">
                  <button type="button" className="btn-ghost btn-sm" onClick={() => download(s)}><Icon name="download" size={15} /> İndir</button>
                  {s.status === 'pending' && !s.removedAt && <button type="button" className="btn-ghost btn-sm" onClick={() => setWithdraw(s)}>Geri çek</button>}
                </div>
              </li>
            ))}
          </ul>
        )}
      </section>
      {upload && <UploadDialog category={upload} onClose={() => setUpload(null)} onDone={(m) => { setUpload(null); setNotice(m); load(); }} />}
      {withdraw && <ConfirmDialog title="Belge geri çekilsin mi?" message="Danışmanınız bu belgeyi artık görmez. Kayıt silinmez." confirmLabel="Geri çek" onConfirm={doWithdraw} onClose={() => setWithdraw(null)} />}
    </div>
  );
}
