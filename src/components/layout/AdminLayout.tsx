import { useEffect, useState } from 'react';
import { Link, Outlet, useLocation } from 'react-router-dom';
import {
  BarChart3,
  Building2,
  CalendarRange,
  ClipboardCheck,
  ClipboardList,
  CreditCard,
  FileText,
  History,
  LayoutDashboard,
  MapPin,
  Megaphone,
  Menu,
  Radio,
  Settings,
  ShieldUser,
  Shuffle,
  Trophy,
  UserCheck,
  UserCog,
  UsersRound,
  X,
} from 'lucide-react';
import { ThemeToggle } from '@/components/ui/ThemeToggle';
import { UserMenu } from './UserMenu';
import { useAuth } from '@/store/AuthProvider';
import type { Permission } from '@/types';

interface NavItem {
  to: string;
  label: string;
  icon: typeof LayoutDashboard;
  permission: Permission;
}

const navSections: { label: string; items: NavItem[] }[] = [
  {
    label: 'Workspace',
    items: [{ to: '/admin', label: 'Dashboard', icon: LayoutDashboard, permission: 'admin.access' }],
  },
  {
    label: 'Competition',
    items: [
      { to: '/admin/tournaments', label: 'Tournaments', icon: Trophy, permission: 'tournaments.view' },
      { to: '/admin/registrations', label: 'Registrations', icon: ClipboardCheck, permission: 'registrations.view' },
      { to: '/admin/organizer-desk', label: 'Organizer desk', icon: ClipboardCheck, permission: 'organizer.access' },
      { to: '/admin/payments', label: 'Payment ledger', icon: CreditCard, permission: 'payments.view' },
      { to: '/admin/revenue', label: 'Revenue', icon: BarChart3, permission: 'revenue.view' },
      { to: '/admin/teams', label: 'Teams', icon: UsersRound, permission: 'teams.view' },
      { to: '/admin/players', label: 'Players & captains', icon: UserCheck, permission: 'players.view' },
      { to: '/admin/fixtures', label: 'Fixtures', icon: CalendarRange, permission: 'fixtures.view' },
      { to: '/admin/fixture-builder', label: 'Fixture builder', icon: Shuffle, permission: 'fixtures.view' },
      { to: '/admin/matches', label: 'Live matches', icon: Radio, permission: 'matches.view' },
    ],
  },
  {
    label: 'Communication',
    items: [
      { to: '/admin/announcements', label: 'Announcements', icon: Megaphone, permission: 'announcements.view' },
      { to: '/admin/content', label: 'Website content', icon: FileText, permission: 'content.view' },
    ],
  },
  {
    label: 'Administration',
    items: [
      { to: '/admin/areas', label: 'Areas', icon: MapPin, permission: 'areas.view' },
      { to: '/admin/organizers', label: 'Organizers', icon: Building2, permission: 'organizers.view' },
      { to: '/admin/users', label: 'Users & roles', icon: UsersRound, permission: 'users.view' },
      { to: '/admin/invitations', label: 'Invitations', icon: UserCog, permission: 'invitations.view' },
      { to: '/admin/audit', label: 'Audit log', icon: History, permission: 'audit.view' },
    ],
  },
  {
    label: 'Preferences',
    items: [{ to: '/admin/settings', label: 'Settings', icon: Settings, permission: 'settings.view' }],
  },
];

const routeLabels: Record<string, string> = {
  admin: 'Admin',
  tournaments: 'Tournaments',
  registrations: 'Registrations',
  'organizer-desk': 'Organizer desk',
  areas: 'Areas',
  organizers: 'Organizers',
  payments: 'Payment ledger',
  revenue: 'Revenue',
  teams: 'Teams',
  players: 'Players & captains',
  fixtures: 'Fixtures',
  'fixture-builder': 'Fixture builder',
  matches: 'Live matches',
  announcements: 'Announcements',
  content: 'Website content',
  users: 'Users & roles',
  invitations: 'Invitations',
  audit: 'Audit log',
  settings: 'Settings',
};

export function AdminLayout() {
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const location = useLocation();
  const { can } = useAuth();

  useEffect(() => {
    setSidebarOpen(false);
  }, [location.pathname]);

  const segments = location.pathname.split('/').filter(Boolean);
  const currentLabel = routeLabels[segments[segments.length - 1]] ?? 'Dashboard';

  return (
    <div className="admin-shell">
      {sidebarOpen && (
        <button type="button" className="sidebar-backdrop" aria-label="Close navigation" onClick={() => setSidebarOpen(false)} />
      )}

      <aside className={`glass admin-sidebar${sidebarOpen ? ' open' : ''}`}>
        <div className="sidebar-brand">
          <Link to="/" className="brand">
            <span className="brand-mark"><Trophy size={18} /></span>
            Tournament<span className="text-gradient">Pro</span>
          </Link>
          <p style={{ fontSize: '0.74rem', margin: '8px 0 0' }}>Operations console</p>
        </div>

        {navSections.map((section) => {
          const visibleItems = section.items.filter((item) => can(item.permission));
          if (!visibleItems.length) return null;
          return (
            <nav key={section.label} className="sidebar-nav" aria-label={section.label}>
              <span className="sidebar-section-label">{section.label}</span>
              {visibleItems.map((item) => {
                const Icon = item.icon;
                const isActive = item.to === '/admin' ? location.pathname === '/admin' : location.pathname.startsWith(item.to);
                return (
                  <Link key={item.to} to={item.to} className={`sidebar-link${isActive ? ' active' : ''}`}>
                    <Icon size={18} /> {item.label}
                  </Link>
                );
              })}
            </nav>
          );
        })}

        <div className="sidebar-footer">
          <div className="glass-subtle" style={{ padding: 14, borderRadius: 16 }}>
            <div className="row" style={{ gap: 8, marginBottom: 6 }}>
              <ShieldUser size={16} style={{ color: 'var(--brand-500)' }} />
              <strong style={{ fontSize: '0.84rem' }}>Role-based access</strong>
            </div>
            <p style={{ margin: 0, fontSize: '0.76rem', lineHeight: 1.5 }}>
              Every action is checked against your permissions and Postgres row-level security.
            </p>
          </div>
          <Link to="/" className="sidebar-link"><ClipboardList size={18} /> View public site</Link>
        </div>
      </aside>

      <div className="admin-main">
        <header className="glass admin-topbar">
          <button
            type="button"
            className="icon-button mobile-toggle"
            aria-label="Open navigation"
            onClick={() => setSidebarOpen(true)}
          >
            <Menu size={19} />
          </button>
          <div className="breadcrumb">
            <span>Workspace</span>
            <span>/</span>
            <strong>{currentLabel}</strong>
          </div>
          <div className="topbar-spacer" />
          <ThemeToggle />
          <UserMenu />
          {sidebarOpen && (
            <button type="button" className="icon-button" aria-label="Close navigation" onClick={() => setSidebarOpen(false)}>
              <X size={18} />
            </button>
          )}
        </header>

        <main className="admin-content">
          <Outlet />
        </main>
      </div>
    </div>
  );
}
