// Genel Ayarlar: bölüm başkanı kendi bölümünün burs puanlama ağırlıklarını ve net asgari ücreti değiştirir.
// Kurallar sunucudakiyle aynıdır (routes/adminSettings.routes.js): tam sayı 0–100, toplam 100, ücret sınırlar içinde.
import { useCallback, useEffect, useState } from 'react';
import { api } from '../../api/client';
import { Alert, Spinner } from '../../components/ui';
import { campusDateTime } from '../advisor/campus';

export default function Settings() {
  const [data, setData] = useState(null);
  const [weights, setWeights] = useState({});
  const [wage, setWage] = useState('');
  const [msg, setMsg] = useState({ kind: '', text: '' });
  const [busy, setBusy] = useState(false);

  const apply = useCallback((r) => {
    setData(r);
    setWeights(Object.fromEntries(Object.entries(r.weights).map(([k, v]) => [k, String(v)])));
    setWage(String(r.netWage));
  }, []);
  const load = useCallback(() => api('/admin/settings').then(apply).catch((e) => setMsg({ kind: 'error', text: e.message })), [apply]);
  useEffect(() => { load(); }, [load]);

  if (!data) return msg.text ? <><Alert>{msg.text}</Alert><button type="button" className="btn-ghost" onClick={load}>Tekrar dene</button></> : <Spinner />;

  const { min, max } = data.wageLimits;
  const total = data.criteria.reduce((n, c) => n + (Number(weights[c.key]) || 0), 0);
  const badWeight = data.criteria.some((c) => weights[c.key] === '' || !Number.isInteger(Number(weights[c.key])) || Number(weights[c.key]) < 0 || Number(weights[c.key]) > 100);
  const problem = badWeight ? 'Ağırlıklar 0 ile 100 arasında tam sayı olmalı'
    : total !== 100 ? `Ağırlıkların toplamı 100 olmalı (şu an ${total})`
      : wage === '' || !(Number(wage) >= min && Number(wage) <= max) ? 'Net asgari ücret 1.000 ile 1.000.000 TL arasında olmalı' : '';

  const save = async (e) => {
    e.preventDefault();
    if (problem) return;
    setBusy(true);
    setMsg({ kind: '', text: '' });
    try {
      const r = await api('/admin/settings', { method: 'PUT', body: { netWage: Number(wage), weights: Object.fromEntries(data.criteria.map((c) => [c.key, Number(weights[c.key])])) } });
      apply(r);
      setMsg({ kind: 'success', text: r.message });
    } catch (err) {
      setMsg({ kind: 'error', text: err.message });
    }
    setBusy(false);
  };
  const defaults = () => {
    setWeights(Object.fromEntries(Object.entries(data.defaults.weights).map(([k, v]) => [k, String(v)])));
    setWage(String(data.defaults.netWage));
  };

  return (
    <div className="mx-auto max-w-3xl space-y-4">
      <div>
        <h1>Genel Ayarlar</h1>
        <p className="text-sm text-muted">{data.department} bölümünün burs puanlama ayarları. Bu bölümün danışmanlarının sıralamasında kullanılır.</p>
        {data.updatedAt && <p className="text-sm text-muted" data-updated>Son değişiklik: {campusDateTime(data.updatedAt)} · {data.updatedBy}</p>}
      </div>
      <Alert kind={msg.kind} onClose={() => setMsg({ kind: '', text: '' })}>{msg.text}</Alert>
      <form className="card space-y-5 p-5" onSubmit={save} noValidate>
        <fieldset>
          <legend className="mb-2 text-base font-bold text-ink">Puanlama Ağırlıkları</legend>
          <div className="grid gap-4 sm:grid-cols-2">
            {data.criteria.map((c) => (
              <label key={c.key} className="block">
                <span className="label">{c.label}</span>
                <input className="input" type="number" inputMode="numeric" min="0" max="100" step="1" data-weight={c.key} value={weights[c.key] ?? ''} onChange={(e) => setWeights((w) => ({ ...w, [c.key]: e.target.value }))} />
              </label>
            ))}
          </div>
          <p className={`mt-2 text-sm font-bold ${total === 100 ? 'text-ok' : 'text-soon'}`} data-total>Toplam: {total} / 100</p>
        </fieldset>
        <label className="block max-w-xs">
          <span className="label">Net Asgari Ücret (TL)</span>
          <input className="input" type="number" inputMode="decimal" min={min} max={max} step="0.01" data-wage value={wage} onChange={(e) => setWage(e.target.value)} />
          <span className="mt-1 block text-xs text-muted">Yalnızca burs puanında kullanılır; Bilgi Formu’ndaki gelir dilimleri değişmez.</span>
        </label>
        <p className="text-sm text-muted">Öncelikli gruplar (şehit/gazi yakını, engelli, millî sporcu, afetzede) her biri için ayrıca +30 puan alır; toplam en çok 100’dür.</p>
        {problem && <p className="text-sm font-bold text-soon" data-problem>{problem}</p>}
        <div className="flex flex-wrap gap-2">
          <button type="submit" className="btn-primary" disabled={busy || Boolean(problem)}>{busy ? 'Kaydediliyor…' : 'Kaydet'}</button>
          <button type="button" className="btn-ghost" disabled={busy} onClick={defaults}>Varsayılan Değerleri Doldur</button>
        </div>
      </form>
    </div>
  );
}
