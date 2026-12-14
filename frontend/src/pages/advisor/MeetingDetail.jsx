// Tek görüşmenin sayfası (/danisman/gorusmeler/:id): solda tarih ve işlemler, sağda bilgiler ve katılımcılar.
import { useCallback, useEffect, useState } from 'react';
import { useParams } from 'react-router-dom';
import { api } from '../../api/client';
import { label, useDictionary } from '../../api/dictionary';
import { Alert, Avatar, Spinner } from '../../components/ui';
import Icon from '../../components/icons';
import { BackLink, DateTile, Datum, State, TimePill } from '../../components/design';
import { MeetingForm } from './AdvisorWorkspace';
import { STATE_ICON, campusLongDate, campusTime, campusToday, subjectOf } from './campus';
import { fetchFile, saveFile } from './files';

export default function MeetingDetail({ renderStudent }) {
  const { id } = useParams();
  const dict = useDictionary();
  const A = dict?.advising;
  const [meeting, setMeeting] = useState(null);
  const [error, setError] = useState('');
  const [done, setDone] = useState('');
  const [editing, setEditing] = useState(false); // false | true | { status: 'done' } (formla birlikte "Yapıldı")
  const [confirmCancel, setConfirmCancel] = useState(false);
  const [openId, setOpenId] = useState(null);
  const [busy, setBusy] = useState(false);

  const load = useCallback(() => api(`/advising/meetings/${id}`).then((r) => setMeeting(r.meeting)).catch((e) => setError(e.message)), [id]);
  useEffect(() => {
    setMeeting(null);
    setError('');
    load();
  }, [load]);

  const setStatus = async (status, text) => {
    setBusy(true);
    setError('');
    try {
      await api(`/advising/meetings/${id}`, { method: 'PATCH', body: { status } });
      setDone(text);
      setConfirmCancel(false);
      await load();
    } catch (e) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  };

  const printForm = async () => {
    setError('');
    try {
      saveFile(await fetchFile(`/advising/meetings/${id}/form.pdf`));
    } catch (e) {
      setError(e.message);
    }
  };
  // Çevrim içi görüşme formsuz "Yapıldı" olamaz: düğme formu açar
  const markDone = () => (meeting.channel === 'online' && !meeting.summary ? setEditing({ status: 'done' }) : setStatus('done', 'Görüşme yapıldı olarak işaretlendi.'));

  const back = <BackLink to="/danisman/gorusmeler">Görüşmelerim</BackLink>;
  if (!meeting) return <div className="mx-auto max-w-5xl">{back}{error ? <Alert>{error}</Alert> : <Spinner />}</div>;
  const today = meeting.status === 'scheduled' && campusToday(meeting.scheduledAt) === campusToday();

  return (
    <div className="mx-auto max-w-5xl">
      {back}
      <h1>Görüşme: {subjectOf(meeting, A)}</h1>
      <Alert kind="success" onClose={() => setDone('')}>{done}</Alert>
      <Alert onClose={() => setError('')}>{error}</Alert>

      <div className="grid grid-cols-1 items-start gap-4 lg:grid-cols-[18rem_minmax(0,1fr)]">
        <section className="card flex flex-col items-center gap-2 p-4 text-center" aria-label="Görüşme zamanı ve işlemleri">
          <DateTile at={meeting.scheduledAt} large />
          <p className="font-display text-2xl font-extrabold tabular-nums text-ink">{campusTime(meeting.scheduledAt)}</p>
          <p className="text-sm text-muted">{campusLongDate(meeting.scheduledAt)} · {label(A?.meetingChannel, meeting.channel)} · {meeting.durationMin} dk</p>
          {today && <TimePill soon>Bugün</TimePill>}
          <div className="mt-2 flex w-full flex-col gap-2">
            {meeting.status === 'scheduled' && !confirmCancel && (
              <button type="button" className="btn-primary" disabled={busy} onClick={markDone}><Icon name="check" size={16} /> Yapıldı olarak işaretle</button>
            )}
            {!confirmCancel && <button type="button" className="btn-ghost" onClick={() => setEditing(true)}><Icon name="edit" size={17} /> Düzenle / Görüşme Formu</button>}
            {!confirmCancel && <button type="button" className="btn-ghost" onClick={printForm}><Icon name="pdf" size={17} /> Görüşme Formu (PDF)</button>}
            {meeting.status === 'scheduled' && !confirmCancel && (
              <button type="button" className="btn-danger" disabled={busy} onClick={() => setConfirmCancel(true)}><Icon name="xCircle" size={17} /> Görüşmeyi iptal et</button>
            )}
            {confirmCancel && (
              <>
                <p className="text-sm font-bold text-ink">Görüşme iptal edilsin mi? Kayıt silinmez.</p>
                <button type="button" className="btn-danger" disabled={busy} onClick={() => setStatus('cancelled', 'Görüşme iptal edildi.')}>Evet, iptal et</button>
                <button type="button" className="btn-ghost" disabled={busy} onClick={() => setConfirmCancel(false)}>Vazgeç</button>
              </>
            )}
          </div>
        </section>

        <div className="min-w-0 space-y-4">
          <section className="card p-5" aria-label="Görüşme bilgileri">
            <h2 className="mb-3 text-lg font-bold text-ink">Görüşme Detayları</h2>
            <dl className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <Datum name="Görüşme konusu">{subjectOf(meeting, A)}</Datum>
              <Datum name="Görüşme durumu"><State icon={STATE_ICON[meeting.status]} warn={meeting.status === 'no_show'}>{label(A?.meetingStatus, meeting.status)}</State></Datum>
              <Datum name="Talep eden">{label(A?.requestedBy, meeting.requestedBy)}</Datum>
              <Datum name="Paylaşım">{meeting.share === 'none' ? '—' : label(A?.shareState, meeting.share)}</Datum>
              {meeting.channel === 'online' && <Datum name="Platform">{label(A?.meetingPlatform, meeting.platform) || '—'}</Datum>}
              {meeting.channel === 'online' && (
                <Datum name="Görüşme bağlantısı">{meeting.meetingUrl ? <a className="break-all font-semibold text-su-blue underline" href={meeting.meetingUrl} target="_blank" rel="noopener noreferrer" data-meeting-link>Görüşmeye katıl</a> : 'Eklenmedi'}</Datum>
              )}
              {meeting.description && <Datum name="Açıklama" wide><span className="whitespace-pre-line">{meeting.description}</span></Datum>}
              {meeting.summary && <Datum name={meeting.shared === false ? 'Görüşülen konular (öğrenciyle paylaşılmadı)' : 'Görüşülen konular (öğrenci görür)'} wide><span className="whitespace-pre-line">{meeting.summary}</span></Datum>}
              {meeting.decisions && <Datum name="Alınan kararlar" wide><span className="whitespace-pre-line">{meeting.decisions}</span></Datum>}
              {meeting.actions?.length > 0 && (
                <Datum name="Yapılacaklar" wide>
                  <ul className="list-disc space-y-1 pl-5" data-actions>
                    {meeting.actions.map((a, i) => <li key={i}>{a.task} <span className="text-muted">· {label(A?.actionOwner, a.owner)}{a.due ? ` · ${campusLongDate(a.due)}` : ''}</span></li>)}
                  </ul>
                </Datum>
              )}
              {meeting.nextMeetingAt && <Datum name="Sonraki görüşme">{campusLongDate(meeting.nextMeetingAt)} {campusTime(meeting.nextMeetingAt)}</Datum>}
              {meeting.privateNote && <Datum name="Danışman notu (öğrenci görmez; bölüm başkanı görebilir)" wide><span className="whitespace-pre-line">{meeting.privateNote}</span></Datum>}
            </dl>
          </section>

          <section className="card p-5" aria-label="Katılan öğrenciler">
            <h2 className="mb-1 text-lg font-bold text-ink">{meeting.studentIds.length > 1 ? 'Katılan öğrenciler' : 'Öğrenci'}</h2>
            <ul className="divide-y divide-line">
              {meeting.studentIds.map((s) => (
                <li key={s._id} className="flex flex-wrap items-center gap-3 py-3">
                  <Avatar userId={s._id} name={s.name} size="md" />
                  <div className="min-w-[10rem] flex-1">
                    <p className="font-bold text-ink">{s.name}</p>
                    <p className="break-words text-sm text-muted">{[s.studentNo, s.classYear && `${s.classYear}. sınıf`, s.email].filter(Boolean).join(' · ')}</p>
                  </div>
                  <button type="button" className="btn-ghost btn-sm" onClick={() => setOpenId(s._id)}><Icon name="user" size={16} /> Öğrenci profili</button>
                </li>
              ))}
            </ul>
          </section>
        </div>
      </div>

      {editing && <MeetingForm initial={meeting} preset={editing === true ? {} : editing} dict={dict} onClose={() => setEditing(false)} onSaved={(text) => { setEditing(false); setDone(text); load(); }} />}
      {openId && renderStudent(openId, () => setOpenId(null), load)}
    </div>
  );
}
