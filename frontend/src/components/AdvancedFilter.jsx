// Gelişmiş süzgeç (Faz 5): "alan + koşul + değer" satırları (en çok 10, hepsi birlikte uygulanır), Excel'deki gibi
// ör. "Yaş büyük (>) 20". Alanlar, koşullar ve seçenekler sunucudan gelir; değerlendirme sunucuda yapılır.
// "boş / dolu" koşullarında değer sorulmaz. Uygulanan koşullar adres satırında "adv" olarak tutulur.
import { useEffect, useState } from 'react';
import { api } from '../api/client';
import Icon from './icons';

export const MAX_CONDITIONS = 10;

// Uygulanan koşullar adres parametresinden okunur
export function readConditions(raw) {
  if (!raw) return [];
  try {
    const list = JSON.parse(raw);
    return Array.isArray(list) ? list : [];
  } catch {
    return [];
  }
}
export const writeConditions = (list) => (list.length ? JSON.stringify(list) : '');

export function useFilterFields(url) {
  const [fields, setFields] = useState(null);
  useEffect(() => { api(url).then((r) => setFields(r.fields)).catch(() => setFields([])); }, [url]);
  return fields;
}

// Koşulun okunur özeti: "Not ortalaması (GANO) en az (≥) 3,5"
export function describeCondition(fields, c) {
  const f = fields?.find((x) => x.key === c.field);
  if (!f) return '';
  if (f.noValue?.includes(c.op)) return `${f.label}: ${f.ops[c.op]}`;
  const value = f.type === 'bool' ? (c.value ? 'Evet' : 'Hayır') : f.type === 'enum' ? f.options[c.value] : String(c.value).replace('.', ',');
  return `${f.label} ${f.ops[c.op]} ${value}`;
}

const emptyRow = () => ({ field: '', op: '', value: '' });

function ValueInput({ field, row, onChange }) {
  if (!field) return <input className="input" disabled aria-label="Değer" placeholder="Önce alan seçin" value="" readOnly />;
  if (field.noValue?.includes(row.op)) return <input className="input" disabled aria-label="Değer" placeholder="Değer gerekmez" value="" readOnly />;
  if (field.type === 'number') {
    return <input className="input" type="number" inputMode="decimal" aria-label="Değer" min={field.min} max={field.max} step={field.step} value={row.value} onChange={(e) => onChange(e.target.value === '' ? '' : Number(e.target.value))} />;
  }
  if (field.type === 'text') return <input className="input" aria-label="Değer" maxLength={60} value={row.value} onChange={(e) => onChange(e.target.value)} />;
  const options = field.type === 'bool' ? [['true', 'Evet'], ['false', 'Hayır']] : Object.entries(field.options);
  return (
    <select className="input" aria-label="Değer" value={String(row.value)} onChange={(e) => onChange(field.type === 'bool' ? e.target.value === 'true' : e.target.value)}>
      <option value="">Seçiniz</option>
      {options.map(([code, text]) => <option key={code} value={code}>{text}</option>)}
    </select>
  );
}

// fields: sunucudan gelen alan listesi; applied: uygulanmış koşullar; onApply(list): uygula
export default function AdvancedFilter({ fields, applied, onApply, className = '' }) {
  const [open, setOpen] = useState(false);
  // "boş / dolu" koşullarının değeri yoktur; denetimli kutular için boş metinle tamamlanır
  const editable = () => (applied.length ? applied.map((c) => ({ ...emptyRow(), ...c })) : [emptyRow()]);
  const [rows, setRows] = useState(editable);
  useEffect(() => { setRows(editable()); }, [JSON.stringify(applied)]); // eslint-disable-line react-hooks/exhaustive-deps
  if (!fields) return null;

  const groups = [...new Set(fields.map((f) => f.group))];
  const setRow = (i, patch) => setRows((r) => r.map((x, j) => (j === i ? { ...x, ...patch } : x)));
  const pickField = (i, key) => {
    const f = fields.find((x) => x.key === key);
    setRow(i, { field: key, op: f ? Object.keys(f.ops)[0] : '', value: '' });
  };
  const noValue = (r) => fields.find((x) => x.key === r.field)?.noValue?.includes(r.op);
  const complete = (r) => r.field && r.op && (noValue(r) || (r.value !== '' && r.value !== undefined && r.value !== null));
  const ready = rows.filter(complete);
  const apply = () => { onApply(ready.map(({ field, op, value }) => (noValue({ field, op }) ? { field, op } : { field, op, value }))); setOpen(false); };

  return (
    <section className={className} aria-label="Gelişmiş süzgeç" data-advanced>
      <div className="flex flex-wrap items-center gap-2">
        <button type="button" className="btn-ghost btn-sm" aria-expanded={open} onClick={() => setOpen((v) => !v)}>
          <Icon name="search" size={14} /> Gelişmiş Süzgeç{applied.length > 0 && <span data-adv-count className="ml-1 rounded-full bg-su-navy px-2 text-xs font-bold text-white">{applied.length}</span>}
        </button>
        {applied.map((c, i) => (
          <span key={i} data-adv-chip className="inline-flex items-center gap-1 rounded-full bg-soft px-3 py-1 text-xs font-semibold text-ink">
            {describeCondition(fields, c)}
            <button type="button" className="cursor-pointer text-muted hover:text-ink" aria-label={`Koşulu kaldır: ${describeCondition(fields, c)}`} onClick={() => onApply(applied.filter((_, j) => j !== i))}><Icon name="x" size={12} /></button>
          </span>
        ))}
        {applied.length > 1 && <button type="button" className="btn-ghost btn-sm" onClick={() => onApply([])}>Koşulları temizle</button>}
      </div>

      {open && (
        <div className="card mt-3 space-y-3 p-4" data-advanced-panel>
          <p className="text-sm text-muted">Koşullar birlikte uygulanır (hepsine uyan öğrenciler listelenir). Cevabı bilinmeyen öğrenci koşula uymaz; bilgisi olmayanları bulmak için "boş" koşulunu kullanın. Bilgi Formu alanları yalnızca formunu paylaşmaya açık rıza vermiş öğrencilerde eşleşir (KVKK).</p>
          {rows.map((r, i) => {
            const f = fields.find((x) => x.key === r.field);
            return (
              <div key={i} data-adv-row className="grid gap-2 sm:grid-cols-[minmax(0,1.3fr)_minmax(0,1fr)_minmax(0,1fr)_auto] sm:items-end">
                <label className="block min-w-0"><span className="label">Alan</span>
                  <select className="input" aria-label="Alan" value={r.field} onChange={(e) => pickField(i, e.target.value)}>
                    <option value="">Seçiniz</option>
                    {groups.map((g) => <optgroup key={g} label={g}>{fields.filter((x) => x.group === g).map((x) => <option key={x.key} value={x.key}>{x.label}{x.sensitive ? ' (özel nitelikli)' : ''}</option>)}</optgroup>)}
                  </select>
                </label>
                <label className="block min-w-0"><span className="label">Koşul</span>
                  <select className="input" aria-label="Koşul" value={r.op} disabled={!f} onChange={(e) => setRow(i, { op: e.target.value })}>
                    {f ? Object.entries(f.ops).map(([code, text]) => <option key={code} value={code}>{text}</option>) : <option value="">—</option>}
                  </select>
                </label>
                <label className="block min-w-0"><span className="label">Değer</span><ValueInput field={f} row={r} onChange={(value) => setRow(i, { value })} /></label>
                <button type="button" className="btn-ghost btn-sm" aria-label="Satırı kaldır" onClick={() => setRows((x) => (x.length > 1 ? x.filter((_, j) => j !== i) : [emptyRow()]))}><Icon name="x" size={14} /></button>
              </div>
            );
          })}
          <div className="flex flex-wrap justify-between gap-2">
            <button type="button" className="btn-ghost btn-sm" disabled={rows.length >= MAX_CONDITIONS} onClick={() => setRows((x) => [...x, emptyRow()])}><Icon name="plus" size={14} /> Koşul ekle</button>
            <span className="flex gap-2">
              <button type="button" className="btn-ghost btn-sm" onClick={() => { setRows([emptyRow()]); onApply([]); }}>Temizle</button>
              <button type="button" className="btn-primary btn-sm" onClick={apply}>Uygula{ready.length ? ` (${ready.length})` : ''}</button>
            </span>
          </div>
        </div>
      )}
    </section>
  );
}
