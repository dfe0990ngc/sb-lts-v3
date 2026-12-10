import { memo, useEffect, useState } from 'react';
import { NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom';
import { ArrowLeftRight, Building2, CalendarDays, CalendarRange, ChevronRight, Clock3, FileText, Files, FolderOpen, Gavel, Handshake, HardDrive, History, Landmark, LayoutDashboard, ListChecks, LogOut, MapPin, Menu, ScrollText, Search, Settings, Tags, UserCog, UserRound, Users } from 'lucide-react';
import { useAuth } from '../auth/AuthContext';
import Notifications from './Notifications';
import { AI_ENABLED, USE_MOCK } from '../config';
import { RESOURCES } from '../lib/resources';

const view = new Map(RESOURCES.map((r) => [r.path, r.roles.view]));
const ADMIN = ['administrator'];
// [path, label, icon, group, roles (undefined = taken from resources.js, null = everyone)]
const NAV = [
  ['/', 'Dashboard', LayoutDashboard, 'Workspace', null], ['/measures', 'Legislative tracker', Gavel, 'Workspace', null], ['/ordinances', 'Ordinances', ScrollText, 'Workspace', null],
  ['/resolutions', 'Resolutions', FileText, 'Workspace', null], ['/documents', 'Documents', FolderOpen, 'Workspace', null], ['/search', 'Global search', Search, 'Workspace', null],
  ['/sessions', 'Sessions & agenda', CalendarDays, 'Operations'], ['/calendar', 'Calendar', CalendarRange, 'Operations', null], ['/committees', 'Committees', Users, 'Operations'],
  ['/movements', 'Document movements', ArrowLeftRight, 'Operations'], ['/tasks', 'Pending actions', ListChecks, 'Operations'], ['/barangay-review', 'Barangay review', Building2, 'Operations'], ['/ngo', 'NGO accreditation', Handshake, 'Operations'], ['/events', 'Events & hearings', Clock3, 'Operations'],
  ['/members', 'Members', UserRound, 'Records'], ['/terms', 'Terms', Landmark, 'Records'], ['/barangays', 'Barangays', MapPin, 'Records'], ['/documents/manage', 'Manage documents', Files, 'Records'],
  ['/audit', 'Audit trail', History, 'Administration'], ['/backups', 'Backup log', HardDrive, 'Administration'],
  ['/admin/users', 'Users', UserCog, 'Administration', ADMIN], ['/admin/document-types', 'Document types', Tags, 'Administration'], ['/admin/settings', 'Settings', Settings, 'Administration', ADMIN],
  ...(AI_ENABLED ? [['/assistant', 'AI assistant', FileText, 'Workspace', null]] : []),
];
const GROUPS = ['Workspace', 'Operations', 'Records', 'Administration'];
const rolesOf = (n) => (n[4] === undefined ? view.get(n[0]) : n[4]);

const Nav = memo(function Nav({ role }) {
  return (
    <nav aria-label="Main">
      {GROUPS.map((g) => { const items = NAV.filter((n) => n[3] === g && (!rolesOf(n) || rolesOf(n).includes(role))); return items.length ? (
        <div className="nav-group" key={g}><div className="nav-label">{g}</div>{items.map(([to, label, Icon]) => <NavLink key={to} to={to} end={to === '/'}><Icon size={17} />{label}</NavLink>)}</div>) : null; })}
      {!AI_ENABLED && <span className="navoff" aria-disabled="true">AI assistant (soon)</span>}
    </nav>
  );
});

export default function Layout() {
  const { user, role, logout } = useAuth(); const { pathname, search } = useLocation(); const nav = useNavigate(); const [open, setOpen] = useState(false); const [q, setQ] = useState('');
  useEffect(() => setOpen(false), [pathname]);
  useEffect(() => {
    if (pathname === '/search') {
      const sp = new URLSearchParams(search);
      setQ(sp.get('q') || '');
    }
  }, [pathname, search]);
  useEffect(() => { if (!open) return undefined; const k = (e) => e.key === 'Escape' && setOpen(false); document.addEventListener('keydown', k); return () => document.removeEventListener('keydown', k); }, [open]);
  const here = NAV.filter((n) => (n[0] === '/' ? pathname === '/' : pathname.startsWith(n[0]))).sort((a, b) => b[0].length - a[0].length)[0];
  const initials = `${user.first_name?.[0] || ''}${user.last_name?.[0] || ''}`.toUpperCase();
  return (
    <div className="shell">
      <a className="skip" href="#main">Skip to content</a>
      <aside id="sidebar" className={open ? 'side open' : 'side'}>
        <div className="brand-row"><div className="brand-mark"><Landmark size={18} /></div><div><strong>SB <span>Legislative</span></strong><small>Sangguniang Bayan</small></div></div>
        <div className="role-card"><span className="avatar">{initials}</span><div><small>Signed in as</small><strong>{user.role?.name}</strong></div></div>
        <Nav role={role} />
        <div className="side-foot"><span className="sync-dot" />{USE_MOCK ? 'Demo data' : 'Connected to Directus'}</div>
      </aside>
      {open && <div className="scrim" onClick={() => setOpen(false)} aria-hidden="true" />}
      <div className="content">
        <header className="top">
          <button className="icon-btn menu-btn" aria-label="Menu" aria-controls="sidebar" aria-expanded={open} onClick={() => setOpen((o) => !o)}><Menu size={20} /></button>
          <div className="crumb">{here?.[3] || 'Workspace'}<ChevronRight size={13} /><strong>{here?.[1] || 'Overview'}</strong></div>
          <span className="spacer" />
          <form className="top-search" role="search" onSubmit={(e) => { e.preventDefault(); nav(`/search?q=${encodeURIComponent(q.trim())}`); }}><Search size={15} /><input type="search" aria-label="Global advance search" placeholder="Global advance search…" value={q} onChange={(e) => setQ(e.target.value)} /></form>
          <Notifications />
          <span className="who">{user.first_name} {user.last_name}<small>{user.role?.name}</small></span>
          <button className="icon-btn" aria-label="Sign out" title="Sign out" onClick={() => logout.mutate()}><LogOut size={18} /></button>
        </header>
        <main id="main" tabIndex={-1}><Outlet /></main>
      </div>
    </div>
  );
}
