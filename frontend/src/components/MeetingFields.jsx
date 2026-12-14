// Çevrim içi görüşme ve Görüşme Formu alanları (Faz 7, Adım 40). Planlama, düzenleme ve talep onayında ortak kullanılır.
// Bağlantı yalnızca https olabilir; sunucu da denetler. Bağlantıyı yalnızca danışman ve katılan öğrenciler görür.
import Icon from './icons';
import { Field } from './ui';
import DateField from './DateField';

export const isHttpsUrl = (v) => {
  if (!v) return true;
  try {
    const u = new URL(v);
    return u.protocol === 'https:' && !u.username && !u.password && u.hostname.includes('.') && !/\s/.test(v);
  } catch {
    return false;
  }
};

// channel === 'online' iken platform ve bağlantı
export function OnlineFields({ value, onChange, dict, className = '' }) {
  const P = dict?.advising?.meetingPlatform || {};
  const bad = value.meetingUrl && !isHttpsUrl(value.meetingUrl);
  return (
    <div className={`grid gap-4 sm:grid-cols-2 ${className}`} data-online-fields>
      <Field label="Platform">
        <select className="input" value={value.platform || ''} onChange={(e) => onChange({ platform: e.target.value })}>
          <option value="">Seçiniz</option>
          {Object.entries(P).map(([k, t]) => <option key={k} value={k}>{t}</option>)}
        </select>
      </Field>
      <Field label="Görüşme bağlantısı" hint={bad ? 'Bağlantı https:// ile başlamalı' : 'Yalnızca siz ve katılan öğrenciler görür'}>
        <input className="input" type="url" inputMode="url" maxLength={500} placeholder="https://…" aria-invalid={bad || undefined} value={value.meetingUrl || ''} onChange={(e) => onChange({ meetingUrl: e.target.value.trim() })} />
      </Field>
    </div>
  );
}

// Görüşme Formu: alınan kararlar, yapılacaklar (iş, sorumlu, tarih), sonraki görüşme. "Görüşülen konular" = özet alanı.
export function FormFields({ value, onChange, dict }) {
  const O = dict?.advising?.actionOwner || {};
  const actions = value.actions || [];
  const setAction = (i, patch) => onChange({ actions: actions.map((a, j) => (j === i ? { ...a, ...patch } : a)) });
  return (
    <div className="space-y-4" data-meeting-form-fields>
      <p className="text-xs text-muted" data-head-visible>Görüşme kaydının tamamını bölüm başkanınız görebilir (Adım 57).</p>
      <Field label="Alınan kararlar"><textarea className="input min-h-16" maxLength={2000} value={value.decisions || ''} onChange={(e) => onChange({ decisions: e.target.value })} /></Field>
      <fieldset>
        <legend className="label">Yapılacaklar</legend>
        <div className="space-y-2">
          {actions.map((a, i) => (
            <div key={i} data-action-row className="grid gap-2 sm:grid-cols-[minmax(0,2fr)_minmax(0,1fr)_minmax(0,1fr)_auto] sm:items-end">
              <label className="block min-w-0"><span className="sr-only">Yapılacak iş</span><input className="input" maxLength={300} placeholder="Ne yapılacak?" value={a.task} onChange={(e) => setAction(i, { task: e.target.value })} /></label>
              <label className="block min-w-0"><span className="sr-only">Sorumlu</span>
                <select className="input" value={a.owner || 'student'} onChange={(e) => setAction(i, { owner: e.target.value })}>{Object.entries(O).map(([k, t]) => <option key={k} value={k}>{t}</option>)}</select>
              </label>
              <label className="block min-w-0"><span className="sr-only">Son tarih</span><DateField placeholder="Son tarih" value={a.due || ''} onChange={(e) => setAction(i, { due: e.target.value })} /></label>
              <button type="button" className="btn-ghost btn-sm" aria-label={`Yapılacak işi kaldır: ${a.task || i + 1}`} onClick={() => onChange({ actions: actions.filter((_, j) => j !== i) })}><Icon name="x" size={14} /></button>
            </div>
          ))}
          <button type="button" className="btn-ghost btn-sm" disabled={actions.length >= 20} onClick={() => onChange({ actions: [...actions, { task: '', owner: 'student', due: '' }] })}><Icon name="plus" size={14} /> Yapılacak ekle</button>
        </div>
      </fieldset>
      <Field label="Sonraki görüşme (isteğe bağlı)"><DateField withTime value={value.nextMeetingAt || ''} onChange={(e) => onChange({ nextMeetingAt: e.target.value })} /></Field>
    </div>
  );
}

// Sunucuya gidecek biçim: boş yapılacaklar atılır, tarihler "YYYY-AA-GG"
export const actionsBody = (actions = []) => actions
  .filter((a) => a.task.trim())
  .map((a) => ({ task: a.task.trim(), owner: a.owner || 'student', ...(a.due ? { due: a.due.slice(0, 10) } : {}) }));
export const actionsFrom = (list = []) => list.map((a) => ({ task: a.task, owner: a.owner || 'student', due: a.due ? new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Istanbul' }).format(new Date(a.due)) : '' }));
