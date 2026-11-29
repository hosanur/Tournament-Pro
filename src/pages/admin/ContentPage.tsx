import { useEffect, useState, type FormEvent } from 'react';
import { FileText, Plus, Save, Trash2 } from 'lucide-react';
import { GlassCard, PageHeader, SectionTitle } from '@/components/ui/common';
import { EmptyState, ErrorState, LoadingBlock } from '@/components/ui/Feedback';
import { ConfirmDialog } from '@/components/ui/Modal';
import { PermissionGate } from '@/components/auth/RouteGuards';
import { useSiteContent } from '@/hooks/useDomainData';
import { toFriendlyError } from '@/lib/errors';
import { formatDateTime } from '@/lib/format';
import { deleteSiteContent, updateSiteContent } from '@/services/database-service';
import { useToast } from '@/store/ToastProvider';
import type { SiteContent } from '@/types';

interface NewContent {
  key: string;
  label: string;
  value: string;
}

const emptyNewContent: NewContent = { key: '', label: '', value: '' };

export function ContentPage() {
  const { data: content, loading, error } = useSiteContent();
  const { notify } = useToast();
  const [drafts, setDrafts] = useState<Record<string, string>>({});
  const [savingKey, setSavingKey] = useState<string | null>(null);
  const [newContent, setNewContent] = useState<NewContent>(emptyNewContent);
  const [creating, setCreating] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<SiteContent | null>(null);
  const [deleting, setDeleting] = useState(false);

  useEffect(() => {
    setDrafts(Object.fromEntries(content.map((row) => [row.key, row.value])));
  }, [content]);

  const save = async (key: string, label: string) => {
    setSavingKey(key);
    try {
      await updateSiteContent(key, drafts[key] ?? '', label);
      notify(`“${label || key}” saved to the public website.`, 'success');
    } catch (saveError) {
      notify(toFriendlyError(saveError), 'error');
    } finally {
      setSavingKey(null);
    }
  };

  const create = async (event: FormEvent) => {
    event.preventDefault();
    const key = newContent.key.trim().toLowerCase();
    if (!/^[a-z0-9_-]+$/.test(key)) {
      notify('Use letters, numbers, dashes and underscores for the content key.', 'error');
      return;
    }
    setCreating(true);
    try {
      await updateSiteContent(key, newContent.value, newContent.label || key);
      setDrafts((current) => ({ ...current, [key]: newContent.value }));
      setNewContent(emptyNewContent);
      notify('New content block published.', 'success');
    } catch (createError) {
      notify(toFriendlyError(createError), 'error');
    } finally {
      setCreating(false);
    }
  };

  const remove = async () => {
    if (!deleteTarget) return;
    setDeleting(true);
    try {
      await deleteSiteContent(deleteTarget.key);
      setDrafts((current) => {
        const next = { ...current };
        delete next[deleteTarget.key];
        return next;
      });
      notify(`“${deleteTarget.label || deleteTarget.key}” deleted from the public website.`, 'success');
      setDeleteTarget(null);
    } catch (deleteError) {
      notify(toFriendlyError(deleteError), 'error');
    } finally {
      setDeleting(false);
    }
  };

  return (
    <div className="stack">
      <PageHeader
        eyebrow="Communication"
        title="Website content"
        description="Add, edit or delete the words visitors see on the public site. Every change is audited and streams to all open pages."
        actions={<PermissionGate permission="content.manage"><span className="badge badge-brand"><Save size={13} /> Live content editing</span></PermissionGate>}
      />

      <div className="glass glass-card card-flat">
        {loading ? (
          <LoadingBlock rows={3} />
        ) : error ? (
          <ErrorState message={error} />
        ) : content.length === 0 ? (
          <EmptyState icon={<FileText size={26} />} title="No content blocks" description="Add a content block below to control the public website from Supabase." />
        ) : (
          <div className="stack" style={{ padding: 20 }}>
            {content.map((row) => (
              <div key={row.key} className="glass-subtle" style={{ padding: 18, borderRadius: 18 }}>
                <div className="row-between wrap" style={{ marginBottom: 12 }}>
                  <div>
                    <div className="row wrap" style={{ gap: 8 }}>
                      <strong>{row.label || row.key}</strong>
                      <span className={`badge ${row.isPublic ? 'badge-success' : ''}`}>{row.isPublic ? 'Public' : 'Private'}</span>
                    </div>
                    <span className="faint" style={{ fontSize: '0.74rem' }}>
                      key: {row.key} · updated {formatDateTime(row.updatedAt)}
                    </span>
                  </div>
                  <PermissionGate permission="content.manage">
                    <div className="row" style={{ gap: 6 }}>
                      <button
                        type="button"
                        className="btn btn-primary btn-sm"
                        onClick={() => save(row.key, row.label)}
                        disabled={savingKey === row.key || (drafts[row.key] ?? '') === row.value}
                      >
                        {savingKey === row.key && <span className="spinner" />} Save changes
                      </button>
                      <button
                        type="button"
                        className="btn btn-danger btn-sm btn-icon"
                        aria-label={`Delete ${row.label || row.key}`}
                        onClick={() => setDeleteTarget(row)}
                      >
                        <Trash2 size={15} />
                      </button>
                    </div>
                  </PermissionGate>
                </div>
                <textarea
                  className="textarea"
                  aria-label={`${row.label || row.key} content`}
                  value={drafts[row.key] ?? row.value}
                  onChange={(event) => setDrafts((current) => ({ ...current, [row.key]: event.target.value }))}
                />
              </div>
            ))}
          </div>
        )}
      </div>

      <PermissionGate permission="content.manage">
        <GlassCard>
          <SectionTitle title="Add a content block" subtitle="Create a new key and reference it anywhere on the public site." />
          <form className="stack" style={{ marginTop: 16 }} onSubmit={create}>
            <div className="grid-2">
              <div className="field">
                <label htmlFor="content-key">Key</label>
                <input id="content-key" className="input" placeholder="contact_email" value={newContent.key} onChange={(event) => setNewContent({ ...newContent, key: event.target.value })} required />
              </div>
              <div className="field">
                <label htmlFor="content-label">Label</label>
                <input id="content-label" className="input" placeholder="Contact email" value={newContent.label} onChange={(event) => setNewContent({ ...newContent, label: event.target.value })} />
              </div>
            </div>
            <div className="field">
              <label htmlFor="content-value">Value</label>
              <textarea id="content-value" className="textarea" value={newContent.value} onChange={(event) => setNewContent({ ...newContent, value: event.target.value })} required />
            </div>
            <div>
              <button type="submit" className="btn btn-glass" disabled={creating}>
                {creating && <span className="spinner" />} <Plus size={16} /> Add content block
              </button>
            </div>
          </form>
        </GlassCard>
      </PermissionGate>

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        title="Delete this content block?"
        message={`“${deleteTarget?.label || deleteTarget?.key || ''}” will be removed from the public website. Any page still referencing its key will fall back to empty text.`}
        confirmLabel="Delete content"
        danger
        busy={deleting}
        onCancel={() => setDeleteTarget(null)}
        onConfirm={() => void remove()}
      />
    </div>
  );
}
