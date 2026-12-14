// Bölüm başkanı "Dönemler" (Faz 10, Adım 43; Adım 51–53): akademik dönemler, tarih düzeltme (ders kayıt haftası dahil),
// elle dönem geçişi. Etkin dönemin ilerlemesi (hafta, kalan gün) ve her dönemin bölüm özeti; dönem satırından Dönem Arşivi.
// Bitmeden yapılan geçiş için dönem adı yazılır; böyle bir geçiş 7 gün içinde geri alınabilir.
import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { api } from '../../api/client';
import { Alert, ConfirmDialog, Field, Modal, Spinner } from '../../components/ui';
import Icon from '../../components/icons';
import DateField from '../../components/DateField';
import { formatCount } from '../../components/enterprise';
import { campusDate } from '../advisor/campus';

const STATUS = { planned: 'Planlandı', active: 'Etkin', closed: 'Kapandı', cancelled: 'İptal edildi' };
const TYPES = [['guz', 'Güz'], ['bahar', 'Bahar'], ['yaz', 'Yaz']];
const tr = (ymd) => (ymd ? ymd.split('-').reverse().join('.') : '—');
const DAY = 86400000;
const at = (ymd) => new Date(`${ymd}T00:00:00+03:00`).getTime();
const todayYmd = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Istanbul' }).format(new Date());

// Etkin dönemin ilerlemesi (İstanbul günleriyle)
function progressOf(t) {
  const today = at(todayYmd());
  const start = at(t.start);
  const end = at(t.end);
  const totalDays = Math.round((end - start) / DAY) + 1;
  const passed = Math.min(totalDays, Math.max(0, Math.round((today - start) / DAY) + 1));
  return {
    week: Math.max(1, Math.ceil(passed / 7)), weeks: Math.ceil(totalDays / 7), left: Math.max(0, Math.round((end - today) / DAY)),
    percent: Math.round((passed / totalDays) * 100), registration: today >= start && today <= at(t.firstWeekEnd),
  };
}

function Summary({ s }) {
  if (!s) return null;
  const items = [['Görüşme', s.meetings, s.meetingsDone ? `${formatCount(s.meetingsDone)} yapıldı` : ''], ['Bilgi Formu', s.forms, 'gönderildi'], ['Belge', s.documents, ''], ['Mezun', s.graduates, '']];
  return (
    <dl className="mt-2 flex flex-wrap gap-2" data-term-summary>
      {items.map(([k, v, note]) => (
        <div key={k} className="rounded-xl bg-soft px-3 py-1.5 text-xs">
          <dt className="inline text-muted">{k}: </dt><dd className="inline font-bold tabular-nums text-ink">{formatCount(v)}{note && <span className="font-normal text-muted"> · {note}</span>}</dd>
        </div>
      ))}
    </dl>
  );
}

function ActiveCard({ t }) {
  const p = progressOf(t);
  return (
    <section className="card mb-4 p-4" aria-labelledby="etkin-donem" data-active-term>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <p className="text-xs font-bold uppercase tracking-wide text-muted">Etkin dönem</p>
          <h2 id="etkin-donem" className="text-xl font-extrabold text-ink">{t.name}</h2>
          <p className="text-sm text-body">{tr(t.start)} – {tr(t.end)}</p>
        </div>
        <div className="text-right">
          <p className="font-display text-2xl font-extrabold tabular-nums text-ink" data-week>{p.week}. hafta <span className="text-base font-bold text-muted">/ {p.weeks}</span></p>
          <p className="text-sm text-body" data-days-left>{p.left ? `Bitişe ${formatCount(p.left)} gün` : 'Son gün'}</p>
        </div>
      </div>
      <div className="mt-3 h-3 overflow-hidden rounded-full bg-soft" role="progressbar" aria-label={`${t.name} ilerlemesi`} aria-valuemin={0} aria-valuemax={100} aria-valuenow={p.percent} aria-valuetext={`%${p.percent}, ${p.week}. hafta`}>
        <div className="h-full rounded-full bg-su-navy" style={{ width: `${p.percent}%` }} />
      </div>
      {p.registration && <p className="mt-2 inline-flex items-center gap-1 rounded-full bg-tint px-3 py-1 text-xs font-bold text-ink"><Icon name="calendarCheck" size={14} /> Ders kayıt haftası ({tr(t.start)} – {tr(t.firstWeekEnd)})</p>}
      <Summary s={t.summary} />
    </section>
  );
}

function TransitionDialog({ active, next, onDone, onClose }) {
  const [typed, setTyped] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const left = progressOf(active).left;
  const early = left > 0;
  const go = async () => {
    setBusy(true);
    setError('');
    try {
      onDone(await api('/admin/terms/transition', { method: 'POST', body: { confirm: true, from: active.name, ...(early ? { typedName: typed.trim() } : {}) } }));
    } catch (e) {
      setError(e.message);
      setBusy(false);
    }
  };
  return (
    <Modal title={`${next.name} dönemine geçilsin mi?`} onClose={onClose} keepOnBackdrop
      footer={<><button type="button" className="btn-ghost" onClick={onClose}>Vazgeç</button><button type="button" className={early ? 'btn-danger' : 'btn-primary'} disabled={busy || (early && typed.trim() !== active.name)} onClick={go}>Evet, geç</button></>}>
      <div className="space-y-3 text-sm" data-transition-dialog>
        <Alert onClose={() => setError('')}>{error}</Alert>
        {early && (
          <p className="rounded-2xl border border-urgent/40 bg-urgent/5 px-3 py-2 font-bold text-urgent" data-early-warning>
            {active.name} {tr(active.end)} tarihinde bitiyor; {formatCount(left)} gün erken kapatıyorsunuz.
          </p>
        )}
        <p className="text-body">{active.name} kapanır ve bu dönemin görüşme kayıtları artık değiştirilemez. Danışmanların görüşme saatleri yeni döneme kopyalanır; öğrencilere bilgilerini kontrol etmeleri için bildirim gider.</p>
        {early && (
          <>
            <p className="text-body">Yanlışlıkla yapılırsa geçiş 7 gün içinde bu sayfadan geri alınabilir (gönderilen bildirimler geri alınamaz).</p>
            <Field label={`Onaylamak için dönem adını yazın: ${active.name}`}>
              <input className="input" value={typed} onChange={(e) => setTyped(e.target.value)} autoComplete="off" data-type-name />
            </Field>
          </>
        )}
      </div>
    </Modal>
  );
}

// Adım 55–56: yeni dönem. Akademik yıl sorulmaz: başlangıç tarihinden bulunur (Güz o yılın, Bahar ve Yaz bir önceki
// yılın akademik yılı). Tür seçilince tarihler, henüz olmayan ilk dönem için varsayılan takvimle önerilir (değiştirilebilir).
const CALENDAR = { guz: ['09-01', '01-31', 'Ağustos–Ekim', [8, 10]], bahar: ['02-01', '06-30', 'Ocak–Mart', [1, 3]], yaz: ['07-01', '08-31', 'Haziran–Ağustos', [6, 8]] };
const TYPE_LABEL = Object.fromEntries(TYPES);
const toTr = (ymd) => (ymd ? ymd.split('-').reverse().join('.') : '');
const plusDays = (ymd, n) => { const d = new Date(`${ymd}T12:00:00Z`); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };
export function termNameFor(type, start) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(start || '')) return '';
  const [y, m] = start.split('-').map(Number);
  const [lo, hi] = CALENDAR[type][3];
  if (m < lo || m > hi) return '';
  const year = type === 'guz' ? y : y - 1;
  return `${year}-${year + 1} ${TYPE_LABEL[type]}`;
}
function suggest(type, terms) {
  const taken = new Set(terms.filter((t) => t.status !== 'cancelled').map((t) => t.name));
  const today = todayYmd();
  const [s, e] = CALENDAR[type];
  for (let y = Number(today.slice(0, 4)); y < Number(today.slice(0, 4)) + 6; y++) {
    const start = `${y}-${s}`;
    if (start <= today || taken.has(termNameFor(type, start))) continue;
    const end = type === 'guz' ? `${y + 1}-${e}` : `${y}-${e}`;
    return { start, firstWeekEnd: plusDays(start, 6), end };
  }
  return { start: '', firstWeekEnd: '', end: '' };
}

function NewTermDialog({ terms, onDone, onClose }) {
  const [form, setForm] = useState(() => ({ type: 'guz', ...suggest('guz', terms) }));
  const [error, setError] = useState('');
  const name = termNameFor(form.type, form.start);
  const wrongMonth = /^\d{4}-\d{2}-\d{2}$/.test(form.start) && !name;
  const setType = (e) => setForm({ type: e.target.value, ...suggest(e.target.value, terms) });
  const set = (k) => (e) => setForm({ ...form, [k]: e.target.value });
  const save = async (e) => {
    e.preventDefault();
    setError('');
    try {
      onDone((await api('/admin/terms', { method: 'POST', body: form })).term);
    } catch (err) {
      setError(err.message);
    }
  };
  return (
    <Modal title="Yeni dönem ekle" subtitle="Dönem “Planlandı” olarak eklenir; başlangıcı gelince ya da dönem geçişiyle etkinleşir." onClose={onClose} keepOnBackdrop
      footer={<><button type="button" className="btn-ghost" onClick={onClose}>Vazgeç</button><button type="submit" form="yeni-donem" className="btn-primary" disabled={!name}>Ekle</button></>}>
      <form id="yeni-donem" onSubmit={save} className="space-y-3" data-new-term>
        <Alert onClose={() => setError('')}>{error}</Alert>
        <Field label="Dönem türü">
          <select className="input" value={form.type} onChange={setType}>{TYPES.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select>
        </Field>
        <Field label="Başlangıç" hint={`${TYPE_LABEL[form.type]} dönemi ${CALENDAR[form.type][2]} arasında başlar. Önerilen tarihleri akademik takvime göre değiştirebilirsiniz.`}>
          <DateField required value={form.start} onChange={set('start')} />
        </Field>
        <Field label="Ders kayıt haftasının son günü"><DateField required value={form.firstWeekEnd} onChange={set('firstWeekEnd')} /></Field>
        <Field label="Bitiş"><DateField required value={form.end} onChange={set('end')} /></Field>
        {name && <p className="rounded-2xl bg-soft px-3 py-2 text-sm text-body">Dönemin adı: <b data-new-term-name>{name}</b> · {toTr(form.start)} – {toTr(form.end)}</p>}
        {wrongMonth && <p className="text-sm font-bold text-urgent" role="alert" data-wrong-month>{TYPE_LABEL[form.type]} dönemi {CALENDAR[form.type][2]} arasında başlamalı.</p>}
      </form>
    </Modal>
  );
}

function CancelTermDialog({ term, onDone, onClose }) {
  const [reason, setReason] = useState('');
  const [error, setError] = useState('');
  const go = async () => {
    setError('');
    try {
      await api(`/admin/terms/${term._id}/cancel`, { method: 'POST', body: { reason } });
      onDone();
    } catch (err) {
      setError(err.message);
    }
  };
  return (
    <Modal title={`${term.name} iptal edilsin mi?`} onClose={onClose} keepOnBackdrop
      footer={<><button type="button" className="btn-ghost" onClick={onClose}>Vazgeç</button><button type="button" className="btn-danger" disabled={reason.trim().length < 5} onClick={go}>Dönemi iptal et</button></>}>
      <div className="space-y-3 text-sm">
        <Alert onClose={() => setError('')}>{error}</Alert>
        <p className="text-body">Dönem silinmez, “İptal edildi” olarak listede kalır; dönem geçişlerinde ve tarih denetimlerinde atlanır. Aynı dönem sonra yeniden eklenebilir.</p>
        <Field label="İptal nedeni"><input className="input" maxLength={300} value={reason} onChange={(e) => setReason(e.target.value)} data-cancel-term-reason /></Field>
      </div>
    </Modal>
  );
}

export default function Terms() {
  const [data, setData] = useState(null);
  const [edit, setEdit] = useState(null);
  const [moving, setMoving] = useState(false);
  const [undoing, setUndoing] = useState(false);
  const [adding, setAdding] = useState(false);
  const [cancelling, setCancelling] = useState(null);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const load = useCallback(() => api('/admin/terms').then(setData).catch((e) => setError(e.message)), []);
  useEffect(() => { load(); }, [load]);
  const terms = data?.terms;
  const active = terms?.find((t) => t.status === 'active');
  const next = terms?.filter((t) => t.status === 'planned').sort((a, b) => a.start.localeCompare(b.start))[0];

  const save = async (e) => {
    e.preventDefault();
    setError('');
    try {
      await api(`/admin/terms/${edit._id}`, { method: 'PUT', body: { start: edit.start, end: edit.end, firstWeekEnd: edit.firstWeekEnd } });
      setEdit(null);
      setNotice('Dönem tarihleri kaydedildi.');
      load();
    } catch (err) {
      setError(err.message);
    }
  };
  const moved = (r) => {
    setMoving(false);
    setNotice(r.activated ? `${r.closed} kapandı, ${r.activated} etkinleşti. ${r.officeHoursCopied} danışmanın görüşme saatleri kopyalandı; ${r.studentsNotified} öğrenciye bildirim gönderildi.` : 'Dönem zaten geçmiş; eksik adımlar tamamlandı.');
    load();
  };
  const undo = async () => {
    setError('');
    try {
      const r = await api('/admin/terms/undo', { method: 'POST', body: { confirm: true, term: data.undo.term } });
      setNotice(`Geçiş geri alındı: ${r.reopened} yeniden etkin, ${r.deactivated} yeniden planlandı.`);
      load();
    } catch (err) {
      setError(err.message);
    }
    setUndoing(false);
  };

  return (
    <div className="mx-auto max-w-5xl">
      <div className="mb-3 flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1>Dönemler</h1>
          <p className="text-sm text-muted">Akademik dönemler ve ders kayıt haftası. Bitmiş dönem kendiliğinden kapanır; kapanmış dönemin görüşme kayıtları değiştirilemez. Sayılar bölümünüzün öğrencileri içindir.</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <button type="button" className="btn-ghost" onClick={() => setAdding(true)} data-add-term><Icon name="plus" size={17} /> Yeni dönem ekle</button>
          {active && next && <button type="button" className="btn-primary" onClick={() => setMoving(true)}><Icon name="arrowRight" size={17} /> {next.name} dönemine geç</button>}
        </div>
      </div>
      <Alert onClose={() => setError('')}>{error}</Alert>
      <Alert kind="success" onClose={() => setNotice('')}>{notice}</Alert>
      {data?.undo && (
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-soon/50 bg-soon/10 px-4 py-3" data-undo>
          <p className="text-sm text-ink"><b>{data.undo.term}</b> bitiş tarihinden önce kapatıldı. Yanlışlıkla yapıldıysa <b>{campusDate(data.undo.until)}</b> tarihine kadar geri alabilirsiniz.</p>
          <button type="button" className="btn-ghost btn-sm" onClick={() => setUndoing(true)}><Icon name="undo" size={15} /> Geçişi geri al</button>
        </div>
      )}
      {!terms ? <Spinner /> : (
        <>
          {active && <ActiveCard t={active} />}
          <section className="card overflow-hidden" aria-label="Dönem listesi">
            <ul className="divide-y divide-line">
              {terms.map((t) => (
                <li key={t._id} className="flex flex-wrap items-center justify-between gap-2 px-4 py-3" data-term={t.name} data-term-status={t.status}>
                  <div className="min-w-0">
                    <p className="font-bold text-ink">{t.name} <span className={`ml-2 rounded-full px-2 py-0.5 text-xs ${t.status === 'active' ? 'bg-tint text-ink' : t.status === 'cancelled' ? 'bg-soft text-muted line-through' : 'bg-soft text-body'}`}>{STATUS[t.status]}</span>
                      {t.earlyClosed && <span className="ml-2 text-xs font-bold text-soon">erken kapatıldı</span>}
                      {t.manual && <span className="ml-2 text-xs text-muted">elle eklendi</span>}</p>
                    <p className="text-xs text-body">{tr(t.start)} – {tr(t.end)} · Ders kayıt haftası: {tr(t.start)} – {tr(t.firstWeekEnd)}</p>
                    {t.status === 'cancelled' && t.cancelReason && <p className="text-xs text-muted">İptal nedeni: {t.cancelReason}</p>}
                    {t.status !== 'active' && <Summary s={t.summary} />}
                  </div>
                  <div className="flex flex-wrap gap-2">
                    {t.status !== 'planned' && <Link to={`/admin/donemler/${t._id}`} className="btn-ghost btn-sm" data-open-archive><Icon name="history" size={15} /> {t.status === 'closed' ? 'Dönem Arşivi' : 'Dönem kayıtları'}</Link>}
                    {['planned', 'active'].includes(t.status) && <button type="button" className="btn-ghost btn-sm" onClick={() => setEdit({ ...t })}><Icon name="edit" size={15} /> Tarihleri düzelt</button>}
                    {t.status === 'planned' && t.start > todayYmd() && <button type="button" className="btn-ghost btn-sm" onClick={() => setCancelling(t)} data-cancel-term>İptal et</button>}
                  </div>
                </li>
              ))}
            </ul>
          </section>
        </>
      )}
      {edit && (
        <Modal title={`${edit.name} tarihleri`} subtitle="Üniversitenin akademik takvimine göre düzeltin." onClose={() => setEdit(null)} keepOnBackdrop
          footer={<><button type="button" className="btn-ghost" onClick={() => setEdit(null)}>Vazgeç</button><button type="submit" form="donem" className="btn-primary">Kaydet</button></>}>
          <form id="donem" onSubmit={save} className="space-y-3">
            <Field label="Başlangıç"><DateField required value={edit.start} onChange={(e) => setEdit({ ...edit, start: e.target.value })} /></Field>
            <Field label="Ders kayıt haftasının son günü"><DateField required value={edit.firstWeekEnd} onChange={(e) => setEdit({ ...edit, firstWeekEnd: e.target.value })} /></Field>
            <Field label="Bitiş"><DateField required value={edit.end} onChange={(e) => setEdit({ ...edit, end: e.target.value })} /></Field>
          </form>
        </Modal>
      )}
      {adding && <NewTermDialog terms={terms} onClose={() => setAdding(false)} onDone={(t) => { setAdding(false); setNotice(`${t.name} eklendi (Planlandı).`); load(); }} />}
      {cancelling && <CancelTermDialog term={cancelling} onClose={() => setCancelling(null)} onDone={() => { setNotice(`${cancelling.name} iptal edildi.`); setCancelling(null); load(); }} />}
      {moving && <TransitionDialog active={active} next={next} onDone={moved} onClose={() => setMoving(false)} />}
      {undoing && <ConfirmDialog title="Dönem geçişi geri alınsın mı?" confirmLabel="Geçişi geri al"
        message={`${data.undo.term} yeniden etkin olur ve görüşme kayıtları yeniden değiştirilebilir; ${data.undo.activeTerm} yeniden "Planlandı" olur. Kopyalanan görüşme saatleri kalır; gönderilmiş bildirimler geri alınamaz.`}
        onConfirm={undo} onClose={() => setUndoing(false)} />}
    </div>
  );
}
