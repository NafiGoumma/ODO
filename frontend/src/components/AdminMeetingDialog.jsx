// Adım 57: bölüm başkanı için görüşmenin tamamı (salt okunur): başlık, açıklama, görüşülen konular, kararlar,
// yapılacaklar, danışman notu. Dönem Arşivi ve öğrenci dosyasından açılır; her açılış denetim kaydına yazılır.
import { useEffect, useState } from 'react';
import { api } from '../api/client';
import { Alert, Modal, Spinner } from './ui';
import { campusDate, campusTime } from '../pages/advisor/campus';

function Part({ name, children, note }) {
  if (!children || (Array.isArray(children) && !children.length)) return null;
  return (
    <div className="border-b border-line py-2 last:border-0">
      <dt className="text-xs font-bold uppercase tracking-wide text-muted">{name}{note && <span className="ml-1 font-normal normal-case tracking-normal">({note})</span>}</dt>
      <dd className="mt-0.5 whitespace-pre-line break-words text-sm text-ink">{children}</dd>
    </div>
  );
}

export default function AdminMeetingDialog({ id, onClose }) {
  const [m, setM] = useState(null);
  const [error, setError] = useState('');
  useEffect(() => { api(`/admin/meetings/${id}`).then((r) => setM(r.meeting)).catch((e) => setError(e.message)); }, [id]);
  const empty = m && !m.summary && !m.decisions && !m.privateNote && !m.actions.length && !m.description;
  return (
    <Modal title={m ? (m.title || `${m.topic} görüşmesi`) : 'Görüşme'} subtitle={m && `${campusDate(m.at)} ${campusTime(m.at)} · ${m.advisor}`} onClose={onClose} wide
      footer={<button type="button" className="btn-ghost" onClick={onClose}>Kapat</button>}>
      <div data-admin-meeting>
        <Alert onClose={() => setError('')}>{error}</Alert>
        {!m ? !error && <Spinner /> : (
          <>
          <dl>
            <Part name="Öğrenciler">{m.students.map((s) => `${s.name} (${s.studentNo})`).join(', ')}</Part>
            <Part name="Konu · Şekil · Durum">{[m.topic, m.channel, m.status, m.durationMin ? `${m.durationMin} dk` : ''].filter(Boolean).join(' · ')}</Part>
            <Part name="Açıklama">{m.description}</Part>
            <Part name="Görüşülen konular" note={m.shared ? 'öğrenciyle paylaşıldı' : 'öğrenciyle paylaşılmadı'}>{m.summary}</Part>
            <Part name="Kararlar">{m.decisions}</Part>
            <Part name="Yapılacaklar">{m.actions.length ? <ul className="list-disc pl-5">{m.actions.map((a, i) => <li key={i}>{a.task} <span className="text-muted">— {a.owner}{a.due ? `, ${campusDate(a.due)}` : ''}</span></li>)}</ul> : null}</Part>
            <Part name="Danışman notu">{m.privateNote}</Part>
            <Part name="Sonraki görüşme">{m.nextMeetingAt ? `${campusDate(m.nextMeetingAt)} ${campusTime(m.nextMeetingAt)}` : ''}</Part>
          </dl>
          {empty && <p className="py-3 text-sm text-muted" data-no-content>Bu görüşme için henüz not yazılmamış.</p>}
          </>
        )}
      </div>
    </Modal>
  );
}
