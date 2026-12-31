import React, { useState } from 'react';
import ReactDOM from 'react-dom';
import { useTranslation } from 'react-i18next';
import { amendmentsApi } from '../../api/amendments';
import { useAuthStore } from '../../store/authStore';
import toast from 'react-hot-toast';

interface OrderAmendmentModalProps {
  order: any;
  onClose: () => void;
  onSubmitted: () => void;
}

const AMENDABLE_FIELDS = [
  'productName',
  'quantity',
  'color',
  'length',
  'width',
  'height',
  'thickness',
  'notes',
];

export const OrderAmendmentModal: React.FC<OrderAmendmentModalProps> = ({
  order,
  onClose,
  onSubmitted,
}) => {
  const { t } = useTranslation();
  const { user } = useAuthStore();
  const isManagerOrAdmin = ['ADMIN', 'PRODUCTION_MANAGER'].includes(user?.role || '');

  const [selectedItems, setSelectedItems] = useState<Record<string, boolean>>({});
  const [itemEdits, setItemEdits] = useState<Record<string, Record<string, any>>>({});
  const [reason, setReason] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const currentVersion = order.version || 1;
  const nextVersion = currentVersion + 1;

  const toggleItem = (itemId: string) => {
    setSelectedItems(prev => {
      const next = { ...prev, [itemId]: !prev[itemId] };
      if (next[itemId] && !itemEdits[itemId]) {
        const item = (order.items || []).find((i: any) => i.id === itemId);
        if (item) {
          const initialEdits: Record<string, any> = {};
          AMENDABLE_FIELDS.forEach(f => {
            initialEdits[f] = getOriginalValue(item, f);
          });
          setItemEdits(e => ({ ...e, [itemId]: initialEdits }));
        }
      }
      return next;
    });
  };

  const getOriginalValue = (item: any, field: string) => {
    if (field === 'productName') return item.productName || '';
    if (field === 'quantity') return String(item.quantity ?? 1);
    if (field === 'color') return item.color || '';
    if (field === 'length') return item.length != null ? String(item.length) : '';
    if (field === 'width') return item.width != null ? String(item.width) : '';
    if (field === 'height') return item.height != null ? String(item.height) : '';
    if (field === 'thickness') return item.thickness != null ? String(item.thickness) : '';
    if (field === 'notes') return item.notes || '';
    return '';
  };

  const updateField = (itemId: string, field: string, val: string) => {
    setItemEdits(prev => ({
      ...prev,
      [itemId]: {
        ...(prev[itemId] || {}),
        [field]: val,
      },
    }));
  };

  const hasChanges = (itemId: string) => {
    const item = (order.items || []).find((i: any) => i.id === itemId);
    if (!item || !itemEdits[itemId]) return false;
    return AMENDABLE_FIELDS.some(f => {
      const editVal = itemEdits[itemId][f];
      const origVal = getOriginalValue(item, f);
      return editVal !== origVal;
    });
  };

  const handleSubmit = async (autoApprove: boolean = false) => {
    const itemChanges: any[] = [];
    for (const itemId of Object.keys(selectedItems)) {
      if (!selectedItems[itemId]) continue;
      const item = (order.items || []).find((i: any) => i.id === itemId);
      if (!item) continue;

      const changes: Record<string, { old: any; new: any }> = {};
      for (const [field, newVal] of Object.entries(itemEdits[itemId] || {})) {
        const oldVal = getOriginalValue(item, field);
        if (newVal !== oldVal) {
          changes[field] = { old: oldVal, new: newVal };
        }
      }
      if (Object.keys(changes).length > 0) {
        itemChanges.push({ itemId, changes });
      }
    }

    if (itemChanges.length === 0) {
      toast.error(t('amendment.noChanges', 'No changes detected'));
      return;
    }
    if (!reason.trim()) {
      toast.error(t('amendment.reasonRequired', 'Please provide a reason for the change'));
      return;
    }

    setSubmitting(true);
    try {
      await amendmentsApi.create(order.id, {
        reason: reason.trim(),
        itemChanges,
        autoApprove: autoApprove && isManagerOrAdmin,
      });
      if (autoApprove && isManagerOrAdmin) {
        toast.success(`Order ${order.orderNumber} updated to v${nextVersion}.0 and applied to production!`);
      } else {
        toast.success(t('amendment.submitted', 'Amendment request submitted for manager approval'));
      }
      onSubmitted();
    } catch (err: any) {
      toast.error(err.response?.data?.message || 'Failed to submit amendment');
    } finally {
      setSubmitting(false);
    }
  };

  const selectedCount = Object.values(selectedItems).filter(Boolean).length;
  const changedCount = Object.keys(selectedItems).filter(id => selectedItems[id] && hasChanges(id)).length;

  return ReactDOM.createPortal(
    <div className="modal-overlay" onClick={onClose}>
      <div className="modal-content" onClick={e => e.stopPropagation()} style={{ maxWidth: 800, maxHeight: '88vh', overflow: 'auto' }}>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '0.5rem' }}>
          <h2 style={{ margin: 0, display: 'flex', alignItems: 'center', gap: '0.6rem' }}>
            ✏️ Amend Order Specs
            <span className="badge badge-warning">{order.orderNumber}</span>
          </h2>
          <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
            <span className="badge badge-default" style={{ fontSize: '0.75rem' }}>
              Current: v{currentVersion}.0
            </span>
            <span style={{ fontSize: '0.8rem', color: 'var(--text-muted)' }}>➔</span>
            <span className="badge" style={{ background: 'linear-gradient(135deg, #f59e0b, #d97706)', color: '#fff', fontSize: '0.75rem', fontWeight: 700 }}>
              New: v{nextVersion}.0
            </span>
          </div>
        </div>

        <p style={{ fontSize: '0.82rem', color: 'var(--text-muted)', margin: '0 0 1rem' }}>
          Select the items to update and modify their specs (dimensions, quantity, color, notes). Updating an order increments its version number and alerts affected shop floor departments.
        </p>

        {/* Reason */}
        <div className="form-group" style={{ marginBottom: '1rem' }}>
          <label className="label">{t('amendment.reason', 'Reason for Change / Customer Update')} *</label>
          <textarea
            className="input"
            rows={2}
            placeholder={t('amendment.reasonPlaceholder', 'e.g. Customer requested changing height to 75cm and color to Walnut') as string}
            value={reason}
            onChange={e => setReason(e.target.value)}
          />
        </div>

        {/* Items List */}
        <div style={{ display: 'flex', flexDirection: 'column', gap: '0.6rem' }}>
          {(order.items || []).map((item: any) => {
            const isSelected = selectedItems[item.id];
            const stepStatuses = (item.workflowSteps || []).map((s: any) => s.status);
            let statusLabel = 'Not Started';
            let statusColor = '#6b7280';
            if (stepStatuses.some((s: string) => s === 'COMPLETED')) { statusLabel = 'Completed'; statusColor = '#ef4444'; }
            else if (stepStatuses.some((s: string) => s === 'IN_PROGRESS')) { statusLabel = 'In Progress'; statusColor = '#f59e0b'; }
            else if (stepStatuses.some((s: string) => s === 'ACKNOWLEDGED')) { statusLabel = 'Acknowledged'; statusColor = '#3b82f6'; }

            return (
              <div key={item.id} style={{
                border: isSelected ? '2px solid var(--accent-primary)' : '1px solid var(--border-color)',
                borderRadius: '10px', padding: '0.75rem', background: isSelected ? 'rgba(99,102,241,0.05)' : 'transparent',
                transition: 'all 0.15s ease',
              }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem', cursor: 'pointer' }}
                  onClick={() => toggleItem(item.id)}>
                  <input type="checkbox" checked={isSelected || false} readOnly style={{ accentColor: 'var(--accent-primary)' }} />
                  <div style={{ flex: 1 }}>
                    <div style={{ fontWeight: 600, fontSize: '0.88rem' }}>{item.productName}</div>
                    <div style={{ fontSize: '0.75rem', color: 'var(--text-muted)' }}>
                      Qty: {item.quantity} | Color: {item.color || 'None'} | Material: {item.material}
                      {item.length || item.width || item.height ? ` | Dims: ${item.length || 0}×${item.width || 0}×${item.height || 0} mm` : ''}
                    </div>
                  </div>
                  <span style={{ padding: '2px 8px', borderRadius: '6px', fontSize: '0.68rem', fontWeight: 700, color: statusColor, background: `${statusColor}15`, border: `1px solid ${statusColor}30` }}>
                    {statusLabel}
                  </span>
                </div>

                {isSelected && (
                  <div style={{ marginTop: '0.75rem', display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(160px, 1fr))', gap: '0.5rem' }}>
                    {AMENDABLE_FIELDS.map(field => {
                      const currentVal = getOriginalValue(item, field);
                      if (!currentVal && !['quantity', 'color', 'notes', 'length', 'width', 'height', 'thickness'].includes(field)) return null;
                      const editVal = itemEdits[item.id]?.[field] ?? currentVal;
                      const isChanged = editVal !== currentVal;
                      return (
                        <div key={field} className="form-group" style={{ margin: 0 }}>
                          <label className="label" style={{
                            fontSize: '0.7rem', textTransform: 'capitalize',
                            color: isChanged ? '#f59e0b' : 'var(--text-muted)',
                            fontWeight: isChanged ? 700 : 'normal'
                          }}>
                            {field} {isChanged && '✎'}
                          </label>
                          <input
                            className="input"
                            style={{
                              fontSize: '0.82rem', padding: '0.4rem 0.6rem',
                              borderColor: isChanged ? '#f59e0b' : undefined,
                              background: isChanged ? 'rgba(245,158,11,0.08)' : undefined,
                            }}
                            value={editVal}
                            onChange={e => updateField(item.id, field, e.target.value)}
                          />
                          {isChanged && (
                            <div style={{ fontSize: '0.65rem', color: '#ef4444', textDecoration: 'line-through', marginTop: '2px' }}>
                              was: {currentVal || '—'}
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            );
          })}
        </div>

        {/* Footer */}
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginTop: '1.25rem', paddingTop: '1rem', borderTop: '1px solid var(--border-color)', flexWrap: 'wrap', gap: '0.5rem' }}>
          <span style={{ fontSize: '0.8rem', color: 'var(--text-muted)' }}>
            {selectedCount} item(s) selected, {changedCount} with changes
          </span>
          <div style={{ display: 'flex', gap: '0.5rem' }}>
            <button className="btn btn-secondary btn-sm" onClick={onClose}>
              {t('common.cancel')}
            </button>
            
            {isManagerOrAdmin ? (
              <>
                <button
                  className="btn btn-outline btn-sm"
                  disabled={submitting || changedCount === 0}
                  onClick={() => handleSubmit(false)}
                >
                  Submit Request Only
                </button>
                <button
                  className="btn btn-sm"
                  style={{ background: 'linear-gradient(135deg, #f59e0b, #d97706)', color: '#fff', border: 'none', fontWeight: 700 }}
                  disabled={submitting || changedCount === 0}
                  onClick={() => handleSubmit(true)}
                >
                  {submitting ? 'Updating...' : `🚀 Publish v${nextVersion}.0 Now`}
                </button>
              </>
            ) : (
              <button
                className="btn btn-sm"
                style={{ background: 'linear-gradient(135deg, #f59e0b, #ef4444)', color: '#fff', border: 'none', fontWeight: 700 }}
                disabled={submitting || changedCount === 0}
                onClick={() => handleSubmit(false)}
              >
                {submitting ? t('common.saving') : t('amendment.submitForApproval', 'Submit for Manager Approval')}
              </button>
            )}
          </div>
        </div>
      </div>
    </div>,
    document.body
  );
};

export default OrderAmendmentModal;
