// "Görüşme Saatlerim" (Faz 6): danışman bu dönemin haftalık görüşme saatlerini belirler. Öğrencinin randevu
// isteyebileceği saatler buradan üretilir. Tanımlanmamışsa genel saatler (Pzt–Cum 09:00–17:00) geçerlidir.
import { useEffect, useState } from 'react';
import { api } from '../../api/client';
import { Alert, Spinner } from '../../components/ui';
import Icon from '../../components/icons';

const blank = (day = 1) => ({ day, from: '10:00', to: '12:00', mode: 'in_person', location: '' });

export default function OfficeHours() {
  const [data, setData] = useState(null);
  const [rows, setRows] = useState([]);
  const [note, setNote] = useState('');
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [busy, setBusy] = useState(false);

  const fill = (r) => { setData(r); setRows(r.slots.map((s) => ({ ...s }))); setNote(r.note || ''); };
  useEffect(() => { api('/danisman/office-hours').then(fill).catch((e) => setError(e.message)); }, []);
  if (!data) return error ? <Alert>{error}</Alert> : <Spinner />;

  const set = (i, patch) => setRows((r) => r.map((x, j) => (j === i ? { ...x, ...patch } : x)));
  const save = async () => {
    setBusy(true);
    setError('');
    setNotice('');
    try {
      const r = await api('/danisman/office-hours', { method: 'PUT', body: { slots: rows.map((s) => ({ ...s, day: Number(s.day) })), note } });
      fill({ ...data, ...r });
      setNotice('Görüşme saatleriniz kaydedildi. Öğrencileriniz yalnızca bu saatlerde randevu isteyebilir.');
    } catch (e) {
      setError(e.message);
    }
    setBusy(false);
  };
  const { days, modes, limits } = data;

  return (
    <div className="mx-auto max-w-4xl">
      <h1>Görüşme Saatlerim</h1>
      <p className="mb-3 text-sm text-muted">{data.term} dönemi için haftalık görüşme saatleriniz. Öğrenciler randevu isterken yalnızca bu saatlerdeki boş zamanları görür; daha önce verilmiş randevular değişmez.</p>
      {!data.custom && <p className="mb-3 rounded-2xl border border-line bg-soft px-4 py-3 text-sm text-ink" data-general>Henüz saat belirlemediniz: genel saatler (Pazartesi–Cuma 09:00–17:00) geçerlidir. Kaydettiğinizde sizin saatleriniz kullanılır.</p>}
      <Alert onClose={() => setError('')}>{error}</Alert>
      <Alert kind="success" onClose={() => setNotice('')}>{notice}</Alert>

      <section className="card space-y-3 p-4" aria-label="Haftalık saatler">
        {!rows.length && <p className="text-sm text-muted" data-empty>Bu dönem için görüşme saati yok: öğrencileriniz randevu isteyemez.</p>}
        {rows.map((s, i) => (
          <div key={i} data-hours-row className="grid gap-2 sm:grid-cols-[minmax(0,1.2fr)_minmax(0,0.9fr)_minmax(0,0.9fr)_minmax(0,1.1fr)_minmax(0,1.6fr)_auto] sm:items-end">
            <label className="block min-w-0"><span className="label">Gün</span>
              <select className="input" value={s.day} onChange={(e) => set(i, { day: Number(e.target.value) })}>
                {Object.entries(days).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
              </select>
            </label>
            <label className="block min-w-0"><span className="label">Başlangıç</span>
              <input className="input" type="time" step={300} min={limits.earliest} max={limits.latest} value={s.from} onChange={(e) => set(i, { from: e.target.value })} />
            </label>
            <label className="block min-w-0"><span className="label">Bitiş</span>
              <input className="input" type="time" step={300} min={limits.earliest} max={limits.latest} value={s.to} onChange={(e) => set(i, { to: e.target.value })} />
            </label>
            <label className="block min-w-0"><span className="label">Görüşme şekli</span>
              <select className="input" value={s.mode} onChange={(e) => set(i, { mode: e.target.value })}>
                {Object.entries(modes).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
              </select>
            </label>
            <label className="block min-w-0"><span className="label">Yer / bilgi</span>
              <input className="input" maxLength={120} placeholder={s.mode === 'online' ? 'ör. Teams' : 'ör. Oda 214'} value={s.location} onChange={(e) => set(i, { location: e.target.value })} />
            </label>
            <button type="button" className="btn-ghost btn-sm" aria-label={`Satırı kaldır: ${days[s.day]} ${s.from}–${s.to}`} onClick={() => setRows((r) => r.filter((_, j) => j !== i))}><Icon name="x" size={14} /></button>
          </div>
        ))}
        <button type="button" className="btn-ghost btn-sm" disabled={rows.length >= limits.max} onClick={() => setRows((r) => [...r, blank(r.length ? Math.min(5, r[r.length - 1].day + 1) : 1)])}><Icon name="plus" size={14} /> Saat ekle</button>
        <label className="block"><span className="label">Not (öğrenciler ve bölüm başkanı görür)</span>
          <textarea className="input min-h-20" maxLength={500} value={note} onChange={(e) => setNote(e.target.value)} placeholder="ör. Sınav haftasında saatler değişebilir." />
        </label>
        <p className="text-xs text-muted">Saatler {limits.earliest}–{limits.latest} arasında, her aralık en az 30 dakika olmalı ve aynı gün çakışmamalıdır. Randevular 30 dakikalıktır.</p>
        <div className="flex justify-end"><button type="button" className="btn-primary" disabled={busy} onClick={save}>{busy ? 'Kaydediliyor…' : 'Kaydet'}</button></div>
      </section>
    </div>
  );
}
