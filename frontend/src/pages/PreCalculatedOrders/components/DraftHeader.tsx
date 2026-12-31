import React, { useState, useEffect } from 'react';
import { useTranslation } from 'react-i18next';
import '../PCOStyles.css';

interface DraftHeaderProps {
  order: any;
  onEditHeader: (data: { clientName: string; dueDate: string; notes: string; priority: string }) => Promise<void>;
  onDownloadPdf: () => void;
  onPreviewNesting: () => void;
  onPostOrder: () => void;
  canPost: boolean;
  postDisabledReason?: string;
  hasItems: boolean;
}

export const DraftHeader: React.FC<DraftHeaderProps> = ({
  order,
  onEditHeader,
  onDownloadPdf,
  onPreviewNesting,
  onPostOrder,
  canPost,
  postDisabledReason,
  hasItems
}) => {
  const { t } = useTranslation();
  const [editOpen, setEditOpen] = useState(false);
  const [editForm, setEditForm] = useState({
    clientName: '',
    dueDate: '',
    notes: '',
    priority: 'MEDIUM'
  });

  useEffect(() => {
    if (order) {
      setEditForm({
        clientName: order.clientName || '',
        dueDate: order.dueDate ? new Date(order.dueDate).toISOString().split('T')[0] : '',
        notes: order.notes || '',
        priority: order.priority || 'MEDIUM'
      });
    }
  }, [order]);

  const handleEditSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    await onEditHeader(editForm);
    setEditOpen(false);
  };

  if (!order) return null;

  return (
    <>
      <div className="pco-draft-header glass-card flex justify-between items-center p-4 mb-4">
        <div className="pco-draft-header-info">
          <h2 className="text-2xl font-bold m-0">{order.clientName}</h2>
          <div className="pco-draft-header-meta text-muted flex gap-2 mt-1 text-sm items-center">
            <span>#{order.orderNumber || 'NEW'}</span>
            <span>•</span>
            <span>{t('Due')}: {new Date(order.dueDate).toLocaleDateString()}</span>
            <span>•</span>
            <span>{order.items?.length || 0} {t('items')}</span>
            {order.notes && (
              <>
                <span>•</span>
                <span title={order.notes}>📝 {t('Has notes')}</span>
              </>
            )}
            {order.priority && (
              <>
                <span>•</span>
                <span className={`badge ${order.priority.toLowerCase()}`}>{order.priority}</span>
              </>
            )}
          </div>
        </div>

        <div className="pco-draft-header-actions flex gap-2">
          {order.status !== 'POSTED' && (
            <button className="btn btn-ghost" onClick={() => setEditOpen(true)} title={t('Edit Header')}>
              ✏️ {t('Edit')}
            </button>
          )}
          <button className="btn btn-secondary" onClick={onDownloadPdf} title={t('Quote PDF')}>
            📄 {t('PDF')}
          </button>
          {hasItems && (
            <button className="btn btn-secondary" onClick={onPreviewNesting} title={t('Preview Nesting')}>
              📐 {t('Nesting')}
            </button>
          )}
          {order.status !== 'POSTED' && (
            <button 
              className="btn btn-primary" 
              onClick={onPostOrder} 
              disabled={!canPost}
              title={postDisabledReason || t('Post to Orders')}
            >
              {t('Post Order')}
            </button>
          )}
        </div>
      </div>

      {editOpen && (
        <div className="pco-modal-backdrop fixed inset-0 bg-black/50 flex items-center justify-center z-50" onClick={() => setEditOpen(false)}>
          <div className="pco-edit-modal glass-card p-6 w-full max-w-md bg-bg-card" onClick={e => e.stopPropagation()}>
            <h3 className="mb-4 text-xl font-bold">{t('Edit Quote Header')}</h3>
            <form className="pco-edit-form flex flex-col gap-4" onSubmit={handleEditSubmit}>
              <div className="pco-form-field flex flex-col gap-1">
                <label className="font-medium">{t('Client Name')}</label>
                <input 
                  type="text" 
                  className="input" 
                  required 
                  value={editForm.clientName}
                  onChange={e => setEditForm({...editForm, clientName: e.target.value})}
                />
              </div>
              
              <div className="pco-form-field flex flex-col gap-1">
                <label className="font-medium">{t('Due Date')}</label>
                <input 
                  type="date" 
                  className="input" 
                  required 
                  value={editForm.dueDate}
                  onChange={e => setEditForm({...editForm, dueDate: e.target.value})}
                />
              </div>
              
              <div className="pco-form-field flex flex-col gap-1">
                <label className="font-medium">{t('Priority')}</label>
                <select 
                  className="select input" 
                  value={editForm.priority}
                  onChange={e => setEditForm({...editForm, priority: e.target.value})}
                >
                  <option value="LOW">{t('Low')}</option>
                  <option value="MEDIUM">{t('Medium')}</option>
                  <option value="HIGH">{t('High')}</option>
                  <option value="URGENT">{t('Urgent')}</option>
                </select>
              </div>

              <div className="pco-form-field flex flex-col gap-1">
                <label className="font-medium">{t('Notes')}</label>
                <textarea 
                  className="input p-2 rounded" 
                  rows={3}
                  value={editForm.notes}
                  onChange={e => setEditForm({...editForm, notes: e.target.value})}
                />
              </div>

              <div className="flex gap-2 justify-end mt-4">
                <button type="button" className="btn btn-ghost" onClick={() => setEditOpen(false)}>
                  {t('Cancel')}
                </button>
                <button type="submit" className="btn btn-primary">
                  {t('Save Changes')}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </>
  );
};
