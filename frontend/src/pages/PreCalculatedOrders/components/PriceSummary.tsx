import React, { useState } from 'react';
import { SubstitutionPanels } from '../SubstitutionPanels';
import '../PCOStyles.css';

interface PriceSummaryProps {
  costPreview: any;
  costLoading: boolean;
  quantity: number;
  profitPct: number;
  wastePct: number;
  overheadCost: number;
  onProfitChange: (v: number) => void;
  onWasteChange: (v: number) => void;
  onOverheadChange: (v: number) => void;
  itemNotes: string;
  onNotesChange: (v: string) => void;
  substitutionChoices: Record<string, any>;
  onSubstitutionPick: (bomPartId: string, choice: any) => void;
  exactSheetCost: any;
  exactSheetLoading: boolean;
  onCalculateExact: () => void;
}

const fmtMoney = (v: number | null | undefined) => v == null ? '-' : v.toFixed(2);

export const PriceSummary: React.FC<PriceSummaryProps> = ({
  costPreview,
  costLoading,
  quantity,
  profitPct,
  wastePct,
  overheadCost,
  onProfitChange,
  onWasteChange,
  onOverheadChange,
  itemNotes,
  onNotesChange,
  substitutionChoices,
  onSubstitutionPick,
  exactSheetCost,
  exactSheetLoading,
  onCalculateExact
}) => {
  const [showAdvanced, setShowAdvanced] = useState(false);

  return (
    <div className="pco-price-summary flex flex-col gap-4">
      {costPreview?.canPost === false && costPreview.blockingReason && (
        <div className="bg-danger/10 text-danger p-3 rounded border border-danger/20 mb-2">
          <strong>Cannot Post:</strong> {costPreview.blockingReason}
        </div>
      )}

      {costPreview?.warnings?.length > 0 && (
        <div className="bg-warning/10 text-warning-dark p-3 rounded border border-warning/20 mb-2">
          <strong>Warnings:</strong>
          <ul className="list-disc ml-5 mt-1 text-sm">
            {costPreview.warnings.map((w: string, i: number) => <li key={i}>{w}</li>)}
          </ul>
        </div>
      )}

      {(costPreview?.fitChecks || costPreview?.thicknessChecks) && (
        <SubstitutionPanels 
          fitChecks={costPreview.fitChecks} 
          thicknessChecks={costPreview.thicknessChecks} 
          choices={substitutionChoices}
          onPick={onSubstitutionPick}
        />
      )}

      <div className="pco-price-card glass-card p-4 rounded border border-border-color relative">
        {costLoading && (
          <div className="absolute inset-0 bg-white/50 flex items-center justify-center rounded">
            <span className="text-primary font-medium">Calculating...</span>
          </div>
        )}
        
        <div className="grid grid-cols-3 gap-4 text-center mb-4 pb-4 border-b border-border-color">
          <div>
            <div className="text-sm text-muted">Unit Cost</div>
            <div className="text-xl font-bold">${fmtMoney(costPreview?.estimatedUnitCost)}</div>
          </div>
          <div>
            <div className="text-sm text-muted">Selling Price</div>
            <div className="text-xl font-bold text-success">${fmtMoney(costPreview?.sellingPrice)}</div>
          </div>
          <div>
            <div className="text-sm text-muted">Line Total ({quantity}x)</div>
            <div className="text-xl font-bold">${fmtMoney(costPreview?.sellingPrice ? costPreview.sellingPrice * quantity : null)}</div>
          </div>
        </div>

        <div className="text-xs text-muted flex flex-wrap justify-between gap-2 px-2">
          <span>Material: ${fmtMoney(costPreview?.materialCost)}</span>
          <span>Edge: ${fmtMoney(costPreview?.edgeBandCost)}</span>
          <span>Metal: ${fmtMoney(costPreview?.metalCost)}</span>
          <span>Accessory: ${fmtMoney(costPreview?.accessoryCost)}</span>
          <span>Labor: ${fmtMoney(costPreview?.laborCost)}</span>
        </div>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        <div className="form-control">
          <label className="text-sm font-medium mb-1 block">Profit Margin (%)</label>
          <input 
            type="number" 
            className="input w-full" 
            value={profitPct} 
            onChange={e => onProfitChange(Number(e.target.value))} 
            min="0" max="100" 
          />
        </div>
        
        <div className="form-control">
          <label className="text-sm font-medium mb-1 block">Sales Notes</label>
          <textarea 
            className="pco-notes-textarea input w-full h-10 resize-y" 
            value={itemNotes} 
            onChange={e => onNotesChange(e.target.value)}
            placeholder="Add notes for this item..."
          />
        </div>
      </div>

      <div className="border border-border-color rounded mt-2">
        <button 
          className="w-full text-left px-4 py-2 bg-gray-50 font-medium flex justify-between items-center"
          onClick={() => setShowAdvanced(!showAdvanced)}
        >
          <span>⚙️ Advanced Settings</span>
          <span>{showAdvanced ? '▲' : '▼'}</span>
        </button>
        
        {showAdvanced && (
          <div className="p-4 flex flex-col gap-4">
            <div className="grid grid-cols-2 gap-4">
              <div className="form-control">
                <label className="text-sm font-medium mb-1 block">Waste Margin (%)</label>
                <input 
                  type="number" 
                  className="input w-full" 
                  value={wastePct} 
                  onChange={e => onWasteChange(Number(e.target.value))} 
                  min="0" 
                />
              </div>
              <div className="form-control">
                <label className="text-sm font-medium mb-1 block">Overhead/Unit ($)</label>
                <input 
                  type="number" 
                  className="input w-full" 
                  value={overheadCost} 
                  onChange={e => onOverheadChange(Number(e.target.value))} 
                  min="0" step="0.01" 
                />
              </div>
            </div>

            <div className="pt-2 border-t border-border-color">
              <button 
                className="btn btn-secondary btn-sm"
                onClick={onCalculateExact}
                disabled={exactSheetLoading}
              >
                {exactSheetLoading ? 'Calculating...' : 'Calculate Exact Sheet Cost'}
              </button>

              {exactSheetCost && (
                <div className="mt-3 bg-gray-50 p-3 rounded text-sm">
                  <div className="font-medium mb-1">Exact Sheet Cost Result</div>
                  <div className="flex justify-between border-b pb-1 mb-1">
                    <span>Exact Total Sheet Cost:</span>
                    <span>${fmtMoney(exactSheetCost.totalSheetCost)}</span>
                  </div>
                  <div>
                    {exactSheetCost.sheetBreakdown?.map((sheet: any, idx: number) => (
                      <div key={idx} className="flex justify-between text-xs text-muted">
                        <span>{sheet.materialName} ({sheet.sheetsUsed} sheets)</span>
                        <span>${fmtMoney(sheet.cost)}</span>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
