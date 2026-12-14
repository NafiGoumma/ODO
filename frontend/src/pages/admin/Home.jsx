// Yönetici Ana Sayfa: dört sayı, öğrenci form durumu ve son beş işlem. Başka grafik ya da bölüm eklenmez.
// Sayılar sunucudan gelir; sayfa açık kaldıkça ve pencereye dönüldüğünde yenilenir.
import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { api } from '../../api/client';
import { useAuth } from '../../context/AuthContext';
import { Alert } from '../../components/ui';
import Icon from '../../components/icons';
import { Skeleton, formatCount } from '../../components/enterprise';
import { campusDate, campusTime, campusToday } from '../advisor/campus';

const REFRESH_MS = 30000;

const CARDS = [
  { key: 'students', text: 'Toplam Öğrenci', icon: 'cap' },
  { key: 'advisors', text: 'Toplam Danışman', icon: 'users' },
  { key: 'formComplete', text: 'Formu Tamamlayan', icon: 'checkCircle' },
  { key: 'formMissing', text: 'Formu Eksik Olan', icon: 'alert', warn: true },
];
// İşlem türünün simgesi (sunucu "kind" alanı)
const ACTIVITY_ICON = {
  advisor: 'userSwitch', bulk: 'link', undo: 'undo', user: 'user', import: 'download', xlsx: 'xls', pdf: 'pdf', export: 'file', university: 'building',
  org: 'building', assignment: 'shield', sensitive: 'lock',
};

// İki oran birlikte her zaman %100 eder (ikincisi birinciden hesaplanır)
function percentages(complete, total) {
  const first = total ? Math.round((complete / total) * 1000) / 10 : 0;
  return [first, total ? Math.round((100 - first) * 10) / 10 : 0];
}
const percent = (n) => `%${n.toLocaleString('tr-TR', { minimumFractionDigits: 1, maximumFractionDigits: 1 })}`;

// Bugün: saat · dün: "Dün" · daha eski: tarih
function when(at) {
  const day = campusToday(at);
  if (day === campusToday()) return campusTime(at);
  if (day === campusToday(Date.now() - 86400000)) return 'Dün';
  return campusDate(at);
}

function Activity({ items }) {
  return (
    <section className="card min-w-0 p-4 sm:p-5" aria-labelledby="son-islemler">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-line pb-3">
        <h2 id="son-islemler" className="text-lg font-bold text-ink">Son İşlemler</h2>
        <Link to="/admin/denetim" className="inline-flex items-center gap-1.5 text-sm font-bold text-ink hover:underline">Tümünü Gör <Icon name="arrowRight" size={14} /></Link>
      </div>
      {items.length === 0 ? <p className="py-4 text-sm text-muted">Henüz işlem bulunmuyor.</p> : (
        <ol className="divide-y divide-line">
          {items.map((item) => (
            <li key={item.id} data-activity className="flex items-center gap-3 py-3">
              <span className="grid h-10 w-10 shrink-0 place-items-center rounded-full bg-canvas text-ink"><Icon name={ACTIVITY_ICON[item.kind] || 'history'} size={20} /></span>
              <div className="min-w-0 flex-1">
                <p className="font-bold text-ink">{item.title}</p>
                <p className="break-words text-sm text-muted">{item.text}</p>
              </div>
              <time dateTime={item.at} className="shrink-0 text-xs tabular-nums text-muted">{when(item.at)}</time>
            </li>
          ))}
        </ol>
      )}
    </section>
  );
}

export default function Home() {
  const { user } = useAuth();
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  const unit = (user.department || user.faculty)?.name;

  const load = useCallback(() => api('/admin/home')
    .then((r) => { setData(r); setError(''); })
    .catch((e) => setError(e.message)), []);

  useEffect(() => {
    load();
    const timer = setInterval(load, REFRESH_MS);
    const events = ['focus', 'ods:notifications'];
    events.forEach((e) => window.addEventListener(e, load));
    return () => {
      clearInterval(timer);
      events.forEach((e) => window.removeEventListener(e, load));
    };
  }, [load]);

  const stats = data?.stats;
  const [done, missing] = stats ? percentages(stats.formComplete, stats.students) : [0, 0];

  return (
    <div className="mx-auto max-w-6xl">
      <h1>Ana Sayfa</h1>
      <p className="mb-3 text-sm text-muted">{unit ? `${unit} · öğrenci ve danışman durumu` : 'Öğrenci ve danışman durumuna genel bakış'}</p>
      {error && (
        <div className="mb-4">
          <Alert>{data ? `Bilgiler yenilenemedi: ${error}` : `Bilgiler alınamadı: ${error}`}</Alert>
          <button type="button" className="btn-ghost btn-sm" onClick={load}>Tekrar dene</button>
        </div>
      )}
      {!data ? (!error && <Skeleton rows={6} />) : (
        <div className="space-y-4">
          <section aria-label="Öğrenci istatistikleri" className="grid auto-rows-fr grid-cols-2 gap-3 sm:gap-4 xl:grid-cols-4">
            {CARDS.map((c) => (
              <div key={c.key} data-stat={c.key} className="card flex min-w-0 flex-col gap-2 p-4">
                <span className={`grid h-11 w-11 place-items-center rounded-full bg-canvas ${c.warn ? 'text-soon' : 'text-ink'}`}><Icon name={c.icon} size={24} /></span>
                <span className="font-display text-3xl font-extrabold tabular-nums text-ink">{formatCount(stats[c.key])}</span>
                <span className="text-sm text-muted">{c.text}</span>
              </div>
            ))}
          </section>

          <div className={`grid items-start gap-4 ${data.activity ? 'lg:grid-cols-[minmax(0,1fr)_minmax(0,2.75fr)]' : ''}`}>
            <section className="card min-w-0 p-4 sm:p-5" aria-labelledby="ogrenci-durumu">
              <h2 id="ogrenci-durumu" className="mb-3 text-lg font-bold text-ink">Öğrenci Durumu</h2>
              <dl className={`grid gap-3 ${data.activity ? '' : 'sm:grid-cols-2'}`}>
                {[['complete', 'Formu Tamamlayan', stats.formComplete, done, 'text-ink'], ['missing', 'Formu Eksik Olan', stats.formMissing, missing, 'text-soon']].map(([key, text, count, share, tone]) => (
                  <div key={key} data-form={key} className="rounded-2xl bg-soft px-4 py-3">
                    <dt className="text-sm text-muted">{text}</dt>
                    <dd className={`mt-1 font-display text-2xl font-extrabold tabular-nums ${tone}`}>{formatCount(count)} <span className="font-sans text-sm font-bold">– {percent(share)}</span></dd>
                  </div>
                ))}
              </dl>
            </section>

            {data.activity && <Activity items={data.activity} />}
          </div>
        </div>
      )}
    </div>
  );
}
