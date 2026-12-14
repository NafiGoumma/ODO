// Bölüm başkanı: KVKK onay durumu (Faz 4). Yalnızca kendi bölümü; sayılar ve Bilgi Formu paylaşımına açık rıza
// vermemiş (ya da henüz karar vermemiş) öğrencilerin listesi. Kararların ayrıntısı gösterilmez.
import { useEffect, useState } from 'react';
import { api } from '../../api/client';
import { Alert, Spinner } from '../../components/ui';
import { formatCount } from '../../components/enterprise';

const STATE = { denied: 'Rıza vermedi', none: 'Karar vermedi' };

export default function ConsentReport() {
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  useEffect(() => { api('/admin/consents').then(setData).catch((e) => setError(e.message)); }, []);
  return (
    <section className="card overflow-hidden" aria-labelledby="kvkk-rapor" data-consent-report>
      <div className="px-4 pt-4">
        <h2 id="kvkk-rapor" className="text-lg font-bold text-ink">KVKK Onay Durumu</h2>
        <p className="text-sm text-muted">Bölümünüzdeki öğrencilerin açık rıza kararları (yalnızca sayılar). Rıza vermeyen öğrencinin Bilgi Formu cevapları size ve danışmanına gösterilmez.</p>
      </div>
      <div className="p-4">
        <Alert onClose={() => setError('')}>{error}</Alert>
        {!data ? !error && <Spinner /> : (
          <>
            <div className="overflow-x-auto" tabIndex={0} role="group" aria-label="KVKK onay sayıları">
              <table className="w-full min-w-[30rem] text-sm">
                <thead><tr>{['Metin', 'Verdi', 'Vermedi', 'Karar vermedi'].map((h) => <th key={h} className="th">{h}</th>)}</tr></thead>
                <tbody>{data.types.map((t) => (
                  <tr key={t.type} data-type={t.type}>
                    <td className="td">{t.title}</td>
                    <td className="td font-bold tabular-nums text-ok">{formatCount(t.granted)}</td>
                    <td className="td tabular-nums">{formatCount(t.denied)}</td>
                    <td className="td tabular-nums">{formatCount(t.none)}</td>
                  </tr>
                ))}</tbody>
              </table>
            </div>
            <h3 className="mt-4 text-sm font-bold text-ink">Bilgi Formu paylaşımına açık rıza vermeyen öğrenciler ({formatCount(data.withoutSharing.length)})</h3>
            {!data.withoutSharing.length ? <p className="mt-1 text-sm text-body">Bütün öğrenciler rıza verdi.</p> : (
              <ul className="mt-2 divide-y divide-line rounded-2xl border border-line text-sm" data-without-sharing>
                {data.withoutSharing.map((s) => (
                  <li key={s._id} className="flex flex-wrap justify-between gap-2 px-3 py-2"><span><b className="text-ink">{s.name}</b> <span className="tabular-nums text-muted">{s.studentNo}</span></span><span className="text-muted">{s.advisor || '—'} · {STATE[s.state]}</span></li>
                ))}
              </ul>
            )}
          </>
        )}
      </div>
    </section>
  );
}
