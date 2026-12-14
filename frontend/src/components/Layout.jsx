import { useEffect, useRef, useState } from 'react';
import { NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom';
import { HOME_BY_ROLE, ROLE_LABEL, useAuth } from '../context/AuthContext';
import NotificationBell from './NotificationBell';
import Icon from './icons';
import Avatar from './identity/Avatar';
import PhotoDialog from './identity/PhotoDialog';
import { KvkkFooter } from './kvkk';

const NAV = {
  admin: [
    { to: '/admin', label: 'Ana Sayfa', icon: 'home', end: true },
    { section: 'Öğrenciler' },
    { to: '/admin/ogrenciler', label: 'Tüm Öğrenciler', icon: 'student' },
    { to: '/admin/mezunlar', label: 'Mezun Arşivi', icon: 'cap' },
    { to: '/admin/danismanlar', label: 'Danışmanlar', icon: 'users' },
    { to: '/admin/gorusme-saatleri', label: 'Görüşme Saatleri', icon: 'clock' },
    { to: '/admin/e-posta', label: 'E-posta', icon: 'mail' },
    { to: '/admin/belge-kategorileri', label: 'Belge Kategorileri', icon: 'file' },
    { to: '/admin/raporlar', label: 'Raporlar', icon: 'xls' },
    { section: 'Sistem' },
    { to: '/admin/ayarlar', label: 'Genel Ayarlar', icon: 'shield' },
    { to: '/admin/donemler', label: 'Dönemler', icon: 'calendar' },
    { to: '/admin/universite', label: 'Üniversite Bağlantısı', icon: 'building' },
    { to: '/admin/denetim', label: 'İşlem Geçmişi', icon: 'history' },
  ],
  danisman: [
    { to: '/danisman', label: 'Anasayfa', icon: 'home', end: true },
    { to: '/danisman/ogrenciler', label: 'Öğrencilerim', icon: 'users' },
    { to: '/danisman/gorusmeler', label: 'Görüşmelerim', icon: 'chats' },
    { to: '/danisman/gorusme-saatlerim', label: 'Görüşme Saatlerim', icon: 'clock' },
    { to: '/danisman/e-posta', label: 'E-posta', icon: 'mail' },
    { to: '/danisman/belgeler', label: 'Belgeler', icon: 'file' },
    { to: '/danisman/burs', label: 'Burs Talebi', icon: 'award' },
    { to: '/danisman/raporlar', label: 'Raporlarım', icon: 'file' },
  ],
  ogrenci: [
    { to: '/ogrenci', label: 'Ana Sayfa', icon: 'home', end: true },
    { to: '/ogrenci/randevularim', label: 'Randevularım', icon: 'calendar' },
    { to: '/ogrenci/gorusmeler', label: 'Görüşmelerim', icon: 'chats' },
    { to: '/ogrenci/bilgi-formu', label: 'Bilgi Formu', icon: 'clipboard' },
    { to: '/ogrenci/belgelerim', label: 'Belgelerim', icon: 'file' },
    { to: '/kvkk', label: 'KVKK ve Onaylarım', icon: 'shield' },
  ],
};

// Üst çubuktaki sayfa adı: adrese en uzun uyan menü öğesi (ayrıntı sayfaları bağlı olduğu bölümün adını taşır)
function pageName(role, path) {
  if (path === '/kvkk') return 'KVKK ve Onaylarım';
  if (role === 'danisman' && path.startsWith('/danisman/gorusme-talepleri')) return 'Anasayfa';
  const items = NAV[role].filter((x) => x.to && (path === x.to || path.startsWith(`${x.to}/`)));
  return items.sort((a, b) => b.to.length - a.to.length)[0]?.label || NAV[role][0].label;
}

// Yönetici oturumu yalnızca bölüm başkanınındır
const roleText = (user) => user.assignment?.label || ROLE_LABEL[user.role];

function Brand() {
  return (
    <span className="flex items-center gap-2.5">
      <Icon name="cap" size={30} className="text-su-yellow" />
      <span className="leading-tight">
        <span className="block font-display text-xl font-extrabold">ÖDO</span>
        <span className="block text-xs text-nav">Selçuk Üniversitesi</span>
      </span>
    </span>
  );
}

function Sidebar({ user, onNavigate, onLogout, onPhoto }) {
  const sectionClass = 'px-3 pb-0.5 pt-3 text-[11px] font-bold uppercase tracking-[0.12em] text-nav-label [@media(max-height:760px)]:pt-1.5';
  const action = 'flex w-full cursor-pointer items-center justify-center gap-2 rounded-full border border-white/25 py-1.5 text-xs font-bold text-white transition hover:bg-white/10';
  return (
    <div className="on-navy flex h-full flex-col overflow-hidden bg-su-navy text-white">
      <div className="shrink-0 px-5 pb-5 pt-6 [@media(max-height:760px)]:pb-3 [@media(max-height:760px)]:pt-4">
        <Brand />
      </div>

      {/* Menü uzunsa yalnızca bu bölüm kaydırılır; alttaki çıkış düğmesi her zaman görünür */}
      <nav className="min-h-0 flex-1 space-y-1 overflow-y-auto px-3 [scrollbar-color:rgba(255,255,255,0.22)_transparent] [scrollbar-width:thin]" aria-label="Ana menü">
        <p className={`${sectionClass} pt-0!`}>{ROLE_LABEL[user.role]} menüsü</p>
        {NAV[user.role].map((item) => {
          if (item.section) return <p key={item.section} className={sectionClass}>{item.section}</p>;
          return (
            <NavLink
              key={item.to}
              to={item.to}
              end={item.end}
              onClick={onNavigate}
              className={({ isActive }) =>
                `flex items-center gap-3 rounded-full px-3.5 py-2.5 text-sm transition [@media(max-height:760px)]:py-1.5 ${
                  isActive ? 'bg-su-yellow font-bold text-su-navy' : 'text-nav hover:bg-white/8 hover:text-white'
                }`
              }
            >
              {({ isActive }) => (
                <>
                  <Icon name={item.icon} size={20} weight={isActive ? 'fill' : 'duotone'} />
                  <span className="flex-1">{item.label}</span>
                </>
              )}
            </NavLink>
          );
        })}
      </nav>

      <div className="m-3 shrink-0 rounded-2xl bg-white/8 p-3 [@media(max-height:760px)]:my-2">
        <button type="button" onClick={onPhoto} aria-label={`${user.name}: profil fotoğrafı`} className="flex w-full cursor-pointer items-center gap-3 rounded-xl text-left hover:bg-white/5 [@media(max-height:640px)]:hidden">
          <Avatar userId={user._id} name={user.name} size="md" className="bg-su-yellow! text-su-navy!" />
          <span className="min-w-0 flex-1 leading-tight">
            <span className="block truncate text-sm font-bold">{user.name}</span>
            <span className="block truncate text-xs text-nav">{roleText(user)}</span>
          </span>
        </button>
        <button type="button" onClick={onLogout} className={`${action} mt-3 [@media(max-height:640px)]:mt-0`}>
          <Icon name="logout" size={16} /> Güvenli çıkış
        </button>
      </div>
    </div>
  );
}

// Üst çubuktaki hesap menüsü: her ekran boyutunda profil fotoğrafı ve çıkış
function UserMenu({ user, onLogout, onPhoto }) {
  const [open, setOpen] = useState(false);
  const ref = useRef(null);
  const role = `${roleText(user)}${user.role === 'admin' && (user.department || user.faculty) ? ` · ${(user.department || user.faculty).name}` : ''}`;
  useEffect(() => {
    const onDown = (e) => ref.current && !ref.current.contains(e.target) && setOpen(false);
    const onKey = (e) => e.key === 'Escape' && setOpen(false);
    document.addEventListener('mousedown', onDown);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onDown);
      document.removeEventListener('keydown', onKey);
    };
  }, []);
  return (
    <div className="relative" ref={ref}>
      <button type="button" aria-label="Hesap menüsü" aria-expanded={open} onClick={() => setOpen((o) => !o)}
        className="flex cursor-pointer items-center gap-2.5 rounded-full p-1 pr-2 text-left transition hover:bg-soft">
        <Avatar userId={user._id} name={user.name} size="sm" className="bg-su-yellow! text-su-navy!" />
        <span className="hidden leading-tight md:block">
          <span className="block max-w-[12rem] truncate text-sm font-bold">{user.name}</span>
          <span className="block max-w-[14rem] truncate text-xs text-muted">{role}</span>
        </span>
        <Icon name="caretDown" size={13} className={`text-muted transition ${open ? 'rotate-180' : ''}`} />
      </button>
      {open && (
        <div className="absolute right-0 z-30 mt-2 w-64 overflow-hidden rounded-2xl border border-line bg-white shadow-2xl animate-rise">
          <div className="border-b border-line px-4 py-3">
            <p className="truncate text-sm font-bold text-ink">{user.name}</p>
            <p className="truncate text-xs text-muted">{user.email}</p>
          </div>
          <button type="button" onClick={() => { setOpen(false); onPhoto(); }} className="flex w-full cursor-pointer items-center gap-3 px-4 py-2.5 text-sm font-semibold text-ink hover:bg-soft">
            <Icon name="userCircle" size={19} /> Profil fotoğrafı
          </button>
          <button type="button" onClick={onLogout} className="flex w-full cursor-pointer items-center gap-3 border-t border-line px-4 py-2.5 text-sm font-bold text-urgent hover:bg-urgent-bg/40">
            <Icon name="logout" size={19} /> Oturumu kapat
          </button>
        </div>
      )}
    </div>
  );
}

// Bölüm başkanı için üst çubukta panel geçişi (Faz 3): oturum kapanmadan diğer panelin ana sayfasına gider
function SwitchPanel({ user }) {
  const { switchRole } = useAuth();
  const navigate = useNavigate();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  if (!user.canSwitch) return null;
  const to = user.role === 'admin' ? 'danisman' : 'admin';
  const text = to === 'admin' ? 'Yönetici Paneline Geç' : 'Danışman Paneline Geç';
  const go = async () => {
    setBusy(true);
    setError('');
    try {
      const next = await switchRole(to);
      navigate(HOME_BY_ROLE[next.role]);
    } catch (e) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  };
  return (
    <>
      <button type="button" data-switch-panel={to} className="btn-ghost btn-sm whitespace-nowrap max-sm:px-2.5" disabled={busy} onClick={go} title={text}>
        <Icon name="link" size={16} /> <span className="hidden xl:inline">{busy ? "Geçiliyor…" : text}</span><span className="sr-only xl:hidden">{text}</span>
      </button>
      {error && <span role="alert" className="max-w-[12rem] truncate text-xs font-semibold text-urgent" title={error}>{error}</span>}
    </>
  );
}

export default function Layout() {
  const { user, logout } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const [drawer, setDrawer] = useState(false);
  const [photo, setPhoto] = useState(false);
  const openPhoto = () => { setDrawer(false); setPhoto(true); };

  useEffect(() => setDrawer(false), [location.pathname]);

  if (!user) return <Outlet />;
  // KVKK kapısı (Faz 4): karar verilmeden menü gösterilmez; sayfa yerine kapıyı ProtectedRoute açar
  // (önce rol denetimi yapılır: başka rolün adresi kendi ana sayfasına yönlenir)
  if (user.consentPending?.length) return <Outlet />;

  const doLogout = () => {
    logout();
    navigate('/giris');
  };

  const today = new Date().toLocaleDateString('tr-TR', { weekday: 'long', day: 'numeric', month: 'long', timeZone: 'Europe/Istanbul' });

  return (
    <div className="min-h-screen lg:pl-64">
      <aside className="fixed inset-y-0 left-0 z-30 hidden w-64 lg:block">
        <Sidebar user={user} onPhoto={openPhoto} onLogout={doLogout} />
      </aside>

      {drawer && (
        <div className="fixed inset-0 z-40 lg:hidden">
          <div className="absolute inset-0 bg-su-navy/55 animate-fade" onClick={() => setDrawer(false)} />
          <aside className="absolute inset-y-0 left-0 w-[min(17rem,85vw)] shadow-2xl animate-slide">
            <Sidebar user={user} onPhoto={openPhoto} onNavigate={() => setDrawer(false)} onLogout={doLogout} />
          </aside>
        </div>
      )}

      <header className="sticky top-0 z-20 border-t-[3px] border-su-yellow bg-surface">
        <div className="flex h-16 items-center gap-2 border-b border-line px-3 sm:gap-3 sm:px-6">
          <button type="button" className="grid h-10 w-10 shrink-0 cursor-pointer place-items-center rounded-full text-ink hover:bg-soft lg:hidden" onClick={() => setDrawer(true)} aria-label="Menüyü aç">
            <Icon name="menu" size={21} />
          </button>
          {/* Yönetici üst çubuğunda ÖDO işareti bulunur */}
          {user.role === 'admin' && (
            <span className="hidden items-center gap-1.5 border-r border-line pr-3 sm:flex">
              <Icon name="cap" size={22} />
              <span className="font-display text-sm font-extrabold">ÖDO</span>
            </span>
          )}
          <div className="min-w-0 leading-tight" aria-hidden="true">
            <p className="truncate font-display text-base font-extrabold text-ink sm:text-lg" data-page-name>{pageName(user.role, location.pathname)}</p>
            <p className="truncate text-xs text-muted">{today}</p>
          </div>
          <div className="ml-auto flex shrink-0 items-center gap-1 sm:gap-2">
            <SwitchPanel user={user} />
            <NotificationBell />
            <UserMenu user={user} onPhoto={openPhoto} onLogout={doLogout} />
            {user.role === 'admin' && <button type="button" data-logout className="btn-ghost btn-sm whitespace-nowrap max-sm:px-2.5" onClick={doLogout}><Icon name="logout" size={16} /> <span className="hidden sm:inline">Çıkış Yap</span><span className="sr-only sm:hidden">Çıkış Yap</span></button>}
          </div>
        </div>
      </header>

      {photo && <PhotoDialog onClose={() => setPhoto(false)} />}

      <main key={location.pathname} className={`app-main mx-auto ${user.role === 'ogrenci' ? 'max-w-6xl' : 'max-w-[96rem]'} px-4 py-5 animate-fade sm:px-6 sm:py-6`}>
        <Outlet />
        <KvkkFooter signedIn />
      </main>
    </div>
  );
}
