import React from 'react';
import '../PCOStyles.css';

interface FinishPickerProps {
  salesConfig: any;
  woodOverrides: Record<string, string>;
  edgeBandOverrides: Record<string, string>;
  metalColorOverrides: Record<string, string>;
  onWoodChange: (groupMaterialId: string, selectedMaterialId: string) => void;
  onEdgeBandChange: (groupMaterialId: string, selectedMaterialId: string) => void;
  onMetalColorChange: (bomPartId: string, colorName: string) => void;
}

const API_BASE = (window as any).__API_BASE || '';

export const FinishPicker: React.FC<FinishPickerProps> = ({
  salesConfig,
  woodOverrides,
  edgeBandOverrides,
  metalColorOverrides,
  onWoodChange,
  onEdgeBandChange,
  onMetalColorChange,
}) => {
  if (!salesConfig) return null;

  const hasWood = salesConfig.woodMaterialGroups?.length > 0;
  const hasEdge = salesConfig.edgeBandGroups?.length > 0;
  const metalParts = salesConfig.metalParts?.filter((mp: any) => mp.sourcingStrategy !== 'FABRICATE_ONLY' && mp.availableColors?.length > 0) || [];
  const hasMetal = metalParts.length > 0;

  if (!hasWood && !hasEdge && !hasMetal) {
    return <div className="pco-finish-section"><p className="text-muted">No configurable finishes for this product.</p></div>;
  }

  return (
    <div className="pco-finish-picker">
      {hasWood && (
        <div className="pco-finish-category">
          <h3 className="mb-2">🪵 Wood Materials</h3>
          {salesConfig.woodMaterialGroups.map((group: any) => (
            <div key={group.materialId} className="pco-finish-section mb-4">
              <div className="pco-finish-section-title font-medium">{group.materialName}</div>
              {group.usedByParts?.length > 0 && (
                <div className="pco-finish-parts-hint text-xs text-muted mb-2">Used by: {group.usedByParts.join(', ')}</div>
              )}
              <div className="pco-swatch-grid grid grid-cols-2 md:grid-cols-4 gap-2">
                {group.compatibleMaterials?.map((mat: any) => {
                  const isSelected = woodOverrides[group.materialId] ? woodOverrides[group.materialId] === mat.id : group.materialId === mat.id;
                  const isDefault = mat.id === group.materialId;
                  
                  return (
                    <div 
                      key={mat.id}
                      className={`pco-swatch border rounded p-2 cursor-pointer text-center flex flex-col items-center ${isSelected ? 'pco-swatch-selected border-primary bg-primary/5' : 'border-color hover:bg-gray-50'}`}
                      onClick={() => onWoodChange(group.materialId, mat.id)}
                    >
                      {mat.imagePath ? (
                        <img src={`${API_BASE}/${mat.imagePath}`} alt={mat.name} className="pco-swatch-img w-12 h-12 object-cover rounded mb-1" />
                      ) : (
                        <div className="pco-swatch-img w-12 h-12 flex items-center justify-center bg-gray-100 rounded mb-1 text-2xl">🪵</div>
                      )}
                      <div className="pco-swatch-name text-xs">{mat.name}</div>
                      {isDefault && <div className="pco-swatch-default text-[10px] bg-gray-200 px-1 rounded mt-1">Default</div>}
                    </div>
                  );
                })}
              </div>
            </div>
          ))}
        </div>
      )}

      {hasEdge && (
        <div className="pco-finish-category mt-6">
          <h3 className="mb-2">📏 Edge Bands</h3>
          {salesConfig.edgeBandGroups.map((group: any) => (
            <div key={group.materialId} className="pco-finish-section mb-4">
              <div className="pco-finish-section-title font-medium">{group.materialName}</div>
              {group.usedByParts?.length > 0 && (
                <div className="pco-finish-parts-hint text-xs text-muted mb-2">Used by: {group.usedByParts.join(', ')}</div>
              )}
              <div className="pco-swatch-grid grid grid-cols-2 md:grid-cols-4 gap-2">
                {group.compatibleMaterials?.map((mat: any) => {
                  const isSelected = edgeBandOverrides[group.materialId] ? edgeBandOverrides[group.materialId] === mat.id : group.materialId === mat.id;
                  const isDefault = mat.id === group.materialId;
                  
                  return (
                    <div 
                      key={mat.id}
                      className={`pco-swatch border rounded p-2 cursor-pointer text-center flex flex-col items-center ${isSelected ? 'pco-swatch-selected border-primary bg-primary/5' : 'border-color hover:bg-gray-50'}`}
                      onClick={() => onEdgeBandChange(group.materialId, mat.id)}
                    >
                      {mat.imagePath ? (
                        <img src={`${API_BASE}/${mat.imagePath}`} alt={mat.name} className="pco-swatch-img w-12 h-12 object-cover rounded mb-1" />
                      ) : (
                        <div className="pco-swatch-img w-12 h-12 flex items-center justify-center bg-gray-100 rounded mb-1 text-2xl">📏</div>
                      )}
                      <div className="pco-swatch-name text-xs">{mat.name}</div>
                      {isDefault && <div className="pco-swatch-default text-[10px] bg-gray-200 px-1 rounded mt-1">Default</div>}
                    </div>
                  );
                })}
              </div>
            </div>
          ))}
        </div>
      )}

      {hasMetal && (
        <div className="pco-finish-category mt-6">
          <h3 className="mb-2">⚙️ Metal Parts</h3>
          {metalParts.map((mp: any) => (
            <div key={mp.bomPartId} className="pco-finish-section mb-4">
              <div className="pco-finish-section-title font-medium">{mp.partName}</div>
              <div className="pco-color-chip-grid flex flex-wrap gap-2 mt-2">
                {mp.availableColors.map((color: any) => {
                  const isSelected = metalColorOverrides[mp.bomPartId] ? metalColorOverrides[mp.bomPartId] === color.name : false;
                  return (
                    <div
                      key={color.name}
                      className={`pco-color-chip border rounded px-3 py-1 cursor-pointer text-sm ${isSelected ? 'pco-color-chip-selected bg-primary text-white border-primary' : 'border-color hover:bg-gray-50'}`}
                      onClick={() => onMetalColorChange(mp.bomPartId, color.name)}
                    >
                      {color.name}
                    </div>
                  );
                })}
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
};
