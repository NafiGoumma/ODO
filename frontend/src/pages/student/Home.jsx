// Öğrenci Ana Sayfa: kimlik, bilgi formu durumu, danışman ve yaklaşan randevular.
// Bilerek sade: grafik, istatistik, geçmiş görüşme, burs ya da talep listesi yoktur.
import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { api } from '../../api/client';
import { Alert, Avatar, Spinner } from '../../components/ui';
import { DateTile, Fact, State } from '../../components/design';
import Icon from '../../components/icons';
import { campusDate, campusTime } from '../advisor/campus';
import Remaining from './Remaining';

const REFRESH_MS = 60000;
const FORM = '/ogrenci/bilgi-formu';
const ALL_APPOINTMENTS = '/ogrenci/randevularim';

const NOTICE = {
  not_started: ['Bilgi Formu Henüz Doldurulmadı', 'Öğrenci Bilgi Formunuzu henüz doldurmadınız. Danışmanlık işlemlerinizin sağlıklı yürütülebilmesi için formunuzu doldurunuz.'],
  incomplete: ['Bilgi Formunuz Eksik', 'Öğrenci Bilgi Formunuzu henüz tamamlamadınız. Danışmanlık işlemlerinizin sağlıklı yürütülebilmesi için formunuzu doldurunuz.'],
};

// Eksik formda uyarı sayfanın en üstündedir
function FormNotice({ status }) {
  return (
    <section className="card flex flex-wrap items-center gap-3 p-4" data-form={status} aria-label="Bilgi Formu uyarısı">
      <Icon name="alert" size={32} className="text-soon" />
      <div className="min-w-52 flex-1" role="status">
        <h2 className="text-base font-bold text-ink">{NOTICE[status][0]}</h2>
        <p className="text-sm text-muted">{NOTICE[status][1]}</p>
      </div>
      <Link to={FORM} className="btn-primary">Bilgi Formunu Doldur <Icon name="arrowRight" size={16} /></Link>
    </section>
  );
}

const Contact = ({ icon, name, href, children }) => (
  <li className="flex items-center gap-3 text-sm">
    <span className="grid h-9 w-9 shrink-0 place-items-center rounded-full bg-canvas text-ink"><Icon name={icon} size={19} /></span>
    <span className="min-w-0">
      <span className="block text-xs text-muted">{name}</span>
      {href ? <a href={href} className="break-all font-semibold text-ink hover:underline">{children}</a> : <span className="text-body">Belirtilmemiş</span>}
    </span>
  </li>
);

const heading = 'mb-3 text-lg font-extrabold text-ink';

export default function StudentHome() {
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  const load = useCallback(() => api('/students/me/home')
    .then((r) => { setData(r); setError(''); })
    .catch((e) => setError(e.message)), []);

  // Sayfa açık kaldıkça, pencereye dönüldüğünde ve yeni bildirim geldiğinde yenilenir (iptal ve onaylar yansır)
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

  const s = data?.student;
  const a = data?.advisor;
  return (
    <div className="mx-auto max-w-5xl">
      <h1>Ana Sayfa</h1>
      <Alert onClose={() => setError('')}>{error}</Alert>
      {!data ? (error ? <button type="button" className="btn-ghost" onClick={load}>Tekrar dene</button> : <Spinner />) : (
        <div className="space-y-5">
          {data.form.status !== 'complete' && <FormNotice status={data.form.status} />}
          {/* Adım 49: Bilgilerim solda, Danışman Bilgileri sağda; randevular altta tam genişlik. Telefonda bu sırayla alt alta. */}
          <div className="grid items-stretch gap-5 md:grid-cols-2">
            <section className="flex min-w-0 flex-col" aria-labelledby="bilgilerim">
              <h2 id="bilgilerim" className={heading}>Bilgilerim</h2>
              <div className="card flex-1 p-4">
                <div className="flex items-center gap-4">
                  <Avatar userId={s._id} name={s.name} size="lg" alt={`${s.name} profil fotoğrafı`} />
                  <div className="min-w-0">
                    <p className="font-bold text-ink">{s.name}</p>
                    <p className="text-sm text-muted">Öğrenci No: <span className="tabular-nums">{s.studentNo || '—'}</span></p>
                  </div>
                </div>
                <dl className="mt-3 divide-y divide-line border-t border-line">
                  {[['Fakülte', s.faculty], ['Bölüm', s.department], ['Sınıf', s.classYear ? `${s.classYear}. Sınıf` : ''],
                    // Adım 49: GANO ve toplam AKTS (üniversiteden gelmezse satır gösterilmez)
                    ...(typeof s.gpa === 'number' ? [['GANO', s.gpa.toLocaleString('tr-TR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })]] : []),
                    ...(typeof s.ects === 'number' ? [['Toplam AKTS', s.ects.toLocaleString('tr-TR')]] : []),
                    // Adım 54: uyruk (üniversiteden; gelmezse satır yok)
                    ...(s.nationality ? [['Uyruk', s.nationality]] : [])].map(([name, value]) => (
                    <div key={name} className="flex items-baseline justify-between gap-3 py-2">
                      <dt className="text-sm text-muted">{name}</dt>
                      <dd className="min-w-0 text-right text-sm font-bold text-ink">{value || 'Belirtilmemiş'}</dd>
                    </div>
                  ))}
                </dl>
                {data.form.status === 'complete' && (
                  <div className="mt-1 flex flex-wrap items-center justify-between gap-2 border-t border-line pt-3" data-form="complete">
                    <span className="flex flex-wrap items-center gap-2 text-sm font-bold text-ink">Bilgi Formu <State icon="checkCircle">Tamamlandı</State></span>
                    <Link to={FORM} className="btn-ghost btn-sm">Bilgi Formunu Görüntüle</Link>
                  </div>
                )}
              </div>
            </section>
            <section className="flex min-w-0 flex-col" aria-labelledby="danisman-bilgileri">
              <h2 id="danisman-bilgileri" className={heading}>Danışman Bilgileri</h2>
              <div className="card flex-1 p-4">
                {!a ? <p className="text-sm text-muted">Henüz bir danışman atanmadı. Atama yapıldığında burada görünür.</p> : (
                  <>
                    <div className="flex items-center gap-4">
                      <Avatar userId={a._id} name={a.name} size="lg" alt={`${a.name} profil fotoğrafı`} />
                      <div className="min-w-0">
                        <p className="font-bold text-ink">{a.name}</p>
                        <p className="text-sm text-muted">{a.department || a.faculty}</p>
                        <State icon="checkCircle">Danışmanınız</State>
                      </div>
                    </div>
                    <ul className="mt-4 space-y-3">
                      <Contact icon="phone" name="Telefon" href={a.phone && `tel:${a.phone.replace(/[^\d+]/g, '')}`}>{a.phone}</Contact>
                      <Contact icon="mail" name="E-posta" href={`mailto:${a.email}`}>{a.email}</Contact>
                    </ul>
                  </>
                )}
              </div>
            </section>
          </div>
          <section className="min-w-0" aria-labelledby="yaklasan-randevular">
            <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
              <h2 id="yaklasan-randevular" className="text-lg font-extrabold text-ink">Yaklaşan Randevular</h2>
              <Link to={ALL_APPOINTMENTS} className="text-sm font-bold text-ink hover:underline">Tümünü Gör →</Link>
            </div>
            {!data.upcoming.length ? (
              <p className="card px-4 py-8 text-center text-sm text-muted">Yaklaşan randevunuz bulunmamaktadır.</p>
            ) : (
              <ul className="space-y-3">
                {data.upcoming.map((m) => (
                  <li key={m._id} className="card flex flex-wrap items-center gap-x-4 gap-y-3 p-4" data-appointment={m._id}>
                    <DateTile at={m.scheduledAt} />
                    <div className="min-w-44 flex-1 space-y-0.5">
                      <h3 className="break-words text-base font-bold text-ink">{m.subject || 'Danışman Görüşmesi'}</h3>
                      <div className="flex flex-wrap gap-x-3">
                        <Fact icon="calendar" name="Tarih">{campusDate(m.scheduledAt)}</Fact>
                        <Fact icon="clock" name="Saat">{campusTime(m.scheduledAt)}</Fact>
                      </div>
                      {m.advisor && <Fact icon="userCheck" name="Danışman">{m.advisor.name}</Fact>}
                    </div>
                    <Remaining at={m.scheduledAt} />
                  </li>
                ))}
              </ul>
            )}
          </section>
        </div>
      )}
    </div>
  );
}
