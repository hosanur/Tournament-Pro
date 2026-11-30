import { useState, type FormEvent } from 'react';
import { MapPin, Plus, Trash2 } from 'lucide-react';
import { PermissionGate } from '@/components/auth/RouteGuards';
import { PageHeader } from '@/components/ui/common';
import { EmptyState, ErrorState, LoadingBlock } from '@/components/ui/Feedback';
import { ConfirmDialog, Modal } from '@/components/ui/Modal';
import { useAreas } from '@/hooks/useDomainData';
import { toFriendlyError } from '@/lib/errors';
import { formatDate } from '@/lib/format';
import {
  createArea,
  deleteArea,
  updateArea,
  type AreaInput,
} from '@/services/database-service';
import { useToast } from '@/store/ToastProvider';
import type { Area } from '@/types';

const emptyInput: AreaInput = {
  name: '',
  description: '',
  city: '',
  isActive: true,
};

export function AreasPage() {
  const { data: areas, loading, error } = useAreas();
  const { notify } = useToast();

  const [formOpen, setFormOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [input, setInput] = useState<AreaInput>(emptyInput);
  const [saving, setSaving] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<Area | null>(null);
  const [deleting, setDeleting] = useState(false);

  const openCreate = () => {
    setEditingId(null);
    setInput(emptyInput);
    setFormOpen(true);
  };

  const openEdit = (area: Area) => {
    setEditingId(area.id);
    setInput({
      name: area.name,
      description: area.description,
      city: area.city,
      isActive: area.isActive,
    });
    setFormOpen(true);
  };

  const save = async (event: FormEvent) => {
    event.preventDefault();
    setSaving(true);
    try {
      if (editingId) {
        await updateArea(editingId, input);
        notify('Area updated.', 'success');
      } else {
        await createArea(input);
        notify('Area created.', 'success');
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
      await deleteArea(deleteTarget.id);
      notify('Area deleted.', 'success');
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
        eyebrow="Administration"
        title="Areas"
        description="Define the regions used to group tournaments, organisers and revenue reports."
        actions={
          <PermissionGate permission="areas.manage">
            <button type="button" className="btn btn-primary" onClick={openCreate}>
              <Plus size={17} /> New area
            </button>
          </PermissionGate>
        }
      />

      <div className="glass glass-card card-flat">
        {loading ? (
          <LoadingBlock rows={4} />
        ) : error ? (
          <ErrorState message={error} />
        ) : areas.length === 0 ? (
          <EmptyState
            icon={<MapPin size={26} />}
            title="No areas yet"
            description="Create an area before assigning organisers or tournaments."
          />
        ) : (
          <div className="table-wrap">
            <table className="table">
              <thead>
                <tr>
                  <th>Area</th>
                  <th>City</th>
                  <th>Status</th>
                  <th>Created</th>
                  <th aria-label="Actions" />
                </tr>
              </thead>
              <tbody>
                {areas.map((area) => (
                  <tr key={area.id}>
                    <td>
                      <strong style={{ fontSize: '0.9rem' }}>{area.name}</strong>
                      <span className="code-chip" style={{ display: 'inline-block', marginTop: 5 }}>{area.slug}</span>
                      {area.description && (
                        <span className="faint" style={{ display: 'block', fontSize: '0.76rem', marginTop: 5 }}>
                          {area.description}
                        </span>
                      )}
                    </td>
                    <td className="muted" style={{ fontSize: '0.84rem' }}>{area.city || '—'}</td>
                    <td>
                      <span className={`badge ${area.isActive ? 'badge-success' : 'badge-warning'}`}>
                        {area.isActive ? 'Active' : 'Inactive'}
                      </span>
                    </td>
                    <td className="muted" style={{ fontSize: '0.82rem' }}>{formatDate(area.createdAt)}</td>
                    <td>
                      <div className="row admin-action-row wrap">
                        <PermissionGate permission="areas.manage">
                          <button type="button" className="btn btn-glass btn-sm" onClick={() => openEdit(area)}>Edit</button>
                          <button
                            type="button"
                            className="btn btn-danger btn-sm btn-icon"
                            aria-label={`Delete ${area.name}`}
                            onClick={() => setDeleteTarget(area)}
                          >
                            <Trash2 size={15} />
                          </button>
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
        title={editingId ? 'Edit area' : 'New area'}
        description="Areas are managed through an audited Super Admin RPC."
        footer={
          <>
            <button type="button" className="btn btn-glass" onClick={() => setFormOpen(false)} disabled={saving}>Cancel</button>
            <button type="submit" form="area-form" className="btn btn-primary" disabled={saving}>
              {saving && <span className="spinner" />} {editingId ? 'Save changes' : 'Create area'}
            </button>
          </>
        }
      >
        <form id="area-form" className="stack" onSubmit={save}>
          <div className="field">
            <label htmlFor="area-name">Name</label>
            <input
              id="area-name"
              className="input"
              value={input.name}
              onChange={(event) => setInput({ ...input, name: event.target.value })}
              minLength={2}
              required
            />
          </div>
          <div className="field">
            <label htmlFor="area-city">City</label>
            <input
              id="area-city"
              className="input"
              value={input.city}
              onChange={(event) => setInput({ ...input, city: event.target.value })}
              placeholder="Dhaka"
            />
          </div>
          <div className="field">
            <label htmlFor="area-description">Description</label>
            <textarea
              id="area-description"
              className="textarea"
              rows={3}
              value={input.description}
              onChange={(event) => setInput({ ...input, description: event.target.value })}
            />
          </div>
          <div className="toggle-row">
            <input
              id="area-active"
              type="checkbox"
              checked={input.isActive}
              onChange={(event) => setInput({ ...input, isActive: event.target.checked })}
            />
            <label htmlFor="area-active">Active — available for tournament and organiser assignment</label>
          </div>
        </form>
      </Modal>

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        title="Delete area"
        description={deleteTarget?.name}
        message="Only areas without assigned organisers or tournaments can be deleted."
        confirmLabel="Delete area"
        danger
        busy={deleting}
        onCancel={() => setDeleteTarget(null)}
        onConfirm={() => void remove()}
      />
    </div>
  );
}
