import React, { useState, useEffect } from 'react';
import { useTranslation } from 'react-i18next';
import '../PCOStyles.css';

const API_BASE = (window as any).__API_BASE || '';

interface ItemCardProps {
  item: any;
  orderId: string;
  isPosted: boolean;
  onRemove: (orderId: string, itemId: string) => void;
  onUpdateQty: (orderId: string, itemId: string, qty: number) => void;
  onShowBreakdown: (item: any) => void;
}

export const ItemCard: React.FC<ItemCardProps> = ({
  item,
  orderId,
  isPosted,
  onRemove,
  onUpdateQty,
  onShowBreakdown,
}) => {
  const { t } = useTranslation();
  const [qtyInput, setQtyInput] = useState(item.quantity?.toString() || '1');

  useEffect(() => {
    setQtyInput(item.quantity?.toString() || '1');
  }, [item.quantity]);

  const handleQtyBlurOrEnter = (e?: React.KeyboardEvent | React.FocusEvent) => {
    if (e && e.type === 'keydown' && (e as React.KeyboardEvent).key !== 'Enter') {
      return;
    }
    const newQty = parseInt(qtyInput) || 1;
    if (newQty < 1) {
      setQtyInput('1');
      onUpdateQty(orderId, item.id, 1);
    } else if (newQty !== item.quantity) {
      onUpdateQty(orderId, item.id, newQty);
    }
  };

  const imagePath = item.model?.imagesJson?.[0]?.filePath;
  const imageUrl = imagePath ? `${API_BASE}/${imagePath}` : null;
  const dimOverrides = item.parametersJson?.dimensionOverrides || {};
  const dimString = Object.entries(dimOverrides).map(([k, v]) => `${k.charAt(0).toUpperCase()}: ${v}`).join(' × ');

  return (
    <div className="pco-item-card glass-card" style={{ display: 'flex', padding: '1rem', gap: '1rem', alignItems: 'center', marginBottom: '1rem' }}>
      <div className="pco-item-thumb" style={{ width: '80px', height: '80px', flexShrink: 0, backgroundColor: 'var(--bg-primary)', borderRadius: '4px', overflow: 'hidden' }}>
        {imageUrl ? (
          <img src={imageUrl} alt={item.model?.name} style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
        ) : (
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', height: '100%', fontSize: '1.5rem' }}>📦</div>
        )}
      </div>
      
      <div className="pco-item-info" style={{ flex: 1 }}>
        <div className="pco-item-name" style={{ fontWeight: 'bold', fontSize: '1.1rem' }}>
          {item.model?.name || t('Unknown Model')}
        </div>
        <div className="pco-item-details" style={{ opacity: 0.8, fontSize: '0.9rem' }}>
          {dimString && <span>{dimString} cm</span>}
          {item.colorLabel && <span className="badge" style={{ marginLeft: '0.5rem' }}>{item.colorLabel}</span>}
        </div>
        {item.optionsJson?._salesNotes && (
          <div className="pco-item-notes-preview" style={{ fontSize: '0.85rem', color: 'var(--warning)', marginTop: '0.25rem' }}>
            📝 {item.optionsJson._salesNotes}
          </div>
        )}
      </div>

      <div className="pco-item-pricing" style={{ display: 'flex', alignItems: 'center', gap: '1rem', flexShrink: 0 }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
          <input
            type="number"
            className="input pco-item-qty-input"
            style={{ width: '60px' }}
            value={qtyInput}
            onChange={(e) => setQtyInput(e.target.value)}
            onBlur={handleQtyBlurOrEnter}
            onKeyDown={handleQtyBlurOrEnter}
            disabled={isPosted}
            min={1}
          />
          <span style={{ opacity: 0.7 }}>×</span>
          <div className="pco-item-unit-price">
            ${(item.sellingPrice || item.estimatedUnitCost || 0).toFixed(2)}
          </div>
        </div>
        <div className="pco-item-total pco-item-price" style={{ fontWeight: 'bold', color: 'var(--success)', fontSize: '1.1rem', minWidth: '80px', textAlign: 'right' }}>
          ${(item.lineTotal || 0).toFixed(2)}
        </div>
      </div>

      <div className="pco-item-actions" style={{ display: 'flex', gap: '0.5rem', flexShrink: 0 }}>
        <button 
          className="btn btn-sm btn-secondary" 
          onClick={() => onShowBreakdown(item)}
          title={t('Show Breakdown')}
        >
          ?
        </button>
        {!isPosted && (
          <button 
            className="btn btn-sm btn-danger" 
            onClick={() => onRemove(orderId, item.id)}
            title={t('Remove Item')}
          >
            ✕
          </button>
        )}
      </div>
    </div>
  );
};
