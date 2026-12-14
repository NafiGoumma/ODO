// Danışman: görüşme düzenleme formu ve öğrenci penceresi parçaları
import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { api } from '../../api/client';
import { enrollmentText, label, useDictionary } from '../../api/dictionary';
import { Alert, Field, Modal, Spinner, formatShortDate } from '../../components/ui';
import Combo from '../../components/Combo';
import DateField from '../../components/DateField';
import { fromCampusInput, toCampusInput } from './campus';
import { FormFields, OnlineFields, actionsBody, actionsFrom, isHttpsUrl } from '../../components/MeetingFields';

// Pencere içindeki bölüm: yumuşak başlıklı kutu
export function Panel({ title, action, label: name, children }) {
  return (
    <section className="overflow-hidden rounded-2xl border border-line" aria-label={name || title}>
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-line bg-soft px-4 py-2">
        <h3 className="text-sm font-bold text-ink">{title}</h3>
        {action}
      </div>
      {children}
    </section>
  );
}

/* ───────── Görüşmeler ───────── */
export function MeetingForm({ initial, dict, onClose, onSaved, preset = {} }) {
  const A = dict?.advising;
  const [f, setF] = useState(() => ({
    scheduledAt: toCampusInput(initial.scheduledAt),
    durationMin: initial.durationMin || 30,
    channel: initial.channel || 'in_person',
    subject: initial.title || '',
    description: initial.description || '',
    status: initial.status || 'scheduled',
    summary: initial.summary || '',
    privateNote: initial.privateNote || '',
    shared: initial.shared !== false,
    platform: initial.platform || '',
    meetingUrl: initial.meetingUrl || '',
    decisions: initial.decisions || '',
    actions: actionsFrom(initial.actions),
    nextMeetingAt: initial.nextMeetingAt ? toCampusInput(initial.nextMeetingAt) : '',
    ...preset,
  }));
  const patch = (p) => setF((x) => ({ ...x, ...p }));
  const online = f.channel === 'online';
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const submit = async (e) => {
    e.preventDefault();
    setBusy(true);
    setError('');
    if (online && !isHttpsUrl(f.meetingUrl)) { setBusy(false); setError('Görüşme bağlantısı https:// ile başlamalı.'); return; }
    if (online && f.status === 'done' && !f.summary.trim()) { setBusy(false); setError('Çevrim içi görüşmeyi "Yapıldı" olarak kaydetmeden önce görüşülen konuları yazın.'); return; }
    const body = {
      scheduledAt: fromCampusInput(f.scheduledAt).toISOString(), durationMin: Number(f.durationMin), channel: f.channel, status: f.status, description: f.description, summary: f.summary, privateNote: f.privateNote, shared: f.shared,
      decisions: f.decisions, actions: actionsBody(f.actions), nextMeetingAt: f.nextMeetingAt ? fromCampusInput(f.nextMeetingAt).toISOString() : null,
      ...(online ? { platform: f.platform || null, meetingUrl: f.meetingUrl } : {}),
    };
    // Konu değiştirilmediyse hazır konu kodu korunur
    if (f.subject.trim() !== (initial.title || '')) body.title = f.subject.trim();
    try {
      await api(`/advising/meetings/${initial._id}`, { method: 'PATCH', body });
      onSaved('Görüşme güncellendi.');
    } catch (err) {
      setError(err.message);
      setBusy(false);
    }
  };
  return (
    <Modal title="Görüşmeyi düzenle ve Görüşme Formu" onClose={onClose} wide keepOnBackdrop>
      <form onSubmit={submit} className="space-y-4">
        <Alert onClose={() => setError('')}>{error}</Alert>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Tarih ve saat"><DateField withTime required value={f.scheduledAt} onChange={(e) => setF({ ...f, scheduledAt: e.target.value })} /></Field>
          <Field label="Süre (dakika)"><input className="input" type="number" min="5" max="480" value={f.durationMin} onChange={(e) => setF({ ...f, durationMin: e.target.value })} /></Field>
          <Field label="Konu"><Combo options={Object.values(A?.meetingTopic || {})} maxLength={120} placeholder={A?.meetingTopic?.[initial.topic]} value={f.subject} onChange={(subject) => setF({ ...f, subject })} /></Field>
          <Field label="Kanal"><select className="input" value={f.channel} onChange={(e) => setF({ ...f, channel: e.target.value })}>{Object.entries(A?.meetingChannel || {}).map(([c, t]) => <option key={c} value={c}>{t}</option>)}</select></Field>
          <Field label="Durum"><select className="input" value={f.status} onChange={(e) => setF({ ...f, status: e.target.value })}>{Object.entries(A?.meetingStatus || {}).map(([c, t]) => <option key={c} value={c}>{t}</option>)}</select></Field>
          {online && <OnlineFields className="sm:col-span-2" value={f} onChange={patch} dict={dict} />}
          <div className="sm:col-span-2"><Field label="Açıklama" hint="Katılan öğrenciler görür"><textarea className="input min-h-16" maxLength={2000} value={f.description} onChange={(e) => setF({ ...f, description: e.target.value })} /></Field></div>
          <div className="sm:col-span-2">
            <h3 className="mb-2 text-base font-bold text-ink">Görüşme Formu</h3>
            <Field label={online ? 'Görüşülen konular (çevrim içi görüşmede zorunlu)' : 'Görüşülen konular'} hint={f.shared ? 'Öğrenci formu görür' : 'Form öğrenciye gösterilmez'}><textarea className="input min-h-20" maxLength={2000} value={f.summary} onChange={(e) => setF({ ...f, summary: e.target.value })} /></Field>
            <label className="mt-2 flex cursor-pointer items-center gap-2 text-sm text-body"><input type="checkbox" className="h-4 w-4 accent-su-blue" checked={f.shared} onChange={(e) => setF({ ...f, shared: e.target.checked })} /> Formu öğrenciyle paylaş</label>
          </div>
          <div className="sm:col-span-2"><FormFields value={f} onChange={patch} dict={dict} /></div>
          <div className="sm:col-span-2"><Field label="Danışman notu" hint="Öğrenci görmez. Bu not bölüm başkanınız tarafından görülebilir."><textarea className="input min-h-16" maxLength={2000} value={f.privateNote} onChange={(e) => setF({ ...f, privateNote: e.target.value })} /></Field></div>
        </div>
        {/* Düğmeler pencerenin altında sabit kalır */}
        <div className="sticky -bottom-5 z-10 -mx-5 -mb-5 flex justify-end gap-2 bg-soft px-5 py-3">
          <button type="button" className="btn-ghost" onClick={onClose}>Vazgeç</button>
          <button className="btn-primary" disabled={busy}>Kaydet</button>
        </div>
      </form>
    </Modal>
  );
}

/* ───────── Öğrenci penceresi için danışmanlık özeti ───────── */
// Öğrencinin bütün danışmanlarının görüşmeleri ve notları. Önceki danışmanların notları (özel notlar dâhil) yazanın adıyla
// görünür ve burada DEĞİŞTİRİLEMEZ; yalnızca kendi görüşmeleriniz Görüşmelerim sayfasından düzenlenir.
const SHOWN = 5;
export function StudentMeetings({ studentId }) {
  const dict = useDictionary();
  const A = dict?.advising;
  const [notes, setNotes] = useState(null);
  const [all, setAll] = useState(false);
  const [open, setOpen] = useState(null);
  useEffect(() => {
    api(`/danisman/students/${studentId}/notes`)
      .then((r) => setNotes(r.notes))
      .catch(() => setNotes([]));
  }, [studentId]);
  const shown = notes ? (all ? notes : notes.slice(0, SHOWN)) : [];
  return (
    <Panel title="Görüşmeler ve Notlar">
      {!notes ? <div className="px-4"><Spinner /></div> : notes.length === 0 ? <p className="px-4 py-3 text-sm text-muted">Görüşme kaydı yok</p> : (
        <ul className="divide-y divide-line text-sm" data-notes>
          {shown.map((m) => {
            const expanded = open === m._id;
            const hasText = Boolean(m.summary || m.privateNote);
            return (
              <li key={m._id} data-note={m._id} className="px-4 py-2">
                <button type="button" className="block w-full cursor-pointer text-left" aria-expanded={expanded} disabled={!hasText} onClick={() => setOpen(expanded ? null : m._id)}>
                  <span className="block break-words font-bold text-ink">{m.title || label(A?.meetingTopic, m.topic)}</span>
                  <span className="block text-xs text-muted">{formatShortDate(m.scheduledAt)} · {label(A?.meetingStatus, m.status)} · {m.own ? 'Siz' : m.author.name}{!m.own && ' (önceki danışman)'}</span>
                </button>
                {expanded && (
                  <div className="mt-2 space-y-2 rounded-2xl bg-soft px-3 py-2 text-body">
                    {m.summary && <p className="break-words"><b className="text-ink">Görüşme özeti:</b> {m.summary}</p>}
                    {m.privateNote && <p className="break-words"><b className="text-ink">Danışman notu</b> <span className="text-xs text-muted">(öğrenci görmez; bölüm başkanı görebilir)</span><br />{m.privateNote}</p>}
                    <p className="text-xs text-muted">Notu yazan: {m.author.name}{!m.own && ' · yalnızca görüntülenebilir'}</p>
                  </div>
                )}
              </li>
            );
          })}
        </ul>
      )}
      {notes && notes.length > SHOWN && (
        <div className="border-t border-line px-4 py-2"><button type="button" className="btn-ghost btn-sm" onClick={() => setAll((v) => !v)}>{all ? 'Daha az göster' : `Tümünü göster (${notes.length})`}</button></div>
      )}
      <div className="border-t border-line px-4 py-3">
        <Link className="btn-ghost btn-sm" to={`/danisman/gorusmeler?ogrenci=${studentId}`}>+ Planla</Link>
      </div>
    </Panel>
  );
}

export function AssignmentHistory({ assignments = [] }) {
  if (!assignments.length) return null;
  return (
    <Panel title="Danışman geçmişi">
      <ul className="divide-y divide-line text-sm">
        {assignments.map((a) => (
          <li key={a._id} className="flex flex-wrap justify-between gap-2 px-4 py-2">
            <span className="font-bold text-ink">{a.advisorId?.name || 'Silinmiş hesap'}{a.status === 'active' && <span className="ml-2 text-xs font-semibold text-muted">Etkin</span>}</span>
            <span className="text-xs text-muted">{formatShortDate(a.validFrom)} – {a.validTo ? formatShortDate(a.validTo) : 'bugün'}{a.assignmentReason ? ` · ${a.assignmentReason}` : ''}</span>
          </li>
        ))}
      </ul>
    </Panel>
  );
}

/* ───────── Akademik durum (P8): resmî kaynaktan içe aktarılan dönem kayıtları, yalnızca bilgi amaçlı ───────── */
export function AcademicPanel({ academic = [] }) {
  const dict = useDictionary();
  if (!academic.length) return null;
  // AKTS yalnızca kaynak gönderiyorsa gösterilir
  const hasEcts = academic.some((a) => a.ectsCompleted !== undefined || a.ectsTerm !== undefined);
  return (
    <Panel title="Akademik durum">
      <div className="overflow-x-auto" tabIndex={0} role="group" aria-label="Akademik durum tablosu">
        <table className="w-full min-w-[520px] text-sm">
          <thead>
            <tr className="text-left text-xs text-muted">
              <th className="px-4 py-2 font-bold">Dönem</th><th className="px-4 py-2 font-bold">Durum</th><th className="px-4 py-2 font-bold">GNO</th>{hasEcts && <th className="px-4 py-2 font-bold">AKTS (toplam / dönem)</th>}<th className="px-4 py-2 font-bold">Kaynak</th>
            </tr>
          </thead>
          <tbody>
            {academic.map((a) => (
              <tr key={a._id} className="border-t border-line">
                <td className="px-4 py-2 font-bold text-ink">{a.term}</td>
                <td className="px-4 py-2 text-body">{enrollmentText(dict, a) || '—'}</td>
                <td className="px-4 py-2 tabular-nums text-ink">{a.gpa?.toFixed(2) ?? '—'}</td>
                {hasEcts && <td className="px-4 py-2 tabular-nums text-body">{a.ectsCompleted ?? '—'} / {a.ectsTerm ?? '—'}</td>}
                <td className="px-4 py-2 text-xs text-muted">{a.sourceSystem} · {formatShortDate(a.syncedAt)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="border-t border-line px-4 py-2 text-xs text-muted">Bilgi amaçlıdır; sistemde bu verilere dayalı otomatik karar verilmez.</p>
    </Panel>
  );
}
