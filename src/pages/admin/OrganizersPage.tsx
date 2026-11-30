import { useMemo, useState, type FormEvent } from 'react';
import { Building2, CreditCard, Plus, Trash2 } from 'lucide-react';
import { PermissionGate } from '@/components/auth/RouteGuards';
import { PageHeader } from '@/components/ui/common';
import { EmptyState, ErrorState, LoadingBlock } from '@/components/ui/Feedback';
import { ConfirmDialog, Modal } from '@/components/ui/Modal';
import { useAllTournaments, useAreas, useOrganizers } from '@/hooks/useDomainData';
import { toFriendlyError } from '@/lib/errors';
import {
  createOrganizer,
  deleteOrganizer,
  updateOrganizer,
  type OrganizerInput,
} from '@/services/database-service';
import { useToast } from '@/store/ToastProvider';
import type { GatewayMode, GatewayProvider, Organizer } from '@/types';

const emptyInput: OrganizerInput = {
  areaId: '',
  name: '',
  phone: '',
  email: '',
  bkashNumber: '',
  nagadNumber: '',
  rocketNumber: '',
  bankDetails: '',
  gatewayProvider: 'none',
  gatewayMode: 'disabled',
  gatewayStoreId: '',
  gatewaySecretRef: '',
  paymentEditable: false,
  linkEmail: '',
  isActive: true,
};

const gatewayProviders: GatewayProvider[] = ['none', 'sslcommerz', 'bkash', 'nagad', 'rocket', 'other'];
const gatewayModes: GatewayMode[] = ['disabled', 'sandbox', 'live'];

function toInput(organizer: Organizer): OrganizerInput {
  return {
    areaId: organizer.areaId,
    name: organizer.name,
    phone: organizer.phone,
    email: organizer.email,
    bkashNumber: organizer.bkashNumber,
    nagadNumber: organizer.nagadNumber,
    rocketNumber: organizer.rocketNumber,
    bankDetails: organizer.bankDetails,
    gatewayProvider: organizer.gatewayProvider,
    gatewayMode: organizer.gatewayMode,
    gatewayStoreId: organizer.gatewayStoreId,
    gatewaySecretRef: organizer.gatewaySecretRef,
    paymentEditable: organizer.paymentEditable,
    isActive: organizer.isActive,
    linkEmail: organizer.linkedUserId ? '' : organizer.email,
  };
}

export function OrganizersPage() {
  const { data: organizers, loading, error } = useOrganizers();
  const { data: areas } = useAreas();
  const { data: tournaments } = useAllTournaments();
  const { notify } = useToast();

  const [formOpen, setFormOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [input, setInput] = useState<OrganizerInput>(emptyInput);
  const [saving, setSaving] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<Organizer | null>(null);
  const [deleting, setDeleting] = useState(false);

  const areaNames = useMemo(() => new Map(areas.map((area) => [area.id, area.name])), [areas]);
  const tournamentCounts = useMemo(() => {
    const counts = new Map<string, number>();
    tournaments.forEach((tournament) => {
      if (tournament.organizerId) {
        counts.set(tournament.organizerId, (counts.get(tournament.organizerId) ?? 0) + 1);
      }
    });
    return counts;
  }, [tournaments]);

  const openCreate = () => {
    setEditingId(null);
    setInput({ ...emptyInput, areaId: areas[0]?.id ?? '' });
    setFormOpen(true);
  };

  const openEdit = (organizer: Organizer) => {
    setEditingId(organizer.id);
    setInput(toInput(organizer));
    setFormOpen(true);
  };

  const save = async (event: FormEvent) => {
    event.preventDefault();
    setSaving(true);
    try {
      if (editingId) {
        await updateOrganizer(editingId, input);
        notify('Organizer updated.', 'success');
      } else {
        await createOrganizer(input);
        notify('Organizer created.', 'success');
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
      await deleteOrganizer(deleteTarget.id);
      notify('Organizer deleted.', 'success');
      setDeleteTarget(null);
    } catch (deleteError) {
      notify(toFriendlyError(deleteError), 'error');
    } finally {
      setDeleting(false);
    }
  };

  const paymentNumbers = (organizer: Organizer) =>
    [
      organizer.bkashNumber && `bKash ${organizer.bkashNumber}`,
      organizer.nagadNumber && `Nagad ${organizer.nagadNumber}`,
      organizer.rocketNumber && `Rocket ${organizer.rocketNumber}`,
      organizer.bankDetails && `Bank ${organizer.bankDetails}`,
    ].filter(Boolean) as string[];

  return (
    <div className="stack">
      <PageHeader
        eyebrow="Administration"
        title="Organizers"
        description="Configure the payment details guests see for each area and assign organisers to tournaments."
        actions={
          <PermissionGate permission="organizers.manage">
            <button type="button" className="btn btn-primary" onClick={openCreate}>
              <Plus size={17} /> New organizer
            </button>
          </PermissionGate>
        }
      />

      <div className="glass glass-card card-flat">
        {loading ? (
          <LoadingBlock rows={4} />
        ) : error ? (
          <ErrorState message={error} />
        ) : organizers.length === 0 ? (
          <EmptyState
            icon={<Building2 size={26} />}
            title="No organizers yet"
            description="Create an organiser and add real payment numbers before opening registration."
          />
        ) : (
          <div className="table-wrap">
            <table className="table">
              <thead>
                <tr>
                  <th>Organizer</th>
                  <th>Area</th>
                  <th>Payment details</th>
                  <th>Gateway</th>
                  <th>Access</th>
                  <th aria-label="Actions" />
                </tr>
              </thead>
              <tbody>
                {organizers.map((organizer) => {
                  const numbers = paymentNumbers(organizer);
                  return (
                    <tr key={organizer.id}>
                      <td>
                        <strong style={{ fontSize: '0.9rem' }}>{organizer.name}</strong>
                        <span className="faint" style={{ display: 'block', fontSize: '0.76rem', marginTop: 4 }}>
                          {organizer.phone || 'No phone'} {organizer.email ? `· ${organizer.email}` : ''}
                        </span>
                        {organizer.linkedUserId && <span className="badge badge-info" style={{ marginTop: 6 }}>Linked login</span>}
                      </td>
                      <td>
                        <strong style={{ fontSize: '0.84rem' }}>{areaNames.get(organizer.areaId) ?? 'Area'}</strong>
                        <span className="faint" style={{ display: 'block', fontSize: '0.74rem', marginTop: 3 }}>
                          {tournamentCounts.get(organizer.id) ?? 0} tournaments assigned
                        </span>
                      </td>
                      <td>
                        {numbers.length ? (
                          <span className="faint" style={{ fontSize: '0.76rem', lineHeight: 1.5 }}>
                            {numbers.map((item) => <span key={item} style={{ display: 'block' }}>{item}</span>)}
                          </span>
                        ) : (
                          <span className="badge badge-danger">Not configured</span>
                        )}
                      </td>
                      <td style={{ fontSize: '0.8rem' }}>
                        <span className="row" style={{ gap: 6 }}><CreditCard size={14} /> {organizer.gatewayProvider}</span>
                        <span className="faint" style={{ display: 'block', fontSize: '0.72rem', marginTop: 3 }}>{organizer.gatewayMode}</span>
                      </td>
                      <td>
                        <div className="row wrap" style={{ gap: 6 }}>
                          <span className={`badge ${organizer.isActive ? 'badge-success' : 'badge-warning'}`}>
                            {organizer.isActive ? 'Active' : 'Inactive'}
                          </span>
                          <span className={`badge ${organizer.paymentEditable ? 'badge-info' : ''}`}>
                            {organizer.paymentEditable ? 'Self-service payment edit' : 'Locked payment details'}
                          </span>
                        </div>
                      </td>
                      <td>
                        <div className="row admin-action-row wrap">
                          <PermissionGate permission="organizers.manage">
                            <button type="button" className="btn btn-glass btn-sm" onClick={() => openEdit(organizer)}>Edit</button>
                            <button
                              type="button"
                              className="btn btn-danger btn-sm btn-icon"
                              aria-label={`Delete ${organizer.name}`}
                              onClick={() => setDeleteTarget(organizer)}
                            >
                              <Trash2 size={15} />
                            </button>
                          </PermissionGate>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      <div className="notice">
        <CreditCard size={17} />
        <span>
          Guests only see payment numbers configured here for the tournament&apos;s assigned organiser. Gateway fields are references only; never paste a live secret into the browser.
        </span>
      </div>

      <Modal
        open={formOpen}
        onClose={() => setFormOpen(false)}
        title={editingId ? 'Edit organizer' : 'New organizer'}
        description="Saved through an audited Super Admin RPC. Link an existing staff email only when you want to grant that account the organizer desk."
        wide
        footer={
          <>
            <button type="button" className="btn btn-glass" onClick={() => setFormOpen(false)} disabled={saving}>Cancel</button>
            <button type="submit" form="organizer-form" className="btn btn-primary" disabled={saving}>
              {saving && <span className="spinner" />} {editingId ? 'Save changes' : 'Create organizer'}
            </button>
          </>
        }
      >
        <form id="organizer-form" className="stack" onSubmit={save}>
          <div className="grid-2">
            <div className="field">
              <label htmlFor="org-name">Name</label>
              <input
                id="org-name"
                className="input"
                value={input.name}
                onChange={(event) => setInput({ ...input, name: event.target.value })}
                minLength={2}
                required
              />
            </div>
            <div className="field">
              <label htmlFor="org-area">Area</label>
              <select
                id="org-area"
                className="select"
                value={input.areaId}
                onChange={(event) => setInput({ ...input, areaId: event.target.value })}
                required
              >
                <option value="">Choose an active area</option>
                {areas.filter((area) => area.isActive || area.id === input.areaId).map((area) => (
                  <option key={area.id} value={area.id}>{area.name}</option>
                ))}
              </select>
            </div>
          </div>

          <div className="grid-2">
            <div className="field">
              <label htmlFor="org-phone">Phone</label>
              <input
                id="org-phone"
                className="input"
                type="tel"
                value={input.phone}
                onChange={(event) => setInput({ ...input, phone: event.target.value })}
              />
            </div>
            <div className="field">
              <label htmlFor="org-email">Email</label>
              <input
                id="org-email"
                className="input"
                type="email"
                value={input.email}
                onChange={(event) => setInput({ ...input, email: event.target.value })}
              />
            </div>
          </div>

          <span className="eyebrow">Manual payment details shown to guests</span>
          <div className="grid-2">
            <div className="field">
              <label htmlFor="org-bkash">bKash number</label>
              <input
                id="org-bkash"
                className="input"
                value={input.bkashNumber}
                onChange={(event) => setInput({ ...input, bkashNumber: event.target.value })}
              />
            </div>
            <div className="field">
              <label htmlFor="org-nagad">Nagad number</label>
              <input
                id="org-nagad"
                className="input"
                value={input.nagadNumber}
                onChange={(event) => setInput({ ...input, nagadNumber: event.target.value })}
              />
            </div>
            <div className="field">
              <label htmlFor="org-rocket">Rocket number</label>
              <input
                id="org-rocket"
                className="input"
                value={input.rocketNumber}
                onChange={(event) => setInput({ ...input, rocketNumber: event.target.value })}
              />
            </div>
            <div className="field">
              <label htmlFor="org-bank">Bank details</label>
              <input
                id="org-bank"
                className="input"
                value={input.bankDetails}
                onChange={(event) => setInput({ ...input, bankDetails: event.target.value })}
              />
            </div>
          </div>

          <span className="eyebrow">Gateway configuration (reference only)</span>
          <div className="grid-2">
            <div className="field">
              <label htmlFor="org-provider">Provider</label>
              <select
                id="org-provider"
                className="select"
                value={input.gatewayProvider}
                onChange={(event) => setInput({ ...input, gatewayProvider: event.target.value as GatewayProvider })}
              >
                {gatewayProviders.map((provider) => <option key={provider} value={provider}>{provider}</option>)}
              </select>
            </div>
            <div className="field">
              <label htmlFor="org-mode">Mode</label>
              <select
                id="org-mode"
                className="select"
                value={input.gatewayMode}
                onChange={(event) => setInput({ ...input, gatewayMode: event.target.value as GatewayMode })}
              >
                {gatewayModes.map((mode) => <option key={mode} value={mode}>{mode}</option>)}
              </select>
            </div>
            <div className="field">
              <label htmlFor="org-store">Store ID</label>
              <input
                id="org-store"
                className="input"
                value={input.gatewayStoreId}
                onChange={(event) => setInput({ ...input, gatewayStoreId: event.target.value })}
              />
            </div>
            <div className="field">
              <label htmlFor="org-secret">Secret reference name</label>
              <input
                id="org-secret"
                className="input"
                value={input.gatewaySecretRef}
                onChange={(event) => setInput({ ...input, gatewaySecretRef: event.target.value })}
                placeholder="SSLCOMMERZ_STORE_PASSWORD"
              />
            </div>
          </div>

          <span className="eyebrow">Access</span>
          <div className="grid-2">
            <div className="field">
              <label htmlFor="org-link-email">Link staff login email {editingId ? '(leave blank to keep current link)' : '(optional)'}</label>
              <input
                id="org-link-email"
                className="input"
                type="email"
                value={input.linkEmail ?? ''}
                onChange={(event) => setInput({ ...input, linkEmail: event.target.value })}
              />
            </div>
            <div className="stack" style={{ gap: 10 }}>
              <div className="toggle-row">
                <input
                  id="org-payment-editable"
                  type="checkbox"
                  checked={input.paymentEditable}
                  onChange={(event) => setInput({ ...input, paymentEditable: event.target.checked })}
                />
                <label htmlFor="org-payment-editable">Allow this organiser to edit their own payment numbers</label>
              </div>
              {editingId && (
                <div className="toggle-row">
                  <input
                    id="org-active"
                    type="checkbox"
                    checked={input.isActive ?? true}
                    onChange={(event) => setInput({ ...input, isActive: event.target.checked })}
                  />
                  <label htmlFor="org-active">Organizer is active</label>
                </div>
              )}
            </div>
          </div>
        </form>
      </Modal>

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        title="Delete organizer"
        description={deleteTarget?.name}
        message="Only organizers without assigned users can be deleted. Unassign tournaments first."
        confirmLabel="Delete organizer"
        danger
        busy={deleting}
        onCancel={() => setDeleteTarget(null)}
        onConfirm={() => void remove()}
      />
    </div>
  );
}
