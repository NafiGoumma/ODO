// E-posta (Faz 8, Adım 41; Adım 58–60): danışman ve bölüm başkanı için ortak sayfa.
//   Yeni E-posta (eski düzen): alıcılar (Tüm öğrenciler / Bilgi Formu eksik / "Öğrenci seç…" penceresi / danışmanlar),
//   şablon, konu, metin → Önizle → "Zimbra'da aç" ve kopyala düğmeleri. ÖDO e-posta GÖNDERMEZ: ileti gönderenin
//   Zimbra'sında hazır açılır (Kime: yalnızca seçilen alıcılar — Adım 61), gönderim Zimbra'da "Gönder" ile yapılır. Çok alıcıda
//   kişiye özel değişkenler genel ifadeye çevrilir ("Sayın öğrencimiz").
//   Gönderilenler: Zimbra'da açılan iletiler ve alıcıları. Şablonlar ve Ayarlar (Zimbra adresi): yalnızca bölüm başkanı.
import { useCallback, useEffect, useMemo, useState } from 'react';
import { useLocation } from 'react-router-dom';
import { api } from '../../api/client';
import { Alert, Field, Modal, Spinner, formatDate } from '../../components/ui';
import Icon from '../../components/icons';
import { KvkkExportNote } from '../../components/kvkk';

const STATUS = { queued: 'Kuyrukta', sending: 'Gönderiliyor', done: 'Gönderildi', partial: 'Kısmen gönderildi', failed: 'Gönderilemedi', sent: 'Gönderildi', opened: 'Zimbra\'da açıldı' };
const AUDIENCE = { selected: 'Seçilen öğrenciler', all: 'Tüm öğrenciler', incomplete_form: 'Bilgi Formu eksik olanlar', filter: 'Süzgece uyan öğrenciler', advisors: 'Bölümün danışmanları', selected_advisors: 'Seçilen danışmanlar' };
const fold = (t) => String(t).toLocaleLowerCase('tr').normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/ı/g, 'i');

function Tabs({ tabs, value, onChange }) {
  return (
    <div className="mb-4 flex flex-wrap gap-2" role="tablist" aria-label="E-posta bölümleri">
      {tabs.map(([k, t]) => (
        <button key={k} type="button" role="tab" aria-selected={value === k} className={value === k ? 'btn-primary btn-sm' : 'btn-ghost btn-sm'} onClick={() => onChange(k)}>{t}</button>
      ))}
    </div>
  );
}

// "Öğrenci seç…" penceresi: arama + tek tek + "Tümünü seç" + gruplar; seçilenler kutucuk (× ile çıkarılır)
function PickerDialog({ people, who, initial, head, onDone, onClose }) {
  const [q, setQ] = useState('');
  const [chosen, setChosen] = useState(() => new Map(initial.map((p) => [p._id, p])));
  const list = who === 'advisors' ? people.advisors : people.students;
  const shown = useMemo(() => { const f = fold(q.trim()); return f ? list.filter((p) => fold(`${p.name} ${p.studentNo || ''}`).includes(f)) : list; }, [q, list]);
  const add = (arr) => setChosen((cur) => { const m = new Map(cur); arr.forEach((p) => m.set(p._id, p)); return m; });
  const toggle = (p) => setChosen((cur) => { const m = new Map(cur); if (m.has(p._id)) m.delete(p._id); else m.set(p._id, p); return m; });
  const allShown = shown.length > 0 && shown.every((p) => chosen.has(p._id));
  const years = [...new Set(people.students.map((p) => p.classYear).filter(Boolean))].sort();
  const groups = who === 'advisors' ? [] : [
    ['Bilgi Formu eksik olanlar', people.students.filter((p) => p.incomplete)],
    ...years.map((y) => [`${y}. sınıf`, people.students.filter((p) => p.classYear === y)]),
  ];
  return (
    <Modal title={who === 'advisors' ? 'Danışman seç' : 'Öğrenci seç'} subtitle={head && who !== 'advisors' ? 'Bölümünüzün öğrencileri' : undefined} onClose={onClose} wide keepOnBackdrop
      footer={<><button type="button" className="btn-ghost" onClick={onClose}>Vazgeç</button><button type="button" className="btn-primary" disabled={!chosen.size} onClick={() => onDone([...chosen.values()])} data-picker-done>Seç ({chosen.size})</button></>}>
      <div className="space-y-3" data-picker>
        {groups.some(([, arr]) => arr.length) && (
          <div className="flex flex-wrap gap-2" aria-label="Hızlı seçim">
            {groups.filter(([, arr]) => arr.length).map(([t, arr]) => <button key={t} type="button" className="btn-ghost btn-sm" onClick={() => add(arr)} data-group={t}>+ {t} ({arr.length})</button>)}
          </div>
        )}
        <input type="search" className="input" placeholder={who === 'advisors' ? 'Danışman ara' : 'Ad, soyad ya da öğrenci no ile ara'} value={q} onChange={(e) => setQ(e.target.value)} aria-label="Ara" data-recipient-search />
        <div className="rounded-2xl border border-line">
          <label className="flex cursor-pointer items-center gap-2 border-b border-line px-3 py-2 text-sm font-bold text-ink">
            <input type="checkbox" className="accent-su-blue" checked={allShown} disabled={!shown.length} onChange={() => (allShown ? setChosen((cur) => { const m = new Map(cur); shown.forEach((p) => m.delete(p._id)); return m; }) : add(shown))} data-select-all /> Tümünü seç ({shown.length})
          </label>
          <ul className="max-h-64 overflow-auto px-3 py-1" aria-label="Kişiler">
            {shown.slice(0, 300).map((p) => (
              <li key={p._id}><label className="flex cursor-pointer items-center gap-2 py-1 text-sm text-ink"><input type="checkbox" className="accent-su-blue" checked={chosen.has(p._id)} onChange={() => toggle(p)} /> {p.name}{p.studentNo ? <span className="text-muted">({p.studentNo})</span> : null}</label></li>
            ))}
            {shown.length > 300 && <li className="py-1 text-xs text-muted">İlk 300 kişi gösteriliyor; aramayı daraltın ya da "Tümünü seç"i kullanın.</li>}
            {!shown.length && <li className="py-2 text-sm text-muted">Kimse bulunamadı.</li>}
          </ul>
        </div>
        {chosen.size > 0 && (
          <div className="flex flex-wrap items-center gap-1.5" data-chosen aria-label="Seçilenler">
            {[...chosen.values()].slice(0, 40).map((p) => (
              <span key={p._id} className="inline-flex items-center gap-1 rounded-full bg-soft px-2.5 py-1 text-xs font-bold text-ink">{p.name}
                <button type="button" className="cursor-pointer rounded-full px-0.5 text-muted hover:text-ink" aria-label={`${p.name} seçimden çıkar`} onClick={() => toggle(p)}>×</button></span>
            ))}
            {chosen.size > 40 && <span className="text-xs text-muted">+{chosen.size - 40} kişi daha</span>}
            <button type="button" className="ml-1 cursor-pointer text-xs font-bold text-ink underline" onClick={() => setChosen(new Map())}>Seçimi temizle</button>
          </div>
        )}
      </div>
    </Modal>
  );
}

function CopyButton({ text, label }) {
  const [done, setDone] = useState(false);
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(text);
    } catch {
      const t = document.createElement('textarea');
      t.value = text;
      document.body.appendChild(t);
      t.select();
      document.execCommand('copy');
      t.remove();
    }
    setDone(true);
    setTimeout(() => setDone(false), 1500);
  };
  return <button type="button" className="btn-ghost btn-sm" onClick={copy} data-copy={label}>{done ? 'Kopyalandı ✓' : label}</button>;
}

function Compose({ head, preset }) {
  const [templates, setTemplates] = useState(null);
  const [variables, setVariables] = useState({});
  const [people, setPeople] = useState(null);
  const [templateId, setTemplateId] = useState('');
  const [subject, setSubject] = useState('');
  const [body, setBody] = useState('');
  const [kind, setKind] = useState(preset?.ids?.length ? 'selected' : preset?.filters ? 'filter' : 'all');
  const [picked, setPicked] = useState([]);
  const [picker, setPicker] = useState(null);
  const [preview, setPreview] = useState(null);
  const [result, setResult] = useState(null);
  const [zimbraUrl, setZimbraUrl] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const base = head ? '/admin/mail' : '/danisman/mail';

  useEffect(() => {
    Promise.all([api(`${base}/templates`), api(`${base}/people`)])
      .then(([t, p]) => {
        setTemplates(t.templates.filter((x) => x.active));
        setVariables(t.variables);
        setPeople(p);
        if (preset?.ids?.length) setPicked(p.students.filter((x) => preset.ids.includes(x._id)));
      })
      .catch((e) => setError(e.message));
    if (head) api('/admin/mail/settings').then((r) => setZimbraUrl(r.zimbraUrl)).catch(() => {});
  }, [base]); // eslint-disable-line react-hooks/exhaustive-deps

  const advisors = kind === 'advisors' || kind === 'selected_advisors';
  const kinds = [
    ['all', AUDIENCE.all], ['incomplete_form', AUDIENCE.incomplete_form],
    ['selected', picked.length && kind === 'selected' ? `${AUDIENCE.selected} (${picked.length})` : 'Öğrenci seç…'],
    ...(head ? [['advisors', AUDIENCE.advisors], ['selected_advisors', picked.length && kind === 'selected_advisors' ? `${AUDIENCE.selected_advisors} (${picked.length})` : 'Danışman seç…']] : []),
    ...(preset?.filters ? [['filter', AUDIENCE.filter]] : []),
  ];
  const choose = (k) => {
    if (k !== kind) { setTemplateId(''); setPreview(null); setResult(null); }
    if (k === 'selected' || k === 'selected_advisors') {
      if (k !== kind) setPicked([]);
      setPicker(k === 'selected' ? 'students' : 'advisors');
    }
    setKind(k);
  };
  const shown = (templates || []).filter((t) => (advisors ? t.audience === 'advisors' : t.audience === 'students'));
  const pick = (id) => {
    setTemplateId(id);
    const t = templates.find((x) => x._id === id);
    if (t) { setSubject(t.subject); setBody(t.body); }
    setPreview(null);
    setResult(null);
  };
  const audience = () => ({ kind, ...(kind === 'selected' || kind === 'selected_advisors' ? { ids: picked.map((p) => p._id) } : {}), ...(kind === 'filter' ? { filters: preset.filters } : {}) });
  const payload = () => ({ ...(templateId ? { templateId } : {}), subject, body, audience: audience() });
  const needsPick = (kind === 'selected' || kind === 'selected_advisors') && !picked.length;
  const doPreview = async () => {
    setBusy(true);
    setError('');
    setResult(null);
    try {
      setPreview(await api(`${base}/preview`, { method: 'POST', body: payload() }));
    } catch (e) {
      setError(e.message);
      setPreview(null);
    }
    setBusy(false);
  };
  const open = async () => {
    setBusy(true);
    setError('');
    const win = window.open('', '_blank'); // açılır pencere engeline takılmamak için tıklamayla hemen açılır
    try {
      const r = await api(`${base}/zimbra`, { method: 'POST', body: payload() });
      setResult(r);
      setZimbraUrl(r.zimbraUrl);
      if (win) { win.opener = null; win.location.href = r.batches[0].url; }
    } catch (e) {
      if (win) win.close();
      setError(e.message);
    }
    setBusy(false);
  };
  const toOf = (b) => (b.to || []).join(', ');
  if (!templates || !people) return error ? <Alert>{error}</Alert> : <Spinner />;

  return (
    <div className="grid grid-cols-1 gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
      <section className="card space-y-4 p-4" aria-label="E-posta yaz" data-compose>
        <Alert onClose={() => setError('')}>{error}</Alert>
        <fieldset>
          <legend className="label">Alıcılar</legend>
          <div className="flex flex-wrap gap-x-4 gap-y-2">
            {kinds.map(([k, t]) => (
              <label key={k} className="flex cursor-pointer items-center gap-2 text-sm text-ink"><input type="radio" name="kitle" className="accent-su-blue" checked={kind === k} onChange={() => choose(k)} onClick={() => { if (kind === k && (k === 'selected' || k === 'selected_advisors')) setPicker(k === 'selected' ? 'students' : 'advisors'); }} data-kind={k} /> {t}</label>
            ))}
          </div>
          {(kind === 'selected' || kind === 'selected_advisors') && picked.length > 0 && (
            <p className="mt-1 text-xs text-body" data-picked>{picked.slice(0, 6).map((p) => p.name).join(', ')}{picked.length > 6 ? ` ve ${picked.length - 6} kişi daha` : ''} · <button type="button" className="cursor-pointer font-bold text-ink underline" onClick={() => setPicker(kind === 'selected' ? 'students' : 'advisors')}>Değiştir</button></p>
          )}
          <p className="mt-1 text-xs text-muted">İleti Zimbra'da açılır; seçilen alıcıların adresleri "Kime" alanına gelir (alıcılar birbirinin adresini görür).</p>
        </fieldset>
        <Field label="Şablon">
          <select className="input" value={templateId} onChange={(e) => pick(e.target.value)} data-template-pick>
            <option value="">Şablonsuz (boş ileti)</option>
            {shown.map((t) => <option key={t._id} value={t._id}>{t.name}</option>)}
          </select>
        </Field>
        <Field label="Konu"><input className="input" maxLength={200} value={subject} onChange={(e) => { setSubject(e.target.value); setPreview(null); setResult(null); }} data-subject /></Field>
        <Field label="Metin"><textarea className="input min-h-48" maxLength={5000} value={body} onChange={(e) => { setBody(e.target.value); setPreview(null); setResult(null); }} data-body /></Field>
        <p className="text-xs text-muted" data-variables>
          Kullanılabilen değişkenler: {Object.entries(variables).filter(([, v]) => !advisors || v.audience === 'all').map(([k, v]) => <code key={k} className="mr-2 rounded bg-soft px-1" title={v.label}>{`{{${k}}}`}</code>)}
          <br />Birden çok alıcıda öğrenci adı yerine "öğrencimiz" yazılır, öğrenci numarası çıkarılır.
        </p>
        <div className="flex justify-end"><button type="button" className="btn-primary" disabled={busy || !subject.trim() || !body.trim() || needsPick} onClick={doPreview}><Icon name="eye" size={17} /> Önizle</button></div>
      </section>

      <section className="card space-y-3 p-4" aria-label="Önizleme" data-preview>
        <h2 className="text-lg font-bold text-ink">Önizleme</h2>
        {!preview ? <p className="text-sm text-muted">Önizleme için iletiyi yazıp "Önizle"ye basın. İleti önizlemeden sonra Zimbra'da açılır.</p> : (
          <>
            <p className="text-sm font-bold text-ink" data-count>{preview.count} alıcı</p>
            {preview.sample ? (
              <div className="rounded-2xl border border-line bg-soft p-3 text-sm">
                <p className="text-xs text-muted">{preview.sample.many ? `Kime: ${preview.count} alıcı` : `Kime: ${preview.sample.name}`}</p>
                <p className="mt-1 font-bold text-ink" data-sample-subject>{preview.sample.subject}</p>
                <pre className="mt-2 whitespace-pre-wrap break-words font-sans text-ink" data-sample-text>{preview.sample.text}</pre>
              </div>
            ) : <p className="text-sm text-muted">Alıcı yok.</p>}
            <p className="text-xs text-muted">Önce tarayıcıda Zimbra'ya giriş yapın{zimbraUrl ? <> (<a className="underline" href={zimbraUrl} target="_blank" rel="noopener noreferrer">Zimbra'ya giriş yap</a>)</> : ''}. İleti boş açılırsa giriş yaptıktan sonra yeniden basın ya da aşağıdaki kopyala düğmelerini kullanın. Göndermek için Zimbra'da <b>Gönder</b>'e basın.</p>
            <div className="flex justify-end"><button type="button" className="btn-primary" disabled={busy || !preview.count} onClick={open} data-open-zimbra><Icon name="send" size={17} /> {busy ? 'Hazırlanıyor…' : `Zimbra'da aç (${preview.count} kişi)`}</button></div>
            {result && (
              <div className="space-y-2 rounded-2xl border border-line p-3 text-sm" data-zimbra-result>
                <p className="font-bold text-ink">İleti Zimbra'da açıldı. Gönder'e basmayı unutmayın.</p>
                <div className="flex flex-wrap gap-2">
                  <CopyButton text={result.subject} label="Konuyu kopyala" />
                  <CopyButton text={result.text} label="Metni kopyala" />
                </div>
                {result.batches.length > 1 && <p className="text-body">Alıcılar Zimbra'nın adres sınırı nedeniyle {result.batches.length} iletiye bölündü; ilki açıldı, diğerlerini sırayla açın:</p>}
                <ul className="space-y-1">
                  {result.batches.map((b, i) => (
                    <li key={i} className="flex flex-wrap items-center gap-2">
                      <a className="btn-ghost btn-sm" href={b.url} target="_blank" rel="noopener noreferrer" data-batch={i + 1}>Zimbra'da aç{result.batches.length > 1 ? ` (${i + 1}/${result.batches.length} · ${b.count} kişi)` : ''}</a>
                      <CopyButton text={toOf(b)} label={result.single ? 'Alıcıyı kopyala' : `Alıcıları kopyala${result.batches.length > 1 ? ` (${i + 1})` : ''}`} />
                      <a className="text-xs text-muted underline" href={b.mailto}>E-posta programında aç</a>
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </>
        )}
      </section>
      {picker && <PickerDialog people={people} who={picker} head={head} initial={picked}
        onClose={() => { setPicker(null); if (!picked.length) setKind('all'); }}
        onDone={(list) => { setPicked(list); setPicker(null); setPreview(null); setResult(null); }} />}
    </div>
  );
}

function Sent({ head, highlight }) {
  const [data, setData] = useState(null);
  const [open, setOpen] = useState(highlight || null);
  const [detail, setDetail] = useState(null);
  const [error, setError] = useState('');
  const base = head ? '/admin/mail' : '/danisman/mail';
  const load = useCallback(() => api(`${base}/jobs?limit=50`).then(setData).catch((e) => setError(e.message)), [base]);
  useEffect(() => { load(); const t = setInterval(load, 4000); return () => clearInterval(t); }, [load]);
  useEffect(() => {
    if (!open) { setDetail(null); return undefined; }
    const get = () => api(`${base}/jobs/${open}`).then(setDetail).catch((e) => setError(e.message));
    get();
    const t = setInterval(get, 4000);
    return () => clearInterval(t);
  }, [open, base]);
  if (!data) return error ? <Alert>{error}</Alert> : <Spinner />;
  return (
    <section className="card overflow-hidden" aria-label="Gönderilen e-postalar">
      {!data.jobs.length ? <p className="p-4 text-sm text-muted">Henüz gönderim yok.</p> : (
        <ul className="divide-y divide-line">
          {data.jobs.map((j) => (
            <li key={j._id} data-job={j._id} data-job-status={j.status} className="flex flex-wrap items-center justify-between gap-2 px-4 py-3">
              <div className="min-w-0">
                <p className="break-words font-bold text-ink">{j.subject}</p>
                <p className="text-xs text-muted">{formatDate(j.createdAt)} · {AUDIENCE[j.audience]}{head && j.sender ? ` · ${j.sender.name}` : ''}</p>
              </div>
              <div className="flex items-center gap-3">
                <span className="text-sm text-ink">{j.channel === 'zimbra' ? `${STATUS.opened} · ${j.total} alıcı` : `${STATUS[j.status]} · ${j.sent}/${j.total}${j.failed ? ` · ${j.failed} başarısız` : ''}`}</span>
                <button type="button" className="btn-ghost btn-sm" onClick={() => setOpen(j._id)}>Ayrıntı</button>
              </div>
            </li>
          ))}
        </ul>
      )}
      {open && detail && (
        <Modal title={detail.job.subject} subtitle={detail.job.channel === 'zimbra' ? `Zimbra'da açıldı · ${detail.job.total} alıcı (gönderim Zimbra'da yapılır)` : `${STATUS[detail.job.status]} · ${detail.job.sent}/${detail.job.total} gönderildi`} onClose={() => setOpen(null)} wide>
          {detail.job.channel === 'zimbra' && <pre className="mb-3 whitespace-pre-wrap break-words rounded-2xl bg-soft p-3 font-sans text-sm text-ink">{detail.job.body}</pre>}
          <ul className="divide-y divide-line text-sm" data-messages>
            {detail.messages.map((m) => (
              <li key={m._id} data-message-status={m.status} className="flex flex-wrap justify-between gap-2 py-2">
                <span className="text-ink">{m.name}{m.studentNo ? ` (${m.studentNo})` : ''}</span>
                {m.status !== 'opened' && <span className={m.status === 'failed' ? 'font-bold text-red-700' : 'text-ink'}>{STATUS[m.status]}{m.error ? ` – ${m.error}` : ''}{m.attempts > 1 ? ` · ${m.attempts} deneme` : ''}</span>}
              </li>
            ))}
          </ul>
        </Modal>
      )}
    </section>
  );
}

function Templates() {
  const [data, setData] = useState(null);
  const [edit, setEdit] = useState(null);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const load = useCallback(() => api('/admin/mail/templates').then(setData).catch((e) => setError(e.message)), []);
  useEffect(() => { load(); }, [load]);
  const save = async (e) => {
    e.preventDefault();
    setError('');
    const { _id, name, subject, body, audience, active } = edit;
    try {
      await api(_id ? `/admin/mail/templates/${_id}` : '/admin/mail/templates', { method: _id ? 'PUT' : 'POST', body: { name, subject, body, audience, ...(_id ? { active } : {}) } });
      setEdit(null);
      setNotice('Şablon kaydedildi.');
      load();
    } catch (err) {
      setError(err.message);
    }
  };
  if (!data) return error ? <Alert>{error}</Alert> : <Spinner />;
  return (
    <section className="card p-4" aria-label="Şablonlar">
      <Alert kind="success" onClose={() => setNotice('')}>{notice}</Alert>
      {!edit && <Alert onClose={() => setError('')}>{error}</Alert>}
      <div className="mb-3 flex justify-end"><button type="button" className="btn-primary btn-sm" onClick={() => setEdit({ name: '', subject: '', body: '', audience: 'students', active: true })}><Icon name="plus" size={15} /> Yeni şablon</button></div>
      <ul className="divide-y divide-line">
        {data.templates.map((t) => (
          <li key={t._id} data-template={t.key || t._id} className="flex flex-wrap items-center justify-between gap-2 py-2">
            <div className="min-w-0"><p className="font-bold text-ink">{t.name}{!t.active && <span className="ml-2 text-xs font-normal text-muted">(kullanım dışı)</span>}</p><p className="text-xs text-muted">{t.audience === 'advisors' ? 'Danışmanlara' : 'Öğrencilere'} · {t.subject}</p></div>
            <button type="button" className="btn-ghost btn-sm" onClick={() => setEdit({ ...t })}><Icon name="edit" size={15} /> Düzenle</button>
          </li>
        ))}
      </ul>
      {edit && (
        <Modal title={edit._id ? 'Şablonu düzenle' : 'Yeni şablon'} onClose={() => setEdit(null)} wide keepOnBackdrop>
          <form onSubmit={save} className="space-y-3">
            <Alert onClose={() => setError('')}>{error}</Alert>
            <Field label="Şablon adı"><input className="input" required maxLength={80} value={edit.name} onChange={(e) => setEdit({ ...edit, name: e.target.value })} /></Field>
            <Field label="Kime"><select className="input" value={edit.audience} onChange={(e) => setEdit({ ...edit, audience: e.target.value })}><option value="students">Öğrencilere</option><option value="advisors">Danışmanlara</option></select></Field>
            <Field label="Konu"><input className="input" required maxLength={200} value={edit.subject} onChange={(e) => setEdit({ ...edit, subject: e.target.value })} /></Field>
            <Field label="Metin"><textarea className="input min-h-48" required maxLength={5000} value={edit.body} onChange={(e) => setEdit({ ...edit, body: e.target.value })} /></Field>
            <p className="text-xs text-muted">Değişkenler: {Object.keys(data.variables).map((k) => <code key={k} className="mr-2 rounded bg-soft px-1">{`{{${k}}}`}</code>)} Bilinmeyen değişken kaydedilmez.</p>
            {edit._id && <label className="flex items-center gap-2 text-sm text-ink"><input type="checkbox" className="accent-su-blue" checked={edit.active} onChange={(e) => setEdit({ ...edit, active: e.target.checked })} /> Kullanımda (kapatılırsa listede görünmez; silinmez)</label>}
            <div className="flex justify-end gap-2"><button type="button" className="btn-ghost" onClick={() => setEdit(null)}>Vazgeç</button><button className="btn-primary">Kaydet</button></div>
          </form>
        </Modal>
      )}
    </section>
  );
}

// Ayarlar (Adım 59): bölümün Zimbra web adresi. ÖDO e-posta göndermez; SMTP ayarı yok.
function Settings() {
  const [f, setF] = useState(null);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [me, setMe] = useState('');
  useEffect(() => {
    api('/admin/mail/settings').then(setF).catch((e) => setError(e.message));
    api('/admin/mail/context').then((c) => setMe(c.senderEmail)).catch(() => {});
  }, []);
  if (!f) return error ? <Alert>{error}</Alert> : <Spinner />;
  const save = async (e) => {
    e.preventDefault();
    setError('');
    setNotice('');
    try {
      setF(await api('/admin/mail/settings/zimbra', { method: 'PUT', body: { zimbraUrl: f.zimbraUrl } }));
      setNotice('Zimbra adresi kaydedildi.');
    } catch (err) {
      setError(err.message);
    }
  };
  const tryUrl = `${String(f.zimbraUrl).replace(/\/$/, '')}/?view=compose&to=${encodeURIComponent(me)}&subject=${encodeURIComponent('ÖDO Zimbra denemesi')}&body=${encodeURIComponent('Bu ileti ÖDO\'nun Zimbra bağlantısını denemek için açıldı. Türkçe karakterler: ç ğ ı ö ş ü Ç Ğ İ Ö Ş Ü')}`;
  return (
    <form className="card space-y-4 p-4" aria-label="E-posta ayarları" onSubmit={save} data-zimbra-settings>
      <Alert onClose={() => setError('')}>{error}</Alert>
      <Alert kind="success" onClose={() => setNotice('')}>{notice}</Alert>
      <p className="text-sm text-body">ÖDO e-posta göndermez. "Zimbra'da aç" düğmesi iletiyi bu adresteki Zimbra'da hazır açar; gönderim Zimbra'da yapılır.</p>
      <Field label="Zimbra web adresi" hint={`Varsayılan: ${f.zimbraDefault}`}><input className="input" type="url" maxLength={200} value={f.zimbraUrl} onChange={(e) => setF({ ...f, zimbraUrl: e.target.value })} data-zimbra-url /></Field>
      <div className="flex flex-wrap justify-end gap-2">
        <a className="btn-ghost" href={tryUrl} target="_blank" rel="noopener noreferrer"><Icon name="send" size={16} /> Zimbra'da dene (kendime)</a>
        <button className="btn-primary">Kaydet</button>
      </div>
    </form>
  );
}

export default function Mail({ head = false }) {
  const location = useLocation();
  const preset = location.state?.mail || null;
  const [tab, setTab] = useState('compose');
  const tabs = [['compose', 'Yeni E-posta'], ['sent', 'Gönderilenler'], ...(head ? [['templates', 'Şablonlar'], ['settings', 'Ayarlar']] : [])];
  return (
    <div className="mx-auto max-w-6xl">
      <h1>E-posta</h1>
      <p className="mb-3 text-sm text-muted">{head ? 'Bölümünüzün öğrencilerine ve danışmanlarına ileti hazırlayın; ileti Zimbra\'da açılır ve oradan gönderilir.' : 'Öğrencilerinize ileti hazırlayın; ileti Zimbra\'da açılır ve oradan gönderilir.'}</p>
      <div className="mb-3"><KvkkExportNote /></div>
      <Tabs tabs={tabs} value={tab} onChange={setTab} />
      {tab === 'compose' && <Compose head={head} preset={preset} />}
      {tab === 'sent' && <Sent head={head} highlight={null} />}
      {tab === 'templates' && head && <Templates />}
      {tab === 'settings' && head && <Settings />}
    </div>
  );
}
