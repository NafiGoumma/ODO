// Danışman Anasayfa: öğrenci form durumu, bugünkü ve yaklaşan görüşmeler, bekleyen görüşme talepleri.
// Takip panosudur; yönetim işlemleri ilgili sayfalarda yapılır. Her satır kendi kaydına götürür.
import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { api } from '../../api/client';
import { label, useDictionary } from '../../api/dictionary';
import { Alert, Avatar } from '../../components/ui';
import Icon from '../../components/icons';
import { Skeleton, formatCount } from '../../components/enterprise';
import { DateTile, RoundArrow, State, TimePill } from '../../components/design';
import { STATE_ICON, campusDate, campusTime, campusToday, subjectOf } from './campus';

const REFRESH_MS = 60000;

const STATS = [
  { key: 'total', icon: 'users', text: 'Tüm Öğrenciler', to: '/danisman/ogrenciler' },
  { key: 'complete', icon: 'checkCircle', text: 'Formu Tamamlayan', to: '/danisman/ogrenciler?form=complete' },
  { key: 'incomplete', icon: 'alert', text: 'Formu Eksik Olan', to: '/danisman/ogrenciler?form=incomplete' },
];

// Satırın tamamı bağlantıdır; "action" yalnızca ekran okuyucular için bağlantının ne yaptığını söyler
function Row({ to, lead, name, lines, meta, action }) {
  return (
    <li>
      <Link to={to} className="-mx-2 flex flex-wrap items-center gap-x-4 gap-y-2 rounded-xl px-2 py-3 transition hover:bg-soft">
        {lead}
        <span className="min-w-0 basis-[calc(100%-4.5rem)] sm:flex-1 sm:basis-0">
          <span className="block font-bold text-ink">{name}</span>
          {lines.map((line) => <span key={line} className="block text-sm text-muted">{line}</span>)}
        </span>
        <span className="flex flex-1 flex-wrap items-center gap-x-3 gap-y-1 sm:w-64 sm:flex-none">{meta}</span>
        <RoundArrow />
        <span className="sr-only">{action}</span>
      </Link>
    </li>
  );
}

function Block({ title, hint, count, empty, children }) {
  return (
    <section className="min-w-0" aria-label={title}>
      <h3 className="flex items-center gap-2.5 text-base font-bold text-ink">
        {title}
        {count > 0 && <span className="rounded-full border border-outline bg-surface px-2.5 font-sans text-xs font-bold tabular-nums text-ink">{count}</span>}
      </h3>
      <p className="mb-2 text-xs text-muted">{hint}</p>
      {count === 0
        ? <p className="card px-4 py-6 text-center text-sm text-muted">{empty}</p>
        : <ul className="card divide-y divide-line px-4">{children}</ul>}
    </section>
  );
}

export default function Home() {
  const dict = useDictionary();
  const A = dict?.advising;
  const [data, setData] = useState(null);
  const [error, setError] = useState('');

  const load = useCallback(() => api('/advising/home')
    .then((r) => { setData(r); setError(''); })
    .catch((e) => setError(e.message)), []);

  // Sayfa açık kaldıkça, pencereye dönüldüğünde ve yeni bildirim geldiğinde yenilenir (gün değişimi dahil)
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

  const names = (m) => {
    const [first, ...rest] = m.studentIds;
    return `${first?.name || 'Öğrenci'}${rest.length ? ` +${rest.length} öğrenci` : ''}`;
  };
  const about = (m) => [m.studentIds.length === 1 ? m.studentIds[0].studentNo : null, subjectOf(m, A)].filter(Boolean).join(' · ');
  const meeting = (m, today) => (
    <Row key={m._id} to={`/danisman/gorusmeler/${m._id}`} lead={<DateTile at={m.scheduledAt} />} name={names(m)} lines={[about(m)]} action="Görüşme Detayları"
      meta={
        <>
          {/* Yaklaşan görüşmede gün saatin yanında yazar: yarınsa "Yarın", daha ilerideyse tarih */}
          {!today && <span className="text-sm font-bold text-ink" data-day>{campusToday(m.scheduledAt) === campusToday(Date.now() + 86400000) ? 'Yarın' : campusDate(m.scheduledAt)}</span>}
          <TimePill soon={today && m.status === 'scheduled'}>{campusTime(m.scheduledAt)}</TimePill>
          {m.status !== 'scheduled' && <State icon={STATE_ICON[m.status]} warn={m.status === 'no_show'}>{label(A?.meetingStatus, m.status)}</State>}
        </>
      } />
  );

  return (
    <div className="mx-auto max-w-5xl">
      <h1>Anasayfa</h1>
      {error && (
        <div className="mb-4">
          <Alert>{data ? `Bilgiler yenilenemedi: ${error}` : `Bilgiler alınamadı: ${error}`}</Alert>
          <button type="button" className="btn-ghost btn-sm" onClick={load}>Tekrar dene</button>
        </div>
      )}
      {!data ? (!error && <Skeleton rows={6} />) : (
        <div className="space-y-6">
          <section aria-labelledby="ogrenci-durumu">
            <h2 id="ogrenci-durumu" className="mb-2 text-lg font-bold text-ink">Öğrenci Durumu</h2>
            <div className="card grid grid-cols-3 divide-x divide-line py-1">
              {STATS.map((s) => (
                <div key={s.key} className="flex min-w-0 p-1">
                  <Link to={s.to} data-stat={s.key} className="flex w-full flex-col items-center justify-center gap-x-3 gap-y-1 rounded-xl px-1 py-2.5 text-center transition hover:bg-soft md:flex-row">
                    <Icon name={s.icon} size={26} className="text-muted" />
                    <span className="font-display text-2xl font-extrabold tabular-nums text-ink">{formatCount(data.students[s.key])}</span>
                    <span className="text-xs text-muted sm:text-sm">{s.text}</span>
                  </Link>
                </div>
              ))}
            </div>
          </section>

          <section aria-labelledby="gorusmeler">
            <div className="mb-3 flex flex-wrap items-end justify-between gap-2 border-t border-outline pt-5">
              <div>
                <h2 id="gorusmeler" className="text-lg font-bold text-ink">Görüşmeler</h2>
                <p className="text-sm text-muted">Görüşme takibi ve talepler</p>
              </div>
              <Link to="/danisman/gorusmeler" className="inline-flex items-center gap-1.5 text-sm font-bold text-ink hover:underline">Tüm görüşmeler <Icon name="arrowRight" size={14} /></Link>
            </div>
            <div className="space-y-5">
              <Block title="Bugünkü Görüşmeler" hint="Bugünün görüşmeleri" count={data.today.length} empty="Bugün planlanmış görüşme bulunmuyor.">
                {data.today.map((m) => meeting(m, true))}
              </Block>
              <Block title="Yaklaşan Görüşmeler" hint="Bugünden sonraki 5 gün içindeki görüşmeler" count={data.upcoming.length} empty="Yaklaşan görüşme bulunmuyor.">
                {data.upcoming.map((m) => meeting(m, false))}
              </Block>
              <Block title="Bekleyen Görüşme Talepleri" hint="Kararınızı bekleyen öğrenci talepleri" count={data.requests.length} empty="Bekleyen görüşme talebi bulunmuyor.">
                {data.requests.map((r) => (
                  <Row key={r._id} to={`/danisman/gorusme-talepleri/${r._id}`}
                    lead={<span className="grid w-14 shrink-0 place-items-center"><Avatar userId={r.studentId?._id} name={r.studentId?.name} size="md" /></span>}
                    name={r.studentId?.name} action="Talep Detayları"
                    lines={[[r.studentId?.studentNo, r.studentId?.department?.name].filter(Boolean).join(' · '), r.subject || label(A?.meetingTopic, r.topic)]}
                    meta={
                      <>
                        <span className="text-sm text-muted">Talep tarihi: {campusDate(r.createdAt)}</span>
                        <State icon={STATE_ICON[r.status]}>{label(A?.meetingRequestStatus, r.status)}</State>
                      </>
                    } />
                ))}
              </Block>
            </div>
          </section>
        </div>
      )}
    </div>
  );
}
