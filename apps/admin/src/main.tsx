import '@fontsource-variable/inter';
import './style.css';
import { mdiAccountMultipleOutline, mdiAccountSupervisorOutline, mdiBellOutline, mdiCartOutline, mdiChartBar, mdiChevronDown, mdiCogOutline, mdiCreditCardOutline, mdiHome, mdiLifebuoy, mdiLogout, mdiMenu, mdiMotorbike, mdiSilverwareForkKnife, mdiStorefrontOutline, mdiTicketPercentOutline, mdiWalletOutline } from '@mdi/js';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { createRoot } from 'react-dom/client';
import { BrowserRouter, NavLink, Navigate, Route, Routes, useLocation, useNavigate } from 'react-router-dom';
import { api, badges, can, connect, disconnect, get, me, session, useLive } from './api';
import { Activity, Dashboard } from './dashboard';
import { Forgot, Login, Reset } from './login';
import { Customers, Menu, Orders, Restaurants, Riders } from './people';
import { Notifications, Offers, Payments, Reports, Settings, Support, Users, Wallet } from './business';
import { confirm, Icon, Overlays } from './ui';

export const ROLES: Record<string, string> = { super_admin: 'Super Admin', ops: 'Operations', finance: 'Finance', support: 'Support' };
const PAGES: [string, string, string, string, () => ReactNode][] = [
  ['dashboard', '/', 'Dashboard', mdiHome, Dashboard], ['orders', '/orders', 'Orders', mdiCartOutline, Orders], ['riders', '/riders', 'Riders', mdiMotorbike, Riders], ['restaurants', '/restaurants', 'Restaurants', mdiStorefrontOutline, Restaurants],
  ['customers', '/customers', 'Customers', mdiAccountMultipleOutline, Customers], ['menu', '/menu', 'Menu Management', mdiSilverwareForkKnife, Menu], ['payments', '/payments', 'Payments & Earnings', mdiCreditCardOutline, Payments], ['wallet', '/wallet', 'Wallet & Refunds', mdiWalletOutline, Wallet],
  ['offers', '/offers', 'Offers & Coupons', mdiTicketPercentOutline, Offers], ['notifications', '/notifications', 'Notifications', mdiBellOutline, Notifications], ['support', '/support', 'Support & Disputes', mdiLifebuoy, Support], ['reports', '/reports', 'Reports & Analytics', mdiChartBar, Reports],
  ['settings', '/settings', 'Settings', mdiCogOutline, Settings], ['users', '/users', 'System Users', mdiAccountSupervisorOutline, Users],
];
export async function logout() {
  if (!(await confirm('Log out?', 'You need your password to sign in again.', 'Log Out'))) return;
  await api('POST', '/auth/logout').catch(() => {});
  session.clear(); disconnect(); me.set(null);
}
/** Name with a small menu. Used in the side bar and at the top. */
export function Account({ side }: { side?: boolean }) {
  const m = me.use()!, [open, setOpen] = useState(false), box = useRef<HTMLDivElement>(null), go = useNavigate();
  useEffect(() => { if (!open) return; const f = (e: Event) => { if (!(e instanceof KeyboardEvent) ? !box.current?.contains(e.target as Node) : e.key === 'Escape') setOpen(false); }; document.addEventListener('mousedown', f); document.addEventListener('keydown', f); return () => { document.removeEventListener('mousedown', f); document.removeEventListener('keydown', f); }; }, [open]);
  const item = (l: string, f: () => void) => <button role="menuitem" onClick={() => { setOpen(false); f(); }}>{l}</button>;
  return <div ref={box} className={side ? 'account side-account' : 'account'}><button className="account-btn" aria-haspopup="menu" aria-expanded={open} onClick={() => setOpen(!open)}><span className="face letter">{m.name[0]}</span><span className="who"><b>{m.name}</b><small>{ROLES[m.role]}</small></span><Icon p={mdiChevronDown} size={18} /></button>{open ? <div className="menu" role="menu"><p>{m.email}</p>{can('dashboard') ? item('Recent Activities', () => go('/activity')) : null}{can('settings') ? item('Settings', () => go('/settings')) : null}{can('users') ? item('System Users', () => go('/users')) : null}{item('Log Out', logout)}</div> : null}</div>;
}
function Shell() {
  const b = badges.use(), m = me.use()!, [open, setOpen] = useState(false), at = useLocation().pathname, pages = PAGES.filter(([a]) => can(a));
  const load = () => { get('/admin/badges').then(badges.set).catch(() => {}); };
  useEffect(() => { connect(); load(); return disconnect; }, []);
  useLive(load);
  useEffect(() => { setOpen(false); window.scrollTo(0, 0); }, [at]);
  const count: Record<string, number> = { orders: b.orders, notifications: b.notifications, support: b.support, payments: b.payments, wallet: b.wallet };
  return <div className="shell"><button className="burger" aria-label="Menu" onClick={() => setOpen(true)}><Icon p={mdiMenu} size={26} /></button>{open ? <div className="side-shade" onClick={() => setOpen(false)} /> : null}
    <aside className={open ? 'open' : ''}><img className="logo" src="/admin/logo.png" alt="Burpsly – Local food delivered fast" /><nav aria-label="Pages">{pages.map(([a, to, l, i]) => <NavLink key={a} to={to} end={to === '/'}><Icon p={i} size={21} /><span>{l}</span>{count[a] ? <em>{count[a]}</em> : null}</NavLink>)}<button onClick={logout}><Icon p={mdiLogout} size={21} /><span>Log Out</span></button></nav>{m.sample ? <p className="sample">Sample data is loaded</p> : null}<Account side /></aside>
    <main><Routes>{pages.map(([a, to, , , P]) => <Route key={a} path={to} element={<P />} />)}{can('dashboard') ? <Route path="/activity" element={<Activity />} /> : null}<Route path="*" element={<Navigate to="/" replace />} /></Routes><footer className="copy">© {new Date().getFullYear()} Burpsly. All rights reserved.</footer></main></div>;
}
function App() {
  const m = me.use(), [ready, setReady] = useState(!session.get()), [error, setError] = useState('');
  const load = () => { setError(''); get('/admin/me').then(me.set).catch((e) => { if (session.get()) setError(e.message); }).finally(() => setReady(true)); };
  useEffect(() => { if (session.get()) load(); }, []);
  if (!ready) return <div className="empty full"><span className="spin big" aria-label="Loading" /></div>;
  if (error) return <div className="empty full"><p>{error}</p><button className="btn fill" onClick={load}>Try again</button></div>;
  return m ? <Shell key={m.id} /> : <Routes><Route path="/forgot" element={<Forgot />} /><Route path="/reset" element={<Reset />} /><Route path="*" element={<Login />} /></Routes>;
}
createRoot(document.getElementById('root')!).render(<BrowserRouter basename="/admin"><App /><Overlays /></BrowserRouter>);
