import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import Icon from './icons';
import { label, useDictionary } from '../api/dictionary';

export const formatDate = (d) =>
  d ? new Date(d).toLocaleString('tr-TR', { dateStyle: 'medium', timeStyle: 'short' }) : '—';

export const formatShortDate = (d) => (d ? new Date(d).toLocaleDateString('tr-TR', { day: 'numeric', month: 'short' }) : '—');

export const formatMoney = (n) =>
  n === undefined || n === null || n === '' ? '—' : `${Number(n).toLocaleString('tr-TR')} ₺`;

const filled = (v) => v !== undefined && v !== null && v !== '' && !(Array.isArray(v) && !v.length);

// Profil doluluk oranı (12 temel alan). Sunucudaki completion() ile aynı kural; sunucu değeri varsa o kullanılır.
export function profileCompletion(profile) {
  if (!profile) return 0;
  const pi = profile.parentInfo || {};
  const it = profile.interests || {};
  const fields = [
    profile.phone, profile.housingType, profile.familyHouseStatus, profile.address,
    pi.fatherName, pi.fatherEmployment || pi.fatherJob, pi.motherName, pi.motherEmployment || pi.motherJob,
    pi.fatherPhone || pi.motherPhone, pi.familyIncome, profile.family?.size,
    [it.sports, it.cultural, it.tech, it.activities, profile.hobbies].some(filled) ? 1 : '',
  ];
  return Math.round((fields.filter(filled).length / fields.length) * 100);
}

// Tek avatar uygulaması: components/identity/Avatar (fotoğraf, yoksa baş harfler)
export { default as Avatar } from './identity/Avatar';

export function Alert({ kind = 'error', children, onClose }) {
  if (!children) return null;
  const styles = {
    error: ['bg-urgent-bg text-urgent', 'alert'],
    success: ['bg-ok-bg text-ok', 'checkCircle'],
    info: ['border border-line bg-soft text-ink', 'info'],
  };
  const [cls, icon] = styles[kind] || styles.error;
  return (
    <div role={kind === 'error' ? 'alert' : 'status'} className={`mb-4 flex items-start gap-3 rounded-2xl px-4 py-3 text-sm font-semibold animate-fade ${cls}`}>
      <Icon name={icon} size={18} className="mt-px" />
      <span className="flex-1">{children}</span>
      {onClose && (
        <button className="cursor-pointer opacity-60 hover:opacity-100" onClick={onClose} aria-label="Kapat">
          <Icon name="x" size={16} />
        </button>
      )}
    </div>
  );
}

export function Field({ label, hint, children }) {
  return (
    <label className="block">
      <span className="label">{label}</span>
      {children}
      {hint && <span className="mt-1 block text-xs text-muted">{hint}</span>}
    </label>
  );
}

export function Spinner({ label = 'Yükleniyor…' }) {
  return (
    <div className="flex items-center gap-3 py-10 text-sm text-muted" role="status">
      <span className="h-5 w-5 animate-spin rounded-full border-2 border-outline border-t-su-navy" />
      {label}
    </div>
  );
}

export function EmptyState({ icon = 'info', title, children }) {
  return (
    <div className="flex flex-col items-center justify-center px-6 py-12 text-center">
      <span className="mb-3 grid h-12 w-12 place-items-center rounded-2xl bg-soft text-muted">
        <Icon name={icon} size={22} />
      </span>
      <p className="font-semibold text-ink">{title}</p>
      {children && <p className="mt-1 max-w-sm text-sm text-muted">{children}</p>}
    </div>
  );
}

export function ProgressBar({ value }) {
  const color = 'bg-su-navy';
  return (
    <div className="flex items-center gap-2">
      <div className="h-1.5 w-20 overflow-hidden rounded-full bg-line">
        <div className={`h-full rounded-full ${color}`} style={{ width: `${value}%` }} />
      </div>
      <span className="w-9 text-xs font-semibold text-muted">%{value}</span>
    </div>
  );
}

export function Modal({ title, subtitle, onClose, children, wide, size, footer, keepOnBackdrop }) {
  const ref = useRef(null);
  // onClose çoğunlukla satır içi fonksiyondur; ref ile tutulur ki her yeniden çizimde odak pencereye geri kaçmasın
  const closeRef = useRef(onClose);
  closeRef.current = onClose;
  useEffect(() => {
    const opener = document.activeElement;
    const focusables = () => [...(ref.current?.querySelectorAll('a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])') || [])];
    const onKey = (e) => {
      // Yalnızca en üstteki pencere tepki verir (iç içe pencerelerde)
      const dialogs = document.querySelectorAll('[role="dialog"][aria-modal="true"]');
      if (dialogs[dialogs.length - 1] !== ref.current) return;
      if (e.key === 'Escape') {
        e.stopPropagation();
        closeRef.current();
        return;
      }
      if (e.key !== 'Tab') return;
      // Odak tuzağı: Tab / Shift+Tab pencerenin içinde döner
      const els = focusables();
      if (!els.length) return e.preventDefault();
      const first = els[0];
      const last = els[els.length - 1];
      if (e.shiftKey && (document.activeElement === first || document.activeElement === ref.current)) {
        e.preventDefault();
        last.focus();
      } else if (!e.shiftKey && document.activeElement === last) {
        e.preventDefault();
        first.focus();
      }
    };
    document.addEventListener('keydown', onKey);
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    if (!ref.current?.contains(document.activeElement)) ref.current?.focus();
    return () => {
      document.removeEventListener('keydown', onKey);
      document.body.style.overflow = prev;
      // Pencere kapanınca odak açan öğeye döner
      if (opener && typeof opener.focus === 'function' && document.contains(opener)) opener.focus();
    };
  }, []);

  // body'ye portal: dönüşüm (transform) içeren atalar fixed konumu bozmasın
  return createPortal(
    <div className="fixed inset-0 z-40 flex items-end justify-center bg-su-navy/55 animate-fade sm:items-start sm:p-8" onMouseDown={keepOnBackdrop ? undefined : onClose}>
      <div
        ref={ref}
        tabIndex={-1}
        role="dialog"
        aria-modal="true"
        aria-label={title}
        className={`flex max-h-[92vh] w-full flex-col overflow-hidden rounded-t-[1.25rem] border-t-[5px] border-su-yellow bg-surface outline-none animate-rise sm:rounded-[1.25rem] ${size === 'xl' ? 'sm:max-w-4xl' : wide ? 'sm:max-w-3xl' : 'sm:max-w-lg'} shadow-2xl`}
        onMouseDown={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between gap-4 border-b border-line px-5 py-3.5">
          <div>
            <h2 className="text-lg font-bold text-ink">{title}</h2>
            {subtitle && <p className="mt-0.5 text-sm text-muted">{subtitle}</p>}
          </div>
          <button className="grid h-9 w-9 shrink-0 cursor-pointer place-items-center rounded-full border border-outline text-ink hover:bg-soft" onClick={onClose} aria-label="Kapat">
            <Icon name="x" size={18} />
          </button>
        </div>
        <div className="overflow-y-auto p-5">{children}</div>
        {footer && <div className="flex flex-wrap items-center justify-end gap-2 bg-soft px-5 py-3">{footer}</div>}
      </div>
    </div>,
    document.body
  );
}

// Tarayıcının window.confirm penceresi yerine
export function ConfirmDialog({ title, message, confirmLabel = 'Onayla', danger, onConfirm, onClose }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const run = async () => {
    setBusy(true);
    setError('');
    try {
      await onConfirm();
      onClose();
    } catch (e) {
      setError(e.message);
      setBusy(false);
    }
  };
  return (
    <Modal
      title={title}
      onClose={onClose}
      footer={
        <>
          <button className="btn-ghost" onClick={onClose}>Vazgeç</button>
          <button className={danger ? 'btn-danger' : 'btn-primary'} disabled={busy} onClick={run}>
            {busy ? 'İşleniyor…' : confirmLabel}
          </button>
        </>
      }
    >
      <Alert onClose={() => setError('')}>{error}</Alert>
      <p className="text-sm text-body">{message}</p>
    </Modal>
  );
}

// Öğrenci profilini salt okunur gösterir (danışman ve admin için).
export function ProfileDetails({ profile }) {
  if (!profile) {
    return (
      <EmptyState icon="file" title="Profil bilgisi yok">
        Öğrenci henüz profil bilgilerini doldurmamış.
      </EmptyState>
    );
  }
  return <ProfileDetailsInner profile={profile} />;
}

function Chips({ items }) {
  if (!items.length) return <span className="text-muted/60">—</span>;
  return (
    <span className="flex flex-wrap gap-1.5">
      {items.map((t, i) => <span key={`${i}-${t}`} className="rounded-full bg-canvas px-3 py-0.5 text-xs font-bold text-ink">{t}</span>)}
    </span>
  );
}

function ProfileDetailsInner({ profile }) {
  const dict = useDictionary();
  const L = (key, code) => (code ? label(dict?.profile?.[key], code) : '');
  const p = profile.parentInfo || {};
  const f = profile.family || {};
  const e = profile.economic || {};
  const it = profile.interests || {};
  const ec = profile.emergencyContact || {};
  const sportLabels = [...(it.sports || []).filter((c) => c !== 'other').map((c) => L('sports', c)), ...(it.sportsOther ? [`Diğer: ${it.sportsOther}`] : it.sports?.includes('other') ? ['Diğer'] : [])];
  const interestLabels = [
    ...['cultural', 'tech', 'activities'].flatMap((k) => (it[k] || []).map((c) => L(k, c))),
    ...(it.otherRequested || []),
  ];
  const legacyHobbies = (profile.hobbies || []).filter((h) => !interestLabels.includes(h) && !sportLabels.includes(h));
  const parent = (name, job, emp, edu) => [name, job, L('employmentStatus', emp), L('educationLevel', edu)].filter(Boolean).join(' · ');
  const groups = [
    ['İletişim ve barınma', [
      ['Telefon', profile.phone],
      ['Adres', profile.address],
      ['Barınma', L('housingType', profile.housingType)],
      ['Aile evi', L('familyHouseStatus', profile.familyHouseStatus)],
      ['Acil durumda aranacak kişi', [ec.name, ec.relation, ec.phone].filter(Boolean).join(' · ')],
      ['Çalışıyor mu?', profile.workingStatus ? 'Evet, derslerle birlikte' : 'Hayır'],
    ]],
    ['Aile', [
      ['Baba', parent(p.fatherName, p.fatherJob, p.fatherEmployment, p.fatherEducation)],
      ['Anne', parent(p.motherName, p.motherJob, p.motherEmployment, p.motherEducation)],
      ['Baba telefonu', p.fatherPhone],
      ['Anne telefonu', p.motherPhone],
      ['Hane büyüklüğü', f.size ? `${f.size} kişi` : ''],
      ['Kardeş / bakmakla yükümlü', f.siblings !== undefined || f.dependents !== undefined ? `${f.siblings ?? '—'} kardeş · ${f.dependents ?? '—'} kişi` : ''],
    ]],
    ['Ekonomik durum', [
      ['Aylık aile geliri', formatMoney(p.familyIncome)],
      ['Öğrencinin aylık harcaması', formatMoney(e.monthlyExpenses)],
      ['Başka burs / destek', e.otherSupport?.has ? [L('supportType', e.otherSupport.supportType), e.otherSupport.provider].filter(Boolean).join(' · ') || 'Var' : e.otherSupport ? 'Yok' : ''],
      ['Gelir bilgisinin tarihi', e.incomeMeasuredAt ? new Date(e.incomeMeasuredAt).toLocaleDateString('tr-TR') : ''],
    ]],
  ];
  // Alan politikası: sunucunun bu rol için göndermediği alanlar satır olarak da gösterilmez
  const restricted = new Set(profile.restrictedFields || []);
  const HIDE = { Adres: 'address', 'Acil durumda aranacak kişi': 'emergencyContact', 'Baba telefonu': 'parentInfo.fatherPhone', 'Anne telefonu': 'parentInfo.motherPhone' };
  groups.forEach((g) => { g[1] = g[1].filter(([l]) => !restricted.has(HIDE[l])); });
  const special = profile.specialStatus?.codes || [];
  if (special.length) groups.push(['Özel durum beyanı', [['Beyan (öğrencinin açık rızasıyla)', special.map((c) => L('specialStatus', c)).join(', ')], ['Yetkili destek birimiyle paylaşım', profile.specialStatus.unitConsent ? 'İzin verdi' : 'Yalnızca danışman']]]);
  const exps = profile.experiences || [];
  const langs = profile.skills?.languages || [];
  const tech = profile.skills?.technical || [];
  return (
    <div className="space-y-5">
      <div className="flex items-center justify-between gap-4 rounded-xl bg-canvas px-4 py-3">
        <span className="text-xs font-semibold text-muted">Profil doluluğu</span>
        <ProgressBar value={profile.completion ?? profileCompletion(profile)} />
      </div>
      {restricted.size > 0 && (
        <p className="flex items-start gap-2 rounded-xl border border-line px-4 py-2.5 text-xs text-muted">
          <Icon name="lock" size={14} className="mt-0.5 shrink-0" /> Veri gizliliği gereği açık adres, veli telefonları ve acil durum kişisi yalnızca öğrencinin danışmanına gösterilir{restricted.has('specialStatus') ? '; özel durum beyanı yalnızca yetkiniz ve öğrencinin paylaşım rızası varsa görünür' : ''}.
        </p>
      )}
      {groups.map(([heading, rows]) => (
        <section key={heading}>
          <h3 className="mb-2 text-base font-bold text-ink">{heading}</h3>
          <dl className="grid grid-cols-1 gap-x-6 gap-y-3 sm:grid-cols-2">
            {rows.map(([k, v]) => (
              <div key={k} className="border-b border-line/70 pb-2">
                <dt className="text-xs text-muted">{k}</dt>
                <dd className="mt-0.5 text-sm font-medium text-ink">{v || <span className="text-muted/60">—</span>}</dd>
              </div>
            ))}
          </dl>
        </section>
      ))}
      <section>
        <h3 className="mb-2 text-base font-bold text-ink">Sportif faaliyetler ve ilgi alanları</h3>
        <Chips items={sportLabels} />
      </section>
      <section>
        <h3 className="mb-2 text-base font-bold text-ink">Hobiler ve etkinlikler</h3>
        <Chips items={[...interestLabels, ...legacyHobbies]} />
      </section>
      <section>
        <h3 className="mb-2 text-base font-bold text-ink">Deneyim ve beceriler</h3>
        {exps.length > 0 && (
          <ul className="mb-3 space-y-1.5 text-sm">
            {exps.map((x, i) => (
              <li key={i} className="flex flex-wrap gap-x-2">
                <span className="font-semibold text-ink">{x.title}</span>
                <span className="text-muted">{[L('experienceType', x.type), x.organization].filter(Boolean).join(' · ')}</span>
                {(x.startDate || x.endDate) && <span className="text-xs text-muted">{[x.startDate, x.endDate].map((d) => (d ? new Date(d).toLocaleDateString('tr-TR', { month: 'short', year: 'numeric' }) : '…')).join(' – ')}</span>}
              </li>
            ))}
          </ul>
        )}
        <Chips items={[...langs.map((l) => `${l.language}${l.level ? ` (${L('languageLevel', l.level)})` : ''}`), ...tech]} />
      </section>
      <div className="flex flex-wrap justify-between gap-2 border-t border-line pt-3 text-xs text-muted">
        <span>Son güncelleme: {formatDate(profile.updatedAt)}</span>
        <span className={profile.lastReviewTerm ? '' : 'font-bold text-soon'}>
          {profile.lastReviewTerm ? `Son dönem onayı: ${profile.lastReviewTerm} · ${formatDate(profile.lastReviewedAt)}` : 'Öğrenci bilgilerini bu sistemde henüz onaylamadı'}
        </span>
      </div>
    </div>
  );
}
