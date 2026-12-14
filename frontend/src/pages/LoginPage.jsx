// Giriş: 1) kullanıcı türü seçimi  2) o türe ait giriş formu.
// Seçim yalnızca arayüz tercihidir ve yetki vermez: sunucu hesabı doğrular, kayıtlı rolü seçimle karşılaştırır.
import { useEffect, useRef, useState } from 'react';
import { Link, Navigate, useNavigate, useSearchParams } from 'react-router-dom';
import { HOME_BY_ROLE, useAuth } from '../context/AuthContext';
import { Alert, Field } from '../components/ui';
import Icon from '../components/icons';
import CampusPanel from './login/CampusPanel';

const ROLES = [
  { id: 'ogrenci', title: 'Öğrenci', icon: 'student', form: 'Öğrenci Girişi', text: 'Öğrenci hesabınızla sisteme giriş yapın.' },
  { id: 'danisman', title: 'Danışman', icon: 'userCheck', form: 'Danışman Girişi', text: 'Danışman hesabınızla öğrenci işlemlerinize erişin.' },
  { id: 'admin', title: 'Yönetici', icon: 'building', form: 'Yönetici Girişi', text: 'Yönetim hesabınızla idari işlemlerinizi yönetin.' },
];

// Devre dışı düğmede Windows'un kırmızı "yasak" imleci kullanılmaz: beklerken kum saati, seçim yokken normal ok
const PRIMARY = 'btn-primary min-h-12 w-full text-base';
const INPUT = 'input min-h-12';

function RoleStep({ selected, onSelect, onContinue, focusSelected }) {
  const chosen = useRef(null);
  // Formdan geri dönen kullanıcının odağı seçtiği karta döner
  useEffect(() => {
    if (focusSelected) chosen.current?.focus();
  }, [focusSelected]);

  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        if (selected) onContinue(selected);
      }}
    >
      <fieldset>
        <legend className="text-sm font-bold text-ink">Kullanıcı türünüzü seçin</legend>
        <div className="mt-3 space-y-3">
          {ROLES.map((r) => {
            const on = selected === r.id;
            return (
              <label key={r.id} data-role={r.id} className="block cursor-pointer">
                <input
                  ref={on ? chosen : undefined}
                  type="radio"
                  name="tur"
                  value={r.id}
                  checked={on}
                  onChange={() => onSelect(r.id)}
                  className="peer sr-only"
                />
                <span
                  className={`flex items-center gap-4 rounded-2xl border-[1.5px] p-4 transition peer-focus-visible:ring-4 peer-focus-visible:ring-su-navy ${
                    on ? 'border-su-navy bg-tint shadow-card' : 'border-line bg-surface hover:border-su-navy/40 hover:bg-white'
                  }`}
                >
                  <span className={`grid h-12 w-12 shrink-0 place-items-center rounded-xl text-ink transition ${on ? 'bg-su-yellow' : 'bg-canvas'}`}>
                    <Icon name={r.icon} size={27} />
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block font-display text-base font-bold text-ink">{r.title}</span>
                    <span className="mt-0.5 block text-xs leading-snug text-muted">{r.text}</span>
                  </span>
                  <span aria-hidden="true" className={`h-[22px] w-[22px] shrink-0 rounded-full bg-white ${on ? 'border-[7px] border-su-navy' : 'border-[1.5px] border-field'}`} />
                </span>
              </label>
            );
          })}
        </div>
      </fieldset>
      <button className={`${PRIMARY} mt-5 disabled:cursor-default!`} disabled={!selected}>
        Devam Et
        <Icon name="arrowRight" size={17} />
      </button>
    </form>
  );
}

function SignInStep({ role, email, onEmail, onBack }) {
  const { login } = useAuth();
  const navigate = useNavigate();
  const [password, setPassword] = useState('');
  const [show, setShow] = useState(false);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const emailInput = useRef(null);
  const passwordInput = useRef(null);

  useEffect(() => {
    emailInput.current?.focus();
  }, []);

  const submit = async (e) => {
    e.preventDefault();
    if (busy) return;
    // Değerler alanlardan okunur: tarayıcının otomatik doldurduğu bilgiler React durumuna henüz geçmemiş olabilir
    const mail = emailInput.current.value.trim();
    const pass = passwordInput.current.value;
    if (!mail || !pass) {
      setError('E-posta ve şifre zorunludur');
      (mail ? passwordInput : emailInput).current.focus();
      return;
    }
    setError('');
    setBusy(true);
    try {
      const u = await login(mail, pass, role.id);
      // Yönlendirme seçime göre değil, sunucunun bildirdiği hesap rolüne göre yapılır
      navigate(HOME_BY_ROLE[u.role], { replace: true });
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div>
      <button type="button" onClick={onBack} disabled={busy} className="-ml-2 inline-flex cursor-pointer items-center gap-1 rounded-full px-3 py-1.5 text-sm font-bold text-ink hover:bg-soft disabled:cursor-wait disabled:opacity-50">
        <Icon name="chevron" size={16} className="rotate-180" />
        Geri Dön
      </button>
      <div className="mt-3 flex items-center gap-3">
        <span className="grid h-12 w-12 shrink-0 place-items-center rounded-xl bg-su-yellow text-su-navy">
          <Icon name={role.icon} size={26} />
        </span>
        <h2 className="text-xl font-extrabold text-ink">{role.form}</h2>
      </div>

      <form onSubmit={submit} className="mt-5 space-y-4" noValidate>
        <Alert onClose={() => setError('')}>{error}</Alert>
        <Field label="E-posta adresi">
          <div className="relative">
            <Icon name="mail" size={19} className="pointer-events-none absolute left-4 top-1/2 -translate-y-1/2 text-muted" />
            <input
              ref={emailInput}
              name="email"
              className={`${INPUT} pl-12`}
              type="email"
              inputMode="email"
              autoComplete="username"
              autoCapitalize="none"
              spellCheck="false"
              placeholder="ad.soyad@ods.edu.tr"
              required
              value={email}
              onChange={(e) => onEmail(e.target.value)}
            />
          </div>
        </Field>
        <div>
          <label htmlFor="giris-sifre" className="label">Şifre</label>
          <div className="relative">
            <Icon name="lock" size={19} className="pointer-events-none absolute left-4 top-1/2 -translate-y-1/2 text-muted" />
            <input
              id="giris-sifre"
              ref={passwordInput}
              name="password"
              className={`${INPUT} px-12`}
              type={show ? 'text' : 'password'}
              autoComplete="current-password"
              required
              value={password}
              onChange={(e) => setPassword(e.target.value)}
            />
            <button
              type="button"
              onClick={() => setShow((s) => !s)}
              className="absolute right-2 top-1/2 grid h-9 w-9 -translate-y-1/2 cursor-pointer place-items-center rounded-full text-muted hover:bg-soft hover:text-ink"
              aria-label={show ? 'Şifreyi gizle' : 'Şifreyi göster'}
            >
              <Icon name={show ? 'x' : 'eye'} size={18} />
            </button>
          </div>
        </div>
        <button type="submit" className={`${PRIMARY} disabled:cursor-wait!`} disabled={busy}>
          {busy ? (
            <>
              <span className="h-4 w-4 animate-spin rounded-full border-2 border-su-navy/30 border-t-su-navy" />
              Giriş yapılıyor…
            </>
          ) : 'Giriş Yap'}
        </button>
      </form>
    </div>
  );
}

export default function LoginPage() {
  const { user, loading } = useAuth();
  const [params, setParams] = useSearchParams();
  // Adım adreste tutulur (?tur=…); tarayıcının geri düğmesi de seçim ekranına döner
  const role = ROLES.find((r) => r.id === params.get('tur'));
  const [selected, setSelected] = useState(role?.id || '');
  const [email, setEmail] = useState('');
  const visitedForm = useRef(false);
  if (role) visitedForm.current = true;

  useEffect(() => {
    if (role) setSelected(role.id);
  }, [role]);

  if (!loading && user) return <Navigate to={HOME_BY_ROLE[user.role]} replace />;

  return (
    <div className="min-h-screen bg-canvas text-ink lg:grid lg:grid-cols-[minmax(0,47fr)_minmax(0,53fr)]">
      <CampusPanel />
      <main className="flex flex-col items-center justify-center px-4 py-7 sm:px-10 sm:py-10">
        <div className="w-full max-w-[460px]">
          <div key={role?.id || 'secim'} className="animate-rise">
            {role ? (
              <SignInStep role={role} email={email} onEmail={setEmail} onBack={() => setParams({}, { replace: true })} />
            ) : (
              <RoleStep selected={selected} onSelect={setSelected} onContinue={(id) => setParams({ tur: id })} focusSelected={visitedForm.current} />
            )}
          </div>

          <p className="mt-6 flex gap-2.5 rounded-2xl bg-soft px-4 py-3 text-xs leading-relaxed text-muted">
            <Icon name="info" size={19} className="mt-0.5" />
            Hesaplar sistem yöneticisi tarafından tanımlanır. Giriş yapamıyor veya şifrenizi hatırlamıyorsanız sistem yöneticinize başvurun.
          </p>
          <p className="mt-4 text-center text-xs text-muted">© {new Date().getFullYear()} Selçuk Üniversitesi · Konya · <Link to="/kvkk-aydinlatma" className="underline hover:text-ink">KVKK Aydınlatma Metni</Link></p>
        </div>
      </main>
    </div>
  );
}
