import { useState, type FormEvent } from 'react';
import { Megaphone, Plus, Trash2 } from 'lucide-react';
import { PageHeader, SectionTitle, Switch } from '@/components/ui/common';
import { EmptyState, ErrorState, LoadingBlock } from '@/components/ui/Feedback';
import { ConfirmDialog, Modal } from '@/components/ui/Modal';
import { PermissionGate } from '@/components/auth/RouteGuards';
import { useAllTournaments, useAnnouncements } from '@/hooks/useDomainData';
import { toFriendlyError } from '@/lib/errors';
import { formatDateTime } from '@/lib/format';
import {
  createAnnouncement,
  deleteAnnouncement,
  updateAnnouncement,
  type AnnouncementInput,
} from '@/services/database-service';
import { useAuth } from '@/store/AuthProvider';
import { useToast } from '@/store/ToastProvider';
import type { Announcement } from '@/types';

const emptyInput: AnnouncementInput = { tournamentId: '', title: '', body: '', pinned: false, published: true };

export function AnnouncementsPage() {
  const { data: announcements, loading, error } = useAnnouncements();
  const { data: tournaments } = useAllTournaments();
  const { profile } = useAuth();
  const { notify } = useToast();

  const [formOpen, setFormOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [input, setInput] = useState<AnnouncementInput>(emptyInput);
  const [saving, setSaving] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<Announcement | null>(null);
  const [deleting, setDeleting] = useState(false);

  const openCreate = () => {
    setEditingId(null);
    setInput(emptyInput);
    setFormOpen(true);
  };

  const openEdit = (announcement: Announcement) => {
    setEditingId(announcement.id);
    setInput({
      tournamentId: announcement.tournamentId ?? '',
      title: announcement.title,
      body: announcement.body,
      pinned: announcement.pinned,
      published: announcement.published,
    });
    setFormOpen(true);
  };

  const save = async (event: FormEvent) => {
    event.preventDefault();
    setSaving(true);
    try {
      if (editingId) {
        await updateAnnouncement(editingId, input);
        notify('Announcement updated and published.', 'success');
      } else {
        await createAnnouncement(input, profile?.uid ?? 'unknown');
        notify('Announcement published.', 'success');
      }
      setFormOpen(false);
    } catch (saveError) {
      notify(toFriendlyError(saveError), 'error');
    } finally {
      setSaving(false);
    }
  };

  const remove = async () => {
    if (!deleteTarget) return;
    setDeleting(true);
    try {
      await deleteAnnouncement(deleteTarget.id);
      notify('Announcement removed.', 'success');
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
        title="Announcements"
        description="Publish site-wide news or tournament updates. Visitors see changes as soon as they are saved."
        actions={
          <PermissionGate permission="announcements.manage">
            <button type="button" className="btn btn-primary" onClick={openCreate}><Plus size={17} /> New announcement</button>
          </PermissionGate>
        }
      />

      <div className="glass glass-card card-flat">
        {loading ? (
          <LoadingBlock rows={3} />
        ) : error ? (
          <ErrorState message={error} />
        ) : announcements.length === 0 ? (
          <EmptyState icon={<Megaphone size={26} />} title="No announcements yet" description="Publish a site-wide notice or a tournament update for your visitors." />
        ) : (
          <div className="table-wrap">
            <table className="table">
              <thead>
                <tr><th>Announcement</th><th>Audience</th><th>Published</th><th>Created</th><th aria-label="Actions" /></tr>
              </thead>
              <tbody>
                {announcements.map((announcement) => (
                  <tr key={announcement.id}>
                    <td>
                      <div className="row" style={{ gap: 8 }}>
                        <strong style={{ fontSize: '0.88rem' }}>{announcement.title}</strong>
                        {announcement.pinned && <span className="badge badge-brand">Pinned</span>}
                      </div>
                      <span className="muted" style={{ fontSize: '0.78rem', display: 'block', maxWidth: 420 }}>{announcement.body}</span>
                    </td>
                    <td className="muted">{announcement.tournamentId ? tournaments.find((item) => item.id === announcement.tournamentId)?.name ?? 'Tournament' : 'Whole website'}</td>
                    <td><span className={`badge ${announcement.published ? 'badge-success' : 'badge-warning'}`}>{announcement.published ? 'Live' : 'Draft'}</span></td>
                    <td className="muted" style={{ fontSize: '0.8rem' }}>{formatDateTime(announcement.createdAt)}</td>
                    <td>
                      <div className="row" style={{ gap: 6, justifyContent: 'flex-end' }}>
                        <PermissionGate permission="announcements.manage">
                          <button type="button" className="btn btn-glass btn-sm" onClick={() => openEdit(announcement)}>Edit</button>
                          <button type="button" className="btn btn-danger btn-sm btn-icon" aria-label={`Delete ${announcement.title}`} onClick={() => setDeleteTarget(announcement)}><Trash2 size={15} /></button>
                        </PermissionGate>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      <Modal
        open={formOpen}
        onClose={() => setFormOpen(false)}
        title={editingId ? 'Edit announcement' : 'New announcement'}
        description="Saves to Supabase and updates the public site immediately."
        footer={
          <>
            <button type="button" className="btn btn-glass" onClick={() => setFormOpen(false)} disabled={saving}>Cancel</button>
            <button type="submit" form="announcement-form" className="btn btn-primary" disabled={saving}>
              {saving && <span className="spinner" />} {editingId ? 'Save changes' : 'Publish announcement'}
            </button>
          </>
        }
      >
        <form id="announcement-form" className="stack" onSubmit={save}>
          <div className="field">
            <label htmlFor="a-audience">Audience</label>
            <select id="a-audience" className="select" value={input.tournamentId ?? ''} onChange={(event) => setInput({ ...input, tournamentId: event.target.value })}>
              <option value="">Whole website</option>
              {tournaments.map((tournament) => <option key={tournament.id} value={tournament.id}>{tournament.name} only</option>)}
            </select>
          </div>
          <div className="field">
            <label htmlFor="a-title">Title</label>
            <input id="a-title" className="input" placeholder="Registration is open" value={input.title} onChange={(event) => setInput({ ...input, title: event.target.value })} required />
          </div>
          <div className="field">
            <label htmlFor="a-body">Message</label>
            <textarea id="a-body" className="textarea" rows={5} value={input.body} onChange={(event) => setInput({ ...input, body: event.target.value })} required />
          </div>
          <div className="glass-subtle" style={{ padding: 16, borderRadius: 16 }}>
            <SectionTitle title="Visibility" subtitle="Draft announcements stay private to staff." />
            <div className="rowBetween wrap" style={{ display: 'flex', justifyContent: 'space-between', gap: 16, marginTop: 12 }}>
              <span style={{ fontSize: '0.86rem' }}>Publish for visitors</span>
              <Switch checked={input.published} onChange={(published) => setInput({ ...input, published })} label="Publish announcement" />
            </div>
            <div className="rowBetween wrap" style={{ display: 'flex', justifyContent: 'space-between', gap: 16, marginTop: 12 }}>
              <span style={{ fontSize: '0.86rem' }}>Pin to the top</span>
              <Switch checked={input.pinned} onChange={(pinned) => setInput({ ...input, pinned })} label="Pin announcement" />
            </div>
          </div>
        </form>
      </Modal>

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        title="Delete this announcement?"
        message={`“${deleteTarget?.title ?? ''}” will be removed from the public site.`}
        confirmLabel="Delete announcement"
        danger
        busy={deleting}
        onCancel={() => setDeleteTarget(null)}
        onConfirm={remove}
      />
    </div>
  );
}
