// Resmî Öğrenci Bilgi Formu'nun (TF-ÖİŞL-13) PDF önizlemesi ve yazdırma. Danışman ve yönetici AYNI belgeyi görür.
// base: formun uç yolu (ör. /danisman/my-students/ID ya da /admin/directory/ID). Eksik form uyarıdan sonra yazdırılır.
import { useEffect, useState } from 'react';
import { Alert, Modal, Spinner } from './ui';
import Icon from './icons';
import { fetchFile, printFile } from '../pages/advisor/files';

// Eksik formu yazdırmadan ya da dosyaya eklemeden önce sorulur
export function IncompleteWarning({ text, action = 'Yine de Yazdır', onConfirm, onClose }) {
  return (
    <Modal title="Form eksik" onClose={onClose}
      footer={
        <>
          <button type="button" className="btn-ghost" onClick={onClose}>Vazgeç</button>
          <button type="button" className="btn-primary" onClick={() => { onClose(); onConfirm(); }}>{action}</button>
        </>
      }>
      <p data-incomplete-warning className="flex gap-2.5 text-sm text-ink"><Icon name="alert" size={20} className="shrink-0 text-soon" /><span>{text}</span></p>
    </Modal>
  );
}

export const INCOMPLETE_ONE = 'Bu öğrencinin formu tamamlanmamıştır. Yazdırılan sayfada “Bu form eksiktir” uyarısı yer alır. Yine de yazdırılsın mı?';

export default function FormPreview({ base, name, onClose }) {
  const [warn, setWarn] = useState(false);
  const [file, setFile] = useState(null);
  const [url, setUrl] = useState('');
  const [error, setError] = useState('');
  // Formun tam olup olmadığını sunucu bildirir (basılı formun bütün alanları dolu mu)
  const status = file?.headers.get('x-form-status') || '';
  const complete = status === 'complete';
  useEffect(() => {
    let alive = true;
    let made = '';
    fetchFile(`${base}/form.pdf`)
      .then((f) => {
        if (!alive) return;
        made = URL.createObjectURL(f.blob);
        setFile(f);
        setUrl(made);
      })
      .catch((e) => alive && setError(e.message));
    return () => {
      alive = false;
      if (made) URL.revokeObjectURL(made);
    };
  }, [base]);
  const print = async () => {
    setError('');
    try {
      printFile(await fetchFile(`${base}/form.pdf?mode=print`));
    } catch (e) {
      setError(e.message);
    }
  };
  return (
    <>
    <Modal title={`Bilgi Formu · ${name}`} subtitle={!file ? 'Önizleme' : complete ? 'Tamamlanmış form' : 'Eksik form'} onClose={onClose} wide
      footer={
        <>
          {file && !complete && <span className="mr-auto flex items-center gap-1.5 self-center text-xs font-bold text-soon">Bu form eksiktir.</span>}
          <button type="button" className="btn-ghost" onClick={onClose}>Kapat</button>
          <button type="button" className="btn-primary" disabled={!file} onClick={() => (complete ? print() : setWarn(true))}><Icon name="printer" size={16} /> Yazdır</button>
        </>
      }>
      <Alert onClose={() => setError('')}>{error}</Alert>
      {url ? <iframe title="Form önizlemesi" data-preview={status} src={`${url}#toolbar=0&navpanes=0&view=FitH`} className="h-[62vh] w-full rounded-xl border border-line bg-canvas" />
        : !error && <Spinner label="Form hazırlanıyor…" />}
    </Modal>
    {warn && <IncompleteWarning text={INCOMPLETE_ONE} onConfirm={print} onClose={() => setWarn(false)} />}
    </>
  );
}
