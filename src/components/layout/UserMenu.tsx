import { useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { LayoutDashboard, LogOut, ShieldCheck, UserRound } from 'lucide-react';
import { Avatar } from '@/components/ui/common';
import { RoleBadge } from '@/components/domain/RoleBadge';
import { ROLE_LABELS } from '@/lib/permissions';
import { useAuth } from '@/store/AuthProvider';
import { useToast } from '@/store/ToastProvider';
import { toFriendlyError } from '@/lib/errors';

export function UserMenu() {
  const { profile, supabaseUser, signOut } = useAuth();
  const { notify } = useToast();
  const navigate = useNavigate();
  const [open, setOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const handleClick = (event: MouseEvent) => {
      if (!containerRef.current?.contains(event.target as Node)) setOpen(false);
    };
    document.addEventListener('mousedown', handleClick);
    return () => document.removeEventListener('mousedown', handleClick);
  }, [open]);

  const handleSignOut = async () => {
    setOpen(false);
    try {
      await signOut();
      notify('You have been signed out.', 'success');
      navigate('/');
    } catch (error) {
      notify(toFriendlyError(error), 'error');
    }
  };

  if (!supabaseUser) return null;

  return (
    <div className="user-menu-wrap" ref={containerRef}>
      <button
        type="button"
        className="btn btn-glass btn-sm"
        onClick={() => setOpen((value) => !value)}
        aria-expanded={open}
        aria-haspopup="menu"
      >
        <Avatar name={profile?.displayName} email={supabaseUser.email ?? undefined} src={profile?.photoURL} size="sm" />
        <span className="truncate" style={{ maxWidth: 130 }}>
          {profile?.displayName ?? supabaseUser.email?.split('@')[0]}
        </span>
      </button>

      {open && (
        <div className="glass glass-strong user-menu" role="menu">
          <div className="user-menu-head">
            <div className="row" style={{ marginBottom: 8 }}>
              <Avatar name={profile?.displayName} email={supabaseUser.email ?? undefined} src={profile?.photoURL} />
              <div style={{ minWidth: 0 }}>
                <strong className="truncate" style={{ display: 'block' }}>
                  {profile?.displayName ?? 'Member'}
                </strong>
                <span className="faint truncate" style={{ display: 'block', fontSize: '0.78rem' }}>
                  {supabaseUser.email}
                </span>
              </div>
            </div>
            <RoleBadge role={profile?.role ?? 'public_viewer'} />
          </div>
          <button type="button" className="menu-item" role="menuitem" onClick={() => { setOpen(false); navigate('/profile'); }}>
            <UserRound size={17} /> My profile
          </button>
          <button type="button" className="menu-item" role="menuitem" onClick={() => { setOpen(false); navigate('/admin'); }}>
            <LayoutDashboard size={17} /> {ROLE_LABELS[profile?.role ?? 'public_viewer']} console
          </button>
          <button type="button" className="menu-item" role="menuitem" onClick={() => { setOpen(false); navigate('/my-access'); }}>
            <ShieldCheck size={17} /> My access
          </button>
          <div className="divider" style={{ margin: '6px 0' }} />
          <button type="button" className="menu-item danger" role="menuitem" onClick={handleSignOut}>
            <LogOut size={17} /> Sign out
          </button>
        </div>
      )}
    </div>
  );
}
