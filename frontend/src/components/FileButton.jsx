// Türkçe dosya seçme alanı. Tarayıcının kendi alanı cihazın dilinde yazar ("Choose File / No file chosen").
import { useState } from 'react';
import Icon from './icons';

export default function FileButton({ onChange, className = '', ...props }) {
  const [name, setName] = useState('');
  return (
    <span className={`flex flex-wrap items-center gap-3 ${className}`}>
      <span className="btn-ghost relative focus-within:ring-2 focus-within:ring-su-blue">
        <Icon name="file" size={15} /> Dosya seç
        <input {...props} type="file" title="Dosya seç" className="absolute inset-0 cursor-pointer opacity-0"
          onChange={(e) => {
            setName(e.target.files[0]?.name || '');
            onChange(e);
          }} />
      </span>
      <span className="text-sm text-muted">{name || 'Dosya seçilmedi'}</span>
    </span>
  );
}
