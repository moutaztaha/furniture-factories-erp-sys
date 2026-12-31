import React from 'react';
import { useTranslation } from 'react-i18next';
import '../PCOStyles.css';

interface DimensionStepProps {
  dimensions: Record<string, { default: number; min: number; max: number }> | null;
  dimOverrides: Record<string, number>;
  onDimChange: (key: string, value: number) => void;
  quantity: number;
  onQuantityChange: (qty: number) => void;
}

export const DimensionStep: React.FC<DimensionStepProps> = ({
  dimensions,
  dimOverrides,
  onDimChange,
  quantity,
  onQuantityChange,
}) => {
  const { t } = useTranslation();

  const handleBlur = (key: string, value: number, min: number, max: number) => {
    let newValue = value;
    if (newValue < min) newValue = min;
    if (newValue > max) newValue = max;
    if (newValue !== dimOverrides[key]) {
      onDimChange(key, newValue);
    }
  };

  const handleQtyBlur = (qty: number) => {
    if (qty < 1 || isNaN(qty)) {
      onQuantityChange(1);
    }
  };

  const dims = dimensions || {};

  return (
    <div>
      <div className="pco-dim-grid" style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: '1rem', marginBottom: '1.5rem' }}>
        {Object.entries(dims).map(([key, def]) => {
          const currentVal = dimOverrides[key] !== undefined ? dimOverrides[key] : def.default;
          return (
            <div key={key} className="pco-dim-field">
              <label style={{ display: 'block', marginBottom: '0.25rem', textTransform: 'capitalize' }}>
                {t(key)} (cm)
              </label>
              <input
                type="number"
                className="input"
                value={currentVal}
                onChange={(e) => onDimChange(key, parseFloat(e.target.value) || 0)}
                onBlur={(e) => handleBlur(key, parseFloat(e.target.value) || 0, def.min, def.max)}
                min={def.min}
                max={def.max}
              />
              <div className="pco-dim-range" style={{ fontSize: '0.8rem', opacity: 0.7, marginTop: '0.25rem' }}>
                {t('Min')}: {def.min} — {t('Max')}: {def.max}
              </div>
            </div>
          );
        })}
      </div>

      <div className="pco-qty-row" style={{ borderTop: '1px solid var(--border-color)', paddingTop: '1rem', display: 'flex', alignItems: 'center', gap: '1rem' }}>
        <label style={{ fontWeight: 'bold' }}>{t('Quantity')}:</label>
        <input
          type="number"
          className="input"
          style={{ width: '100px' }}
          value={quantity}
          onChange={(e) => onQuantityChange(parseInt(e.target.value) || 1)}
          onBlur={(e) => handleQtyBlur(parseInt(e.target.value) || 1)}
          min={1}
        />
      </div>
    </div>
  );
};
