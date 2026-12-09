import { useEffect, useState } from 'react';
import { NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom';
import {
  Banknote,
  BadgeDollarSign,
  BarChart3,
  Boxes,
  CalendarClock,
  CalendarDays,
  ClipboardCheck,
  Coins,
  Contact,
  FileText,
  Film,
  FolderKanban,
  LayoutDashboard,
  ListTodo,
  LogOut,
  Menu,
  MessageSquare,
  ReceiptText,
  ScrollText,
  Settings as SettingsIcon,
  ShieldCheck,
  Truck,
  Users2,
  Wallet,
  X,
} from 'lucide-react';
import { useAuth } from '../auth/AuthContext';
import { Avatar } from './ui';
import { LookupProvider } from './LookupContext';
import { NotificationBell } from './NotificationBell';

interface NavItem {
  to: string;
  label: string;
  icon: typeof LayoutDashboard;
  external?: boolean;
  adminOnly?: boolean;
  managerOnly?: boolean;
  sharedSystemAccess?: boolean;
  filmProductionAccess?: boolean;
}

interface NavGroup {
  label: string;
  items: NavItem[];
}

const NAV: NavGroup[] = [
  {
    label: 'Overview',
    items: [{ to: '/', label: 'Dashboard', icon: LayoutDashboard }],
  },
  {
    label: 'Operations',
    items: [
      { to: '/checklists', label: 'Checklists', icon: ClipboardCheck },
      { to: '/tasks', label: 'Tasks', icon: ListTodo },
      { to: '/projects', label: 'Projects', icon: FolderKanban },
      { to: '/feedback', label: 'Client feedback', icon: MessageSquare, managerOnly: true },
      { to: '/clients', label: 'Clients', icon: Users2 },
      { to: 'film-production', label: 'Film production portal', icon: Film, external: true, filmProductionAccess: true },
      { to: 'shared-system', label: 'Shared team system', icon: Users2, external: true, sharedSystemAccess: true },
    ],
  },
  {
    label: 'Commercial',
    items: [
      { to: '/quotations', label: 'Quotations', icon: FileText, managerOnly: true },
      { to: '/invoices', label: 'Invoices', icon: ReceiptText, managerOnly: true },
      { to: '/receipts', label: 'Receipts', icon: BadgeDollarSign, managerOnly: true },
      { to: '/finance', label: 'Finance register', icon: Wallet, managerOnly: true },
      { to: '/overheads', label: 'Overheads', icon: Coins, managerOnly: true },
    ],
  },
  {
    label: 'Resources',
    items: [
      { to: '/inventory', label: 'Equipment', icon: Boxes },
      { to: '/hires', label: 'Hires', icon: Truck },
    ],
  },
  {
    label: 'People & payroll',
    items: [
      { to: '/people', label: 'Employees', icon: Contact, adminOnly: true },
      { to: '/attendance', label: 'Attendance', icon: CalendarClock },
      { to: '/leave', label: 'Leave', icon: CalendarDays },
      { to: '/payroll', label: 'Payroll', icon: Banknote, managerOnly: true },
    ],
  },
  {
    label: 'Insights',
    items: [
      { to: '/reports', label: 'Reports', icon: BarChart3, managerOnly: true },
      { to: '/audit', label: 'Audit trail', icon: ScrollText, adminOnly: true },
    ],
  },
  {
    label: 'Administration',
    items: [
      { to: '/team', label: 'Team & access', icon: ShieldCheck, adminOnly: true },
      { to: '/settings', label: 'Settings', icon: SettingsIcon, adminOnly: true },
    ],
  },
];

const PAGE_TITLES: Record<string, string> = {
  '/': 'Dashboard',
  '/checklists': 'Checklists',
  '/tasks': 'Tasks',
  '/projects': 'Projects',
  '/feedback': 'Client feedback',
  '/clients': 'Clients',
  '/quotations': 'Quotations',
  '/invoices': 'Invoices',
  '/receipts': 'Receipts',
  '/finance': 'Finance register',
  '/overheads': 'Overheads',
  '/inventory': 'Equipment register',
  '/hires': 'Equipment hires',
  '/people': 'Employees',
  '/attendance': 'Attendance',
  '/leave': 'Leave',
  '/payroll': 'Payroll',
  '/reports': 'Reports',
  '/audit': 'Audit trail',
  '/team': 'Team & access',
  '/settings': 'Settings',
  '/profile': 'My profile',
};

const sharedSystemBaseUrl =
  import.meta.env.VITE_SHARED_SYSTEM_URL ||
  `${window.location.protocol}//${window.location.hostname}:4100`;
const filmProductionBaseUrl =
  import.meta.env.VITE_FILM_PRODUCTION_URL ||
  `${window.location.protocol}//${window.location.hostname}:3001`;
const sharedSystemUrl = `${sharedSystemBaseUrl.replace(/\/$/, '')}/login?reauth=1`;
const filmProductionUrl = `${filmProductionBaseUrl.replace(/\/$/, '')}/?signin=1`;

export function AppShell() {
  const { user, isAdmin, isManager, logout } = useAuth();
  const [open, setOpen] = useState(false);
  const location = useLocation();
  const navigate = useNavigate();

  useEffect(() => {
    setOpen(false);
  }, [location.pathname]);

  const handleLogout = async () => {
    await logout();
    navigate('/login', { replace: true });
  };

  const visible = (item: NavItem): boolean => {
    if (item.sharedSystemAccess) {
      return isAdmin || Boolean(user?.serviceIds.some((serviceId) => serviceId === 'software' || serviceId === 'website'));
    }
    if (item.filmProductionAccess) {
      return isAdmin || Boolean(user?.serviceIds.some((serviceId) => serviceId === 'photo' || serviceId === 'film' || serviceId === 'video'));
    }
    if (item.adminOnly) return isAdmin;
    if (item.managerOnly) return isManager;
    return true;
  };

  const pageTitle = PAGE_TITLES[location.pathname] ?? (location.pathname.startsWith('/checklists/') ? 'Checklist' : 'Workspace');

  return (
    <div className={`app ${open ? 'nav-open' : ''}`}>
      <aside className="sidebar">
        <div className="brand">
          <span className="brand-logo-chip">
            <img src="/logo.png" alt="630 Motions" />
          </span>
          <button type="button" className="icon-btn sidebar-close" onClick={() => setOpen(false)} aria-label="Close navigation">
            <X size={18} />
          </button>
        </div>
        <nav className="nav">
          {NAV.map((group) => {
            const items = group.items.filter(visible);
            if (!items.length) return null;
            return (
              <div className="nav-group" key={group.label}>
                <span className="nav-label">{group.label}</span>
                {items.map((item) => (
                  item.external ? (
                    <a
                      key={item.to}
                      href={item.to === 'film-production' ? filmProductionUrl : sharedSystemUrl}
                      className="nav-link"
                      target="_blank"
                      rel="noreferrer"
                    >
                      <item.icon size={17} />
                      <span>{item.label}</span>
                    </a>
                  ) : (
                    <NavLink
                      key={item.to}
                      to={item.to}
                      end={item.to === '/'}
                      className={({ isActive }) => `nav-link ${isActive ? 'active' : ''}`}
                    >
                      <item.icon size={17} />
                      <span>{item.label}</span>
                    </NavLink>
                  )
                ))}
              </div>
            );
          })}
        </nav>
        <div className="sidebar-foot">
          <NavLink to="/profile" className="sidebar-user">
            <Avatar name={user?.fullName ?? 'User'} size="sm" src={user?.photoData} />
            <span>
              <strong>{user?.fullName}</strong>
              <small>{user?.role === 'admin' ? 'Administrator' : user?.role === 'manager' ? 'Manager' : 'Team member'}</small>
            </span>
          </NavLink>
          <button type="button" className="icon-btn" onClick={handleLogout} title="Sign out" aria-label="Sign out">
            <LogOut size={17} />
          </button>
        </div>
      </aside>

      {open ? <div className="sidebar-scrim" onClick={() => setOpen(false)} role="presentation" /> : null}

      <div className="main">
        <header className="topbar">
          <button type="button" className="icon-btn nav-toggle" onClick={() => setOpen(true)} aria-label="Open navigation">
            <Menu size={20} />
          </button>
          <div className="topbar-title">
            <span className="eyebrow">630 Motions · Operations</span>
            <strong>{pageTitle}</strong>
          </div>
          <div className="topbar-meta">
            <NotificationBell />
            <span className="topbar-date">
              {new Date().toLocaleDateString('en-GB', { weekday: 'short', day: '2-digit', month: 'short', year: 'numeric' })}
            </span>
            <NavLink to="/profile" className="topbar-user" title="My profile">
              <Avatar name={user?.fullName ?? 'User'} size="sm" src={user?.photoData} />
              <span>{user?.username}</span>
            </NavLink>
          </div>
        </header>

        <main className="content">
          <LookupProvider>
            <Outlet />
          </LookupProvider>
        </main>
      </div>
    </div>
  );
}
