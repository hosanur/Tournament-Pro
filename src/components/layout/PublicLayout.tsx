import { useState } from 'react';
import { Link, NavLink, Outlet } from 'react-router-dom';
import { LayoutGrid, Menu, Trophy, X } from 'lucide-react';
import { PushNotificationsButton } from '@/components/domain/PushNotificationsButton';
import { ThemeToggle } from '@/components/ui/ThemeToggle';
import { UserMenu } from './UserMenu';
import { contentValue } from '@/lib/content';
import { isStaff } from '@/lib/permissions';
import { useSiteContent } from '@/hooks/useDomainData';
import { useAuth } from '@/store/AuthProvider';

const links = [
  { to: '/', label: 'Home', end: true },
  { to: '/live', label: 'Live matches' },
  { to: '/tournaments', label: 'Tournaments' },
  { to: '/register', label: 'Register' },
  { to: '/status', label: 'Check status' },
  { to: '/about', label: 'About' },
];

export function PublicLayout() {
  const [menuOpen, setMenuOpen] = useState(false);
  const { isAuthenticated, profile } = useAuth();
  const { data: content } = useSiteContent();
  const footerNote = contentValue(content, 'footer_note', 'Secure · Realtime · Role-based');

  return (
    <div className="public-shell">
      <div>
        <nav className="glass public-nav" aria-label="Main navigation">
          <Link to="/" className="brand">
            <span className="brand-mark"><Trophy size={18} /></span>
            Tournament<span className="text-gradient">Pro</span>
          </Link>

          <div className="nav-links">
            {links.map((link) => (
              <NavLink
                key={link.to}
                to={link.to}
                end={link.end}
                className={({ isActive }) => `nav-link${isActive ? ' active' : ''}`}
                onClick={() => setMenuOpen(false)}
              >
                {link.label}
              </NavLink>
            ))}
            {isAuthenticated && profile?.status === 'active' && (
              <Link to="/dashboard" className="nav-link" onClick={() => setMenuOpen(false)}>
                My registrations
              </Link>
            )}
            {isStaff(profile) && (
              <Link to="/admin" className="nav-link" onClick={() => setMenuOpen(false)}>
                Admin
              </Link>
            )}
          </div>

          <div className="nav-actions">
            <PushNotificationsButton />
            <ThemeToggle />
            {isAuthenticated ? (
              <>
                <div className="desktop-only"><UserMenu /></div>
                <button
                  type="button"
                  className="icon-button mobile-toggle"
                  aria-label={menuOpen ? 'Close menu' : 'Open menu'}
                  onClick={() => setMenuOpen((value) => !value)}
                >
                  {menuOpen ? <X size={19} /> : <Menu size={19} />}
                </button>
              </>
            ) : (
              <>
                <Link to="/status" className="btn btn-primary btn-sm desktop-only">Check status</Link>
                <Link to="/login" className="btn btn-glass btn-sm desktop-only">Staff sign in</Link>
                <button
                  type="button"
                  className="icon-button mobile-toggle"
                  aria-label={menuOpen ? 'Close menu' : 'Open menu'}
                  onClick={() => setMenuOpen((value) => !value)}
                >
                  {menuOpen ? <X size={19} /> : <Menu size={19} />}
                </button>
              </>
            )}
          </div>
        </nav>

        {menuOpen && (
          <div className="glass-strong mobile-menu" style={{ width: 'min(1180px, calc(100% - 20px))', margin: '8px auto 0' }}>
            {links.map((link) => (
              <NavLink key={link.to} to={link.to} end={link.end} className="nav-link" onClick={() => setMenuOpen(false)}>
                {link.label}
              </NavLink>
            ))}
            {isAuthenticated && profile?.status === 'active' && <Link to="/dashboard" className="nav-link" onClick={() => setMenuOpen(false)}>My registrations</Link>}
            {isStaff(profile) && <Link to="/admin" className="nav-link" onClick={() => setMenuOpen(false)}>Admin console</Link>}
            {isAuthenticated ? (
              <>
                <Link to="/profile" className="nav-link" onClick={() => setMenuOpen(false)}>My profile</Link>
                <div style={{ padding: '8px 15px' }}><UserMenu /></div>
              </>
            ) : (
              <>
                <Link to="/status" className="nav-link" onClick={() => setMenuOpen(false)}>Check status</Link>
                <Link to="/login" className="nav-link" onClick={() => setMenuOpen(false)}>Staff sign in</Link>
              </>
            )}
          </div>
        )}
      </div>

      <main className="public-main">
        <Outlet />
      </main>

      <footer className="glass public-footer">
        <span>© {new Date().getFullYear()} Tournament Pro. Built for organizers.</span>
        <span className="row" style={{ gap: 8 }}>
          <LayoutGrid size={15} /> {footerNote}
        </span>
      </footer>
    </div>
  );
}
