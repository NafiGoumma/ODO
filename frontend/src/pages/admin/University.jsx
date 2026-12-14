// Yönetici "Üniversite Bağlantısı": öğrencinin temel bilgileri ve öğrenci–danışman eşleşmesi üniversite sisteminden gelir.
// Bölüm başkanı eşitleme geçmişini ve kendi bölümündeki danışman değişikliklerini görür. Eşitleme kendiliğinden yapılır
// (sunucu açılışında ve her gece). "Bağlantı Ayarları" (Faz 2): API adresi, anahtarı, zaman aşımı ve gece eşitleme saati
// panelden değişir; ayar üniversite geneline uygulanır ve kaydetmeden önce sunucu bağlantıyı dener.
import { useCallback, useEffect, useState } from 'react';
import { api } from '../../api/client';
import { Alert, ConfirmDialog, EmptyState, Field, Modal, Spinner } from '../../components/ui';
import { formatCount } from '../../components/enterprise';
import { Notice, State } from '../../components/design';
import { campusDateTime } from '../advisor/campus';

const STATUS = { running: 'Sürüyor', success: 'Başarılı', partial: 'Uyarılarla tamamlandı', failed: 'Başarısız' };
const STATUS_ICON = { running: 'hourglass', success: 'checkCircle', partial: 'alert', failed: 'xCircle' };
const TRIGGER = { auto: 'Gece eşitlemesi', startup: 'Sunucu açılışı', manual: 'Sistem yöneticisi' };
const state = (r) => <State icon={STATUS_ICON[r.status]} warn={r.status === 'failed' || r.status === 'partial'}>{STATUS[r.status]}</State>;
const by = (r) => TRIGGER[r.trigger];

function Details({ id, onClose }) {
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  useEffect(() => { api(`/admin/university/runs/${id}`).then(setData).catch((e) => setError(e.message)); }, [id]);
  return (
    <Modal title="Eşitleme Detayları" subtitle={data ? campusDateTime(data.startedAt) : ''} onClose={onClose} wide
      footer={<button type="button" className="btn-ghost mr-auto" onClick={onClose}>Kapat</button>}>
      <div data-sync-details className="space-y-5">
        <Alert>{error}</Alert>
        {!data ? !error && <Spinner /> : (
          <>
            <dl className="grid grid-cols-2 gap-x-6 gap-y-3 sm:grid-cols-4">
              <div><dt className="text-xs text-muted">Durum</dt><dd className="text-sm font-bold text-ink">{state(data)}</dd></div>
              <div><dt className="text-xs text-muted">Başlatan</dt><dd className="text-sm font-bold text-ink">{by(data)}</dd></div>
              <div data-count="advisorChanged"><dt className="text-xs text-muted">Bölümünüzde Danışman Değişikliği</dt><dd className="text-sm font-bold tabular-nums text-ink">{formatCount(data.advisorChanged)}</dd></div>
            </dl>
            <section aria-label="Danışman değişiklikleri">
              <h3 className="mb-2 text-sm font-bold text-ink">Bölümünüzde Danışmanı Değişen Öğrenciler</h3>
              {!data.changes.length ? <p className="rounded-2xl bg-soft px-4 py-3 text-sm text-body">Bu eşitlemede danışman değişikliği yok.</p> : (
                <div className="overflow-x-auto rounded-2xl border border-line" tabIndex={0} role="group" aria-label="Danışman değişiklikleri tablosu">
                  <table className="w-full min-w-[30rem]">
                    <thead><tr>{['Öğrenci', 'Öğrenci No', 'Önceki Danışman', 'Yeni Danışman'].map((h) => <th key={h} className="th">{h}</th>)}</tr></thead>
                    <tbody>{data.changes.map((c) => (
                      <tr key={c.studentId} data-change={c.studentNo}>
                        {[c.name, c.studentNo, c.fromName || '—', c.toName].map((v, i) => <td key={i} className="td text-sm text-body">{v}</td>)}
                      </tr>
                    ))}</tbody>
                  </table>
                </div>
              )}
              <p className="mt-2 text-xs text-muted">Önceki danışmanın görüşme kayıtları ve notları silinmez.</p>
            </section>
            {data.problems.length > 0 && (
              <section aria-label="Uyarılar">
                <h3 className="mb-2 text-sm font-bold text-ink">Uyarılar</h3>
                <ul data-problems className="space-y-1 rounded-2xl bg-soft px-4 py-3 text-sm text-body">{data.problems.map((p) => <li key={p}>{p}</li>)}</ul>
              </section>
            )}
          </>
        )}
      </div>
    </Modal>
  );
}

const PROVIDER = { selcuk: 'Selçuk Üniversitesi API', deneme: 'Deneme servisi sözleşmesi' };
const HOURS = Array.from({ length: 24 }, (_, h) => h);
const sourceText = (s) => (s === 'panel' ? 'panelden ayarlandı' : 'sunucu ayarı (.env)');

function ConnectionSettings({ onSaved }) {
  const [cfg, setCfg] = useState(null);
  const [form, setForm] = useState(null);
  const [busy, setBusy] = useState('');
  const [result, setResult] = useState(null); // { kind, text }
  const [confirm, setConfirm] = useState(false);
  const fill = (c) => {
    setCfg(c);
    setForm({ baseUrl: c.baseUrl, apiKey: '', removeKey: false, timeout: String(c.timeoutMs / 1000), syncHour: String(c.syncHour) });
  };
  useEffect(() => { api('/admin/university/settings').then(fill).catch((e) => setResult({ kind: 'error', text: e.message })); }, []);

  const payload = () => ({
    baseUrl: form.baseUrl.trim(),
    ...(form.removeKey ? { apiKey: null } : form.apiKey ? { apiKey: form.apiKey } : {}),
    timeoutMs: Math.round(Number(String(form.timeout).replace(',', '.')) * 1000),
    syncHour: form.syncHour === 'off' ? 'off' : Number(form.syncHour),
  });
  const send = async (kind) => {
    setBusy(kind);
    setResult(null);
    try {
      if (kind === 'test') {
        const r = await api('/admin/university/settings/test', { method: 'POST', body: payload() });
        setResult({ kind: 'success', text: `Bağlantı başarılı (${r.ms} ms). ${r.detail}` });
      } else {
        const r = await api('/admin/university/settings', { method: 'PUT', body: payload() });
        fill(r);
        setResult({ kind: 'success', text: `Kaydedildi. Bağlantı testi başarılı (${r.test.detail}). Yeni ayar bir sonraki istekten itibaren geçerli.` });
        onSaved();
      }
    } catch (e) {
      setResult({ kind: 'error', text: e.message });
    } finally {
      setBusy('');
    }
  };
  const reset = async () => {
    const r = await api('/admin/university/settings/reset', { method: 'POST' });
    fill(r);
    setResult({ kind: 'success', text: 'Sunucu ayarlarına (.env) dönüldü.' });
    onSaved();
  };
  const set = (patch) => setForm((f) => ({ ...f, ...patch }));
  const fromPanel = cfg && Object.values(cfg.source).includes('panel');

  return (
    <section className="card p-5" aria-labelledby="baglanti-ayarlari" data-settings>
      <h2 id="baglanti-ayarlari" className="text-lg font-bold text-ink">Bağlantı Ayarları</h2>
      <p className="mb-3 text-sm text-muted">Üniversite sisteminin adresi ve eşitleme saati. Kaydetmeden önce bağlantı denenir; deneme başarısızsa hiçbir şey değişmez.</p>
      <Notice className="mb-4" data-global-warning><b>Bu ayar bütün bölümleri etkiler.</b> Bütün kullanıcıların girişi bu adres üzerinden doğrulanır; yanlış bir adres herkesin girişini durdurabilir. Her değişiklik kimin yaptığıyla birlikte kaydedilir.</Notice>
      <Alert kind={result?.kind} onClose={() => setResult(null)}>{result?.text}</Alert>
      {!form ? !result && <Spinner /> : (
        <form className="grid grid-cols-1 gap-4 md:grid-cols-2" onSubmit={(e) => { e.preventDefault(); send('save'); }}>
          <div className="md:col-span-2">
            <p className="label">Sağlayıcı</p>
            <p className="font-bold text-ink" data-provider>{PROVIDER[cfg.provider]} <span className="text-xs font-normal text-muted">(yalnızca sunucu ayarından değişir)</span></p>
          </div>
          <div className="md:col-span-2">
            <Field label="API adresi" hint={`${sourceText(cfg.source.baseUrl)} · İzin verilen sunucular: ${cfg.allowedHosts.length ? cfg.allowedHosts.join(', ') : 'tanımlı değil'}${cfg.production ? '' : ' (ve bu bilgisayar)'}`}>
              <input type="url" className="input" name="baseUrl" required maxLength={300} inputMode="url" autoComplete="off" spellCheck={false} placeholder="https://tf.selcuk.edu.tr/testapi" value={form.baseUrl} onChange={(e) => set({ baseUrl: e.target.value })} />
            </Field>
          </div>
          <div>
            <Field label="API anahtarı" hint={!cfg.secretsEnabled ? 'Sunucuda şifreleme anahtarı (SETTINGS_SECRET) tanımlı olmadığından anahtar buradan kaydedilemez.' : `${cfg.apiKeySet ? 'Ayarlı' : 'Ayarlı değil'} · ${sourceText(cfg.source.apiKey)}. Anahtar hiçbir zaman gösterilmez; değiştirmek için yenisini yazın.`}>
              <input type="password" className="input" name="apiKey" autoComplete="new-password" maxLength={500} disabled={!cfg.secretsEnabled || form.removeKey} placeholder={cfg.apiKeySet ? '••••••••' : 'Gerekmiyorsa boş bırakın'} value={form.apiKey} onChange={(e) => set({ apiKey: e.target.value })} />
            </Field>
            {cfg.source.apiKey === 'panel' && (
              <label className="mt-2 flex items-center gap-2 text-sm text-body">
                <input type="checkbox" className="h-4 w-4 accent-su-navy" checked={form.removeKey} onChange={(e) => set({ removeKey: e.target.checked, apiKey: '' })} /> Panel anahtarını kaldır
              </label>
            )}
          </div>
          <Field label="Zaman aşımı (saniye)" hint={`1 ile 30 arasında · ${sourceText(cfg.source.timeoutMs)}`}>
            <input type="number" className="input" name="timeout" required min={1} max={30} step={1} inputMode="numeric" value={form.timeout} onChange={(e) => set({ timeout: e.target.value })} />
          </Field>
          <Field label="Gece eşitleme saati" hint={sourceText(cfg.source.syncHour)}>
            <select className="input" name="syncHour" value={form.syncHour} onChange={(e) => set({ syncHour: e.target.value })}>
              <option value="off">Kapalı</option>
              {HOURS.map((h) => <option key={h} value={String(h)}>{`${String(h).padStart(2, '0')}:00`}</option>)}
            </select>
          </Field>
          <div className="flex flex-wrap items-center gap-2 md:col-span-2">
            <button type="submit" className="btn-primary" disabled={Boolean(busy)}>{busy === 'save' ? 'Deneniyor ve kaydediliyor…' : 'Kaydet'}</button>
            <button type="button" className="btn-ghost" disabled={Boolean(busy)} onClick={() => send('test')}>{busy === 'test' ? 'Deneniyor…' : 'Bağlantıyı test et'}</button>
            {fromPanel && <button type="button" className="btn-ghost" disabled={Boolean(busy)} onClick={() => setConfirm(true)}>Varsayılana dön</button>}
          </div>
          <p className="text-xs text-muted md:col-span-2" data-last-change>
            {cfg.lastChange ? `Son değişiklik: ${campusDateTime(cfg.lastChange.at)} · ${cfg.lastChange.byName || '—'}${cfg.lastChange.action === 'reset' ? ' (varsayılana dönüldü)' : ''}` : 'Panelden henüz değişiklik yapılmadı; sunucu ayarları geçerli.'}
          </p>
        </form>
      )}
      {confirm && (
        <ConfirmDialog title="Varsayılana dön" confirmLabel="Varsayılana dön" message="Panelden kaydedilen adres, anahtar, zaman aşımı ve saat kaldırılır; sunucu ayarları (.env) geçerli olur. Bu değişiklik bütün bölümleri etkiler." onConfirm={reset} onClose={() => setConfirm(false)} />
      )}
    </section>
  );
}

export default function University() {
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  const [openId, setOpenId] = useState(null);
  const load = useCallback(() => api('/admin/university').then((r) => { setData(r); setError(''); }).catch((e) => setError(e.message)), []);
  useEffect(() => { load(); }, [load]);

  const last = data?.runs?.[0];
  return (
    <div className="mx-auto max-w-6xl space-y-4">
      <div>
        <h1>Üniversite Bağlantısı</h1>
        <p className="text-sm text-muted">Öğrencilerin temel bilgileri (ad soyad, numara, bölüm, sınıf, GANO, öğrenci durumu) ve danışmanları üniversite sisteminden gelir. Danışman değişikliği üniversite sisteminde yapılır ve eşitlemeyle buraya yansır. Eşitleme kendiliğinden yapılır; burada yalnızca bölümünüzü ilgilendiren sonuçlar gösterilir.</p>
      </div>

      <Alert onClose={() => setError('')}>{error}</Alert>

      {!data ? !error && <Spinner /> : (
        <>
          {data.mock && <Notice data-mock>Şu anda <b>deneme üniversite servisi</b> kullanılıyor (uydurma veri). Üniversitenin gerçek API bilgileri gelince yalnızca bağlantı ayarı değişecek.</Notice>}
          <section className="card grid grid-cols-1 gap-4 p-5 sm:grid-cols-3" aria-label="Bağlantı durumu">
            <div data-connection>
              <p className="text-xs text-muted">Bağlantı</p>
              <p className="font-bold text-ink">{data.configured ? <State icon="checkCircle">Ayarlı{data.host ? ` · ${data.host}` : ''}</State> : <State icon="alert" warn>Ayarlanmamış</State>}</p>
            </div>
            <div>
              <p className="text-xs text-muted">Otomatik Eşitleme</p>
              <p className="font-bold text-ink">{data.syncHour === null ? 'Kapalı' : `Her gece ${String(data.syncHour).padStart(2, '0')}:00 ve sunucu açılışında`}</p>
            </div>
            <div data-last>
              <p className="text-xs text-muted">Son Eşitleme</p>
              <p className="font-bold text-ink">{last ? <>{campusDateTime(last.startedAt)} · {state(last)}</> : 'Henüz yapılmadı'}</p>
            </div>
          </section>

          <ConnectionSettings onSaved={load} />

          <section className="card overflow-hidden" aria-label="Eşitleme geçmişi">
            <div className="px-4 py-3"><h2 className="text-lg font-bold text-ink">Eşitleme Geçmişi</h2></div>
            {!data.runs.length ? <EmptyState icon="history" title="Henüz eşitleme yapılmadı." /> : (
              <div className="overflow-x-auto" tabIndex={0} role="group" aria-label="Eşitleme tablosu">
                <table className="w-full max-md:block md:min-w-[46rem]">
                  <thead className="max-md:sr-only">
                    <tr>{['Tarih', 'Başlatan', 'Durum', 'Danışman Değişikliği'].map((h) => <th key={h} className="th">{h}</th>)}<th className="th"><span className="sr-only">İşlemler</span></th></tr>
                  </thead>
                  <tbody className="max-md:block">
                    {data.runs.map((r) => (
                      <tr key={r._id} data-run={r._id} className="hover:bg-soft max-md:grid max-md:grid-cols-[minmax(0,1fr)_auto] max-md:gap-x-3 max-md:gap-y-1 max-md:border-t max-md:border-line max-md:px-4 max-md:py-3">
                        <td className="td whitespace-nowrap font-bold text-ink max-md:border-0 max-md:p-0">{campusDateTime(r.startedAt)}</td>
                        <td className="td text-ink max-md:col-start-1 max-md:row-start-2 max-md:border-0 max-md:p-0 max-md:text-muted">{by(r)}</td>
                        <td className="td max-md:col-start-1 max-md:row-start-3 max-md:border-0 max-md:p-0">{state(r)}</td>
                        <td className="td tabular-nums text-ink max-md:col-start-1 max-md:row-start-4 max-md:border-0 max-md:p-0"><span className="md:hidden">Danışman değişikliği: </span>{formatCount(r.advisorChanged)}</td>
                        <td className="td max-md:col-start-2 max-md:row-span-4 max-md:row-start-1 max-md:self-center max-md:border-0 max-md:p-0 md:text-right">
                          <button type="button" className="btn-ghost btn-sm whitespace-nowrap" aria-label={`${campusDateTime(r.startedAt)} eşitlemesi: detayları gör`} onClick={() => setOpenId(r._id)}>Detayları Gör</button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        </>
      )}
      {openId && <Details id={openId} onClose={() => setOpenId(null)} />}
    </div>
  );
}
