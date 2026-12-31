import React, { useState } from 'react';
import { useTranslation } from 'react-i18next';
import '../PCOStyles.css';

interface DraftSidebarProps {
  orders: any[];
  selectedOrderId: string;
  onSelectOrder: (id: string) => void;
  onCreateOrder: (data: { clientName: string; dueDate: string }) => Promise<void>;
  onDeleteOrder: (id: string) => void;
  onDuplicateOrder: (id: string) => void;
  viewMode: 'mine' | 'all';
  onViewModeChange: (mode: 'mine' | 'all') => void;
  canViewAll: boolean;
  searchText: string;
  onSearchChange: (text: string) => void;
}

export const DraftSidebar: React.FC<DraftSidebarProps> = ({
  orders,
  selectedOrderId,
  onSelectOrder,
  onCreateOrder,
  onDeleteOrder,
  onDuplicateOrder,
  viewMode,
  onViewModeChange,
  canViewAll,
  searchText,
  onSearchChange
}) => {
  const { t } = useTranslation();
  const [newClientName, setNewClientName] = useState('');
  const [newDueDate, setNewDueDate] = useState('');
  const [creating, setCreating] = useState(false);

  const orderTotal = (order: any) => {
    if (!order.items) return 0;
    return order.items.reduce((sum: number, item: any) => sum + (item.lineTotal || 0), 0);
  };

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newClientName || !newDueDate) return;
    
    setCreating(true);
    try {
      await onCreateOrder({ clientName: newClientName, dueDate: newDueDate });
      setNewClientName('');
      setNewDueDate('');
    } finally {
      setCreating(false);
    }
  };

  const filteredOrders = orders.filter(o => 
    o.clientName?.toLowerCase().includes(searchText.toLowerCase()) ||
    o.orderNumber?.toLowerCase().includes(searchText.toLowerCase())
  );

  return (
    <div className="pco-sidebar glass-card">
      <div className="pco-sidebar-header">
        <h3>{t('Quotes')}</h3>
        <input 
          type="text" 
          className="pco-search-input input btn-sm" 
          placeholder={t('Search quotes...')} 
          value={searchText}
          onChange={e => onSearchChange(e.target.value)}
        />
      </div>

      {canViewAll && (
        <div className="pco-view-toggle flex gap-2 my-2">
          <button 
            className={`btn btn-sm ${viewMode === 'mine' ? 'btn-primary' : 'btn-ghost'}`}
            onClick={() => onViewModeChange('mine')}
          >
            {t('My Drafts')}
          </button>
          <button 
            className={`btn btn-sm ${viewMode === 'all' ? 'btn-primary' : 'btn-ghost'}`}
            onClick={() => onViewModeChange('all')}
          >
            {t('All Drafts')}
          </button>
        </div>
      )}

      <div className="pco-draft-list">
        {filteredOrders.map(order => (
          <div 
            key={order._id} 
            className={`pco-draft-card ${selectedOrderId === order._id ? 'active' : ''}`}
            onClick={() => onSelectOrder(order._id)}
          >
            <div className="pco-draft-card-top flex justify-between items-center">
              <span className="pco-draft-client font-bold text-lg">{order.clientName}</span>
              <div className="pco-draft-actions flex gap-1">
                {order.status !== 'POSTED' && (
                  <>
                    <button 
                      className="btn btn-ghost btn-sm" 
                      onClick={(e) => { e.stopPropagation(); onDuplicateOrder(order._id); }}
                      title={t('Duplicate')}
                    >
                      📋
                    </button>
                    <button 
                      className="btn btn-ghost btn-sm text-danger" 
                      onClick={(e) => { e.stopPropagation(); onDeleteOrder(order._id); }}
                      title={t('Delete')}
                    >
                      🗑️
                    </button>
                  </>
                )}
              </div>
            </div>
            
            <div className="pco-draft-meta flex gap-2 text-sm text-muted mt-1">
              <span className={`pco-badge badge ${order.status === 'POSTED' ? 'pco-badge-posted bg-success' : 'pco-badge-draft bg-indigo-500'}`}>
                {order.status || 'DRAFT'}
              </span>
              <span>{new Date(order.dueDate).toLocaleDateString()}</span>
              {viewMode === 'all' && order.createdBy && (
                <span>👤 {order.createdBy.name || order.createdBy}</span>
              )}
            </div>

            <div className="pco-draft-total flex justify-between mt-2 font-medium">
              <span>{order.items?.length || 0} {t('items')}</span>
              <span className="text-success">${orderTotal(order).toFixed(2)}</span>
            </div>

            {order.postedOrder && (
              <div className="text-muted mt-1 text-xs">
                {t('Posted as')}: <a href={`/orders/${order.postedOrder._id}`} onClick={e => e.stopPropagation()}>{order.postedOrder.orderNumber}</a>
              </div>
            )}
          </div>
        ))}
        {filteredOrders.length === 0 && (
          <div className="text-center text-muted p-4">
            {t('No quotes found.')}
          </div>
        )}
      </div>

      <div className="pco-create-form mt-4 pt-4 border-t border-border-color">
        <h4 className="mb-2 font-bold">{t('New Quote')}</h4>
        <form onSubmit={handleCreate}>
          <div className="pco-form-row mb-2">
            <div className="pco-form-field flex flex-col gap-1">
              <label className="text-sm font-medium">{t('Client Name')}</label>
              <input 
                type="text" 
                className="input btn-sm" 
                required 
                value={newClientName}
                onChange={e => setNewClientName(e.target.value)}
              />
            </div>
          </div>
          <div className="pco-form-row mb-3">
            <div className="pco-form-field flex flex-col gap-1">
              <label className="text-sm font-medium">{t('Due Date')}</label>
              <input 
                type="date" 
                className="input btn-sm" 
                required 
                value={newDueDate}
                onChange={e => setNewDueDate(e.target.value)}
              />
            </div>
          </div>
          <button type="submit" className="btn btn-secondary w-full" disabled={creating}>
            {creating ? t('Creating...') : t('Create')}
          </button>
        </form>
      </div>
    </div>
  );
};
