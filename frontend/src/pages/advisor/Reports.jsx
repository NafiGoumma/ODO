// Raporlarım: iki bağımsız rapor kartı. Dönem Danışmanlık Raporu (PDF) ve Görüşme Listesi (Excel).
// Her kartın kendi tarih aralığı vardır; sayılar seçilen aralık için sunucuda hesaplanır.
import { useCallback, useEffect, useRef, useState } from 'react';
import { api } from '../../api/client';
import DateField from '../../components/DateField';
import { Alert, Spinner } from '../../components/ui';
import Icon from '../../components/icons';
import { formatCount } from '../../components/enterprise';
import { fetchFile, saveFile } from './files';
import { KvkkExportNote } from '../../components/kvkk';

const PRESETS = [['current', 'Bu Dönem'], ['previous', 'Önceki Dönem'], ['year', 'Bu Akademik Yıl']];
const queryOf = (range) => (range ? `?${new URLSearchParams(range)}` : '');

// range null: sunucunun varsayılanı (içinde bulunulan dönem)
function useReport() {
  const [range, setRange] = useState(null);
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  const latest = useRef(0);
  const shown = range || data?.range || { from: '', to: '' };
  const filled = !range || Boolean(range.from && range.to);
  const ordered = !range || !filled || range.from <= range.to;
  const query = filled && ordered ? queryOf(range) : null;

  const load = useCallback(() => {
    if (query === null) return;
    const id = ++latest.current;
    api(`/danisman/reports/summary${query}`)
      .then((r) => { if (id === latest.current) { setData(r); setError(''); } })
      .catch((e) => { if (id === latest.current) setError(e.message); });
  }, [query]);
  useEffect(load, [load]);

  let problem = '';
  if (!filled) problem = 'Başlangıç ve bitiş tarihini giriniz.';
  else if (!ordered) problem = 'Başlangıç tarihi bitiş tarihinden sonra olamaz.';
  // Ekrandaki sayılar seçili aralığa ait olmadan indirme açılmaz
  const ready = !problem && Boolean(data) && data.range.from === shown.from && data.range.to === shown.to;
  return { data, error, setError, load, problem, ready, range: shown, setRange };
}

function PeriodButtons({ id, report }) {
  const { data, range, setRange } = report;
  return (
    <div>
      <h3 id={`${id}-donem`} className="label">Rapor Dönemi</h3>
      <div role="group" aria-labelledby={`${id}-donem`} className="flex flex-wrap gap-2">
        {PRESETS.map(([key, text]) => {
          const p = data.periods[key];
          const active = range.from === p.from && range.to === p.to;
          return (
            <button key={key} type="button" aria-pressed={active} title={p.label} onClick={() => setRange({ from: p.from, to: p.to })}
              className={`min-h-[2.125rem] cursor-pointer rounded-full border-[1.5px] px-4 py-1 text-xs font-bold transition ${active ? 'border-su-navy bg-su-navy text-white' : 'border-outline bg-surface text-ink hover:bg-soft'}`}>
              {text}
            </button>
          );
        })}
      </div>
    </div>
  );
}

function DateRange({ report }) {
  const { range, setRange, problem } = report;
  return (
    <fieldset>
      <legend className="label">Rapor Tarih Aralığı</legend>
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <label className="block min-w-0"><span className="mb-1 block text-xs text-muted">Başlangıç</span>
          <DateField value={range.from} onChange={(e) => setRange({ ...range, from: e.target.value })} />
        </label>
        <label className="block min-w-0"><span className="mb-1 block text-xs text-muted">Bitiş</span>
          <DateField value={range.to} onChange={(e) => setRange({ ...range, to: e.target.value })} />
        </label>
      </div>
      {problem && <p role="alert" className="mt-2 flex items-center gap-1.5 text-sm font-bold text-urgent"><Icon name="alert" size={17} />{problem}</p>}
    </fieldset>
  );
}

// Kart başlığı dosya türünü gösterir. children: tarih aralığının altında
function ReportCard({ id, kind, icon, title, description, report, action, path, disabled, children }) {
  const [busy, setBusy] = useState(false);
  const download = async () => {
    setBusy(true);
    report.setError('');
    try {
      saveFile(await fetchFile(`${path}${queryOf(report.range)}`));
    } catch (e) {
      report.setError(e.message);
    }
    setBusy(false);
  };
  return (
    <section className="card flex min-w-0 flex-col overflow-hidden" aria-labelledby={id} data-report={id}>
      <div className="flex items-center gap-4 border-b border-line bg-soft px-5 py-3.5">
        <span className="grid h-12 w-12 shrink-0 place-items-center rounded-2xl border border-line bg-surface text-ink"><Icon name={icon} size={28} /></span>
        <div className="min-w-0">
          <p className="text-xs font-bold text-muted">{kind}</p>
          <h2 id={id} className="text-lg font-bold text-ink">{title}</h2>
        </div>
      </div>
      <div className="flex flex-1 flex-col gap-4 p-5">
        <p className="text-sm text-muted">{description}</p>
        <Alert onClose={() => report.setError('')}>{report.error}</Alert>
        {!report.data ? (report.error ? <button type="button" className="btn-ghost" onClick={report.load}>Tekrar dene</button> : <Spinner />) : (
          <>
            <PeriodButtons id={id} report={report} />
            <DateRange report={report} />
            {children}
            <button type="button" className="btn-primary mt-auto w-full" disabled={busy || !report.ready || disabled} onClick={download}>
              <Icon name="download" size={18} /> {busy ? 'Hazırlanıyor…' : action}
            </button>
          </>
        )}
      </div>
    </section>
  );
}

const COLUMNS = ['Tarih', 'Öğrenci', 'Öğrenci No', 'Konu', 'Özet', 'Durum', 'Talep Eden'];

export default function Reports() {
  const term = useReport();
  const list = useReport();
  const t = term.data;
  const count = list.data?.meetings.total || 0;
  return (
    <div className="mx-auto max-w-6xl">
      <h1>Raporlarım</h1>
      <p className="mb-3 text-sm text-muted">Danışmanlık faaliyetlerinizi, öğrenci durumlarını ve görüşme kayıtlarınızı raporlayın.</p>
      <div className="mb-3"><KvkkExportNote /></div>
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <ReportCard id="donem-raporu" kind="PDF" icon="pdf" title="Dönem Danışmanlık Raporu" description="Seçilen dönemdeki öğrenci durumları, görüşmeler ve görüşme taleplerinin genel özeti."
          report={term} action="Raporu İndir (PDF)" path="/danisman/reports/summary.pdf">
          {t && (
            <dl className={`grid grid-cols-2 gap-px overflow-hidden rounded-2xl border border-line bg-line transition sm:grid-cols-4 ${term.ready ? '' : 'opacity-50'}`} aria-live="polite">
              {[['total', 'Toplam Öğrenci', t.students.total], ['complete', 'Formu Tamamlayan', t.students.complete], ['done', 'Gerçekleşen Görüşmeler', t.meetings.done], ['pending', 'Bekleyen Görüşme Talepleri', t.requests.pending]].map(([key, name, value]) => (
                <div key={key} data-stat={key} className="flex flex-col-reverse justify-end bg-surface p-3">
                  <dt className="text-xs text-muted">{name}</dt>
                  <dd className="font-display text-2xl font-extrabold tabular-nums text-ink">{formatCount(value)}</dd>
                </div>
              ))}
            </dl>
          )}
        </ReportCard>
        <ReportCard id="gorusme-listesi" kind="Excel" icon="xls" title="Görüşme Listesi" description="Seçilen tarih aralığındaki görüşme kayıtları. Öğrenci, tarih, konu, özet, durum ve talep eden bilgilerini içerir."
          report={list} action="Excel’i İndir" path="/danisman/reports/meetings.xlsx" disabled={!count}>
          <p className={`flex items-center gap-2 text-sm font-semibold text-muted transition ${list.ready ? '' : 'opacity-50'}`} data-record-count={list.ready ? count : ''} aria-live="polite">
            <Icon name="clipboard" size={18} />{count ? `Bu tarih aralığında ${formatCount(count)} görüşme kaydı var.` : 'Bu tarih aralığında görüşme kaydı yok.'}
          </p>
          <div className="rounded-2xl bg-soft p-4">
            <h3 className="mb-2 text-sm font-bold text-ink">Excel raporunda yer alacak bilgiler</h3>
            <ul className="flex flex-wrap gap-2" data-columns>
              {COLUMNS.map((c) => <li key={c} className="rounded-full border border-outline bg-surface px-3 py-0.5 text-xs text-ink">{c}</li>)}
            </ul>
          </div>
        </ReportCard>
      </div>
    </div>
  );
}
