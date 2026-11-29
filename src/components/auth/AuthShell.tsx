import type { ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { Trophy } from 'lucide-react';
import { ThemeToggle } from '@/components/ui/ThemeToggle';

export function AuthShell({
  eyebrow,
  title,
  description,
  children,
  footer,
}: {
  eyebrow: string;
  title: string;
  description: string;
  children: ReactNode;
  footer?: ReactNode;
}) {
  return (
    <div className="auth-shell">
      <div className="auth-topbar">
        <Link to="/" className="brand">
          <span className="brand-mark"><Trophy size={18} /></span>
          Tournament<span className="text-gradient">Pro</span>
        </Link>
        <ThemeToggle />
      </div>

      <div className="auth-card glass glass-strong animate-in">
        <span className="eyebrow">{eyebrow}</span>
        <h1 style={{ fontSize: 'clamp(1.8rem, 4vw, 2.4rem)', margin: '12px 0 8px' }}>{title}</h1>
        <p style={{ marginBottom: 28, fontSize: '0.94rem' }}>{description}</p>
        {children}
        {footer && <div className="auth-footer">{footer}</div>}
      </div>
    </div>
  );
}
