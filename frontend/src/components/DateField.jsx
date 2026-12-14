// Türkçe tarih (ve saat) alanı. Tarayıcının kendi tarih kutusu cihazın diline göre görünür (ör. İngilizce
// "mm/dd/yyyy"); bu alan her cihazda "gg.aa.yyyy" ve Türkçe takvim gösterir.
// Değer, yerleşik alanlarla aynı biçimdedir: "YYYY-AA-GG" ya da saatliyse "YYYY-AA-GGTSS:DD".
import { useEffect, useRef, useState } from 'react';
import Icon from './icons';

const MONTHS = ['Ocak', 'Şubat', 'Mart', 'Nisan', 'Mayıs', 'Haziran', 'Temmuz', 'Ağustos', 'Eylül', 'Ekim', 'Kasım', 'Aralık'];
const DAYS = ['Pt', 'Sa', 'Ça', 'Pe', 'Cu', 'Ct', 'Pz'];
const pad = (n) => String(n).padStart(2, '0');
const iso = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;

const show = (value, withTime) => {
  const m = /^(\d{4})-(\d{2})-(\d{2})(?:T(\d{2}):(\d{2}))?/.exec(value || '');
  return m ? `${m[3]}.${m[2]}.${m[1]}${withTime ? ` ${m[4] || '00'}:${m[5] || '00'}` : ''}` : '';
};

// Yazılan metni değere çevirir; geçersizse null
function parse(text, withTime) {
  const t = text.trim();
  let year; let month; let day; let hour; let minute;
  let m = /^(\d{4})-(\d{2})-(\d{2})(?:[T ](\d{1,2}):(\d{2}))?$/.exec(t);
  if (m) [, year, month, day, hour, minute] = m;
  else {
    m = /^(\d{1,2})[./-](\d{1,2})[./-](\d{4})(?:\s+(\d{1,2})[:.](\d{2}))?$/.exec(t);
    if (!m) return null;
    [, day, month, year, hour, minute] = m;
  }
  const date = new Date(Number(year), month - 1, Number(day));
  if (date.getFullYear() !== Number(year) || date.getMonth() !== month - 1 || date.getDate() !== Number(day)) return null;
  if (!withTime) return iso(date);
  if (hour === undefined || Number(hour) > 23 || Number(minute) > 59) return null;
  return `${iso(date)}T${pad(hour)}:${pad(minute)}`;
}

export default function DateField({ value = '', onChange, withTime = false, min, max, className = '', ...props }) {
  const [text, setText] = useState(() => show(value, withTime));
  const [open, setOpen] = useState(false);
  const [month, setMonth] = useState(() => new Date());
  const input = useRef(null);
  const box = useRef(null);
  const toggle = useRef(null);
  const sent = useRef(value);

  // Değer dışarıdan değişince (ör. "Filtreleri Temizle") metin yenilenir
  useEffect(() => {
    if (value === sent.current) return;
    sent.current = value;
    setText(show(value, withTime));
  }, [value, withTime]);

  // Biçim ve aralık denetimi: geçersiz tarihle form gönderilemez
  useEffect(() => {
    const parsed = text.trim() ? parse(text, withTime) : '';
    let message = '';
    if (parsed === null) message = withTime ? 'Tarih ve saati gg.aa.yyyy ss:dd biçiminde yazın' : 'Tarihi gg.aa.yyyy biçiminde yazın';
    else if (parsed && min && parsed.slice(0, min.length) < min) message = `En erken ${show(min, min.length > 10)} seçilebilir`;
    else if (parsed && max && parsed.slice(0, max.length) > max) message = `En geç ${show(max, max.length > 10)} seçilebilir`;
    input.current?.setCustomValidity(message);
  }, [text, withTime, min, max]);

  const emit = (next) => {
    sent.current = next;
    onChange({ target: { value: next } });
  };
  const type = (next) => {
    setText(next);
    if (!next.trim()) return emit('');
    const parsed = parse(next, withTime);
    // Yazım sürerken (eksik tarih) önceki değer korunur
    if (parsed) emit(parsed);
    return undefined;
  };
  const choose = (next) => {
    setText(show(next, withTime));
    emit(next);
  };
  const close = () => {
    setOpen(false);
    toggle.current?.focus();
  };

  useEffect(() => {
    if (!open) return undefined;
    const outside = (e) => { if (!box.current?.contains(e.target)) setOpen(false); };
    document.addEventListener('mousedown', outside);
    return () => document.removeEventListener('mousedown', outside);
  }, [open]);

  const selected = value.slice(0, 10);
  const time = value.slice(11, 16) || '09:00';
  const first = new Date(month.getFullYear(), month.getMonth(), 1);
  const lead = (first.getDay() + 6) % 7; // hafta Pazartesi başlar
  const count = new Date(month.getFullYear(), month.getMonth() + 1, 0).getDate();
  const outOfRange = (day) => (min && day < min.slice(0, 10)) || (max && day > max.slice(0, 10));

  return (
    <span ref={box} className={`relative block ${className}`} onKeyDown={(e) => { if (open && e.key === 'Escape') { e.stopPropagation(); close(); } }}>
      <input ref={input} {...props} type="text" inputMode="numeric" autoComplete="off" className="input pr-11" placeholder={props.placeholder || (withTime ? 'gg.aa.yyyy ss:dd' : 'gg.aa.yyyy')}
        value={text} onChange={(e) => type(e.target.value)} />
      <button ref={toggle} type="button" aria-label="Takvimden seç" aria-expanded={open} className="absolute right-1.5 top-1/2 grid h-8 w-8 -translate-y-1/2 cursor-pointer place-items-center rounded-full text-muted hover:bg-canvas hover:text-ink"
        onClick={(e) => {
          e.preventDefault();
          if (!open) setMonth(selected ? new Date(`${selected}T12:00:00`) : new Date());
          setOpen((v) => !v);
        }}>
        <Icon name="calendar" size={16} />
      </button>
      {open && (
        <span role="dialog" aria-label="Takvim" className="absolute right-0 top-full z-50 mt-1 block w-72 rounded-[1.25rem] border border-line bg-surface p-3 text-left normal-case tracking-normal shadow-xl" onClick={(e) => e.preventDefault()}>
          <span className="mb-2 flex items-center justify-between">
            <button type="button" aria-label="Önceki ay" className="btn-ghost btn-sm !px-2.5" onClick={() => setMonth(new Date(month.getFullYear(), month.getMonth() - 1, 1))}><Icon name="chevron" size={14} className="rotate-180" /></button>
            <span className="text-sm font-bold text-ink" aria-live="polite">{MONTHS[month.getMonth()]} {month.getFullYear()}</span>
            <button type="button" aria-label="Sonraki ay" className="btn-ghost btn-sm !px-2.5" onClick={() => setMonth(new Date(month.getFullYear(), month.getMonth() + 1, 1))}><Icon name="chevron" size={14} /></button>
          </span>
          <span className="grid grid-cols-7 gap-0.5 text-center">
            {DAYS.map((d) => <span key={d} className="py-1 text-[11px] font-semibold text-muted">{d}</span>)}
            {Array.from({ length: lead }, (_, i) => <span key={`b${i}`} />)}
            {Array.from({ length: count }, (_, i) => {
              const day = iso(new Date(month.getFullYear(), month.getMonth(), i + 1));
              return (
                <button key={day} type="button" data-day={day} disabled={outOfRange(day)} aria-pressed={day === selected} aria-label={`${i + 1} ${MONTHS[month.getMonth()]} ${month.getFullYear()}`}
                  className={`h-8 cursor-pointer rounded-full text-sm disabled:cursor-default disabled:text-muted/50 ${day === selected ? 'bg-su-navy font-bold text-white' : day === iso(new Date()) ? 'font-bold text-ink ring-1 ring-su-navy/40' : 'text-ink hover:bg-canvas'}`}
                  onClick={() => { choose(withTime ? `${day}T${time}` : day); if (!withTime) close(); }}>
                  {i + 1}
                </button>
              );
            })}
          </span>
          <span className="mt-2 flex items-center justify-between gap-2 border-t border-line pt-2">
            <button type="button" className="btn-ghost btn-sm" onClick={() => { choose(''); close(); }}>Temizle</button>
            {withTime && (
              <select aria-label="Saat" className="input w-24 py-1.5 text-sm" value={time} onChange={(e) => choose(`${selected || iso(new Date())}T${e.target.value}`)}>
                {[...new Set([...Array.from({ length: 96 }, (_, i) => `${pad(Math.floor(i / 4))}:${pad((i % 4) * 15)}`), time])].sort().map((t) => <option key={t} value={t}>{t}</option>)}
              </select>
            )}
            <button type="button" className="btn-primary btn-sm" onClick={() => { if (withTime) { if (!selected) choose(`${iso(new Date())}T${time}`); } else if (!outOfRange(iso(new Date()))) choose(iso(new Date())); close(); }}>{withTime ? 'Tamam' : 'Bugün'}</button>
          </span>
        </span>
      )}
    </span>
  );
}
