// Görüşme talebi sayfası (/danisman/gorusme-talepleri/:id): solda öğrenci ve talep, sağda yanıt formu.
import { useCallback, useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { api } from '../../api/client';
import { label, useDictionary } from '../../api/dictionary';
import { Alert, Avatar, Field, Spinner } from '../../components/ui';
import Icon from '../../components/icons';
import { BackLink, Datum, State } from '../../components/design';
import { STATE_ICON, campusDate, campusDateTime, campusToday, fromCampusInput, toCampusInput } from './campus';
import DateField from '../../components/DateField';
import { OnlineFields, isHttpsUrl } from '../../components/MeetingFields';

// Öğrencinin önerdiği zaman; geçmişse ya da yoksa yarın 10:00 (kampüs saati)
const suggestion = (proposedAt) => {
  if (proposedAt && new Date(proposedAt) > new Date()) return toCampusInput(proposedAt);
  return `${campusToday(Date.now() + 86400000)}T10:00`;
};

export default function MeetingRequestDetail({ renderStudent }) {
  const { id } = useParams();
  const dict = useDictionary();
  const A = dict?.advising;
  const [request, setRequest] = useState(null);
  const [form, setForm] = useState({ scheduledAt: '', durationMin: 30, channel: 'in_person', platform: '', meetingUrl: '', note: '' });
  const [error, setError] = useState('');
  const [done, setDone] = useState('');
  const [busy, setBusy] = useState(false);
  const [openId, setOpenId] = useState(null);

  const load = useCallback(() => api(`/advising/meeting-requests/${id}`)
    .then((r) => {
      setRequest(r.request);
      setForm((f) => ({ ...f, scheduledAt: suggestion(r.request.proposedAt), channel: r.request.channel || 'in_person' }));
    })
    .catch((e) => setError(e.message)), [id]);
  useEffect(() => {
    setRequest(null);
    setError('');
    load();
  }, [load]);

  const decide = async (path, body, text) => {
    setBusy(true);
    setError('');
    try {
      await api(`/advising/meeting-requests/${id}/${path}`, { method: 'POST', body });
      setDone(text);
    } catch (e) {
      setError(e.message);
    }
    await load();
    setBusy(false);
  };
  const approve = (e) => {
    e.preventDefault();
    if (form.channel === 'online' && !isHttpsUrl(form.meetingUrl)) { setError('Görüşme bağlantısı https:// ile başlamalı.'); return; }
    decide('approve', { scheduledAt: fromCampusInput(form.scheduledAt).toISOString(), durationMin: Number(form.durationMin), channel: form.channel, ...(form.channel === 'online' ? { platform: form.platform || undefined, meetingUrl: form.meetingUrl || undefined } : {}), note: form.note || undefined }, 'Talep onaylandı ve görüşme planlandı. Öğrenciye bildirim gönderildi.');
  };
  const reject = () => decide('reject', { note: form.note || undefined }, 'Talep reddedildi. Öğrenciye bildirim gönderildi.');

  const back = <BackLink to="/danisman">Anasayfa</BackLink>;
  if (!request) return <div className="mx-auto max-w-5xl">{back}{error ? <Alert>{error}</Alert> : <Spinner />}</div>;
  const s = request.studentId;
  const pending = request.status === 'pending';

  const student = (
    <section className="card flex flex-col items-center gap-1.5 p-5 text-center" aria-label="Öğrenci">
      <Avatar userId={s._id} name={s.name} size="lg" />
      <p className="font-display text-lg font-extrabold text-ink">{s.name}</p>
      <p className="break-words text-sm text-muted">{[s.studentNo, s.department?.name, s.classYear && `${s.classYear}. sınıf`].filter(Boolean).join(' · ')}</p>
      {s.email && <p className="break-all text-sm text-muted">{s.email}</p>}
      <button type="button" className="btn-ghost btn-sm mt-1" onClick={() => setOpenId(s._id)}><Icon name="user" size={16} /> Öğrenci profili</button>
    </section>
  );

  const details = (
    <section className="card p-5" aria-label="Talep bilgileri">
      <h2 className="mb-3 text-lg font-bold text-ink">Talep Bilgileri</h2>
      <dl className={`grid grid-cols-1 gap-4 ${pending ? '' : 'sm:grid-cols-2'}`}>
        <Datum name="Konu">{request.subject || label(A?.meetingTopic, request.topic)}</Datum>
        <Datum name="Talep durumu"><State icon={STATE_ICON[request.status]}>{label(A?.meetingRequestStatus, request.status)}</State></Datum>
        <Datum name="İstenen görüşme şekli">{label(A?.meetingChannel, request.channel || 'in_person')}</Datum>
        <Datum name="Öğrencinin önerdiği zaman">{request.proposedAt ? campusDateTime(request.proposedAt) : 'Belirtilmedi'}</Datum>
        <Datum name="Talep tarihi">{campusDate(request.createdAt)}</Datum>
        <Datum name="Talep nedeni" wide={!pending}><span className="whitespace-pre-line">{request.reason || 'Belirtilmedi'}</span></Datum>
        {request.decidedAt && <Datum name="Karar tarihi">{campusDateTime(request.decidedAt)}</Datum>}
        {request.decisionNote && <Datum name="Yanıt notunuz" wide={!pending}><span className="whitespace-pre-line">{request.decisionNote}</span></Datum>}
      </dl>
      {request.meetingId && <Link to={`/danisman/gorusmeler/${request.meetingId}`} className="btn-primary mt-4">Görüşme Detayları <Icon name="arrowRight" size={15} /></Link>}
    </section>
  );

  return (
    <div className="mx-auto max-w-5xl">
      {back}
      <h1>Görüşme Talebi</h1>
      <Alert kind="success" onClose={() => setDone('')}>{done}</Alert>
      <Alert onClose={() => setError('')}>{error}</Alert>

      <div className="grid grid-cols-1 items-start gap-4 lg:grid-cols-[22rem_minmax(0,1fr)]">
        <div className="min-w-0 space-y-4">
          {student}
          {pending && details}
        </div>
        {pending ? (
          <form onSubmit={approve} className="card p-5" aria-label="Talebi yanıtla">
            <h2 className="mb-3 text-lg font-bold text-ink">Talebi yanıtla</h2>
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
              <Field label="Tarih ve saat"><DateField withTime required min={campusToday()} value={form.scheduledAt} onChange={(e) => setForm({ ...form, scheduledAt: e.target.value })} /></Field>
              <Field label="Süre (dakika)"><input className="input" type="number" min="5" max="480" required value={form.durationMin} onChange={(e) => setForm({ ...form, durationMin: e.target.value })} /></Field>
              <Field label="Kanal"><select className="input" value={form.channel} onChange={(e) => setForm({ ...form, channel: e.target.value })}>{Object.entries(A?.meetingChannel || {}).map(([c, t]) => <option key={c} value={c}>{t}</option>)}</select></Field>
              {form.channel === 'online' && <OnlineFields className="sm:col-span-3" value={form} onChange={(p) => setForm({ ...form, ...p })} dict={dict} />}
              <div className="sm:col-span-3"><Field label="Öğrenciye not (isteğe bağlı)"><textarea className="input min-h-24" maxLength={500} value={form.note} onChange={(e) => setForm({ ...form, note: e.target.value })} /></Field></div>
            </div>
            <div className="mt-4 flex flex-wrap-reverse justify-between gap-2 border-t border-line pt-4">
              <button type="button" className="btn-danger" disabled={busy} onClick={reject}><Icon name="xCircle" size={17} /> Reddet</button>
              <button className="btn-primary" disabled={busy}><Icon name="check" size={16} /> Onayla ve görüşme oluştur</button>
            </div>
          </form>
        ) : details}
      </div>
      {openId && renderStudent(openId, () => setOpenId(null), load)}
    </div>
  );
}
