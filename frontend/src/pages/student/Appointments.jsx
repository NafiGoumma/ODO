// Randevularım: öğrencinin bütün randevuları ve talepleri, yeni randevu talebi ve bekleyen talebi iptal.
// Bilerek sade: arama ve ek süzgeç yoktur.
import { useCallback, useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { api } from '../../api/client';
import { label, useDictionary } from '../../api/dictionary';
import { Alert, Field, Modal, Spinner } from '../../components/ui';
import Combo from '../../components/Combo';
import Icon from '../../components/icons';
import DateField from '../../components/DateField';
import { campusDate, campusTime } from '../advisor/campus';
import { Counters, DateTile, Fact, Notice, State } from '../../components/design';
import Remaining from './Remaining';

const REFRESH_MS = 60000;

const STATUS = {
  pending: ['Beklemede', 'pending'],
  approved: ['Onaylandı', 'checkCircle'],
  past: ['Geçmiş', 'history'],
  cancelled: ['İptal Edildi', 'xCircle'],
  rejected: ['Reddedildi', 'xCircle'],
};
const FILTERS = [['', 'Tümü'], ['pending', 'Beklemede'], ['approved', 'Onaylandı'], ['past', 'Geçmiş'], ['cancelled', 'İptal Edildi']];
// Geçmiş randevunun sonucu danışmanın kaydına göre yazılır
const OUTCOME = {
  done: 'Görüşme gerçekleşti. Kaydı Görüşmelerim sayfasındadır.',
  no_show: 'Görüşmeye katılım olmadı.',
  pending: 'Görüşmenin sonucu henüz kaydedilmedi.',
};

const Status = ({ status }) => <State icon={STATUS[status][1]}>{STATUS[status][0]}</State>;

function BookingDialog({ booking, onClose, onSent }) {
  const dict = useDictionary();
  const [form, setForm] = useState({ date: '', time: '', subject: '', reason: '', channel: 'in_person' });
  const [day, setDay] = useState(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const set = (key) => (e) => setForm((f) => ({ ...f, [key]: e.target.value }));
  const inRange = form.date >= booking.from && form.date <= booking.to;

  const loadSlots = useCallback((date) => api(`/advising/slots?date=${date}`), []);
  useEffect(() => {
    setDay(null);
    if (!inRange) return undefined;
    let current = true;
    loadSlots(form.date)
      .then((r) => { if (current) setDay(r); })
      .catch((e) => { if (current) setError(e.message); });
    return () => { current = false; };
  }, [form.date, inRange, loadSlots]);

  const submit = async (e) => {
    e.preventDefault();
    setBusy(true);
    setError('');
    try {
      await api('/advising/meeting-requests', {
        method: 'POST',
        body: { subject: form.subject.trim(), reason: form.reason.trim() || undefined, channel: form.channel, proposedAt: new Date(`${form.date}T${form.time}:00+03:00`).toISOString() },
      });
      onSent();
    } catch (err) {
      setError(err.message);
      // Saat bu arada dolmuş olabilir: liste yenilenir
      if (form.date) loadSlots(form.date).then((r) => { setDay(r); setForm((f) => (r.slots.includes(f.time) ? f : { ...f, time: '' })); }).catch(() => {});
      setBusy(false);
    }
  };

  return (
    <Modal title="Yeni Randevu Talebi" subtitle="Danışmanınızdan yeni bir görüşme talep ediniz." onClose={onClose} keepOnBackdrop
      footer={<><button type="button" className="btn-ghost" onClick={onClose}>Vazgeç</button><button type="submit" form="randevu-talebi" className="btn-primary" disabled={busy || booking.hasPending}>{busy ? 'Gönderiliyor…' : 'Randevu Talebi Gönder'}</button></>}>
      <Alert onClose={() => setError('')}>{error}</Alert>
      {booking.hasPending && <Notice className="mb-4">Bekleyen bir görüşme talebiniz var. Yeni talep göndermek için danışmanınızın yanıtını bekleyin ya da bekleyen talebinizi iptal edin.</Notice>}
      <form id="randevu-talebi" onSubmit={submit} className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <p className="text-sm text-body sm:col-span-2">Danışman: <b className="text-ink">{booking.advisor.name}</b></p>
        <Field label="Tarih"><DateField required placeholder="Tarih seçiniz" min={booking.from} max={booking.to} value={form.date} onChange={(e) => setForm((f) => ({ ...f, date: e.target.value, time: '' }))} /></Field>
        <Field label="Saat">
          <select className="input" required value={form.time} onChange={set('time')} disabled={!day?.slots.length}>
            <option value="">Uygun saat seçiniz</option>
            {day?.slots.map((t) => <option key={t} value={t}>{t}</option>)}
          </select>
        </Field>
        <p className="-mt-2 text-xs text-muted sm:col-span-2" aria-live="polite" data-slot-hint>
          {!form.date ? 'Önce tarih seçin; yalnızca danışmanınızın boş saatleri listelenir.' : day?.message || (day ? `${day.slots.length} uygun saat` : inRange ? 'Uygun saatler alınıyor…' : 'Bu tarih için randevu alınamaz')}
        </p>
        {day?.hours?.length > 0 && (
          <p className="-mt-2 text-xs text-ink sm:col-span-2" data-office-hours>
            Danışmanınızın bu günkü görüşme saatleri: {day.hours.map((h) => `${h.from}–${h.to} (${h.mode === 'online' ? 'çevrim içi' : 'yüz yüze'}${h.location ? `, ${h.location}` : ''})`).join('; ')}
          </p>
        )}
        <div className="sm:col-span-2">
          <Field label="Görüşme şekli">
            <select className="input" value={form.channel} onChange={set('channel')} data-request-channel>
              <option value="in_person">Yüz yüze</option>
              <option value="online">Çevrim içi</option>
            </select>
          </Field>
        </div>
        <div className="sm:col-span-2">
          <Field label="Görüşme Konusu"><Combo required minLength={3} maxLength={120} options={Object.values(dict?.advising?.meetingTopic || {})} placeholder="Görüşme konusunu giriniz" value={form.subject} onChange={(subject) => setForm((f) => ({ ...f, subject }))} /></Field>
        </div>
        <div className="sm:col-span-2">
          <Field label="Açıklama (isteğe bağlı)"><textarea className="input min-h-24" maxLength={1000} placeholder="Talebiniz hakkında kısa açıklama yazınız..." value={form.reason} onChange={set('reason')} /></Field>
        </div>
      </form>
    </Modal>
  );
}

function DetailDialog({ item, onClose, onCancelled }) {
  const dict = useDictionary();
  const [confirm, setConfirm] = useState(false);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const request = item.kind === 'request';

  const cancel = async () => {
    setBusy(true);
    setError('');
    try {
      await api(`/advising/meeting-requests/${item._id}/cancel`, { method: 'POST', body: {} });
      onCancelled();
    } catch (e) {
      setError(e.message);
      setBusy(false);
    }
  };

  let outcome = '';
  if (item.status === 'past') outcome = OUTCOME[item.outcome];
  else if (item.status === 'cancelled') outcome = !request ? 'Bu randevu iptal edildi.' : item.cancelReason === 'advisor_changed' ? 'Danışmanınız değiştiği için talebiniz iptal edildi.' : 'Bu talebi siz iptal ettiniz.';
  else if (item.status === 'rejected') outcome = 'Danışmanınız bu talebi reddetti.';
  else if (item.status === 'pending') outcome = 'Talebiniz danışmanınızın yanıtını bekliyor.';
  else outcome = 'Randevunuz onaylandı.';

  const facts = [
    ['Konu', item.subject],
    ['Durum', <Status key="d" status={item.status} />],
    [request ? 'İstenen tarih' : 'Tarih', item.at ? campusDate(item.at) : 'Belirtilmedi'],
    [request ? 'İstenen saat' : 'Saat', item.at ? campusTime(item.at) : 'Belirtilmedi'],
    ['Danışman', item.advisor?.name || '—'],
    request && ['İstenen görüşme şekli', label(dict?.advising?.meetingChannel, item.channel)],
    item.platform && ['Platform', label(dict?.advising?.meetingPlatform, item.platform)],
    !request && ['Süre ve kanal', [`${item.durationMin} dk`, label(dict?.advising?.meetingChannel, item.channel)].filter(Boolean).join(' · ')],
  ].filter(Boolean);

  return (
    <Modal title={request ? 'Talep Detayları' : 'Randevu Detayları'} onClose={onClose}
      footer={confirm ? (
        <><span className="mr-auto self-center text-sm font-semibold text-ink">Talebiniz iptal edilsin mi?</span><button type="button" className="btn-ghost" onClick={() => setConfirm(false)}>Vazgeç</button><button type="button" className="btn-danger" disabled={busy} onClick={cancel}>Evet, iptal et</button></>
      ) : (
        <>{item.status === 'pending' && <button type="button" className="btn-danger mr-auto" onClick={() => setConfirm(true)}>Talebi İptal Et</button>}<button type="button" className="btn-primary" onClick={onClose}>Kapat</button></>
      )}>
      <Alert onClose={() => setError('')}>{error}</Alert>
      <p className="mb-4 rounded-2xl bg-soft px-4 py-3 text-sm font-bold text-ink" data-outcome>{outcome}</p>
      <dl className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        {facts.map(([name, value]) => <div key={name}><dt className="text-xs text-muted">{name}</dt><dd className="mt-0.5 text-sm font-bold text-ink">{value}</dd></div>)}
        {item.meetingUrl && (
          <div className="sm:col-span-2"><dt className="text-xs text-muted">Çevrim içi görüşme</dt><dd className="mt-0.5 text-sm"><a className="btn-primary btn-sm" href={item.meetingUrl} target="_blank" rel="noopener noreferrer" data-join-link><Icon name="link" size={15} /> Görüşmeye katıl</a></dd></div>
        )}
        {item.description && <div className="sm:col-span-2"><dt className="text-xs text-muted">Açıklama</dt><dd className="mt-0.5 whitespace-pre-line text-sm text-ink">{item.description}</dd></div>}
        {item.note && <div className="sm:col-span-2"><dt className="text-xs text-muted">{item.status === 'rejected' ? 'Ret nedeni' : 'Danışmanınızın notu'}</dt><dd className="mt-0.5 whitespace-pre-line text-sm text-ink">{item.note}</dd></div>}
      </dl>
    </Modal>
  );
}

export default function Appointments() {
  const [params, setParams] = useSearchParams();
  const filter = FILTERS.some(([k]) => k === params.get('durum')) ? params.get('durum') : '';
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  const [done, setDone] = useState('');
  const [booking, setBooking] = useState(false);
  const [openId, setOpenId] = useState(null);

  const load = useCallback(() => api('/advising/appointments')
    .then((r) => { setData(r); setError(''); })
    .catch((e) => setError(e.message)), []);

  // Danışmanın onayı, reddi ve iptali sayfa açıkken de yansır
  useEffect(() => {
    load();
    const timer = setInterval(load, REFRESH_MS);
    window.addEventListener('focus', load);
    window.addEventListener('ods:notifications', load);
    return () => {
      clearInterval(timer);
      window.removeEventListener('focus', load);
      window.removeEventListener('ods:notifications', load);
    };
  }, [load]);

  const finished = (text) => {
    setBooking(false);
    setOpenId(null);
    setDone(text);
    load();
  };
  const items = (data?.items || []).filter((x) => !filter || x.status === filter);
  const open = data?.items.find((x) => x._id === openId);
  const advisor = data?.booking.advisor;

  return (
    <div className="mx-auto max-w-5xl">
      <h1>Randevularım</h1>
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <p className="min-w-52 flex-1 text-sm text-muted">Randevu ve görüşme taleplerinizi buradan takip edebilirsiniz.</p>
        <button type="button" className="btn-primary" disabled={!advisor} onClick={() => { setDone(''); load(); setBooking(true); }}>
          <Icon name="plus" size={16} /> Randevu Al
        </button>
      </div>
      <Alert kind="success" onClose={() => setDone('')}>{done}</Alert>
      <Alert onClose={() => setError('')}>{error}</Alert>

      {!data ? (error ? <button type="button" className="btn-ghost" onClick={load}>Tekrar dene</button> : <Spinner />) : (
        <>
          {!advisor && <Notice className="mb-4">Size atanmış bir danışman olmadığı için randevu alamazsınız.</Notice>}
          <Counters items={[['total', 'Toplam', data.counts.total], ['upcoming', 'Yaklaşan', data.counts.upcoming], ['pending', 'Beklemede', data.counts.pending]]} />

          <div role="group" aria-label="Randevu durumu" className="mt-4 flex flex-wrap gap-2">
            {FILTERS.map(([key, text]) => (
              <button key={text} type="button" aria-pressed={filter === key} onClick={() => setParams(key ? { durum: key } : {}, { replace: true })}
                className={`cursor-pointer rounded-full border px-4 py-1.5 text-sm font-bold transition ${filter === key ? 'border-su-navy bg-su-navy text-white' : 'border-outline bg-surface text-ink hover:bg-soft'}`}>
                {text}
              </button>
            ))}
          </div>

          {!items.length ? (
            <p className="card mt-4 px-4 py-10 text-center text-sm text-muted">{data.items.length ? 'Bu durumda randevu bulunmuyor.' : 'Henüz randevunuz bulunmamaktadır.'}</p>
          ) : (
            <ul className="mt-4 space-y-3">
              {items.map((x) => (
                <li key={x._id} className="card flex flex-wrap items-center gap-x-4 gap-y-3 p-4" data-appointment={x.status}>
                  <DateTile at={x.at} />
                  <div className="min-w-44 flex-[3] space-y-0.5">
                    <h2 className="break-words text-base font-bold text-ink">{x.subject || 'Danışman Görüşmesi'}</h2>
                    <div className="flex flex-wrap gap-x-3">
                      {x.at ? (
                        <>
                          <Fact icon="calendar" name="Tarih">{campusDate(x.at)}</Fact>
                          <Fact icon="clock" name="Saat">{campusTime(x.at)}</Fact>
                        </>
                      ) : <Fact icon="calendar" name="Tarih">Tarih belirtilmedi</Fact>}
                    </div>
                    <p className="flex items-center gap-1.5 text-sm text-muted"><Icon name="userCheck" size={17} /><span>Danışman: {x.advisor?.name || '—'}</span></p>
                  </div>
                  <div className="min-w-40 flex-[2]">
                    {x.status === 'approved' ? (
                      <>
                        <Remaining at={x.at} />
                        <p className="mt-1 pl-1 text-xs text-muted">Onaylandı</p>
                      </>
                    ) : <Status status={x.status} />}
                  </div>
                  <button type="button" className="btn-ghost btn-sm" aria-label={`${x.subject || 'Danışman Görüşmesi'}: ${x.kind === 'request' ? 'Talep' : 'Randevu'} Detayları`} onClick={() => setOpenId(x._id)}>
                    Detaylar <Icon name="chevron" size={14} />
                  </button>
                </li>
              ))}
            </ul>
          )}
        </>
      )}
      {booking && advisor && <BookingDialog booking={data.booking} onClose={() => setBooking(false)} onSent={() => finished('Randevu talebiniz danışmanınıza gönderildi.')} />}
      {open && <DetailDialog item={open} onClose={() => setOpenId(null)} onCancelled={() => finished('Talebiniz iptal edildi.')} />}
    </div>
  );
}
