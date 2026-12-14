// Seçmeli ve serbest yazılabilir alan. Tarayıcının <datalist> listesi yalnızca yazılı metne uyan seçeneği gösterdiği için
// seçim değiştirilemiyordu; burada liste her açılışta BÜTÜN seçenekleri gösterir, yalnızca yazarken daralır.
import { useEffect, useId, useRef, useState } from 'react';
import Icon from './icons';

const lower = (v) => String(v).toLocaleLowerCase('tr-TR');

export default function Combo({ value = '', options, onChange, className = 'input', ...props }) {
  const id = useId();
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState(''); // açıldıktan sonra yazılan metin
  const [active, setActive] = useState(-1);
  const input = useRef(null);
  const list = useRef(null);
  const shown = query ? options.filter((o) => lower(o).includes(lower(query))) : options;
  const visible = open && shown.length > 0;

  useEffect(() => {
    if (visible && active >= 0) list.current?.children[active]?.scrollIntoView({ block: 'nearest' });
  }, [visible, active]);

  const show = () => {
    setQuery('');
    setActive(options.indexOf(value));
    setOpen(true);
  };
  const hide = () => setOpen(false);
  const pick = (option) => {
    onChange(option);
    hide();
  };
  const onKeyDown = (e) => {
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault();
      if (!visible) return show();
      setActive((a) => (e.key === 'ArrowDown' ? (a + 1) % shown.length : (a <= 0 ? shown.length : a) - 1));
    } else if (e.key === 'Enter' && visible && active >= 0) {
      e.preventDefault();
      pick(shown[active]);
    } else if (e.key === 'Escape' && visible) {
      e.preventDefault();
      e.stopPropagation(); // pencere (modal) kapanmasın, yalnızca liste kapansın
      e.nativeEvent.stopImmediatePropagation();
      hide();
    } else if (e.key === 'Tab') hide();
    return undefined;
  };

  return (
    <span className="relative block" onBlur={(e) => { if (!e.currentTarget.contains(e.relatedTarget)) hide(); }}>
      <input
        {...props}
        ref={input}
        className={`${className} pr-11`}
        role="combobox"
        aria-expanded={visible}
        aria-controls={id}
        aria-autocomplete="list"
        aria-activedescendant={visible && active >= 0 ? `${id}-${active}` : undefined}
        autoComplete="off"
        value={value}
        onChange={(e) => { onChange(e.target.value); setQuery(e.target.value); setActive(-1); setOpen(document.activeElement === e.target); }}
        onClick={show}
        onKeyDown={onKeyDown}
      />
      <button type="button" tabIndex={-1} aria-label="Listeyi aç" data-combo-toggle className="absolute inset-y-0 right-0 grid w-11 cursor-pointer place-items-center text-muted"
        onMouseDown={(e) => e.preventDefault()}
        onClick={(e) => { e.preventDefault(); if (open) hide(); else { input.current.focus(); show(); } }}>
        <Icon name="chevron" size={14} className={open ? '-rotate-90' : 'rotate-90'} />
      </button>
      <span ref={list} id={id} role="listbox" hidden={!visible} className="absolute left-0 right-0 top-full z-30 mt-1 block max-h-60 overflow-y-auto rounded-2xl border border-outline bg-white py-1 shadow-[0_8px_24px_rgb(16_32_63/0.18)]">
        {visible && shown.map((option, i) => (
          <span key={option} id={`${id}-${i}`} role="option" aria-selected={option === value}
            className={`block cursor-pointer px-4 py-2 text-sm font-normal text-ink hover:bg-soft ${i === active ? 'bg-soft' : ''} ${option === value ? 'font-bold!' : ''}`}
            onMouseDown={(e) => e.preventDefault()}
            onClick={(e) => { e.preventDefault(); pick(option); }}>
            {option}
          </span>
        ))}
      </span>
    </span>
  );
}
