// Yönetici "Danışman Detayları": solda kimlik, sağda iletişim bilgileri ve öğrenci sayısı. Öğrenci listesi ikinci
// bir tablo olarak kurulmaz; "Tüm Öğrenciler" bu danışmanın süzgeciyle açılır.
import { useCallback, useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { api } from '../../api/client';
import { Alert, Avatar, Spinner } from '../../components/ui';
import Icon from '../../components/icons';
import { formatCount } from '../../components/enterprise';
import { BackLink, Datum, State } from '../../components/design';

export default function AdvisorDetail() {
  const { id } = useParams();
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  const load = useCallback(() => api(`/admin/advisor-directory/${id}`).then((r) => { setData(r); setError(''); }).catch((e) => setError(e.message)), [id]);
  useEffect(() => { load(); }, [load]);
  const a = data?.advisor;
  return (
    <div className="mx-auto max-w-5xl">
      <BackLink to="/admin/danismanlar">Danışmanlar</BackLink>
      <h1>Danışman Detayları</h1>
      {error && (
        <div className="mb-4">
          <Alert>{error}</Alert>
          <button type="button" className="btn-ghost btn-sm" onClick={load}>Tekrar dene</button>
        </div>
      )}
      {!data ? (!error && <Spinner />) : (
        <div className="grid grid-cols-1 items-start gap-4 lg:grid-cols-[18rem_minmax(0,1fr)]">
          <section className="card flex flex-col items-center gap-1.5 p-5 text-center" aria-label="Danışman">
            <Avatar userId={a._id} name={a.name} size="xl" />
            <h2 className="mt-1 text-lg font-extrabold text-ink">{a.name}</h2>
            <p className="text-sm text-muted">{a.department || a.faculty || '—'}</p>
            <State icon={a.status === 'active' ? 'checkCircle' : 'pause'}>{a.statusLabel}</State>
          </section>

          <div className="min-w-0 space-y-4">
            <section className="card p-5" aria-labelledby="danisman-bilgileri">
              <h2 id="danisman-bilgileri" className="mb-3 text-lg font-bold text-ink">Danışman Bilgileri</h2>
              <dl className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <Datum name="E-posta">{a.email}</Datum>
                <Datum name="Telefon">{a.phone || 'Kayıtlı değil'}</Datum>
                <Datum name="Bölüm">{a.department || '—'}</Datum>
              </dl>
            </section>

            <section className="card flex flex-wrap items-center justify-between gap-4 p-5" aria-labelledby="ogrencileri">
              <div>
                <h2 id="ogrencileri" className="text-lg font-bold text-ink">Öğrencileri</h2>
                <p className="font-display text-4xl font-extrabold tabular-nums text-ink" data-count>{formatCount(data.studentCount)}</p>
              </div>
              <Link to={`/admin/ogrenciler?advisor=${a._id}`} className="btn-primary"><Icon name="cap" size={18} /> Öğrenci Listesini Görüntüle</Link>
            </section>
          </div>
        </div>
      )}
    </div>
  );
}
