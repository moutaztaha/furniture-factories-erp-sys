import React from 'react';
import {
  FitCheckResult,
  FitSuggestion,
  SubstitutionChoice,
  ThicknessSubResult,
  ThicknessSuggestion,
} from './substitutions.types';

type Props = {
  fitChecks: FitCheckResult[];
  thicknessChecks: ThicknessSubResult[];
  choices: Record<string, SubstitutionChoice>;
  onPick: (bomPartId: string, choice: SubstitutionChoice | null) => void;
};

function fmtMm(v?: number) {
  return v == null ? '-' : `${Math.round(v)} mm`;
}
function fmtMoney(v?: number | null) {
  return v == null ? '-' : v.toFixed(2);
}

function sheetSignature(s: FitSuggestion) {
  return `${s.sheetSizeId}`;
}

function layersSignature(s: ThicknessSuggestion) {
  return s.layers
    .map((l) => `${l.materialId}:${l.thickness}`)
    .sort()
    .join('|');
}

export function SubstitutionPanels({ fitChecks, thicknessChecks, choices, onPick }: Props) {
  const offendingFit = fitChecks.filter((r) => !r.fits);
  const offendingThickness = thicknessChecks.filter((r) => r.outOfStock && r.suggestions.length > 0);

  if (!offendingFit.length && !offendingThickness.length) return null;

  return (
    <div style={{ marginTop: '12px' }}>
      {offendingFit.map((row) => {
        const selected = choices[row.bomPartId];
        const current = selected?.reason === 'SHEET_FIT' ? selected.chosenSheetSizeId : undefined;
        const hasSuggestions = row.suggestions.length > 0;
        const color = hasSuggestions ? '#f59e0b' : '#ef4444';
        return (
          <div
            key={`fit-${row.bomPartId}`}
            style={{
              marginBottom: '10px',
              padding: '10px 12px',
              borderRadius: '8px',
              background: `${color}0a`,
              border: `1px solid ${color}55`,
            }}
          >
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '4px' }}>
              <div style={{ fontWeight: 700, color, fontSize: '0.85rem' }}>
                {hasSuggestions ? '⚠ Doesn’t fit:' : '✖ No sheet fits:'} {row.partName}
              </div>
              <div style={{ fontSize: '0.68rem', color: 'var(--text-muted)' }}>
                part {fmtMm(row.partWidthMm)} × {fmtMm(row.partHeightMm)}
              </div>
            </div>

            {hasSuggestions ? (
              <div style={{ display: 'flex', flexDirection: 'column', gap: '4px', marginTop: '6px' }}>
                {row.suggestions.map((s, idx) => {
                  const isSelected = current === s.sheetSizeId;
                  return (
                    <label
                      key={sheetSignature(s)}
                      style={{
                        display: 'flex',
                        alignItems: 'center',
                        gap: '8px',
                        cursor: 'pointer',
                        fontSize: '0.78rem',
                      }}
                    >
                      <input
                        type="radio"
                        name={`fit-${row.bomPartId}`}
                        checked={isSelected}
                        onChange={() =>
                          onPick(row.bomPartId, {
                            bomPartId: row.bomPartId,
                            reason: 'SHEET_FIT',
                            chosenSheetSizeId: s.sheetSizeId,
                            costPerSheet: s.costPerSheet ?? undefined,
                          })
                        }
                      />
                      <span>
                        {fmtMm(s.sheetWidthMm)} × {fmtMm(s.sheetHeightMm)}{' '}
                        {idx === 0 && <span style={{ color: '#10b981', fontWeight: 700 }}>★ auto</span>}
                      </span>
                      <span style={{ marginLeft: 'auto', color: 'var(--text-muted)' }}>
                        {fmtMoney(s.costPerSheet)} / sheet
                      </span>
                    </label>
                  );
                })}
              </div>
            ) : (
              <div style={{ fontSize: '0.78rem', color: '#ef4444', marginTop: '4px' }}>
                Reduce the part — max valid {fmtMm(row.maxValidPartWidthMm)} × {fmtMm(row.maxValidPartHeightMm)}.
              </div>
            )}
          </div>
        );
      })}

      {offendingThickness.map((row) => {
        const selected = choices[row.bomPartId];
        const currentSig =
          selected?.reason === 'THICKNESS' && selected.chosenLayers
            ? selected.chosenLayers
                .map((l) => `${l.materialId}:${l.thickness}`)
                .sort()
                .join('|')
            : undefined;
        return (
          <div
            key={`thk-${row.bomPartId}`}
            style={{
              marginBottom: '10px',
              padding: '10px 12px',
              borderRadius: '8px',
              background: 'rgba(245,158,11,0.04)',
              border: '1px solid rgba(245,158,11,0.33)',
            }}
          >
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '4px' }}>
              <div style={{ fontWeight: 700, color: '#f59e0b', fontSize: '0.85rem' }}>
                ⚠ Thickness out of stock: {row.partName}
              </div>
              <div style={{ fontSize: '0.68rem', color: 'var(--text-muted)' }}>
                requested {row.requestedThickness} mm, color group {row.colorVariantGroup || '-'}
              </div>
            </div>
            <div style={{ display: 'flex', flexDirection: 'column', gap: '4px', marginTop: '6px' }}>
              {row.suggestions.map((s, idx) => {
                const sig = layersSignature(s);
                const isSelected = currentSig === sig;
                const label = s.layers.map((l) => `${l.materialName} (${l.thickness}mm)`).join(' + ');
                const deltaLabel = s.deltaMm === 0 ? '±0' : `${s.deltaMm > 0 ? '+' : ''}${s.deltaMm.toFixed(1)}`;
                return (
                  <label
                    key={sig}
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      gap: '8px',
                      cursor: 'pointer',
                      fontSize: '0.78rem',
                    }}
                  >
                    <input
                      type="radio"
                      name={`thk-${row.bomPartId}`}
                      checked={isSelected}
                      onChange={() =>
                        onPick(row.bomPartId, {
                          bomPartId: row.bomPartId,
                          reason: 'THICKNESS',
                          chosenLayers: s.layers.map((l) => ({
                            materialId: l.materialId,
                            thickness: l.thickness,
                          })),
                          deltaMm: s.deltaMm,
                          totalCostPerSquareMeter: s.totalCostPerSquareMeter,
                        })
                      }
                    />
                    <span>
                      {label}{' '}
                      {idx === 0 && (
                        <span style={{ color: '#10b981', fontWeight: 700 }}>★ cheapest</span>
                      )}
                    </span>
                    <span style={{ marginLeft: 'auto', color: 'var(--text-muted)' }}>
                      {s.totalThickness} mm (Δ {deltaLabel}) · {fmtMoney(s.totalCostPerSquareMeter)} /m²
                    </span>
                  </label>
                );
              })}
            </div>
          </div>
        );
      })}
    </div>
  );
}
