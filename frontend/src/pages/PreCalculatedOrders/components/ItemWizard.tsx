import React, { useState, useEffect } from 'react';
import { ProductPicker } from './ProductPicker';
import { DimensionStep } from './DimensionStep';
import { FinishPicker } from './FinishPicker';
import { PriceSummary } from './PriceSummary';
import '../PCOStyles.css';

interface ItemWizardProps {
  models: any[];
  selectedModelId: string;
  onModelChange: (modelId: string) => void;
  salesConfig: any;
  dimOverrides: Record<string, number>;
  onDimChange: (key: string, value: number) => void;
  woodOverrides: Record<string, string>;
  edgeBandOverrides: Record<string, string>;
  metalColorOverrides: Record<string, string>;
  onWoodChange: (groupId: string, matId: string) => void;
  onEdgeBandChange: (groupId: string, matId: string) => void;
  onMetalColorChange: (partId: string, color: string) => void;
  quantity: number;
  onQuantityChange: (qty: number) => void;
  costPreview: any;
  costLoading: boolean;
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
  onAddItem: (e: React.FormEvent) => void;
  disabled: boolean;
}

export const ItemWizard: React.FC<ItemWizardProps> = (props) => {
  const [step, setStep] = useState(1);

  // Reset step to 1 if selected model changes
  useEffect(() => {
    if (props.selectedModelId) {
      // Small optimization: If user selects a model while on step 1, advance to step 2 automatically
      if (step === 1) {
        setStep(2);
      }
    } else {
      setStep(1);
    }
  }, [props.selectedModelId]);

  const handleNext = () => {
    if (step === 1 && !props.selectedModelId) {
      return; // Cannot advance from 1 without model
    }
    if (step < 4) setStep(step + 1);
  };

  const handleBack = () => {
    if (step > 1) setStep(step - 1);
  };

  const steps = [
    { num: 1, label: 'Product', icon: '📦' },
    { num: 2, label: 'Dimensions', icon: '📐' },
    { num: 3, label: 'Finishes', icon: '🎨' },
    { num: 4, label: 'Review & Add', icon: '💰' },
  ];

  return (
    <div className="pco-wizard bg-white rounded shadow border border-border-color overflow-hidden flex flex-col h-full">
      <div className="pco-wizard-header bg-gray-50 p-4 border-b border-border-color">
        <h2 className="pco-wizard-title text-lg font-bold mb-4">Add Item to Quote</h2>
        
        <div className="pco-stepper flex justify-between items-center relative px-2">
          {/* Connecting Line */}
          <div className="absolute top-1/2 left-0 right-0 h-[2px] bg-gray-200 -z-10 -translate-y-1/2 px-6">
            <div 
              className="h-full bg-primary transition-all duration-300" 
              style={{ width: `${((step - 1) / 3) * 100}%` }}
            />
          </div>
          
          {steps.map(s => (
            <div 
              key={s.num} 
              className={`pco-step flex flex-col items-center cursor-pointer ${step === s.num ? 'active' : step > s.num ? 'completed' : ''}`}
              onClick={() => {
                if (s.num < step || (s.num === 2 && props.selectedModelId)) {
                  setStep(s.num);
                }
              }}
            >
              <div className={`pco-step-dot w-8 h-8 rounded-full flex items-center justify-center text-sm font-bold border-2 
                ${step === s.num ? 'bg-primary text-white border-primary' : 
                  step > s.num ? 'bg-primary/20 text-primary border-primary' : 
                  'bg-white text-gray-400 border-gray-300'}`}
              >
                {step > s.num ? '✓' : s.num}
              </div>
              <div className={`text-xs mt-1 font-medium ${step === s.num ? 'text-primary' : step > s.num ? 'text-gray-800' : 'text-gray-400'}`}>
                {s.icon} {s.label}
              </div>
            </div>
          ))}
        </div>
      </div>

      <div className="pco-wizard-body p-6 flex-1 overflow-y-auto">
        {step === 1 && (
          <ProductPicker 
            models={props.models}
            selectedModelId={props.selectedModelId}
            onSelectModel={props.onModelChange}
          />
        )}
        
        {step === 2 && props.salesConfig && (
          <DimensionStep 
            dimensions={props.salesConfig.dimensions}
            dimOverrides={props.dimOverrides}
            onDimChange={props.onDimChange}
            quantity={props.quantity}
            onQuantityChange={props.onQuantityChange}
          />
        )}

        {step === 3 && props.salesConfig && (
          <FinishPicker 
            salesConfig={props.salesConfig}
            woodOverrides={props.woodOverrides}
            edgeBandOverrides={props.edgeBandOverrides}
            metalColorOverrides={props.metalColorOverrides}
            onWoodChange={props.onWoodChange}
            onEdgeBandChange={props.onEdgeBandChange}
            onMetalColorChange={props.onMetalColorChange}
          />
        )}

        {step === 4 && props.salesConfig && (
          <PriceSummary 
            costPreview={props.costPreview}
            costLoading={props.costLoading}
            quantity={props.quantity}
            profitPct={props.profitPct}
            wastePct={props.wastePct}
            overheadCost={props.overheadCost}
            onProfitChange={props.onProfitChange}
            onWasteChange={props.onWasteChange}
            onOverheadChange={props.onOverheadChange}
            itemNotes={props.itemNotes}
            onNotesChange={props.onNotesChange}
            substitutionChoices={props.substitutionChoices}
            onSubstitutionPick={props.onSubstitutionPick}
            exactSheetCost={props.exactSheetCost}
            exactSheetLoading={props.exactSheetLoading}
            onCalculateExact={props.onCalculateExact}
          />
        )}
        
        {step > 1 && !props.salesConfig && (
          <div className="text-center py-8 text-muted">
            Please select a product first.
          </div>
        )}
      </div>

      <div className="pco-wizard-footer bg-gray-50 p-4 border-t border-border-color flex justify-between">
        <button 
          className="btn btn-secondary" 
          onClick={handleBack} 
          disabled={step === 1}
        >
          Back
        </button>
        
        {step < 4 ? (
          <button 
            className="btn btn-primary" 
            onClick={handleNext}
            disabled={step === 1 && !props.selectedModelId}
          >
            Next Step
          </button>
        ) : (
          <button 
            className="btn btn-primary" 
            onClick={props.onAddItem}
            disabled={props.disabled || !props.costPreview?.canPost}
          >
            Add to Quote
          </button>
        )}
      </div>
    </div>
  );
};
