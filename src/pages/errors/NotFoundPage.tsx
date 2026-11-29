import { Link } from 'react-router-dom';
import { Compass } from 'lucide-react';
import { GlassCard, PageHeader } from '@/components/ui/common';

export function NotFoundPage() {
  return (
    <div style={{ maxWidth: 720, margin: '0 auto' }}>
      <PageHeader eyebrow="404 · Lost" title="This page isn't on the bracket." description="The link may be outdated, or the page may have moved." />
      <GlassCard style={{ textAlign: 'center' }}>
        <Compass size={34} style={{ color: 'var(--brand-500)', marginBottom: 18 }} />
        <Link to="/" className="btn btn-primary">Back to home</Link>
      </GlassCard>
    </div>
  );
}
