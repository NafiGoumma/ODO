// Bölüm başkanı: "Görüşme Saatleri" (Faz 6). Bölümdeki danışmanların bu dönemki haftalık saatleri; PDF ve Excel çıktısı.
import { useEffect, useState } from 'react';
import { api } from '../../api/client';
import { Alert, Spinner } from '../../components/ui';
import Icon from '../../components/icons';
import { fetchFile, saveFile } from '../advisor/files';
import { KvkkExportNote } from '../../components/kvkk';

const DAYS = { 1: 'Pazartesi', 2: 'Salı', 3: 'Çarşamba', 4: 'Perşembe', 5: 'Cuma' };
const MODES = { in_person: 'Yüz yüze', online: 'Çevrim içi' };

export default function AdminOfficeHours() {
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState('');
  useEffect(() => { api('/admin/office-hours').then(setData).catch((e) => setError(e.message)); }, []);

  const download = async (kind) => {
    setBusy(kind);
    setError('');
    try {
      saveFile(await fetchFile(`/admin/office-hours/export.${kind}`));
    } catch (e) {
      setError(e.message);
    }
    setBusy('');
  };

  return (
    <div className="mx-auto max-w-6xl">
      <div className="mb-3 flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1>Görüşme Saatleri</h1>
          <p className="text-sm text-muted">Bölümünüzdeki danışmanların {data?.term || 'bu dönem'} haftalık görüşme saatleri.</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <button type="button" className="btn-ghost" disabled={!data || Boolean(busy)} onClick={() => download('pdf')}><Icon name="pdf" size={18} /> {busy === 'pdf' ? 'Hazırlanıyor…' : 'PDF İndir'}</button>
          <button type="button" className="btn-primary" disabled={!data || Boolean(busy)} onClick={() => download('xlsx')}><Icon name="xls" size={18} /> {busy === 'xlsx' ? 'Hazırlanıyor…' : 'Excel İndir'}</button>
        </div>
      </div>
      <div className="mb-3"><KvkkExportNote /></div>
      <Alert onClose={() => setError('')}>{error}</Alert>
      {!data ? (!error && <Spinner />) : (
        <section className="card overflow-hidden" aria-label="Danışmanların görüşme saatleri">
          {!data.advisors.length && <p className="p-4 text-sm text-muted">Bölümde danışman yok.</p>}
          <ul className="divide-y divide-line">
            {data.advisors.map((a) => (
              <li key={a._id} className="p-4" data-advisor-hours={a._id}>
                <div className="mb-2 flex flex-wrap items-baseline justify-between gap-2">
                  <h2 className="text-base font-bold text-ink">{a.name}</h2>
                  <span className={`rounded-full px-3 py-0.5 text-xs font-bold ${a.custom ? 'bg-tint text-ink' : 'bg-soft text-muted'}`}>{a.custom ? 'Danışmanın belirlediği' : 'Genel saatler'}</span>
                </div>
                {a.slots.length ? (
                  <ul className="grid gap-1 text-sm sm:grid-cols-2 lg:grid-cols-3">
                    {a.slots.map((s, i) => (
                      <li key={i} className="flex min-w-0 gap-2"><span className="w-24 shrink-0 font-semibold text-ink">{DAYS[s.day]}</span><span className="min-w-0 text-ink">{s.from}–{s.to} · {MODES[s.mode]}{s.location ? ` · ${s.location}` : ''}</span></li>
                    ))}
                  </ul>
                ) : <p className="text-sm text-muted">Bu dönem görüşme saati yok.</p>}
                {a.note && <p className="mt-2 text-sm text-muted">{a.note}</p>}
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}
