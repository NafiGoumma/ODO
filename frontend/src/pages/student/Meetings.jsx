// Görüşmelerim: yalnızca gerçekleşmiş görüşmelerin geçmişi. Yaklaşan, bekleyen ve iptal edilenler Randevularım'dadır.
// Öğrenci buradan kayıt oluşturamaz; danışmanın özel notu sunucudan hiç gelmez.
import { useCallback, useEffect, useRef, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { api } from '../../api/client';
import { Alert, Field, Modal, Spinner } from '../../components/ui';
import Icon from '../../components/icons';
import DateField from '../../components/DateField';
import { campusDate, campusTime } from '../advisor/campus';
import { Counters, DateTile, Fact, State } from '../../components/design';

const REFRESH_MS = 60000;
const YMD = /^\d{4}-\d{2}-\d{2}$/;
const EMPTY = { from: '', to: '' };

const Done = () => <State icon="checkCircle">Gerçekleşti</State>;

const OWNER = { student: 'Siz', advisor: 'Danışmanınız', both: 'Birlikte' };

function DetailDialog({ meeting, onClose }) {
  return (
    <Modal title="Görüşme Detayları" onClose={onClose} footer={<button type="button" className="btn-primary" onClick={onClose}>Kapat</button>}>
      <dl className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        {[['Konu', meeting.subject], ['Durum', <Done key="d" />], ['Tarih', campusDate(meeting.at)], ['Saat', campusTime(meeting.at)], ['Danışman', meeting.advisor?.name || '—']].map(([name, value]) => (
          <div key={name}><dt className="text-xs text-muted">{name}</dt><dd className="mt-0.5 text-sm font-bold text-ink">{value}</dd></div>
        ))}
        <div className="sm:col-span-2">
          <dt className="text-xs text-muted">Görüşülen konular</dt>
          <dd className="mt-0.5 whitespace-pre-line text-sm text-ink" data-summary>
            {meeting.summary || <span className="text-muted">Bu görüşme için sizinle paylaşılan bir özet yok.</span>}
          </dd>
        </div>
        {meeting.decisions && (
          <div className="sm:col-span-2"><dt className="text-xs text-muted">Alınan kararlar</dt><dd className="mt-0.5 whitespace-pre-line text-sm text-ink" data-decisions>{meeting.decisions}</dd></div>
        )}
        {meeting.actions?.length > 0 && (
          <div className="sm:col-span-2"><dt className="text-xs text-muted">Yapılacaklar</dt>
            <dd className="mt-0.5 text-sm text-ink"><ul className="list-disc space-y-1 pl-5" data-actions>{meeting.actions.map((x, i) => <li key={i}>{x.task}<span className="text-muted"> · {OWNER[x.owner] || ''}{x.due ? ` · ${campusDate(x.due)}` : ''}</span></li>)}</ul></dd>
          </div>
        )}
        {meeting.nextMeetingAt && <div><dt className="text-xs text-muted">Sonraki görüşme</dt><dd className="mt-0.5 text-sm font-bold text-ink">{campusDate(meeting.nextMeetingAt)} {campusTime(meeting.nextMeetingAt)}</dd></div>}
      </dl>
    </Modal>
  );
}

export default function Meetings() {
  const [params, setParams] = useSearchParams();
  const read = (key) => (YMD.test(params.get(key) || '') ? params.get(key) : '');
  const from = read('baslangic');
  const to = read('bitis');
  const [draft, setDraft] = useState({ from, to });
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  const [openId, setOpenId] = useState(null);
  const latest = useRef(0);

  const query = new URLSearchParams({ ...(from ? { from } : {}), ...(to ? { to } : {}) }).toString();
  const load = useCallback(() => {
    const id = ++latest.current;
    return api(`/advising/my-meetings${query ? `?${query}` : ''}`)
      .then((r) => { if (id === latest.current) { setData(r); setError(''); } })
      .catch((e) => { if (id === latest.current) setError(e.message); });
  }, [query]);

  // Danışmanın yeni kaydı ve düzeltmeleri sayfa açıkken de yansır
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

  const reversed = Boolean(draft.from && draft.to && draft.from > draft.to);
  const apply = (e) => {
    e.preventDefault();
    if (reversed) return;
    setParams({ ...(draft.from ? { baslangic: draft.from } : {}), ...(draft.to ? { bitis: draft.to } : {}) }, { replace: true });
  };
  const clear = () => {
    setDraft(EMPTY);
    setParams({}, { replace: true });
  };
  const open = data?.meetings.find((m) => m._id === openId);

  return (
    <div className="mx-auto max-w-5xl">
      <h1>Görüşmelerim</h1>
      <p className="mb-4 text-sm text-muted">Danışmanınız ile gerçekleştirdiğiniz görüşmelerin geçmişini görüntüleyebilirsiniz.</p>
      <Alert onClose={() => setError('')}>{error}</Alert>

      {!data ? (error ? <button type="button" className="btn-ghost" onClick={load}>Tekrar dene</button> : <Spinner />) : (
        <>
          <Counters items={[['total', 'Toplam Görüşme', data.total], ['last', 'Son Görüşme', data.last ? campusDate(data.last) : '—']]} />

          <form onSubmit={apply} noValidate className="card mt-4 p-4" aria-labelledby="tarih-araligi">
            <h2 id="tarih-araligi" className="mb-3 text-base font-bold text-ink">Tarih Aralığı</h2>
            <div className="flex flex-wrap items-end gap-3">
              <div className="min-w-44 flex-1"><Field label="Başlangıç Tarihi"><DateField value={draft.from} onChange={(e) => setDraft((d) => ({ ...d, from: e.target.value }))} /></Field></div>
              <div className="min-w-44 flex-1"><Field label="Bitiş Tarihi"><DateField value={draft.to} onChange={(e) => setDraft((d) => ({ ...d, to: e.target.value }))} /></Field></div>
              <div className="flex gap-2">
                <button type="button" className="btn-ghost" disabled={!draft.from && !draft.to && !from && !to} onClick={clear}>Temizle</button>
                <button type="submit" className="btn-primary" disabled={reversed}>Uygula</button>
              </div>
            </div>
            {reversed && <p role="alert" className="mt-2 text-sm font-bold text-urgent">Başlangıç tarihi bitiş tarihinden sonra olamaz.</p>}
          </form>

          <section className="mt-5" aria-labelledby="gorusme-gecmisi">
            <h2 id="gorusme-gecmisi" className="mb-3 text-lg font-extrabold text-ink">Görüşme Geçmişi</h2>
            {!data.meetings.length ? (
              <p className="card px-4 py-10 text-center text-sm text-muted">
                {data.total ? 'Seçilen tarih aralığında görüşme bulunmuyor.' : 'Henüz gerçekleştirilmiş bir görüşmeniz bulunmamaktadır.'}
              </p>
            ) : (
              <ul className="space-y-3">
                {data.meetings.map((m) => (
                  <li key={m._id} className="card flex flex-wrap items-center gap-x-4 gap-y-3 p-4" data-meeting={m._id}>
                    <DateTile at={m.at} />
                    <div className="min-w-44 flex-[3] space-y-0.5">
                      <h3 className="break-words text-base font-bold text-ink">{m.subject || 'Danışman Görüşmesi'}</h3>
                      <div className="flex flex-wrap gap-x-3">
                        <Fact icon="calendar" name="Tarih">{campusDate(m.at)}</Fact>
                        <Fact icon="clock" name="Saat">{campusTime(m.at)}</Fact>
                      </div>
                      <p className="flex items-center gap-1.5 text-sm text-muted"><Icon name="userCheck" size={17} /><span>Danışman: {m.advisor?.name || '—'}</span></p>
                    </div>
                    <div className="min-w-32 flex-1"><Done /></div>
                    <button type="button" className="btn-ghost btn-sm" aria-label={`${m.subject || 'Danışman Görüşmesi'}: Görüşme Detayları`} onClick={() => setOpenId(m._id)}>
                      Detaylar <Icon name="chevron" size={14} />
                    </button>
                  </li>
                ))}
              </ul>
            )}
            {data.total > 0 && <p className="mt-3 text-sm text-muted" data-shown>Gösterilen: {data.meetings.length} / {data.total} görüşme</p>}
          </section>
        </>
      )}
      {open && <DetailDialog meeting={open} onClose={() => setOpenId(null)} />}
    </div>
  );
}
