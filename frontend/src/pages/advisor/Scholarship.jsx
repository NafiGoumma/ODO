// Burs Talebi: sistem öğrencileri burs puanına göre sıralar, danışman sayıyı belirler, ilk N öğrenci Excel'e aktarılır.
// Bilerek sade: arama, süzgeç, burs türü ve tek tek seçim yoktur.
import { useCallback, useEffect, useRef, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { api } from '../../api/client';
import { Alert, Avatar, EmptyState, Spinner } from '../../components/ui';
import Icon from '../../components/icons';
import { formatCount } from '../../components/enterprise';
import { fetchFile, saveFile } from './files';
import { IncompleteWarning } from '../../components/FormPreview';
import { KvkkExportNote } from '../../components/kvkk';

export default function Scholarship() {
  const [params, setParams] = useSearchParams();
  const asked = params.get('sayi');
  const page = Number(params.get('page')) || 1;
  const [data, setData] = useState(null);
  const [text, setText] = useState(asked ?? '');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const latest = useRef(0);

  const change = useCallback((patch) => {
    setParams(() => {
      const next = new URLSearchParams(window.location.search);
      Object.entries(patch).forEach(([k, v]) => (v === '' ? next.delete(k) : next.set(k, v)));
      return next;
    }, { replace: true });
  }, [setParams]);

  const query = new URLSearchParams({ page: String(page), ...(asked !== null ? { count: asked } : {}) });
  const url = `/danisman/scholarship?${query}`;
  const load = useCallback(() => {
    const id = ++latest.current;
    return api(url)
      .then((r) => { if (id === latest.current) { setData(r); setError(''); } })
      .catch((e) => { if (id === latest.current) setError(e.message); });
  }, [url]);
  useEffect(() => { load(); }, [load]);
  // Alanı sunucunun kabul ettiği sayıyla eşitle (ilk açılış ve sınırı aşan giriş)
  useEffect(() => {
    if (data && (asked === null || Number(asked) === data.count || Number(asked) > data.evaluated)) setText(String(data.count));
  }, [data, asked]);

  // Yazarken kısa bekleme; sayı değişince seçim kendiliğinden yenilenir
  useEffect(() => {
    if (text === '' || text === asked || (asked === null && Number(text) === data?.count)) return undefined;
    const timer = setTimeout(() => change({ sayi: text }), 300);
    return () => clearTimeout(timer);
  }, [text, asked, data?.count, change]);

  const [warn, setWarn] = useState(false);
  const max = data?.evaluated || 0;
  const count = data?.count || 0;
  const step = (by) => {
    const next = String(Math.max(0, Math.min(max, count + by)));
    setText(next);
    change({ sayi: next });
  };
  const exportExcel = async () => {
    setBusy(true);
    setError('');
    try {
      saveFile(await fetchFile(`/danisman/scholarship/export.xlsx?count=${count}`));
    } catch (e) {
      setError(e.message);
    }
    setBusy(false);
  };

  const exportForms = async () => {
    setBusy(true);
    setError('');
    try {
      saveFile(await fetchFile(`/danisman/scholarship/forms.pdf?count=${count}`));
    } catch (e) {
      setError(e.message);
    }
    setBusy(false);
  };
  const missingForms = data?.selectedIncomplete || 0;

  return (
    <div className="mx-auto max-w-6xl">
      {warn && <IncompleteWarning text={`Seçilen ${formatCount(count)} öğrencinin ${formatCount(missingForms)} tanesinin formu eksik. Eksik formlar üzerlerinde uyarıyla dosyaya eklenir. Devam edilsin mi?`} action="Yine de İndir" onConfirm={exportForms} onClose={() => setWarn(false)} />}
      <h1>Burs Talebi</h1>
      <p className="mb-3 text-sm text-muted">Öğrenci Burs Değerlendirme Listesi</p>
      <div className="mb-3"><KvkkExportNote /></div>
      <Alert onClose={() => setError('')}>{error}</Alert>

      {!data ? (error ? <button type="button" className="btn-ghost" onClick={load}>Tekrar dene</button> : <Spinner />) : (
        <div className="grid grid-cols-1 items-start gap-4 lg:grid-cols-[minmax(0,1fr)_21rem]">
          {/* Telefonda seçim paneli listenin üstündedir; geniş ekranda sağda durur */}
          <div className="min-w-0 space-y-4 lg:sticky lg:top-20 lg:order-2">
            <div className="card divide-y divide-line text-center">
              <div className="flex flex-col-reverse px-4 py-3" data-stat="total">
                <p className="text-sm text-muted">Toplam Öğrenci</p>
                <p className="font-display text-3xl font-extrabold tabular-nums text-ink">{formatCount(data.total)}</p>
              </div>
              <div className="px-4 py-3">
                <div className="flex flex-col-reverse" data-stat="evaluated">
                  <p className="text-sm text-muted">Değerlendirilen Öğrenci</p>
                  <p className="font-display text-3xl font-extrabold tabular-nums text-ink">{formatCount(data.evaluated)}</p>
                </div>
                {data.incomplete > 0 && <p className="mt-1 inline-flex items-center gap-1.5 text-sm font-bold text-soon" data-incomplete-count><Icon name="alert" size={17} />{formatCount(data.incomplete)} öğrencinin bilgisi eksik</p>}
                {data.withoutConsent > 0 && <p className="mt-1 text-xs text-muted" data-without-consent>{formatCount(data.withoutConsent)} öğrenci, Bilgi Formu'nun paylaşılmasına açık rıza vermediği için (KVKK) sıralamada yer almıyor.</p>}
              </div>
            </div>

            <section className="card p-4" aria-labelledby="burs-sayisi">
              <h2 id="burs-sayisi" className="text-base font-bold text-ink">Burs Almaya Hak Kazanacak Öğrenci Sayısı</h2>
              <p className="mt-1 text-sm text-muted">Kaç öğrencinin listeye alınacağını belirleyiniz. Sistem en yüksek puana sahip öğrencileri otomatik olarak seçecektir.</p>
              <label className="mt-3 block">
                <span className="label">Öğrenci sayısını giriniz</span>
                <span className="flex items-center gap-3">
                  <button type="button" className="btn-ghost h-11 w-11 !px-0 text-xl" aria-label="Sayıyı azalt" disabled={count <= 0} onClick={(e) => { e.preventDefault(); step(-1); }}>−</button>
                  <input className="input w-24 text-center !text-lg font-bold" type="number" inputMode="numeric" min="0" max={max} value={text} disabled={!max}
                    onChange={(e) => setText(e.target.value.replace(/\D/g, ''))} onBlur={() => { if (text === '') setText(String(count)); }} />
                  <button type="button" className="btn-ghost h-11 w-11 !px-0 text-xl" aria-label="Sayıyı artır" disabled={count >= max} onClick={(e) => { e.preventDefault(); step(1); }}>+</button>
                </span>
              </label>
              <p className="sr-only" data-count aria-live="polite">{formatCount(count)} Öğrenci</p>
              <p className="mt-2 text-sm font-semibold text-muted" data-hint>
                {count ? `İlk ${formatCount(count)} öğrenci otomatik seçilecek` : max ? 'Henüz öğrenci seçilmedi' : 'Değerlendirilen öğrenci yok'}
              </p>

              <section className="mt-3 flex items-center justify-between gap-3 border-t border-line pt-3" aria-label="Seçilen Öğrenciler">
                <div>
                  <h2 className="text-base font-bold text-ink">Seçilen Öğrenciler</h2>
                  <p className="text-sm text-muted">{count ? `İlk ${formatCount(count)} öğrenci Excel dosyasına aktarılacak.` : 'Aktarmak için öğrenci sayısını giriniz.'}</p>
                </div>
                <p className="font-display text-3xl font-extrabold tabular-nums text-ink" data-chosen>{formatCount(count)}</p>
              </section>
              <button type="button" className="btn-primary mt-3 w-full" disabled={busy || !count} onClick={exportExcel}>
                <Icon name="xls" size={18} /> {busy ? 'Hazırlanıyor…' : 'Excel’e Aktar'}
              </button>
              <button type="button" className="btn-ghost mt-2 w-full" disabled={busy || !count} onClick={() => (missingForms ? setWarn(true) : exportForms())}>
                <Icon name="pdf" size={18} /> Formları PDF Olarak İndir
              </button>
            </section>
          </div>

          <section className="card min-w-0 overflow-hidden" aria-labelledby="siralama">
            <div className="px-4 py-3">
              <div className="flex flex-wrap items-center gap-2.5">
                <h2 id="siralama" className="text-lg font-bold text-ink">Öğrenci Sıralaması</h2>
                <span className="rounded-full bg-canvas px-3 py-0.5 text-xs font-bold text-ink">Puana göre sıralı</span>
              </div>
              <p className="text-sm text-muted">Öğrenciler en yüksek burs puanından en düşüğe doğru listelenir.</p>
            </div>
            {!data.ranking.length ? <EmptyState icon="award" title="Sıralanacak öğrenci yok">Size atanmış öğrenciler burada puanlarıyla listelenir.</EmptyState> : (
              <table className="w-full">
                <thead><tr><th className="th w-16 sm:w-24">Sıra</th><th className="th">Öğrenci</th><th className="th text-right">Puan</th></tr></thead>
                <tbody>
                  {data.ranking.map((s) => (
                    <tr key={s._id} data-rank={s.rank} data-selected={s.selected} className={s.selected ? 'bg-tint' : ''}>
                      <td className="td whitespace-nowrap max-sm:px-2">
                        <span className="inline-flex items-center gap-1.5">
                          <span className={`grid h-8 w-8 place-items-center rounded-full text-sm font-extrabold tabular-nums ${s.selected ? 'bg-su-navy text-white' : 'bg-canvas text-ink'}`}>{s.rank}</span>
                          {s.selected && <span className="text-ink" role="img" aria-label="Seçildi"><Icon name="check" size={15} /></span>}
                        </span>
                      </td>
                      <td className="td max-sm:px-2">
                        <span className="flex items-center gap-3">
                          <span className="max-sm:hidden"><Avatar userId={s._id} name={s.name} size="md" /></span>
                          <span className="min-w-0">
                            <span className="block font-bold text-ink">{s.name}</span>
                            <span className="block text-sm tabular-nums text-muted">{s.studentNo}</span>
                            {s.missing.length > 0 && (
                              <span className="mt-1 flex items-start gap-1.5 text-xs" data-missing={s._id}>
                                <Icon name="alert" size={16} className="text-soon" />
                                <span><span className="font-bold text-soon">{s.formComplete ? 'Eksik bilgi' : 'Form tamamlanmadı'}</span>{' '}<span className="text-muted">Eksik: {s.missing.join(', ')}</span></span>
                              </span>
                            )}
                          </span>
                        </span>
                      </td>
                      <td className="td w-24 whitespace-nowrap text-right max-sm:px-2 sm:w-36">
                        <div><span className="font-display text-2xl font-extrabold tabular-nums text-ink">{s.score}</span><span className="text-sm text-muted"> /100</span></div>
                        {/* Puan çubuğu yalnızca görseldir; puan yazıyla verilir */}
                        <div aria-hidden="true" className="ml-auto mt-1 h-1.5 w-full max-w-28 overflow-hidden rounded-full bg-line">
                          <div className="h-full rounded-full bg-su-navy" style={{ width: `${Math.max(0, Math.min(100, s.score))}%` }} />
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
            {data.evaluated > 0 && (
              <nav aria-label="Sayfalama" className="flex flex-wrap items-center justify-between gap-3 border-t border-line px-4 py-3 text-sm">
                <span className="text-muted">Gösterilen: {formatCount(data.ranking.length)} / {formatCount(data.evaluated)} öğrenci</span>
                <span className="flex items-center gap-2">
                  <button type="button" className="btn-ghost btn-sm" aria-label="Önceki sayfa" disabled={data.page <= 1} onClick={() => change({ page: data.page > 2 ? String(data.page - 1) : '' })}><Icon name="chevron" size={14} className="rotate-180" /></button>
                  <span className="text-ink">Sayfa {data.page} / {data.pages}</span>
                  <button type="button" className="btn-ghost btn-sm" aria-label="Sonraki sayfa" disabled={data.page >= data.pages} onClick={() => change({ page: String(data.page + 1) })}><Icon name="chevron" size={14} /></button>
                </span>
              </nav>
            )}
          </section>
        </div>
      )}
    </div>
  );
}
