import React, { useState } from 'react';
import { useTranslation } from 'react-i18next';
import '../PCOStyles.css';

const API_BASE = (window as any).__API_BASE || '';

interface ProductPickerProps {
  models: any[];
  selectedModelId: string;
  onSelectModel: (modelId: string) => void;
}

export const ProductPicker: React.FC<ProductPickerProps> = ({
  models,
  selectedModelId,
  onSelectModel,
}) => {
  const { t } = useTranslation();
  const [filter, setFilter] = useState('');

  const activeModels = models.filter((m) => m.isActive !== false);
  const filteredModels = activeModels.filter((m) => {
    const term = filter.toLowerCase();
    return (
      (m.name && m.name.toLowerCase().includes(term)) ||
      (m.code && m.code.toLowerCase().includes(term)) ||
      (m.category && m.category.toLowerCase().includes(term))
    );
  });

  return (
    <div>
      <input
        type="text"
        className="input pco-search-input"
        placeholder={t('Search products by name, code, or category...')}
        value={filter}
        onChange={(e) => setFilter(e.target.value)}
      />
      <div className="pco-product-grid">
        {filteredModels.map((model) => {
          const isSelected = selectedModelId === model.id;
          const imagePath = model.imagesJson?.[0]?.filePath;
          const imageUrl = imagePath ? `${API_BASE}/${imagePath}` : null;

          return (
            <div
              key={model.id}
              className={`pco-product-card ${isSelected ? 'selected' : ''}`}
              onClick={() => onSelectModel(model.id)}
            >
              <div className="pco-product-card-img">
                {imageUrl ? (
                  <img src={imageUrl} alt={model.name} style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
                ) : (
                  <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', height: '100%', fontSize: '2rem' }}>📦</div>
                )}
              </div>
              <div style={{ padding: '0.5rem' }}>
                <div className="pco-product-card-name" style={{ fontWeight: 'bold' }}>{model.name}</div>
                <div className="pco-product-card-code" style={{ opacity: 0.7, fontSize: '0.9em' }}>{model.code}</div>
                {model.category && (
                  <div className="badge pco-product-card-category" style={{ marginTop: '0.25rem' }}>{model.category}</div>
                )}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
};
