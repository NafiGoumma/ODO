import { useCallback, useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { api } from '../api/client';
import Icon from './icons';
import Avatar from './identity/Avatar';
import { formatDate } from './ui';

const POLL_MS = 20000;

const TYPE_ICON = {
  profile_updated: ['edit', 'bg-soft text-ink'],
  meeting_scheduled: ['clock', 'bg-soft text-ink'],
  // Faz 8–10
  mail_sent: ['mail', 'bg-soft text-ink'],
  doc_submitted: ['file', 'bg-soft text-ink'],
  doc_reviewed: ['file', 'bg-soft text-ink'],
  document_requested: ['file', 'bg-soft text-ink'],
  term_started: ['calendar', 'bg-soft text-ink'],
};

// Web içi bildirimler: periyodik olarak yoklanır.
export default function NotificationBell() {
  const [open, setOpen] = useState(false);
  const [data, setData] = useState({ notifications: [], unread: 0 });
  const ref = useRef(null);
  const navigate = useNavigate();

  // En yeni bildirim değişince açık sayfalara haber verilir (ana sayfalar ve listeler yenilenir)
  const newest = useRef(null);
  const load = useCallback(() => {
    api('/notifications').then((r) => {
      setData(r);
      const first = r.notifications?.[0]?._id || '';
      const changed = newest.current !== null && first !== newest.current;
      newest.current = first;
      if (changed) window.dispatchEvent(new Event('ods:notifications'));
    }).catch(() => {});
  }, []);

  useEffect(() => {
    load();
    const id = setInterval(load, POLL_MS);
    window.addEventListener('ods:notifications', load);
    return () => {
      clearInterval(id);
      window.removeEventListener('ods:notifications', load);
    };
  }, [load]);

  useEffect(() => {
    const onClick = (e) => ref.current && !ref.current.contains(e.target) && setOpen(false);
    const onKey = (e) => e.key === 'Escape' && setOpen(false);
    document.addEventListener('mousedown', onClick);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onClick);
      document.removeEventListener('keydown', onKey);
    };
  }, []);

  const markAll = async () => {
    await api('/notifications/read-all', { method: 'PATCH' });
    load();
  };

  const markOne = async (n) => {
    // Bağlantılı bildirim ilgili sayfayı açar (yalnızca uygulama içi yol)
    if (n.link?.startsWith('/') && !n.link.startsWith('//')) {
      setOpen(false);
      navigate(n.link);
    }
    if (n.read) return;
    await api(`/notifications/${n._id}/read`, { method: 'PATCH' });
    load();
  };

  return (
    <div className="relative" ref={ref}>
      <button
        aria-label={`Bildirimler${data.unread ? ` (${data.unread} okunmamış)` : ''}`}
        aria-expanded={open}
        className={`relative grid h-10 w-10 cursor-pointer place-items-center rounded-full text-ink transition ${open ? 'bg-soft' : 'hover:bg-soft'}`}
        onClick={() => setOpen((o) => !o)}
      >
        <Icon name="bell" size={22} />
        {data.unread > 0 && (
          <span className="absolute right-1 top-1 grid h-[18px] min-w-[18px] place-items-center rounded-full bg-su-yellow px-1 text-[10px] font-bold text-su-navy ring-2 ring-surface">
            {data.unread > 9 ? '9+' : data.unread}
          </span>
        )}
      </button>
      {open && (
        <div className="absolute right-0 z-30 mt-2 w-[min(24rem,calc(100vw-2rem))] overflow-hidden rounded-2xl border border-line bg-white text-ink shadow-2xl animate-rise">
          <div className="flex items-center justify-between border-b border-line px-4 py-3">
            <div>
              <p className="text-sm font-bold">Bildirimler</p>
              <p className="text-xs text-muted">{data.unread ? `${data.unread} okunmamış` : 'Hepsi okundu'}</p>
            </div>
            {data.unread > 0 && (
              <button className="cursor-pointer rounded-full px-3 py-1 text-xs font-bold text-ink hover:bg-soft" onClick={markAll}>
                Tümünü okundu say
              </button>
            )}
          </div>
          <ul className="max-h-[26rem] overflow-y-auto">
            {data.notifications.length === 0 && (
              <li className="flex flex-col items-center gap-2 px-4 py-10 text-sm text-muted">
                <Icon name="bell" size={22} />
                Henüz bildirim yok
              </li>
            )}
            {data.notifications.map((n) => {
              const [icon, cls] = TYPE_ICON[n.type] || ['info', 'bg-canvas text-muted'];
              return (
                <li key={n._id}>
                  <button
                    onClick={() => markOne(n)}
                    className={`flex w-full cursor-pointer gap-3 border-b border-line px-4 py-3 text-left text-sm transition last:border-0 hover:bg-soft ${n.read ? '' : 'bg-tint'}`}
                  >
                    {n.sender ? (
                      <span className="relative h-8 w-8 shrink-0">
                        <Avatar userId={n.sender._id} name={n.sender.name} size="sm" />
                        <span className={`absolute -bottom-1 -right-1 grid h-4 w-4 place-items-center rounded-full ring-2 ring-white ${cls}`}><Icon name={icon} size={9} /></span>
                      </span>
                    ) : (
                      <span className={`grid h-8 w-8 shrink-0 place-items-center rounded-full ${cls}`}>
                        <Icon name={icon} size={15} />
                      </span>
                    )}
                    <span className="flex-1">
                      <span className={n.read ? 'text-body' : 'font-semibold text-ink'}>{n.message}</span>
                      <span className="mt-1 block text-xs text-muted">{formatDate(n.createdAt)}</span>
                    </span>
                    {!n.read && <span className="mt-1.5 h-2 w-2 shrink-0 rounded-full bg-su-yellow ring-2 ring-su-navy" aria-label="okunmamış" />}
                  </button>
                </li>
              );
            })}
          </ul>
        </div>
      )}
    </div>
  );
}
