// KVKK arayüz parçaları (Faz 4): metin görünümü, giriş kapısı, "KVKK ve Onaylarım" sayfası, herkese açık aydınlatma
// metni ve kişisel veri uyarıları. Metinlerin tek kaynağı sunucudur (config/consents.js); hepsi TASLAK'tır.
import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { api } from '../api/client';
import { useAuth } from '../context/AuthContext';
import { Alert, ConfirmDialog, Spinner } from './ui';
import Icon from './icons';

const when = (d) => (d ? new Date(d).toLocaleString('tr-TR', { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit', timeZone: 'Europe/Istanbul' }) : '');

export function ConsentText({ item, open: initial = false }) {
  const [open, setOpen] = useState(initial);
  return (
    <div className="rounded-2xl border border-line bg-surface">
      <button type="button" className="flex w-full cursor-pointer items-center justify-between gap-3 px-4 py-3 text-left" aria-expanded={open} onClick={() => setOpen((x) => !x)}>
        <span className="font-bold text-ink">{item.title}</span>
        <span className="flex shrink-0 items-center gap-1 text-xs text-muted">{open ? 'Metni gizle' : 'Metni oku'}<Icon name="chevron" size={14} className={open ? '-rotate-90' : 'rotate-90'} /></span>
      </button>
      {open && (
        <div className="border-t border-line px-4 py-3 text-sm" data-consent-text={item.type}>
          <dl className="space-y-2">
            {item.sections.map(([k, v]) => (
              <div key={k}><dt className="font-bold text-ink">{k}</dt><dd className="text-body">{v}</dd></div>
            ))}
          </dl>
          <p className="pt-2 text-xs text-muted">Sürüm {item.version} · {item.draft}</p>
        </div>
      )}
    </div>
  );
}

// Adım 50: öğrencinin metinleri TEK metin olarak: bir açılır kutu, içinde her metin bir alt başlık
export function CombinedText({ title, items, open: initial = false }) {
  const [open, setOpen] = useState(initial);
  return (
    <div className="rounded-2xl border border-line bg-surface" data-combined-text>
      <button type="button" className="flex w-full cursor-pointer items-center justify-between gap-3 px-4 py-3 text-left" aria-expanded={open} onClick={() => setOpen((x) => !x)}>
        <span className="font-bold text-ink">{title}</span>
        <span className="flex shrink-0 items-center gap-1 text-xs text-muted">{open ? 'Metni gizle' : 'Metni oku'}<Icon name="chevron" size={14} className={open ? '-rotate-90' : 'rotate-90'} /></span>
      </button>
      {open && (
        <div className="max-h-[60vh] space-y-4 overflow-y-auto border-t border-line px-4 py-3 text-sm" tabIndex={0} role="region" aria-label={title}>
          {items.map((item, i) => (
            <section key={item.type} data-consent-text={item.type}>
              <h3 className="mb-1 text-base font-bold text-ink">{i + 1}. {item.title}</h3>
              <dl className="space-y-2">
                {item.sections.map(([k, v]) => (
                  <div key={k}><dt className="font-bold text-ink">{k}</dt><dd className="text-body">{v}</dd></div>
                ))}
              </dl>
            </section>
          ))}
          <p className="text-xs text-muted">Sürüm {[...new Set(items.map((x) => x.version))].join(', ')} · {items[0]?.draft}</p>
        </div>
      )}
    </div>
  );
}

// Metinler: öğrenci için tek metin, personel için kendi tek metni
function Texts({ bundle, items, open }) {
  if (bundle) return <CombinedText title={bundle.textTitle || bundle.title} items={items} open={open} />;
  return items.map((x, i) => <ConsentText key={x.type} item={x} open={open && i === 0} />);
}

// Karar geçmişi: aynı anda verilen kararlar (tek onay) tek satır
function decisionRows(history, single) {
  if (single) return history.map((h) => ({ at: h.at, text: h.granted ? 'Onaylandı' : 'Onaylanmadı', version: h.textVersion }));
  const groups = new Map();
  for (const h of history) {
    const key = new Date(h.at).toISOString();
    if (!groups.has(key)) groups.set(key, { at: h.at, list: [] });
    groups.get(key).list.push(h);
  }
  return [...groups.values()].map(({ at, list }) => {
    const optional = list.filter((h) => h.type !== 'aydinlatma');
    const granted = optional.length ? optional.every((h) => h.granted) : list.every((h) => h.granted);
    return { at, text: granted ? 'Onay verildi' : optional.length ? 'Onay geri alındı / verilmedi' : 'Metin okundu', version: [...new Set(list.map((h) => h.textVersion))].join(', ') };
  });
}

// Bir kitlenin kararları: öğrenci tek onayla bütün metinleri kabul eder (Adım 45); "rıza vermeden" seçilirse yalnızca
// zorunlu metinler (aydınlatma) kabul edilir, açık rızalar "verilmedi" olarak kaydedilir.
const decisionsFor = (items, approve) => Object.fromEntries(items.map((x) => [x.type, approve || x.required]));
const allGranted = (items) => items.every((x) => x.state.granted === true && x.state.current);
const optional = (items) => items.filter((x) => !x.required);

// Giriş kapısı: metinler (açılır) ve TEK onay. Varsayılan seçim yok; onay kutusu işaretlenmeden devam edilemez.
export function ConsentGate() {
  const { refresh, logout } = useAuth();
  const [data, setData] = useState(null);
  const [checked, setChecked] = useState(false);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  useEffect(() => { api('/consents/me').then(setData).catch((e) => setError(e.message)); }, []);
  const items = data?.items || [];
  const bundle = data?.bundle;
  const single = !bundle && items.length === 1 ? items[0] : null;
  const head = bundle || { title: single?.title, short: single?.short, action: single?.action };
  const save = async (approve) => {
    setBusy(true);
    setError('');
    try {
      await api('/consents/me', { method: 'POST', body: { decisions: decisionsFor(items, approve) } });
      await refresh();
    } catch (e) {
      setError(e.message);
      setBusy(false);
    }
  };
  return (
    <div className="min-h-screen bg-canvas px-4 py-8 text-ink" data-consent-gate>
      <main className="mx-auto max-w-3xl space-y-4">
        <div>
          <p className="text-xs font-bold uppercase tracking-wide text-muted">ÖDO · Kişisel Verilerin Korunması</p>
          <h1>KVKK Bilgilendirme ve Onay</h1>
          <p className="text-sm text-body">Devam etmeden önce aşağıdaki metinleri okuyun ve onayınızı verin. Onayınızı daha sonra <b>KVKK ve Onaylarım</b> sayfasından geri alabilirsiniz.</p>
          <p className="mt-1 text-xs font-bold text-soon">Metinler taslaktır; hukuk birimi onayından sonra kesinleşecektir.</p>
        </div>
        <Alert onClose={() => setError('')}>{error}</Alert>
        {!data ? !error && <Spinner /> : (
          <section className="card space-y-3 p-4" aria-labelledby="kvkk-onay-baslik" data-consent="bundle">
            <h2 id="kvkk-onay-baslik" className="text-lg font-bold text-ink">{head.title}</h2>
            <Texts bundle={bundle} items={items} open />
            <label className="flex items-start gap-2 rounded-2xl bg-soft px-3 py-3 text-sm text-ink">
              <input type="checkbox" className="mt-0.5 h-4 w-4 shrink-0 accent-su-navy" checked={checked} onChange={(e) => setChecked(e.target.checked)} data-consent-check />
              <span><b>{head.action}.</b> {head.short}</span>
            </label>
          </section>
        )}
        {data && (
          <div className="flex flex-wrap items-center gap-3">
            <button type="button" className="btn-primary" disabled={!checked || busy} onClick={() => save(true)}>{busy ? 'Kaydediliyor…' : 'Onayla ve devam et'}</button>
            <button type="button" className="btn-ghost" onClick={logout}>Çıkış yap</button>
            {!checked && <span className="text-xs text-muted">Devam etmek için onay kutusunu işaretleyin.</span>}
          </div>
        )}
        {bundle && optional(items).length > 0 && (
          <p className="text-xs text-muted">
            Açık rıza isteğe bağlıdır. Vermezseniz de ÖDO'yu kullanabilirsiniz; ancak Bilgi Formu cevaplarınız danışmanınıza gösterilmez, sağlık ve özel durum soruları sorulmaz, size yalnızca üniversite e-postanızdan ulaşılır.{' '}
            <button type="button" className="cursor-pointer font-bold text-ink underline" disabled={busy} onClick={() => save(false)} data-consent-decline>{bundle.decline}</button>
          </p>
        )}
      </main>
    </div>
  );
}

const STATE = { true: 'Verildi', false: 'Verilmedi', null: 'Karar verilmedi' };

// "KVKK ve Onaylarım": tek onayın durumu (tarih ve sürümle), onayı verme / geri alma, metinler ve karar geçmişi.
// Kayıtta her metin ayrı satırdır; ekranda öğrenci için tek onay olarak gösterilir (Adım 45).
export function KvkkPage() {
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  const [info, setInfo] = useState('');
  const [confirm, setConfirm] = useState(false);
  const load = useCallback(() => api('/consents/me').then(setData).catch((e) => setError(e.message)), []);
  useEffect(() => { load(); }, [load]);
  const items = data?.items || [];
  const extra = optional(items);
  const save = async (approve) => {
    try {
      const r = await api('/consents/me', { method: 'POST', body: { decisions: decisionsFor(items, approve) } });
      setData(r);
      setInfo(approve ? 'Onayınız kaydedildi.' : r.cleared ? 'Onayınız geri alındı; sağlık ve özel durum cevaplarınız kayıtlarınızdan silindi.' : 'Onayınız geri alındı.');
    } catch (e) {
      setError(e.message);
    }
  };
  const full = items.length > 0 && allGranted(items);
  const none = extra.length > 0 && extra.every((x) => x.state.granted !== true);
  const status = full ? 'Verildi' : none ? 'Verilmedi' : extra.length ? 'Kısmen verildi' : STATE[items[0]?.state.granted ?? null];
  const last = items.map((x) => x.state).filter((s) => s.at).sort((a, b) => new Date(b.at) - new Date(a.at))[0];
  const changed = items.some((x) => x.state.granted !== null && !x.state.current);
  const head = data?.bundle || { title: items[0]?.title };
  return (
    <div className="mx-auto max-w-4xl space-y-4" data-kvkk-page>
      <div>
        <h1>KVKK ve Onaylarım</h1>
        <p className="text-sm text-muted">Kişisel verilerinizin nasıl işlendiği ve verdiğiniz onay. {extra.length > 0 && 'Onayınızı istediğiniz zaman geri alabilir ya da yeniden verebilirsiniz; '}her karar tarih ve metin sürümüyle saklanır.</p>
      </div>
      <Alert onClose={() => setError('')}>{error}</Alert>
      <Alert kind="success" onClose={() => setInfo('')}>{info}</Alert>
      {!data ? !error && <Spinner /> : (
        <>
          <section className="card space-y-3 p-4" data-consent-row="bundle">
            <h2 className="text-lg font-bold text-ink">{head.title}</h2>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="text-sm text-body">
                Durum: <b className={full ? 'text-ok' : 'text-ink'} data-state>{status}</b>
                {last && <> · {when(last.at)}</>}
                {changed && <b className="ml-1 text-soon">(metin değişti, yeniden onay gerekir)</b>}
              </p>
              {extra.length > 0 && (full
                ? <button type="button" className="btn-ghost btn-sm" onClick={() => setConfirm(true)}>Onayımı geri al</button>
                : <button type="button" className="btn-primary btn-sm" onClick={() => save(true)}>Onay ver</button>)}
            </div>
            <Texts bundle={data.bundle} items={items} />
          </section>
          <section className="card overflow-hidden" aria-label="Karar geçmişi">
            <h2 className="px-4 py-3 text-lg font-bold text-ink">Karar Geçmişi</h2>
            <div className="overflow-x-auto" tabIndex={0} role="group" aria-label="Karar geçmişi tablosu">
              <table className="w-full min-w-[30rem] text-sm">
                <thead><tr>{['Tarih', 'Karar', 'Metin sürümü'].map((h) => <th key={h} className="th">{h}</th>)}</tr></thead>
                <tbody>{decisionRows(data.history, !data.bundle).map((h, i) => (
                  <tr key={i} data-history-row><td className="td whitespace-nowrap">{when(h.at)}</td><td className="td font-bold">{h.text}</td><td className="td text-xs text-muted">{h.version}</td></tr>
                ))}</tbody>
              </table>
            </div>
          </section>
          <p className="text-xs text-muted">KVKK m.11 kapsamındaki haklarınız (bilgi isteme, düzeltme, silme, itiraz) için üniversitenin başvuru yollarını kullanabilirsiniz. Metinler taslaktır.</p>
        </>
      )}
      {confirm && (
        <ConfirmDialog title="Onayı geri al" confirmLabel="Onayımı geri al" danger
          message="Açık rızalarınızın hepsi geri alınır: Bilgi Formu cevaplarınız ve belgeleriniz danışmanınıza ve bölüm başkanınıza gösterilmez, burs ihtiyaç sıralamasında yer almazsınız; sağlık, engel, kan grubu ve özel durum cevaplarınız kayıtlarınızdan SİLİNİR; size yalnızca üniversite e-postanızdan ulaşılır. Aydınlatma metninin okunduğu kaydı kalır."
          onConfirm={() => save(false)} onClose={() => setConfirm(false)} />
      )}
    </div>
  );
}

// Herkese açık aydınlatma metni (giriş gerekmez)
export function PublicNotice() {
  const [data, setData] = useState(null);
  useEffect(() => { api('/meta/consents').then(setData).catch(() => setData({ items: [] })); }, []);
  const notice = data?.items.find((x) => x.type === 'aydinlatma');
  return (
    <div className="min-h-screen bg-canvas px-4 py-8 text-ink">
      <main className="mx-auto max-w-3xl space-y-4">
        <Link to="/" className="text-sm font-bold text-ink underline">← ÖDO'ya dön</Link>
        <h1>KVKK Aydınlatma Metni</h1>
        {!data ? <Spinner /> : !notice ? <p>Metin yüklenemedi.</p> : (
          <>
            <CombinedText title={data.bundle?.textTitle || 'KVKK Aydınlatma ve Açık Rıza Metni'} items={data.items.filter((x) => (data.bundle?.types || ['aydinlatma']).includes(x.type))} open />
            {data.items.filter((x) => !(data.bundle?.types || ['aydinlatma']).includes(x.type)).map((x) => <ConsentText key={x.type} item={x} />)}
          </>
        )}
      </main>
    </div>
  );
}

// Alt bilgi: her sayfada aydınlatma metni bağlantısı
export function KvkkFooter({ signedIn }) {
  return (
    <footer className="mt-8 flex flex-wrap items-center justify-center gap-x-4 gap-y-1 border-t border-line pt-4 text-xs text-muted" data-kvkk-footer>
      <Link to="/kvkk-aydinlatma" className="underline hover:text-ink">KVKK Aydınlatma Metni</Link>
      {signedIn && <Link to="/kvkk" className="underline hover:text-ink">KVKK ve Onaylarım</Link>}
      <span>Metinler taslaktır.</span>
    </footer>
  );
}

// Kişisel veri toplayan formların üstündeki kısa not
export function KvkkFormNote({ children }) {
  return (
    <p className="flex items-start gap-2 rounded-2xl bg-soft px-3 py-2 text-xs text-body" data-kvkk-note>
      <Icon name="shield" size={16} className="mt-px shrink-0" />
      <span>{children} Ayrıntı: <Link to="/kvkk-aydinlatma" className="font-bold underline">KVKK Aydınlatma Metni</Link>.</span>
    </p>
  );
}

// Dışa aktarma / yazdırma pencerelerindeki uyarı
export function KvkkExportNote() {
  return (
    <p className="flex items-start gap-2 rounded-2xl border border-line bg-soft px-3 py-2 text-xs text-body" data-kvkk-export>
      <Icon name="lock" size={16} className="mt-px shrink-0" />
      <span><b>Bu dosya kişisel veri içerir (KVKK).</b> Yalnızca danışmanlık görevi için kullanın, yetkisiz kişilerle paylaşmayın ve işiniz bitince silin. İndirme kaydedilir.</span>
    </p>
  );
}
