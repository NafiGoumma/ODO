// Yönetici "Raporlar": beş rapor tek sayfada, sekme ve ayrı sayfa olmadan. Her kart kendi süzgeçleriyle Excel indirir.
import { useCallback, useEffect, useState } from 'react';
import { api } from '../../api/client';
import { Alert, Spinner } from '../../components/ui';
import DateField from '../../components/DateField';
import Icon from '../../components/icons';
import { formatCount } from '../../components/enterprise';
import { fetchFile, saveFile } from '../advisor/files';
import { KvkkExportNote } from '../../components/kvkk';
import ConsentReport from './ConsentReport';

const pick = (list) => list.map((x) => [x._id, x.active === false ? `${x.name} (pasif)` : x.name]);
// [anahtar, başlık, açıklama, süzgeçler]
const REPORTS = [
  ['students', 'Tüm Öğrenciler', 'Bölümünüzdeki tüm öğrencilerin listesini oluşturur.', ['classYear', 'advisor']],
  ['advisor', 'Danışman Öğrenci Listesi', 'Seçilen danışmana bağlı öğrencilerin listesini oluşturur.', ['advisor', 'year']],
  ['forms', 'Bilgi Formu Durumu', 'Öğrencilerin bilgi formu tamamlama durumunu gösterir.', ['classYear', 'advisor', 'form']],
  ['meetings', 'Görüşme Listesi', 'Danışmanlık görüşmelerinin listesini oluşturur.', ['advisor', 'from', 'to', 'status']],
  ['year', 'Akademik Yıl Raporu', 'Seçilen akademik yıla ait genel öğrenci ve danışman verilerini sunar.', ['year']],
];

function Field({ name, report, options, value, onChange }) {
  if (name === 'from' || name === 'to') {
    return <label className="block min-w-0"><span className="label">{name === 'from' ? 'Başlangıç Tarihi' : 'Bitiş Tarihi'}</span><DateField value={value} onChange={(e) => onChange(e.target.value)} /></label>;
  }
  const required = report === 'advisor' && name === 'advisor';
  const [title, all, choices] = {
    classYear: ['Sınıf', 'Tüm Sınıflar', options.classYears.map((c) => [String(c), `${c}. Sınıf`])],
    advisor: ['Danışman', required ? 'Danışman seçin' : 'Tüm Danışmanlar', pick(options.advisors)],
    form: ['Form Durumu', 'Tümü', Object.entries(options.formStatuses)],
    status: ['Görüşme Durumu', 'Tüm Durumlar', Object.entries(options.meetingStatuses)],
    year: ['Akademik Yıl', null, options.years.map((y) => [y, y])],
  }[name];
  return (
    <label className="block min-w-0">
      <span className="label">{title}</span>
      <select className="input" data-filter={name} value={value} onChange={(e) => onChange(e.target.value)}>
        {all && <option value="">{all}</option>}
        {choices.map(([code, text]) => <option key={code} value={code}>{text}</option>)}
      </select>
    </label>
  );
}

function Report({ index, report, options }) {
  const [key, title, text, fields] = report;
  const initial = () => Object.fromEntries(fields.map((f) => [f, f === 'year' ? options.currentYear : '']));
  const [values, setValues] = useState(initial);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [done, setDone] = useState('');
  const set = (name) => (v) => { setValues((x) => ({ ...x, [name]: v })); setError(''); setDone(''); };
  const needsAdvisor = key === 'advisor' && !values.advisor;
  const wrongRange = values.from && values.to && values.from > values.to;
  const run = async () => {
    setBusy(true);
    setError('');
    setDone('');
    try {
      const file = await fetchFile(`/admin/reports/${key}.xlsx`, Object.fromEntries(Object.entries(values).filter(([, v]) => v !== '')));
      saveFile(file);
      setDone(`${file.name} indirildi: ${formatCount(Number(file.headers.get('x-row-count')))} kayıt`);
    } catch (e) {
      setError(e.message);
    }
    setBusy(false);
  };
  return (
    // Solda rapor adı ve açıklaması, sağda süzgeçler ve indirme düğmesi (telefonda alt alta)
    <section className="card grid grid-cols-1 gap-4 p-4 sm:p-5 lg:grid-cols-[17rem_minmax(0,1fr)]" data-report={key} aria-labelledby={`rapor-${key}`}>
      <div className="flex items-start gap-3 lg:border-r lg:border-line lg:pr-4">
        <span className="grid h-12 w-12 shrink-0 place-items-center rounded-2xl border border-line bg-surface text-ink"><Icon name="xls" size={28} /></span>
        <div className="min-w-0">
          <h2 id={`rapor-${key}`} className="text-lg font-bold leading-snug text-ink">{index}. {title}</h2>
          <p className="text-sm text-muted">{text}</p>
        </div>
      </div>
      <div className="min-w-0 space-y-3">
        <fieldset>
          <legend className="sr-only">{title}: filtreler</legend>
          <div className={`grid grid-cols-2 gap-3 ${fields.length > 3 ? 'xl:grid-cols-4' : fields.length === 3 ? 'xl:grid-cols-3' : ''}`}>
            {fields.map((name) => <Field key={name} name={name} report={key} options={options} value={values[name]} onChange={set(name)} />)}
          </div>
        </fieldset>
        {error && <Alert onClose={() => setError('')}>{error}</Alert>}
        {done && <Alert kind="success" onClose={() => setDone('')}>{done}</Alert>}
        <div className="flex flex-wrap items-center justify-end gap-3">
          {(needsAdvisor || wrongRange) && <p className="mr-auto flex items-center gap-1.5 text-sm font-bold text-soon"><Icon name="alert" size={17} />{needsAdvisor ? 'Bu rapor için danışman seçin.' : 'Başlangıç tarihi bitiş tarihinden sonra olamaz.'}</p>}
          <button type="button" className="btn-primary" disabled={busy || needsAdvisor || Boolean(wrongRange)} aria-label={`${title}: Excel’e Aktar`} onClick={run}>
            <Icon name="xls" size={18} /> {busy ? 'Excel hazırlanıyor...' : error ? 'Tekrar dene' : 'Excel’e Aktar'}
          </button>
        </div>
      </div>
    </section>
  );
}

export default function Reports() {
  const [options, setOptions] = useState(null);
  const [error, setError] = useState('');
  const load = useCallback(() => api('/admin/reports/options').then((r) => { setOptions(r); setError(''); }).catch((e) => setError(e.message)), []);
  useEffect(() => { load(); }, [load]);
  return (
    <div className="mx-auto max-w-6xl space-y-4">
      <div>
        <h1>Raporlar</h1>
        <p className="text-sm text-muted">Öğrenci ve danışman verilerini raporlayın ve Excel formatında dışa aktarın.</p>
      </div>
      <KvkkExportNote />
      {error && <div><Alert>{error}</Alert><button type="button" className="btn-ghost btn-sm" onClick={load}>Tekrar dene</button></div>}
      {!options ? !error && <Spinner label="Rapor hazırlanıyor..." /> : REPORTS.map((r, i) => <Report key={r[0]} index={i + 1} report={r} options={options} />)}
      <ConsentReport />
    </div>
  );
}
