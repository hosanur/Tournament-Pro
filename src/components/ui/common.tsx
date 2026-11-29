import type { HTMLAttributes, ReactNode } from 'react';
import { initials } from '@/lib/format';

export function GlassCard({ children, className = '', ...props }: HTMLAttributes<HTMLDivElement>) {
  return (
    <div className={`glass glass-card ${className}`} {...props}>
      {children}
    </div>
  );
}

export function PageHeader({
  eyebrow,
  title,
  description,
  actions,
}: {
  eyebrow?: string;
  title: string;
  description?: string;
  actions?: ReactNode;
}) {
  return (
    <header className="page-head">
      <div>
        {eyebrow && <span className="eyebrow">{eyebrow}</span>}
        <h1 style={eyebrow ? { marginTop: 10 } : undefined}>{title}</h1>
        {description && <p>{description}</p>}
      </div>
      {actions && <div className="row wrap">{actions}</div>}
    </header>
  );
}

export function Avatar({
  name,
  email,
  src,
  size = 'md',
}: {
  name?: string;
  email?: string;
  src?: string | null;
  size?: 'sm' | 'md' | 'lg';
}) {
  const sizeClass = size === 'lg' ? ' avatar-lg' : size === 'sm' ? ' avatar-sm' : '';
  return (
    <span className={`avatar${sizeClass}`} aria-hidden="true">
      {src ? <img src={src} alt="" /> : initials(name, email)}
    </span>
  );
}

export function Switch({
  checked,
  onChange,
  label,
  disabled,
}: {
  checked: boolean;
  onChange: (checked: boolean) => void;
  label: string;
  disabled?: boolean;
}) {
  return (
    <button
      type="button"
      className="switch"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      disabled={disabled}
      onClick={() => onChange(!checked)}
    />
  );
}

export function SectionTitle({ title, subtitle, action }: { title: string; subtitle?: string; action?: ReactNode }) {
  return (
    <div className="row-between" style={{ marginBottom: 16 }}>
      <div>
        <h3 style={{ marginBottom: subtitle ? 4 : 0 }}>{title}</h3>
        {subtitle && <p style={{ margin: 0, fontSize: '0.85rem' }}>{subtitle}</p>}
      </div>
      {action}
    </div>
  );
}
