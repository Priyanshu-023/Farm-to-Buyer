import { useEffect, useRef, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Link, NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { Bell, ClipboardList, Home, LayoutDashboard, LogOut, Megaphone, Search, Sprout, TrendingUp, User } from 'lucide-react';
import { useAuth } from '../lib/auth';
import { api } from '../lib/api';
import { useLiveUpdates, disconnectLive } from '../lib/live';
import { timeAgo } from '../lib/format';

const NAV = {
  farmer: [
    { to: '/farmer', icon: Home, key: 'home', end: true },
    { to: '/farmer/listings', icon: Sprout, key: 'listings' },
    { to: '/orders', icon: ClipboardList, key: 'orders' },
    { to: '/farmer/demands', icon: Megaphone, key: 'demands' },
    { to: '/mandi', icon: TrendingUp, key: 'mandi' },
  ],
  buyer: [
    { to: '/browse', icon: Search, key: 'browse' },
    { to: '/orders', icon: ClipboardList, key: 'orders' },
    { to: '/buyer/demands', icon: Megaphone, key: 'demands' },
    { to: '/mandi', icon: TrendingUp, key: 'mandi' },
    { to: '/profile', icon: User, key: 'profile' },
  ],
  admin: [
    { to: '/admin', icon: LayoutDashboard, key: 'dashboard' },
    { to: '/orders', icon: ClipboardList, key: 'orders' },
    { to: '/browse', icon: Search, key: 'browse' },
    { to: '/mandi', icon: TrendingUp, key: 'mandi' },
  ],
  guest: [
    { to: '/', icon: Home, key: 'home', end: true },
    { to: '/browse', icon: Search, key: 'browse' },
    { to: '/mandi', icon: TrendingUp, key: 'mandi' },
  ],
};

export function LangToggle() {
  const { i18n } = useTranslation();
  const { user, setUser } = useAuth();
  const flip = async () => {
    const next = i18n.language === 'hi' ? 'en' : 'hi';
    i18n.changeLanguage(next);
    if (user) api.patch('/auth/me', { language: next }).then((r) => setUser(r.user)).catch(() => {});
  };
  return (
    <button onClick={flip} className="rounded-full border border-soil-200 bg-white px-3 py-1.5 text-sm font-semibold" aria-label="Switch language">
      {i18n.language === 'hi' ? 'EN' : 'हिं'}
    </button>
  );
}

function NotificationBell() {
  const { t } = useTranslation();
  const [open, setOpen] = useState(false);
  const qc = useQueryClient();
  const navigate = useNavigate();
  const ref = useRef(null);
  const { data = { notifications: [], unread: 0 } } = useQuery({ queryKey: ['notifications'], queryFn: () => api.get('/notifications'), refetchInterval: 60_000 });
  useEffect(() => {
    const close = (e) => ref.current && !ref.current.contains(e.target) && setOpen(false);
    document.addEventListener('click', close);
    return () => document.removeEventListener('click', close);
  }, []);
  const readAllM = useMutation({ mutationFn: () => api.post('/notifications/read-all'), onSuccess: () => qc.invalidateQueries({ queryKey: ['notifications'] }) });
  const readAll = () => readAllM.mutate();
  return (
    <div className="relative" ref={ref}>
      <button onClick={() => setOpen((o) => !o)} className="relative grid h-10 w-10 place-items-center rounded-full border border-soil-200 bg-white" aria-label={t('notifications')}>
        <Bell className="h-5 w-5" />
        {data.unread > 0 && <span className="absolute -top-1 -right-1 grid h-5 min-w-5 place-items-center rounded-full bg-chili-500 px-1 text-xs font-bold text-white">{data.unread}</span>}
      </button>
      {open && (
        <div className="card absolute right-0 z-[1000] mt-2 w-80 overflow-hidden">
          <div className="flex items-center justify-between border-b border-soil-100 px-4 py-3">
            <span className="font-semibold">{t('notifications')}</span>
            {data.unread > 0 && <button onClick={readAll} className="text-sm text-leaf-700">{t('markAllRead')}</button>}
          </div>
          <div className="max-h-96 overflow-y-auto">
            {data.notifications.length === 0 && <p className="p-4 text-sm text-soil-700">{t('noNotifications')}</p>}
            {data.notifications.map((n) => (
              <button
                key={n._id}
                onClick={() => { setOpen(false); if (n.link) navigate(n.link); }}
                className={`block w-full border-b border-soil-100 px-4 py-3 text-left hover:bg-soil-50 ${n.read ? '' : 'bg-leaf-50'}`}
              >
                <div className="text-sm font-semibold">{n.title}</div>
                <div className="text-sm text-soil-700">{n.body}</div>
                <div className="mt-0.5 text-xs text-soil-700/70">{timeAgo(n.createdAt)}</div>
              </button>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}

export default function Layout() {
  const { t } = useTranslation();
  const { user, logout } = useAuth();
  const navigate = useNavigate();
  const loc = useLocation();
  const items = NAV[user?.role || 'guest'];
  useEffect(() => { window.scrollTo(0, 0); }, [loc.pathname]);
  useLiveUpdates();

  const doLogout = () => {
    disconnectLive();
    logout();
    navigate('/');
  };

  return (
    <div className="min-h-screen pb-24 md:pb-10">
      <header className="sticky top-0 z-[900] border-b border-soil-200 bg-soil-50/90 backdrop-blur">
        <div className="mx-auto flex max-w-6xl items-center gap-3 px-4 py-3">
          <Link to={user ? `/${user.role === 'buyer' ? 'browse' : user.role}` : '/'} className="flex items-center gap-2">
            <img src="/icon.svg" alt="" className="h-9 w-9" />
            <span className="display-title text-xl font-bold text-leaf-700">{t('appName')}</span>
          </Link>
          <nav className="ml-6 hidden gap-1 md:flex">
            {items.map(({ to, key, end }) => (
              <NavLink key={to} to={to} end={end} className={({ isActive }) => `rounded-lg px-3 py-2 text-sm font-semibold ${isActive ? 'bg-leaf-100 text-leaf-700' : 'text-soil-700 hover:bg-soil-100'}`}>
                {t(key)}
              </NavLink>
            ))}
          </nav>
          <div className="ml-auto flex items-center gap-2">
            <LangToggle />
            {user ? (
              <>
                <NotificationBell />
                <Link to="/profile" className="hidden items-center gap-2 rounded-full border border-soil-200 bg-white py-1 pr-3 pl-1 sm:flex">
                  <span className="grid h-8 w-8 place-items-center rounded-full bg-leaf-600 text-sm font-bold text-white">{user.name?.[0]}</span>
                  <span className="text-sm font-semibold">{user.name?.split(' ')[0]}</span>
                </Link>
                <button onClick={doLogout} className="grid h-10 w-10 place-items-center rounded-full border border-soil-200 bg-white" aria-label={t('logout')}>
                  <LogOut className="h-4 w-4" />
                </button>
              </>
            ) : (
              <Link to="/login" className="btn-primary">{t('login')}</Link>
            )}
          </div>
        </div>
      </header>

      {user && user.status === 'pending' && (
        <div className="mx-auto mt-4 max-w-6xl px-4">
          <div className="card border-harvest-500 bg-harvest-400/15 p-4">
            <div className="font-semibold">⏳ {t('pendingTitle')}</div>
            <div className="text-sm text-soil-700">{t('pendingBody')}</div>
          </div>
        </div>
      )}

      <main className="mx-auto max-w-6xl px-4 py-6">
        <Outlet />
      </main>

      <nav className="fixed inset-x-0 bottom-0 z-[900] grid border-t border-soil-200 bg-white md:hidden" style={{ gridTemplateColumns: `repeat(${items.length}, 1fr)` }}>
        {items.map(({ to, icon: Icon, key, end }) => (
          <NavLink key={to} to={to} end={end} className={({ isActive }) => `flex flex-col items-center gap-0.5 py-2.5 text-xs font-semibold ${isActive ? 'text-leaf-700' : 'text-soil-700'}`}>
            <Icon className="h-5 w-5" />
            {t(key)}
          </NavLink>
        ))}
      </nav>
    </div>
  );
}
