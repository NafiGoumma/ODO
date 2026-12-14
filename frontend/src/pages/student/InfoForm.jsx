// Öğrenci Bilgi Formu: yedi adım, hesaptan otomatik bilgiler, koşullu alanlar, taslak kaydı ve son adımda gönderme.
// Kurallar sunucuda da denetlenir (backend/src/dictionary/infoForm.js).
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { api } from '../../api/client';
import { useDictionary } from '../../api/dictionary';
import { Alert, Avatar, ConfirmDialog, Spinner } from '../../components/ui';
import Icon from '../../components/icons';
import DateField from '../../components/DateField';
import Combo from '../../components/Combo';
import FileButton from '../../components/FileButton';
import PhotoDialog from '../../components/identity/PhotoDialog';
import PrivacyNoticeDialog from '../../components/PrivacyNotice';
import InfoFormView from '../../components/InfoFormView';
import { useAuth } from '../../context/AuthContext';
import { fetchFile, saveFile } from '../advisor/files';
import { campusToday } from '../advisor/campus';
import { Notice, State } from '../../components/design';
import { KvkkFormNote } from '../../components/kvkk';

const STEPS = ['Öğrenci Bilgisi', 'Aile Bilgisi', 'Barınma Bilgisi', 'Maddi Durum', 'Sosyal Durum', 'Özel Durumlar', 'Belge ve Onay'];
const PAYS_RENT = ['kyk', 'private_dorm', 'rented'];
const OCCUPATIONS = ['Memur', 'İşçi', 'Öğretmen', 'Çiftçi', 'Esnaf', 'Serbest Meslek', 'Emekli', 'Ev Hanımı', 'Çalışmıyor', 'Diğer'];

const read = (obj, path) => path.split('.').reduce((o, k) => (o == null ? undefined : o[k]), obj);
function write(obj, path, value) {
  const next = structuredClone(obj);
  const keys = path.split('.');
  let o = next;
  keys.slice(0, -1).forEach((k) => { o[k] = o[k] && typeof o[k] === 'object' ? o[k] : {}; o = o[k]; });
  o[keys.at(-1)] = value;
  return next;
}
// Gizlenen (koşulu kalkmış) cevaplar gönderilmez
function prune(form) {
  const f = structuredClone(form);
  const fam = f.family || {};
  for (const who of ['mother', 'father']) {
    const x = fam[who];
    if (x?.alive === false) for (const k of ['disability', 'insured', 'workplace', 'income', 'phone']) delete x[k];
    else if (x) delete x.deathYear;
  }
  const per = f.personal || {};
  if (per.health !== true) delete per.healthDetail;
  if (!per.disability || per.disability === 'none') { delete per.disabilityRate; delete per.disabilityType; }
  if (f.social && f.social.disabledMember !== true) delete f.social.disabledSibling;
  const kids = fam.siblings;
  if (kids && kids.universityOutside > (kids.university || 0)) kids.universityOutside = kids.university || 0;
  if (fam.mother?.alive === false || fam.father?.alive === false) { delete fam.together; delete fam.separation; }
  else delete fam.preDeathSeparation;
  if (fam.together !== false) delete fam.separation;
  const h = f.housing || {};
  if (!PAYS_RENT.includes(h.student)) delete h.studentCost;
  if (h.family !== 'rented') delete h.familyRent;
  const m = f.financial || {};
  if (!m.works) { delete m.workType; delete m.studentIncome; }
  // Burslar liste olarak gönderilir; eski tek burs alanlarını sunucu listeden türetir
  for (const k of ['institution', 'institutionOther', 'scholarshipType', 'scholarshipAmount']) delete m[k];
  if (!m.hasScholarship) delete m.scholarships;
  else if (m.scholarships) m.scholarships = m.scholarships.map((r) => (r.institution === 'other' ? r : { ...r, institutionOther: undefined }));
  return f;
}
const time = (v) => new Date(v).toLocaleTimeString('tr-TR', { hour: '2-digit', minute: '2-digit', timeZone: 'Europe/Istanbul' });
const toBase64 = (file) => new Promise((resolve, reject) => {
  const r = new FileReader();
  r.onload = () => resolve(String(r.result).split(',')[1]);
  r.onerror = () => reject(new Error('Dosya okunamadı'));
  r.readAsDataURL(file);
});

/* ───────── Alan bileşenleri ───────── */
// Anne ya da baba hayatta değilse: biri hayattaysa zorunlu, ikisi de vefat ettiyse isteğe bağlı
const PRE_DEATH = 'Vefattan önce anne ve babanız boşanmış ya da ayrı mı yaşıyordu?';
function PreDeathQuestion({ get, set, name, options }) {
  const both = get('family.mother.alive') === false && get('family.father.alive') === false;
  return (
    <Question label={PRE_DEATH} required={!both} hint={both ? 'İsteğe bağlı' : undefined} wide>
      <Choice name={name} value={get('family.preDeathSeparation')} options={options} onChange={set('family.preDeathSeparation')} />
    </Question>
  );
}

// "Vefat etti mi?" ve "Boşanmış mı?": Aile Bilgisi adımıyla aynı alanları okur ve yazar
function ParentStatus({ get, set, preDeathOptions }) {
  const mother = get('family.mother.alive');
  const father = get('family.father.alive');
  const anyDead = mother === false || father === false;
  const together = get('family.together');
  const separation = get('family.separation');
  const divorced = together === false && separation === 'divorced';
  // "Evet" ya da "Hayır" denildi ama ayrıntısı henüz seçilmedi
  const [death, setDeath] = useState(false);
  const [notDivorced, setNotDivorced] = useState(false);
  const deathAnswer = anyDead || death ? true : mother === true && father === true ? false : undefined;
  const divorceAnswer = divorced ? true : notDivorced || together === true || (together === false && separation && separation !== 'divorced') ? false : undefined;
  const who = mother === false && father === false ? 'both' : mother === false ? 'mother' : father === false ? 'father' : undefined;
  const answerDeath = (yes) => {
    setDeath(yes);
    if (!yes) { set('family.mother.alive')(true); set('family.father.alive')(true); }
  };
  const choose = (value) => {
    set('family.mother.alive')(value === 'father');
    set('family.father.alive')(value === 'mother');
  };
  const answerDivorce = (yes) => {
    setNotDivorced(!yes);
    if (yes) { set('family.together')(false); set('family.separation')('divorced'); }
    else if (divorced) { set('family.together')(undefined); set('family.separation')(undefined); }
  };
  return (
    <>
      <Note>Bu cevaplar Aile Bilgisi adımıyla aynıdır; birinde değiştirdiğiniz diğerine de yansır.</Note>
      <Question label="Anne veya Babanızdan Biri Vefat Etti mi?" required><Choice name="deceased" value={deathAnswer} options={YES_NO} onChange={answerDeath} /></Question>
      {deathAnswer === true && <Question label="Kim Vefat Etti?" required><Choice name="who-died" value={who} options={[['mother', 'Annem'], ['father', 'Babam'], ['both', 'İkisi de']]} onChange={choose} /></Question>}
      {[['mother', 'Annenizin', mother], ['father', 'Babanızın', father]].filter(([, , alive]) => alive === false).map(([key, name]) => (
        <Question key={key} label={`${name} Vefat Yılı`} required><input className="input" type="number" inputMode="numeric" min="1950" aria-label={`${name} vefat yılı`} value={get(`family.${key}.deathYear`) ?? ''} onChange={(e) => set(`family.${key}.deathYear`)(e.target.value === '' ? undefined : Number(e.target.value))} /></Question>
      ))}
      {anyDead || death ? (
        anyDead && <PreDeathQuestion get={get} set={set} name="pre-death-again" options={preDeathOptions} />
      ) : (
        <>
          <Question label="Anne ve Babanız Boşanmış mı?" required><Choice name="divorced" value={divorceAnswer} options={YES_NO} onChange={answerDivorce} /></Question>
          {divorceAnswer === false && <Question label="Birlikte mi Yaşıyorlar?" required><Choice name="together-again" value={together} options={YES_NO} onChange={(yes) => { set('family.together')(yes); set('family.separation')(yes ? undefined : separation && separation !== 'divorced' ? separation : 'separated'); }} /></Question>}
        </>
      )}
    </>
  );
}

// Üniversite sisteminden gelen bilgi: öğrenci değiştiremez
function FromUniversity({ label, name, value }) {
  return (
    <Question label={label} required hint={value ? 'Üniversite sisteminden gelir' : 'Yanlış ya da eksikse üniversite sisteminde düzeltilmesi gerekir'}>
      <input className="input bg-soft!" readOnly aria-label={name} value={value || 'Üniversite sisteminde kayıtlı değil'} />
    </Question>
  );
}

function Question({ label, required, hint, children, wide }) {
  return (
    <div className={`min-w-0 ${wide ? 'sm:col-span-2' : ''}`} role="group" aria-label={label}>
      <p className="label">{label}{required && <span className="text-urgent" aria-hidden="true"> *</span>}</p>
      {children}
      {hint && <p className="mt-1 text-xs text-muted">{hint}</p>}
    </div>
  );
}

// Tek seçim düğmeleri (Evet / Hayır ve kısa seçenek listeleri)
function Choice({ value, options, onChange, name }) {
  return (
    <div className="flex flex-wrap gap-2" data-choice={name}>
      {options.map(([code, text]) => (
        <button key={String(code)} type="button" aria-pressed={value === code} onClick={() => onChange(code)}
          className={`min-h-10 cursor-pointer rounded-full border-[1.5px] px-4 py-1.5 text-sm font-bold transition ${value === code ? 'border-su-navy bg-su-navy text-white' : 'border-outline bg-white text-ink hover:bg-soft'}`}>
          {text}
        </button>
      ))}
    </div>
  );
}
const YES_NO = [[true, 'Evet'], [false, 'Hayır']];

function Counter({ value, onChange, min = 0, max = 20, name }) {
  const n = value ?? min;
  return (
    <div className="flex items-center gap-2" data-counter={name}>
      <button type="button" className="btn-ghost h-11 w-11 p-0 text-xl" aria-label={`${name}: azalt`} disabled={n <= min} onClick={() => onChange(n - 1)}>−</button>
      <output className="min-w-12 text-center font-display text-2xl font-extrabold tabular-nums text-ink" aria-live="polite">{n}</output>
      <button type="button" className="btn-ghost h-11 w-11 p-0 text-xl" aria-label={`${name}: artır`} disabled={n >= max} onClick={() => onChange(n + 1)}>+</button>
    </div>
  );
}

const Select = ({ value, options, onChange, label }) => (
  <select className="input" aria-label={label} value={value ?? ''} onChange={(e) => onChange(e.target.value || undefined)}>
    <option value="">Seçiniz</option>
    {options.map(([code, text]) => <option key={code} value={code}>{text}</option>)}
  </select>
);

function Money({ value, onChange, label }) {
  return (
    <span className="relative block">
      <input className="input pr-12" type="number" inputMode="numeric" min="0" step="100" aria-label={label} placeholder="Örn: 1500"
        value={value ?? ''} onChange={(e) => onChange(e.target.value === '' ? undefined : Number(e.target.value))} />
      <span className="pointer-events-none absolute right-4 top-1/2 -translate-y-1/2 text-sm text-muted">TL</span>
    </span>
  );
}

const Card = ({ title, children }) => (
  <div className="grid gap-4 rounded-2xl border border-line p-4 sm:col-span-2 sm:grid-cols-2">
    {title && <p className="text-sm font-bold text-ink sm:col-span-2">{title}</p>}
    {children}
  </div>
);
const Note = ({ children }) => <p className="flex gap-2.5 rounded-2xl bg-soft px-4 py-3 text-sm text-body sm:col-span-2"><Icon name="info" size={20} className="text-muted" />{children}</p>;

/* ───────── Sayfa ───────── */
export default function InfoForm() {
  const dict = useDictionary();
  const D = dict?.infoForm;
  const { user } = useAuth();
  const navigate = useNavigate();
  const [params, setParams] = useSearchParams();
  const step = Math.min(7, Math.max(1, Number(params.get('adim')) || 1));
  const [data, setData] = useState(null);
  const [form, setForm] = useState({});
  const [saved, setSaved] = useState('{}');
  const [msg, setMsg] = useState({ kind: '', text: '' });
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState(null); // aydınlatma metni onayından sonra yapılacak işlem
  const [photoOpen, setPhotoOpen] = useState(false);
  const [declared, setDeclared] = useState(false);
  const [upload, setUpload] = useState({ kind: '', file: null, key: 0 });
  const [removing, setRemoving] = useState(null);

  const apply = useCallback((r) => {
    setData(r);
    setForm(r.form);
    setSaved(JSON.stringify(prune(r.form)));
  }, []);
  const load = useCallback(() => api('/students/me/form').then(apply).catch((e) => setMsg({ kind: 'error', text: e.message })), [apply]);
  useEffect(() => { load(); }, [load]);
  // Fotoğraf, belge ve onay işlemlerinden sonra yalnızca sunucu bilgileri yenilenir; kaydedilmemiş cevaplar korunur
  const refresh = async () => {
    try {
      const r = await api('/students/me/form');
      if (latest.current.dirty) setData(r);
      else apply(r);
    } catch (e) {
      setMsg({ kind: 'error', text: e.message });
    }
  };

  const set = (path) => (value) => setForm((f) => write(f, path, value));
  const get = (path) => read(form, path);
  const dirty = JSON.stringify(prune(form)) !== saved;

  // Kaydedilmemiş cevaplar: sekme kapanırken uyarılır; gönderilmemiş taslak sayfadan ayrılırken kaydedilir
  const latest = useRef({ dirty: false, form: {}, data: null });
  latest.current = { dirty, form, data };
  useEffect(() => {
    const warn = (e) => {
      if (!latest.current.dirty) return;
      e.preventDefault();
      e.returnValue = '';
    };
    window.addEventListener('beforeunload', warn);
    return () => {
      window.removeEventListener('beforeunload', warn);
      const { dirty: pending, form: draft, data: info } = latest.current;
      if (pending && info?.privacy && info.status !== 'submitted') api('/students/me/form', { method: 'PUT', body: { form: prune(draft) } }).catch(() => {});
    };
  }, []);
  const o = (key) => Object.entries(D?.[key] || {});
  const missingByStep = useMemo(() => (data?.missing || []).reduce((acc, m) => ({ ...acc, [m.step]: [...(acc[m.step] || []), m.label] }), {}), [data]);

  const go = (n) => {
    setParams(n > 1 ? { adim: String(n) } : {}, { replace: false });
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  // Taslak kaydı. Aydınlatma metni onaylanmamışsa önce metin gösterilir, sonra işlem tekrarlanır.
  const save = async (then) => {
    if (!dirty) { then?.(); return true; }
    setBusy(true);
    setMsg({ kind: '', text: '' });
    try {
      const r = await api('/students/me/form', { method: 'PUT', body: { form: prune(form) } });
      apply(r);
      if (r.notified) window.dispatchEvent(new Event('ods:notifications'));
      then?.();
      return true;
    } catch (e) {
      if (e.data?.code === 'PRIVACY_NOTICE_REQUIRED') setNotice(() => () => save(then));
      else setMsg({ kind: 'error', text: e.message });
      return false;
    } finally {
      setBusy(false);
    }
  };

  const submit = async () => {
    setBusy(true);
    setMsg({ kind: '', text: '' });
    try {
      const first = data.status !== 'submitted';
      const r = await api('/students/me/form/submit', { method: 'POST', body: { form: prune(form), declaration: declared } });
      apply(r);
      window.dispatchEvent(new Event('ods:notifications'));
      setMsg({ kind: 'success', text: first ? 'Bilgi formunuz tamamlandı ve danışmanınıza iletildi.' : 'Bilgi formunuz güncellendi.' });
      window.scrollTo({ top: 0, behavior: 'smooth' });
    } catch (e) {
      if (e.data?.code === 'PRIVACY_NOTICE_REQUIRED') setNotice(() => submit);
      else setMsg({ kind: 'error', text: e.message });
    } finally {
      setBusy(false);
    }
  };

  const downloadForm = async () => {
    setMsg({ kind: '', text: '' });
    try {
      saveFile(await fetchFile('/students/me/form.pdf'));
    } catch (e) {
      setMsg({ kind: 'error', text: e.message });
    }
  };

  const addDocument = async () => {
    if (!upload.kind || !upload.file) return;
    setBusy(true);
    setMsg({ kind: '', text: '' });
    try {
      if (upload.file.size > 2 * 1024 * 1024) throw new Error('Dosya en fazla 2 MB olabilir');
      await api('/students/me/documents', { method: 'POST', body: { kind: upload.kind, filename: upload.file.name, data: await toBase64(upload.file) } });
      setUpload({ kind: '', file: null, key: upload.key + 1 });
      await refresh();
    } catch (e) {
      if (e.data?.code === 'PRIVACY_NOTICE_REQUIRED') setNotice(() => addDocument);
      else setMsg({ kind: 'error', text: e.message });
    } finally {
      setBusy(false);
    }
  };
  const removeDocument = async (doc) => {
    await api(`/students/me/documents/${doc._id}/remove`, { method: 'POST', body: {} });
    await refresh();
  };
  const openDocument = async (doc) => {
    try {
      const { blob } = await fetchFile(`/students/me/documents/${doc._id}/file`);
      window.open(URL.createObjectURL(blob), '_blank', 'noopener');
    } catch (e) {
      setMsg({ kind: 'error', text: e.message });
    }
  };

  if (!data || !D) return msg.text ? <Alert>{msg.text}</Alert> : <Spinner />;
  const acc = data.account;
  // KVKK (Faz 4): sağlık / engel / kan grubu / özel durum soruları yalnızca açık rıza varsa sorulur
  const special = data.consents?.special !== false;
  const noSpecial = (
    <div className="sm:col-span-2" data-no-special>
      <Note>Sağlık, engel, kan grubu ve özel durum soruları, bu bilgiler için açık rıza vermediğiniz için sorulmuyor; formunuz bunlar olmadan tamamlanır. Rıza vermek isterseniz <Link to="/kvkk" className="font-bold underline">KVKK ve Onaylarım</Link> sayfasını kullanın.</Note>
    </div>
  );
  const bothAlive = get('family.mother.alive') !== false && get('family.father.alive') !== false;
  const sib = get('family.siblings') || {};
  const listedSiblings = (sib.university || 0) + (sib.highSchool || 0) + (sib.primary || 0);
  const today = campusToday();

  const parentCard = (who, title) => (
    <Card title={title}>
      <Question label={`${title} Adı ve Soyadı`} required><input className="input" aria-label={`${title} adı soyadı`} maxLength={100} placeholder={`${title} Adı Soyadı`} value={get(`family.${who}.name`) ?? ''} onChange={(e) => set(`family.${who}.name`)(e.target.value)} /></Question>
      <Question label={`${title === 'Anne' ? 'Anneniz' : 'Babanız'} Hayatta mı?`} required><Choice name={`${who}-alive`} value={get(`family.${who}.alive`)} options={YES_NO} onChange={set(`family.${who}.alive`)} /></Question>
      <Question label="Eğitim Durumu" required><Select label={`${title} eğitim durumu`} value={get(`family.${who}.education`)} options={o('education')} onChange={set(`family.${who}.education`)} /></Question>
      <Question label="Mesleği" required={get(`family.${who}.alive`) !== false} hint="Çalışmıyorsa “Ev hanımı”, “Emekli” ya da “Çalışmıyor” yazın">
        <Combo aria-label={`${title} mesleği`} options={OCCUPATIONS} maxLength={100} placeholder="Seçiniz veya yazınız" value={get(`family.${who}.occupation`) ?? ''} onChange={set(`family.${who}.occupation`)} />
      </Question>
      {special && get(`family.${who}.alive`) !== false && (
        <Question label="Engel Durumu" required wide><Choice name={`${who}-disability`} value={get(`family.${who}.disability`)} options={o('disability')} onChange={set(`family.${who}.disability`)} /></Question>
      )}
      {get(`family.${who}.alive`) !== false && (
        <>
          <Question label="Telefon Numarası" required><input className="input" inputMode="tel" aria-label={`${title} telefon numarası`} maxLength={30} placeholder="05xx xxx xx xx" value={get(`family.${who}.phone`) ?? ''} onChange={(e) => set(`family.${who}.phone`)(e.target.value)} /></Question>
          <Question label="İş Yerinin Adı" required hint="Çalışmıyorsa “Çalışmıyor” yazın"><input className="input" aria-label={`${title} iş yerinin adı`} maxLength={120} value={get(`family.${who}.workplace`) ?? ''} onChange={(e) => set(`family.${who}.workplace`)(e.target.value)} /></Question>
          <Question label="Aylık Geliri" required hint="Geliri yoksa 0 yazın"><Money label={`${title} aylık geliri`} value={get(`family.${who}.income`)} onChange={set(`family.${who}.income`)} /></Question>
          <Question label="Sosyal Güvencesi Var mı?" required><Choice name={`${who}-insured`} value={get(`family.${who}.insured`)} options={[[true, 'Var'], [false, 'Yok']]} onChange={set(`family.${who}.insured`)} /></Question>
        </>
      )}
      {get(`family.${who}.alive`) === false && (
        <Question label="Vefat Yılı" required><input className="input" type="number" inputMode="numeric" min="1950" max={new Date().getFullYear()} aria-label={`${title} vefat yılı`} value={get(`family.${who}.deathYear`) ?? ''} onChange={(e) => set(`family.${who}.deathYear`)(e.target.value === '' ? undefined : Number(e.target.value))} /></Question>
      )}
    </Card>
  );

  return (
    <div className="mx-auto max-w-4xl pb-24">
      <h1>Öğrenci Bilgi Formu</h1>
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <p className="min-w-52 flex-1 text-sm text-muted">Lütfen aşağıdaki bilgileri eksiksiz ve doğru bir şekilde doldurunuz.</p>
        <p className="flex max-w-sm items-center gap-2 text-xs text-muted"><Icon name="shield" size={20} />Bu bilgiler, burs değerlendirme sürecinde gizlilikle korunmaktadır.</p>
      </div>

      {data.status === 'submitted' && (
        <div className="mb-4">
          <button type="button" className="btn-ghost" onClick={downloadForm}><Icon name="pdf" size={16} /> Formu PDF olarak indir</button>
        </div>
      )}

      {data.status === 'submitted' && (data.missing || []).some((m) => m.step < 7) && (
        <Notice className="mb-4" data-new-fields>Bilgi formunda yeni zorunlu alanlar var. Turuncu işaretli adımlardaki soruları cevaplayın; tamamlanana kadar formunuz “Eksik” sayılır.</Notice>
      )}

      {/* Adımlar: lacivert işaret tamamlanan, sarı şimdiki, turuncu nokta eksik bilgi */}
      <div className="card mb-4 p-4" aria-label="Formun ilerlemesi">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <span className="font-bold text-ink">Formun İlerlemesi</span>
          <span className="flex items-center gap-2 text-sm">
            <span className="text-muted" data-form-status={data.status}>
              {data.status === 'submitted' ? 'Tamamlandı' : data.status === 'draft' ? 'Taslak' : 'Başlanmadı'}
            </span>
            <span className="text-muted" aria-hidden="true">·</span>
            <span className="font-bold tabular-nums text-ink">{step} / 7</span>
          </span>
        </div>
        <ol className="grid grid-cols-7">
          {STEPS.map((name, i) => {
            const n = i + 1;
            const gaps = data.status !== 'new' && n < 7 && n !== step ? missingByStep[n]?.length : 0;
            const done = data.status !== 'new' && n < 7 && n !== step && !missingByStep[n]?.length;
            return (
              <li key={name} className={`relative min-w-0 ${i ? "before:absolute before:right-[calc(50%+1.25rem)] before:top-[1.1rem] before:h-0.5 before:w-[calc(100%-2.5rem)] before:bg-outline before:content-['']" : ''}`}>
                <button type="button" aria-current={n === step ? 'step' : undefined} title={gaps ? `${name}: ${gaps} eksik bilgi` : name} onClick={() => save(() => go(n))}
                  className={`flex w-full cursor-pointer flex-col items-center gap-1.5 rounded-xl py-0.5 text-center text-xs leading-tight ${n === step ? 'font-bold text-ink' : 'font-semibold text-muted hover:text-ink'}`}>
                  <span className={`relative grid h-8 w-8 shrink-0 place-items-center rounded-full border-[1.5px] text-xs font-bold ${
                    n === step ? 'border-su-yellow bg-su-yellow text-on-yellow' : done ? 'border-su-navy bg-su-navy text-white' : 'border-outline bg-surface text-muted'
                  }`}>
                    {done ? <Icon name="check" size={15} /> : n}
                    {gaps > 0 && <span className="absolute -right-0.5 -top-0.5 h-3 w-3 rounded-full border-2 border-surface bg-[#c2570c]" />}
                  </span>
                  {/* Dar ekranda yalnızca numaralar görünür; ad bölüm başlığında yazar */}
                  <span className="sr-only md:not-sr-only">{name}</span>
                </button>
              </li>
            );
          })}
        </ol>
      </div>

      <Alert kind={msg.kind} onClose={() => setMsg({ kind: '', text: '' })}>{msg.text}</Alert>
      <div className="mb-4"><KvkkFormNote>Bu formda kişisel verileriniz toplanır; cevaplarınız yalnızca açık rıza verdiğiniz ölçüde danışmanınız ve bölüm başkanınızla paylaşılır.</KvkkFormNote></div>

      <section className="card p-5 sm:p-6" aria-labelledby="adim-basligi">
        <h2 id="adim-basligi" className="mb-1 text-lg font-extrabold text-ink">{step}. {STEPS[step - 1]}</h2>
        {step === 1 && <p className="mb-4 text-sm text-muted">Kişisel bilgilerinizi kontrol ediniz. Bazı bilgiler hesabınızdan otomatik getirilmiştir.</p>}
        {missingByStep[step]?.length > 0 && data.status !== 'new' && (
          <Notice className="mb-4" data-step-missing>Bu adımda eksik bilgi: {missingByStep[step].join(', ')}</Notice>
        )}

        <div className="grid gap-5 sm:grid-cols-2">
          {step === 1 && (
            <>
              <div className="flex flex-wrap items-center gap-4 rounded-2xl border border-dashed border-line p-4 sm:col-span-2" data-testid="kimlik">
                <Avatar userId={user._id} name={user.name} size="2xl" square alt={`${user.name} profil fotoğrafı`} />
                <div className="min-w-0">
                  <p className="text-sm font-bold text-ink">Fotoğraf <span className="text-urgent" aria-hidden="true">*</span></p>
                  <p className="text-xs text-muted">Güncel, vesikalık bir fotoğraf (JPG / PNG)</p>
                  <div className="mt-2 flex flex-wrap gap-2">
                    <button type="button" className="btn-ghost btn-sm" onClick={() => setPhotoOpen('pick')}><Icon name="edit" size={14} /> Profil fotoğrafı</button>
                    <button type="button" className="btn-ghost btn-sm" onClick={() => setPhotoOpen('camera')} data-form-camera><Icon name="camera" size={14} /> Fotoğraf çek</button>
                  </div>
                </div>
              </div>
              {[['Adınız Soyadınız', acc.name], ['Okul Numaranız', acc.studentNo], ['Bölümünüz', acc.department], ['Sınıfınız', acc.classYear ? `${acc.classYear}. Sınıf` : '']].map(([name, value]) => (
                <Question key={name} label={name} hint="Hesabınızdan otomatik doldurulur"><input className="input bg-soft!" readOnly value={value || '—'} aria-label={name} /></Question>
              ))}
              <Question label="Doğum Yeriniz" required><Select label="Doğum yeri" value={get('personal.birthPlace')} options={(D.cities || []).map((c) => [c, c])} onChange={set('personal.birthPlace')} /></Question>
              <Question label="Doğum Tarihiniz" required><DateField max={today} placeholder="GG.AA.YYYY" value={(get('personal.birthDate') || '').slice(0, 10)} onChange={(e) => set('personal.birthDate')(e.target.value || undefined)} /></Question>
              {[['gender', 'Cinsiyetiniz', 'Cinsiyet'], ['educationType', 'Öğrenim Türünüz', 'Öğrenim türü']].map(([key, text, name]) => (data.studentFills?.includes(key)
                ? <Question key={key} label={text} required><Select label={name} value={get(`personal.${key}`)} options={Object.entries(D[key] || {})} onChange={set(`personal.${key}`)} /></Question>
                : <FromUniversity key={key} label={text} name={name} value={D[key]?.[get(`personal.${key}`)]} />))}
              <Question label="Telefon Numaranız" required><input className="input" inputMode="tel" aria-label="Telefon numarası" maxLength={30} placeholder="05xx xxx xx xx" value={get('personal.phone') ?? ''} onChange={(e) => set('personal.phone')(e.target.value)} /></Question>
              <FromUniversity label="E-Posta Adresiniz" name="E-posta adresi" value={get('personal.email')} />
              <Question label="Adresiniz" required wide><textarea className="input min-h-20" aria-label="Adres" maxLength={300} placeholder="Mahalle, sokak, no, ilçe / il" value={get('personal.address') ?? ''} onChange={(e) => set('personal.address')(e.target.value)} /></Question>
              <Question label="T.C. Kimlik Numaranız" required hint="11 rakam"><input className="input" inputMode="numeric" aria-label="T.C. kimlik numarası" maxLength={11} value={get('personal.tcNo') ?? ''} onChange={(e) => set('personal.tcNo')(e.target.value.replace(/\D/g, '') || undefined)} /></Question>
              <Question label="Önceki Mezun Olduğunuz Okul" required><input className="input" aria-label="Önceki mezun olunan okul" maxLength={120} value={get('personal.previousSchool') ?? ''} onChange={(e) => set('personal.previousSchool')(e.target.value)} /></Question>
              {special ? (<>
              <Question label="Kronik Hastalığınız (Sağlık Sorununuz) Var mı?" required><Choice name="health" value={get('personal.health')} options={YES_NO} onChange={set('personal.health')} /></Question>
              {get('personal.health') === true && <Question label="Hastalığın Adı" required><input className="input" aria-label="Hastalığın adı" maxLength={120} value={get('personal.healthDetail') ?? ''} onChange={(e) => set('personal.healthDetail')(e.target.value)} /></Question>}
              <Question label="Engel Durumunuz" required><Choice name="disability" value={get('personal.disability')} options={o('disability')} onChange={set('personal.disability')} /></Question>
              {get('personal.disability') && get('personal.disability') !== 'none' && (
                <>
                  <Question label="Engel Oranınız (%)" required><input className="input" type="number" inputMode="numeric" min="1" max="100" aria-label="Engel oranı" value={get('personal.disabilityRate') ?? ''} onChange={(e) => set('personal.disabilityRate')(e.target.value === '' ? undefined : Number(e.target.value))} /></Question>
                  <Question label="Engel Türü" required><input className="input" aria-label="Engel türü" maxLength={120} value={get('personal.disabilityType') ?? ''} onChange={(e) => set('personal.disabilityType')(e.target.value)} placeholder="Örn: görme" /></Question>
                </>
              )}
              <Question label="Kan Grubunuz" required hint="Kaza gibi acil durumlarda gerekir. Bilmiyorsanız “Bilmiyorum” seçin."><Select label="Kan grubu" value={get('personal.bloodType')} options={o('bloodType')} onChange={set('personal.bloodType')} /></Question>
              </>) : noSpecial}
            </>
          )}

          {step === 2 && (
            <>
              {parentCard('mother', 'Anne')}
              {parentCard('father', 'Baba')}
              {bothAlive && (
                <Card>
                  <Question label="Anne ve Babanız Birlikte mi Yaşıyor?" required><Choice name="together" value={get('family.together')} options={YES_NO} onChange={set('family.together')} /></Question>
                  {get('family.together') === false && <Question label="Aile Durumu" required><Select label="Aile durumu" value={get('family.separation')} options={o('separation')} onChange={set('family.separation')} /></Question>}
                </Card>
              )}
              {!bothAlive && (
                <Card>
                  <PreDeathQuestion get={get} set={set} name="pre-death" options={o('preDeathSeparation')} />
                </Card>
              )}
              <Card title="Kardeş Bilgileri">
                <Question label="Kardeş Sayınız" required><Counter name="Kardeş sayısı" value={sib.total} onChange={set('family.siblings.total')} /></Question>
                {[['university', 'Üniversitede Okuyan'], ['highSchool', 'Lisede Okuyan'], ['primary', 'İlköğretimde Okuyan']].map(([k, name]) => (
                  <Question key={k} label={name}><Counter name={name} value={sib[k] ?? 0} max={Math.max(0, (sib.total || 0) - listedSiblings + (sib[k] || 0))} onChange={set(`family.siblings.${k}`)} /></Question>
                ))}
                {(sib.university || 0) > 0 && <Question label="Bunlardan Kent Dışında Okuyan"><Counter name="Kent dışında okuyan" value={sib.universityOutside ?? 0} max={sib.university} onChange={set('family.siblings.universityOutside')} /></Question>}
                <p className="text-xs text-muted sm:col-span-2">Okuyan kardeşlerin toplamı kardeş sayısını geçemez. Okumayan kardeşler ayrıca yazılmaz.</p>
              </Card>
              <Card>
                <Question label="Ailenizin Oturduğu Evin Adresi" required wide><textarea className="input min-h-20" aria-label="Ailenin ev adresi" maxLength={300} value={get('family.address') ?? ''} onChange={(e) => set('family.address')(e.target.value)} /></Question>
                <Question label="Ailenizin Telefon Numarası" required><input className="input" inputMode="tel" aria-label="Ailenin telefon numarası" maxLength={30} value={get('family.homePhone') ?? ''} onChange={(e) => set('family.homePhone')(e.target.value)} /></Question>
                <Question label="Ailenizin Sahip Oldukları (hisseli ya da bütün)" required wide hint="Birden çok seçilebilir; yoksa “Hiçbiri”">
                  <div className="flex flex-wrap gap-2" data-choice="assets">
                    {o('assets').map(([code, name]) => {
                      const chosen = get('family.assets') || [];
                      const on = chosen.includes(code);
                      const toggle = () => set('family.assets')(code === 'none' ? (on ? [] : ['none']) : on ? chosen.filter((x) => x !== code) : [...chosen.filter((x) => x !== 'none'), code]);
                      return <button key={code} type="button" aria-pressed={on} onClick={toggle} className={`min-h-10 cursor-pointer rounded-full border-[1.5px] px-4 py-1.5 text-sm font-bold transition ${on ? 'border-su-navy bg-su-navy text-white' : 'border-outline bg-white text-ink hover:bg-soft'}`}>{name}</button>;
                    })}
                  </div>
                </Question>
                <Question label="Ailenizin Yaşadığı İl" required><Select label="Ailenin yaşadığı il" value={get('family.city')} options={(D.cities || []).map((c) => [c, c])} onChange={set('family.city')} /></Question>
                <Question label="Ailede Gelirden Yararlanan Toplam Kişi Sayısı" required hint="Siz ve aile gelirinden geçinen herkes (evde olmasalar da)"><Counter name="Gelirden yararlanan kişi" min={1} max={30} value={get('family.supported')} onChange={set('family.supported')} /></Question>
              </Card>
            </>
          )}

          {step === 3 && (
            <>
              <Question label="Konaklama Türünüz" required wide><Choice name="student-housing" value={get('housing.student')} options={o('studentHousing')} onChange={set('housing.student')} /></Question>
              {PAYS_RENT.includes(get('housing.student')) && <Question label="Aylık Kira / Yurt Ücreti" required><Money label="Aylık kira / yurt ücreti" value={get('housing.studentCost')} onChange={set('housing.studentCost')} /></Question>}
              <Question label="Ailenizin Konakladığı Evin Durumu" required wide><Choice name="family-house" value={get('housing.family')} options={o('familyHouse')} onChange={set('housing.family')} /></Question>
              {get('housing.family') === 'rented' && <Question label="Ailenizin Aylık Kira Gideri" required><Money label="Ailenin aylık kira gideri" value={get('housing.familyRent')} onChange={set('housing.familyRent')} /></Question>}
            </>
          )}

          {step === 4 && (
            <>
              <Question label="Ailenizin Aylık Toplam Net Geliri" required wide hint="Ailenin düzenli bütün gelirleri (maaş, emekli aylığı, kira geliri…). Kendi geliriniz aşağıda ayrıca sorulur.">
                <Choice name="income" value={get('financial.incomeBand')} options={o('incomeBands')} onChange={set('financial.incomeBand')} />
              </Question>
              <Note>Gelir bilgisi, kişi başına düşen gelir hesabında kullanılacaktır.</Note>
              <Question label="Ailede Gelir Getiren Kişi Sayısı" required><Counter name="Gelir getiren kişi" value={get('financial.earners')} onChange={set('financial.earners')} /></Question>
              <Question label="Giderlerinizi Aileniz mi Karşılıyor?" required><Choice name="family-supports" value={get('financial.familySupports')} options={o('familySupports')} onChange={set('financial.familySupports')} /></Question>
              <Question label="Aylık Gider Miktarınız" required><Money label="Aylık gider" value={get('financial.expenses')} onChange={set('financial.expenses')} /></Question>
              <Question label="Çalışıyor musunuz?" required><Choice name="works" value={get('financial.works')} options={YES_NO} onChange={set('financial.works')} /></Question>
              {get('financial.works') && (
                <>
                  <Question label="Çalışma Türünüz" required><Select label="Çalışma türü" value={get('financial.workType')} options={o('workType')} onChange={set('financial.workType')} /></Question>
                  <Question label="Aylık Kişisel Geliriniz" required><Money label="Aylık kişisel gelir" value={get('financial.studentIncome')} onChange={set('financial.studentIncome')} /></Question>
                </>
              )}
              <Question label="Bursunuz Var mı?" required><Choice name="scholarship" value={get('financial.hasScholarship')} options={YES_NO} onChange={set('financial.hasScholarship')} /></Question>
              {get('financial.hasScholarship') && (
                <div className="space-y-3 sm:col-span-2" data-scholarships>
                  {(get('financial.scholarships') || [{}]).map((row, i, all) => {
                    const setRow = (key) => (v) => set('financial.scholarships')(all.map((r, j) => (j === i ? { ...r, [key]: v } : r)));
                    return (
                      <Card key={i} title={all.length > 1 ? `${i + 1}. Burs` : 'Burs'}>
                        <Question label="Burs Aldığınız Kurum" required><Select label={`Burs kurumu ${i + 1}`} value={row.institution} options={o('institution')} onChange={setRow('institution')} /></Question>
                        {row.institution === 'other' && <Question label="Kurumun Adı" required><input className="input" aria-label={`Burs veren kurumun adı ${i + 1}`} maxLength={100} value={row.institutionOther ?? ''} onChange={(e) => setRow('institutionOther')(e.target.value)} /></Question>}
                        <Question label="Burs Türü" required><Choice name={`scholarship-type-${i}`} value={row.type} options={o('scholarshipType')} onChange={setRow('type')} /></Question>
                        <Question label="Aylık Tutar" required><Money label={`Aylık burs tutarı ${i + 1}`} value={row.amount} onChange={setRow('amount')} /></Question>
                        {all.length > 1 && <div className="sm:col-span-2"><button type="button" className="btn-ghost btn-sm" onClick={() => set('financial.scholarships')(all.filter((_, j) => j !== i))}><Icon name="x" size={14} /> Bu bursu kaldır</button></div>}
                      </Card>
                    );
                  })}
                  {(get('financial.scholarships') || [{}]).length < (D.maxScholarships || 6) && (
                    <button type="button" className="btn-ghost btn-sm" onClick={() => set('financial.scholarships')([...(get('financial.scholarships') || [{}]), {}])}><Icon name="plus" size={14} /> Başka burs ekle</button>
                  )}
                </div>
              )}
            </>
          )}

          {step === 5 && (
            <>
              <ParentStatus get={get} set={set} preDeathOptions={o('preDeathSeparation')} />
              {special ? (<>
              <Question label="Ailenizde Bakıma Muhtaç Birey Var mı?" required><Choice name="care" value={get('social.careDependent')} options={YES_NO} onChange={set('social.careDependent')} /></Question>
              <Question label="Ailenizde Engelli Birey Var mı?" required><Choice name="disabled-member" value={get('social.disabledMember')} options={YES_NO} onChange={set('social.disabledMember')} /></Question>
              {get('social.disabledMember') === true && <Question label="Engelli Kardeşiniz Var mı?" required><Choice name="disabled-sibling" value={get('social.disabledSibling')} options={YES_NO} onChange={set('social.disabledSibling')} /></Question>}
              <Question label="Ailenizde Kronik Hastalığı Olan Birey Var mı?" required><Choice name="chronic" value={get('social.chronicIllness')} options={YES_NO} onChange={set('social.chronicIllness')} /></Question>
              </>) : noSpecial}
            </>
          )}

          {step === 6 && !special && noSpecial}
          {step === 6 && special && (
            <>
              <Note>Yıldızlı iki soru zorunludur. Şehit/gazi yakınlığı, engel durumu, millî sporculuk ve doğal afetten etkilenme, burs puanına her biri için 30 puan ekler (toplam en çok 100).</Note>
              <Question label="Devlet Koruması Altında Yetiştiniz mi?" required><Choice name="state-care" value={get('special.stateCare')} options={YES_NO} onChange={set('special.stateCare')} /></Question>
              <Question label="Şehit veya Gazi Yakını mısınız?" required><Choice name="martyr" value={get('special.martyrVeteran')} options={YES_NO} onChange={set('special.martyrVeteran')} /></Question>
              <Question label="Son 1 Yıl İçinde Doğal Afetten Etkilendiniz mi?"><Choice name="disaster" value={get('special.disaster')} options={YES_NO} onChange={set('special.disaster')} /></Question>
              <Question label="Millî Sporcu musunuz?"><Choice name="athlete" value={get('special.nationalAthlete')} options={YES_NO} onChange={set('special.nationalAthlete')} /></Question>
              <Question label="Kendinizin Engel Durumu"><p className="text-sm font-semibold text-ink">{D.disability?.[get('personal.disability')] || 'Öğrenci Bilgisi adımında cevaplanmadı'}</p></Question>
            </>
          )}

          {step === 7 && (
            <>
              <Card title="Fotoğraf">
                <div className="flex flex-wrap items-center gap-3 sm:col-span-2">
                  <Avatar userId={user._id} name={user.name} size="lg" />
                  {data.hasPhoto ? <State icon="checkCircle">Fotoğrafınız yüklendi.</State> : <State icon="alert" warn>Fotoğraf yüklenmedi.</State>}
                  <button type="button" className="btn-ghost btn-sm" onClick={() => setPhotoOpen(true)}>{data.hasPhoto ? 'Değiştir' : 'Fotoğraf Yükle'}</button>
                </div>
              </Card>
              <Card title="Belgeler (isteğe bağlı)">
                <p className="text-xs text-muted sm:col-span-2">Gelir belgesi, kira belgesi ya da destekleyici diğer belgeler. PDF, JPG veya PNG; en fazla 2 MB. Yalnızca danışmanınız görür.</p>
                <div className="sm:col-span-2"><KvkkFormNote>Belgeler kişisel veri içerir; yalnızca danışmanınız ve yalnızca Bilgi Formu paylaşımına rıza verdiyseniz görür.</KvkkFormNote></div>
                <Question label="Belge Türü"><Select label="Belge türü" value={upload.kind} options={o('documentKind')} onChange={(v) => setUpload((u) => ({ ...u, kind: v || '' }))} /></Question>
                <Question label="Dosya"><FileButton key={upload.key} accept=".pdf,.jpg,.jpeg,.png,application/pdf,image/jpeg,image/png" onChange={(e) => setUpload((u) => ({ ...u, file: e.target.files[0] || null }))} /></Question>
                <div className="sm:col-span-2"><button type="button" className="btn-ghost" disabled={busy || !upload.kind || !upload.file} onClick={addDocument}><Icon name="plus" size={15} /> Belgeyi Ekle</button></div>
                {data.documents.length > 0 && (
                  <ul className="divide-y divide-line rounded-xl border border-line sm:col-span-2">
                    {data.documents.map((doc) => (
                      <li key={doc._id} className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 text-sm" data-document={doc._id}>
                        <span className="min-w-0 break-all text-ink">{D.documentKind?.[doc.kind]} · {doc.filename}</span>
                        <span className="flex gap-2">
                          <button type="button" className="btn-ghost btn-sm" onClick={() => openDocument(doc)}>Görüntüle</button>
                          <button type="button" className="btn-danger btn-sm" onClick={() => setRemoving(doc)}>Kaldır</button>
                        </span>
                      </li>
                    ))}
                  </ul>
                )}
              </Card>
              <div className="sm:col-span-2">
                <h3 className="mb-2 text-base font-bold text-ink">Cevaplarınızın Özeti</h3>
                <InfoFormView form={prune(form)} account={acc} onEdit={(n) => save(() => go(n))} />
              </div>
              <Card title="Onay">
                <p className="text-sm text-body sm:col-span-2">
                  <button type="button" className="cursor-pointer font-bold text-ink underline" onClick={() => setNotice(() => () => refresh())}>KVKK Aydınlatma Metni</button>
                  {data.privacy ? <span className="ml-2 font-bold text-ok">· Okundu ve onaylandı</span> : <span className="ml-2 font-bold text-soon">· Henüz onaylanmadı</span>}
                </p>
                <label className="flex cursor-pointer items-start gap-3 text-sm sm:col-span-2">
                  <input type="checkbox" className="mt-0.5 h-4 w-4 accent-su-blue" checked={declared} onChange={(e) => setDeclared(e.target.checked)} />
                  <span className="text-ink">Bu formdaki bilgilerin doğru ve eksiksiz olduğunu beyan ederim.</span>
                </label>
                <p className="text-xs text-muted sm:col-span-2">Tarih: {new Date().toLocaleDateString('tr-TR', { timeZone: 'Europe/Istanbul' })} · Ad Soyad: {acc.name}</p>
                {(data.missing || []).filter((m) => m.label !== 'Bilgilerin doğruluğu beyanı').length > 0 && (
                  <div className="rounded-2xl bg-soft px-4 py-3 text-sm text-ink sm:col-span-2" data-missing>
                    <p className="font-bold text-soon">Formu tamamlamak için eksik bilgiler:</p>
                    <ul className="mt-1 list-disc pl-5">
                      {data.missing.map((m) => <li key={`${m.step}-${m.label}`}><button type="button" className="cursor-pointer underline" onClick={() => go(m.step)}>{m.step}. {STEPS[m.step - 1]}</button>: {m.label}</li>)}
                    </ul>
                  </div>
                )}
              </Card>
            </>
          )}
        </div>
      </section>

      {/* Alt çubuk: geri, kaydet ve çık, ileri / formu tamamla */}
      <div className="fixed inset-x-0 bottom-0 z-20 px-3 pb-3 lg:left-64">
        <div className="mx-auto flex max-w-4xl flex-wrap items-center justify-between gap-2 rounded-3xl border border-line bg-surface px-4 py-3 shadow-[0_4px_18px_rgb(16_32_63/0.16)]">
          <span className="text-xs text-muted" aria-live="polite" data-saved>
            {busy ? 'Kaydediliyor…' : dirty ? 'Kaydedilmemiş değişiklikler var' : data.savedAt ? `Son kayıt: ${time(data.savedAt)}` : 'Henüz kaydedilmedi'}
            {step === 7 && !declared && <span className="block font-bold text-soon" data-declare-hint>Formu {data.status === 'submitted' ? 'güncellemek' : 'tamamlamak'} için doğruluk beyanını işaretleyin.</span>}
          </span>
          <span className="flex flex-wrap gap-2 max-sm:w-full max-sm:justify-end max-sm:gap-1.5 max-sm:[&_button]:min-h-9 max-sm:[&_button]:px-3 max-sm:[&_button]:text-xs">
            {step > 1 && <button type="button" className="btn-ghost" disabled={busy} onClick={() => save(() => go(step - 1))}>← Geri</button>}
            <button type="button" className="btn-ghost" disabled={busy} onClick={() => save(() => navigate('/ogrenci'))}>Kaydet ve Çık</button>
            {step < 7
              ? <button type="button" className="btn-primary" disabled={busy} onClick={() => save(() => go(step + 1))}>İleri →</button>
              : <button type="button" className="btn-primary" disabled={busy || !declared} onClick={submit}><Icon name="send" size={15} /> {data.status === 'submitted' ? 'Formu Güncelle' : 'Formu Tamamla'}</button>}
          </span>
        </div>
      </div>

      {photoOpen && <PhotoDialog camera={photoOpen === 'camera'} onClose={() => { setPhotoOpen(false); refresh(); }} />}
      {removing && <ConfirmDialog title="Belgeyi kaldır" message={`"${removing.filename}" kaldırılsın mı?`} confirmLabel="Kaldır" danger onConfirm={() => removeDocument(removing)} onClose={() => setRemoving(null)} />}
      {notice && <PrivacyNoticeDialog onClose={() => setNotice(null)} onAccepted={() => { const next = notice; setNotice(null); setData((d) => ({ ...d, privacy: true })); next(); }} />}
    </div>
  );
}
