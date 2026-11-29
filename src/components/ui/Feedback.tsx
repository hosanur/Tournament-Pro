import type { ReactNode } from 'react';
import { AlertTriangle, Inbox, LoaderCircle } from 'lucide-react';

export function LoadingScreen({ label = 'Loading Tournament Pro…' }: { label?: string }) {
  return (
    <div className="loading-screen">
      <LoaderCircle className="spinner spinner-lg" style={{ color: 'var(--brand-500)' }} />
      <p style={{ margin: 0 }}>{label}</p>
    </div>
  );
}

export function LoadingBlock({ label = 'Loading…', rows = 3 }: { label?: string; rows?: number }) {
  return (
    <div className="stack" role="status" aria-label={label}>
      {Array.from({ length: rows }, (_, index) => (
        <div key={index} className="skeleton" style={{ height: index === 0 ? 44 : 66 }} />
      ))}
    </div>
  );
}

export function EmptyState({
  icon,
  title,
  description,
  action,
}: {
  icon?: ReactNode;
  title: string;
  description?: string;
  action?: ReactNode;
}) {
  return (
    <div className="empty-state">
      <span className="empty-icon">{icon ?? <Inbox size={26} />}</span>
      <div>
        <h3>{title}</h3>
        {description && <p style={{ margin: '8px 0 0', maxWidth: 460 }}>{description}</p>}
      </div>
      {action}
    </div>
  );
}

export function ErrorState({ message, onRetry }: { message: string; onRetry?: () => void }) {
  return (
    <div className="empty-state">
      <span className="empty-icon" style={{ color: 'var(--danger)' }}>
        <AlertTriangle size={26} />
      </span>
      <div>
        <h3>Could not load this data</h3>
        <p style={{ margin: '8px 0 0' }}>{message}</p>
      </div>
      {onRetry && (
        <button type="button" className="btn btn-glass btn-sm" onClick={onRetry}>
          Try again
        </button>
      )}
    </div>
  );
}
