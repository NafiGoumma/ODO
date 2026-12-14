// KVKK aydınlatma metni (TASLAK) penceresi: öğrenci ilk kayıttan önce okur ve onaylar.
import { useEffect, useState } from 'react';
import { api } from '../api/client';
import { Alert, Modal, Spinner } from './ui';
import Icon from './icons';
import { Notice } from './design';

export default function PrivacyNoticeDialog({ onClose, onAccepted }) {
  const [notice, setNotice] = useState(null);
  const [checked, setChecked] = useState(false);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    api('/meta/privacy-notice').then(setNotice).catch((e) => setError(e.message));
  }, []);
  const accept = async () => {
    setBusy(true);
    try {
      const r = await api('/students/me/privacy-notice', { method: 'POST', body: { version: notice.version } });
      onAccepted(r.privacy);
    } catch (e) {
      setError(e.message);
      setBusy(false);
    }
  };
  return (
    <Modal
      title="Aydınlatma metni"
      subtitle={notice ? `Sürüm ${notice.version}` : ''}
      onClose={onClose}
      wide
      footer={
        <>
          <button className="btn-ghost" onClick={onClose}>Daha sonra</button>
          <button className="btn-primary" disabled={!notice || !checked || busy} onClick={accept}><Icon name="check" size={16} /> Okudum, onaylıyorum</button>
        </>
      }
    >
      <Alert onClose={() => setError('')}>{error}</Alert>
      {!notice ? <Spinner /> : (
        <div className="space-y-4 text-sm">
          <Notice className="font-bold">Bu metin taslaktır; kullanıma açılmadan önce hukuk biriminin onayı gerekir.</Notice>
          <h3 className="font-bold text-ink">{notice.title}</h3>
          <dl className="space-y-3">
            {notice.sections.map(([t, body]) => (
              <div key={t}>
                <dt className="font-bold text-ink">{t}</dt>
                <dd className="text-muted">{body}</dd>
              </div>
            ))}
          </dl>
          <label className="flex cursor-pointer items-start gap-3 rounded-2xl border border-line p-3">
            <input type="checkbox" className="mt-0.5 h-[1.15rem] w-[1.15rem] shrink-0 accent-su-navy" checked={checked} onChange={(e) => setChecked(e.target.checked)} />
            <span className="text-ink">Aydınlatma metnini okudum; bilgilerimin yukarıda açıklanan amaçlarla işleneceğini anladım.</span>
          </label>
        </div>
      )}
    </Modal>
  );
}
