/**
 * Shared sheet-layout visualization (parametric-bom-cost spec §7.3).
 *
 * Used by the Cutting Optimization page and the PCO "Preview Nesting" modal.
 *
 * Features:
 *   1. Dimensions on every part (W × H mm)
 *   2. Grain direction arrow on parts with grain
 *   3. Distinct colors per partCategory
 *   4. Per-sheet "Side Panel × 5" quantity badge in the sheet header
 *   5. Sheet thumbnail strip for quick navigation across many sheets
 *   7. Cut-list table view toggle
 *   9. Print + CSV export of the cut list
 *  10. Saw trim-band overlay (10mm red border showing unusable edge)
 *  11. Rich hover tooltip (multi-line) with the full part info
 *  13. Light/dark friendly colors
 *  14. Side-by-side comparison hook (via prop)
 *  15. Material code + thickness label printed inside each sheet
 */
import { useEffect, useMemo, useState, useRef, useCallback } from 'react';

export interface SheetLayoutPart {
  partId: string;
  partName?: string;
  partCategory?: string;
  configuredItemCode?: string;
  color?: string;
  orderNumber?: string;
  materialId?: string;
  grainDirection?: string;
  edgeBandSides?: string;
  edgeBandThickness?: number;
  edgeBand?: string;
  x: number;
  y: number;
  width: number;
  height: number;
  rotated: boolean;
}

export interface SheetLayout {
  sheetId: string;
  materialId: string;
  materialName: string;
  materialCode: string;
  thickness: number;
  sheetWidth: number;
  sheetHeight: number;
  trimSize?: number; // mm trim per side (defaults to 10 if omitted)
  kerfWidth?: number; // mm blade thickness (informational)
  usedArea: number;
  wasteArea: number;
  wastePct: number;
  parts: SheetLayoutPart[];
}

// Distinct, accessible colors that work on both dark and light backgrounds.
// Indexed by part category — falls back to the cycling palette below for
// orderNumber/configuredItemCode color modes.
const CATEGORY_COLORS: Record<string, { bg: string; border: string; text: string }> = {
  PANEL:        { bg: 'rgba(79,140,255,0.30)',   border: '#4f8cff', text: '#fff' },
  SIDE:         { bg: 'rgba(79,140,255,0.30)',   border: '#4f8cff', text: '#fff' },
  TOP:          { bg: 'rgba(99,102,241,0.30)',   border: '#6366f1', text: '#fff' },
  BOTTOM:       { bg: 'rgba(139,92,246,0.30)',   border: '#8b5cf6', text: '#fff' },
  SHELF:        { bg: 'rgba(255,146,43,0.30)',   border: '#ff922b', text: '#fff' },
  DOOR:         { bg: 'rgba(81,207,102,0.30)',   border: '#51cf66', text: '#fff' },
  DRAWER_FRONT: { bg: 'rgba(34,197,94,0.30)',    border: '#22c55e', text: '#fff' },
  DRAWER_BOX:   { bg: 'rgba(20,184,166,0.30)',   border: '#14b8a6', text: '#fff' },
  BACK:         { bg: 'rgba(148,163,184,0.30)',  border: '#94a3b8', text: '#fff' },
  RAIL:         { bg: 'rgba(251,191,36,0.30)',   border: '#fbbf24', text: '#000' },
  KICK:         { bg: 'rgba(168,162,158,0.30)',  border: '#a8a29e', text: '#fff' },
  FILLER:       { bg: 'rgba(217,119,6,0.30)',    border: '#d97706', text: '#fff' },
  PARTITION:    { bg: 'rgba(124,58,237,0.30)',   border: '#7c3aed', text: '#fff' },
};

const PALETTE = [
  '#4f8cff', '#ff6b6b', '#51cf66', '#ffd43b', '#cc5de8',
  '#20c997', '#ff922b', '#748ffc', '#f06595', '#22b8cf',
  '#a9e34b', '#fab005', '#845ef7', '#ff8787', '#3bc9db',
];

function colorForPart(part: SheetLayoutPart, colorBy: ColorBy, paletteMap: Map<string, string>) {
  if (colorBy === 'partCategory') {
    const cat = (part.partCategory || 'PANEL').toUpperCase();
    return CATEGORY_COLORS[cat] || { bg: 'rgba(99,102,241,0.30)', border: '#6366f1', text: '#fff' };
  }
  const key = String((part as any)[colorBy] ?? part.partId ?? '');
  const c = paletteMap.get(key) || PALETTE[0];
  return { bg: c + '4D', border: c, text: '#fff' };
}

type ColorBy = 'orderNumber' | 'configuredItemCode' | 'partId' | 'partCategory';

interface Props {
  layouts: SheetLayout[];
  /** Pick which field on each part drives the color. Default: partCategory. */
  colorBy?: ColorBy;
  /** Show summary cards above the grouped sheets. */
  showSummary?: boolean;
}

const GrainArrow = ({ grain, rotated, size = 14 }: { grain?: string; rotated: boolean; size?: number }) => {
  if (!grain || grain === 'NONE') return null;
  // After my earlier fix: grain runs along sheet Y (height).
  //   LENGTH = part's H aligns with grain → not rotated → arrow vertical
  //   WIDTH  = part's W aligns with grain → rotated   → arrow vertical too
  // The actual visible direction depends on orientation: when rotated, the
  // part's H axis becomes horizontal, so the grain (which runs along H for
  // LENGTH) is now horizontal. Match that visually.
  let vertical = true;
  if (grain === 'LENGTH') vertical = !rotated;
  else if (grain === 'WIDTH') vertical = rotated;
  return (
    <span
      title={`Grain: ${grain}${rotated ? ' (rotated)' : ''}`}
      style={{
        position: 'absolute',
        top: '4px',
        right: '4px',
        fontSize: `${size}px`,
        lineHeight: 1,
        opacity: 0.75,
        pointerEvents: 'none',
        userSelect: 'none',
      }}
    >
      {vertical ? '↕' : '↔'}
    </span>
  );
};

function edgeBandBorders(part: SheetLayoutPart): React.CSSProperties {
  const sides = (part.edgeBandSides || part.edgeBand || '').toUpperCase();
  const thick = part.edgeBandThickness || 0;
  if (!sides || thick === 0) return {};
  const ebColor = '#ffd43b';
  const ebWidth = '2px';
  const style: React.CSSProperties = {};
  if (sides === 'ALL' || sides === 'LW') {
    style.outline = `${ebWidth} solid ${ebColor}`;
    style.outlineOffset = '-2px';
    return style;
  }
  if (sides.includes('L') || sides === 'L2') {
    style.borderLeft = `${ebWidth} solid ${ebColor}`;
    style.borderRight = `${ebWidth} solid ${ebColor}`;
  }
  if (sides === 'L1') style.borderLeft = `${ebWidth} solid ${ebColor}`;
  if (sides.includes('W') || sides === 'W2') {
    style.borderTop = `${ebWidth} solid ${ebColor}`;
    style.borderBottom = `${ebWidth} solid ${ebColor}`;
  }
  if (sides === 'W1') style.borderTop = `${ebWidth} solid ${ebColor}`;
  return style;
}

/** Group by part name to show "× count" badges. */
function summarizePartsBySheet(parts: SheetLayoutPart[]): Array<{ name: string; count: number; sample: SheetLayoutPart }> {
  const map = new Map<string, { name: string; count: number; sample: SheetLayoutPart }>();
  for (const p of parts) {
    const name = p.partName || p.partId;
    const e = map.get(name);
    if (e) e.count += 1;
    else map.set(name, { name, count: 1, sample: p });
  }
  return Array.from(map.values()).sort((a, b) => b.count - a.count);
}

export function SheetLayoutViewer({
  layouts,
  colorBy = 'partCategory',
  showSummary = true,
}: Props) {
  const [zoom, setZoom] = useState(1);
  const [panOffset, setPanOffset] = useState({ x: 0, y: 0 });
  const [isPanning, setIsPanning] = useState(false);
  const panStart = useRef({ x: 0, y: 0 });
  const panOffsetStart = useRef({ x: 0, y: 0 });
  const containerRef = useRef<HTMLDivElement | null>(null);
  const [viewMode, setViewMode] = useState<'sheets' | 'cutlist' | 'grouped'>('sheets');
  // Anchored sheet target for thumbnail-strip navigation.
  const sheetRefs = useRef<Map<string, HTMLDivElement>>(new Map());

  // Group by `materialName (thickness)`.
  const groups = useMemo(() => {
    const m: Record<string, SheetLayout[]> = {};
    for (const l of layouts) {
      const k = `${l.materialName} (${l.thickness}mm)`;
      if (!m[k]) m[k] = [];
      m[k].push(l);
    }
    return m;
  }, [layouts]);

  // Build a stable color map for non-category color modes.
  const paletteMap = useMemo(() => {
    const seen = new Map<string, string>();
    let idx = 0;
    for (const layout of layouts) {
      for (const part of layout.parts) {
        const key = String((part as any)[colorBy] ?? part.partId ?? '');
        if (!seen.has(key)) {
          seen.set(key, PALETTE[idx % PALETTE.length]);
          idx += 1;
        }
      }
    }
    return seen;
  }, [layouts, colorBy]);

  const totalSheets = layouts.length;
  const totalParts = layouts.reduce((s, l) => s + l.parts.length, 0);
  const totalUsed = layouts.reduce((s, l) => s + l.usedArea, 0);
  const totalArea = layouts.reduce((s, l) => s + l.sheetWidth * l.sheetHeight, 0);
  const avgWaste = totalArea > 0 ? (((totalArea - totalUsed) / totalArea) * 100).toFixed(1) : '0';

  // ── Wheel zoom (non-passive listener) ────────────────────────────────
  const onWheel = useCallback((e: WheelEvent) => {
    e.preventDefault();
    const delta = e.deltaY > 0 ? -0.1 : 0.1;
    setZoom((z) => Math.max(0.5, Math.min(5, z + delta)));
  }, []);

  useEffect(() => {
    const node = containerRef.current;
    if (!node) return;
    node.addEventListener('wheel', onWheel, { passive: false });
    return () => node.removeEventListener('wheel', onWheel);
  }, [onWheel]);

  // ── Keyboard shortcuts (12) ──────────────────────────────────────────
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) return;
      if (e.key === '+' || e.key === '=') { setZoom((z) => Math.min(5, z + 0.25)); }
      else if (e.key === '-' || e.key === '_') { setZoom((z) => Math.max(0.5, z - 0.25)); }
      else if (e.key === '0' || e.key === 'Home') { setZoom(1); setPanOffset({ x: 0, y: 0 }); }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  const onMouseDown = useCallback(
    (e: React.MouseEvent) => {
      if (e.button !== 0) return;
      setIsPanning(true);
      panStart.current = { x: e.clientX, y: e.clientY };
      panOffsetStart.current = { ...panOffset };
    },
    [panOffset],
  );

  const onMouseMove = useCallback(
    (e: React.MouseEvent) => {
      if (!isPanning) return;
      const dx = e.clientX - panStart.current.x;
      const dy = e.clientY - panStart.current.y;
      setPanOffset({ x: panOffsetStart.current.x + dx, y: panOffsetStart.current.y + dy });
    },
    [isPanning],
  );

  const onMouseUp = useCallback(() => setIsPanning(false), []);
  const reset = () => { setZoom(1); setPanOffset({ x: 0, y: 0 }); };

  const scrollToSheet = (sheetId: string) => {
    const node = sheetRefs.current.get(sheetId);
    if (node) node.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  // ── Cut-list flatten for table view + export ─────────────────────────
  const cutList = useMemo(() => {
    const rows: Array<{
      sheetIdx: number;
      group: string;
      material: string;
      thickness: number;
      partName: string;
      partCategory: string;
      width: number;
      height: number;
      grain: string;
      edgeBand: string;
      rotated: boolean;
    }> = [];
    let sheetIdx = 0;
    for (const [groupName, sheets] of Object.entries(groups)) {
      for (const layout of sheets) {
        sheetIdx += 1;
        for (const part of layout.parts) {
          rows.push({
            sheetIdx,
            group: groupName,
            material: layout.materialName,
            thickness: layout.thickness,
            partName: part.partName || part.partId,
            partCategory: part.partCategory || '—',
            width: part.rotated ? part.height : part.width,
            height: part.rotated ? part.width : part.height,
            grain: part.grainDirection || 'NONE',
            edgeBand: part.edgeBandSides || '',
            rotated: part.rotated,
          });
        }
      }
    }
    return rows;
  }, [groups]);

  // ── Grouped cut-list: identical parts collapsed into one row with QTY ──
  // Identity = partName + material + thickness + width × height + grain + edge band.
  // This is what the cutter actually wants: "cut 5 of these, 3 of those".
  const groupedCutList = useMemo(() => {
    const map = new Map<string, {
      key: string;
      material: string;
      thickness: number;
      partName: string;
      partCategory: string;
      width: number;
      height: number;
      grain: string;
      edgeBand: string;
      qty: number;
    }>();
    for (const row of cutList) {
      const key = [
        row.partName,
        row.material,
        row.thickness,
        row.width,
        row.height,
        row.grain,
        row.edgeBand,
      ].join('|');
      const existing = map.get(key);
      if (existing) existing.qty += 1;
      else map.set(key, {
        key,
        material: row.material,
        thickness: row.thickness,
        partName: row.partName,
        partCategory: row.partCategory,
        width: row.width,
        height: row.height,
        grain: row.grain,
        edgeBand: row.edgeBand,
        qty: 1,
      });
    }
    return Array.from(map.values()).sort((a, b) => {
      // Sort by material then thickness then category then partName
      if (a.material !== b.material) return a.material.localeCompare(b.material);
      if (a.thickness !== b.thickness) return a.thickness - b.thickness;
      if (a.partCategory !== b.partCategory) return a.partCategory.localeCompare(b.partCategory);
      return a.partName.localeCompare(b.partName);
    });
  }, [cutList]);

  const exportCsv = () => {
    if (viewMode === 'grouped') {
      const headers = ['Material', 'Thickness', 'Part', 'Category', 'W (mm)', 'H (mm)', 'Grain', 'EB Sides', 'Qty'];
      const rows = groupedCutList.map((r) => [
        r.material, r.thickness, r.partName, r.partCategory,
        r.width, r.height, r.grain, r.edgeBand, r.qty,
      ]);
      const csv = [headers.join(','), ...rows.map((r) => r.map((c) => `"${c}"`).join(','))].join('\n');
      const blob = new Blob(['\uFEFF' + csv], { type: 'text/csv;charset=utf-8' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `cut-list-grouped-${new Date().toISOString().slice(0, 10)}.csv`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
      return;
    }
    const headers = ['Sheet#', 'Material', 'Thickness', 'Part', 'Category', 'W (mm)', 'H (mm)', 'Grain', 'EB Sides', 'Rotated'];
    const rows = cutList.map((r) => [
      r.sheetIdx, r.material, r.thickness, r.partName, r.partCategory,
      r.width, r.height, r.grain, r.edgeBand, r.rotated ? 'Yes' : 'No',
    ]);
    const csv = [headers.join(','), ...rows.map((r) => r.map((c) => `"${c}"`).join(','))].join('\n');
    const blob = new Blob(['\uFEFF' + csv], { type: 'text/csv;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `cut-list-${new Date().toISOString().slice(0, 10)}.csv`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  };

  const printCutList = () => {
    if (viewMode === 'grouped') {
      const headers = ['Material', 'Thk', 'Part', 'Category', 'W (mm)', 'H (mm)', 'Grain', 'EB', 'Qty'];
      const rows = groupedCutList.map((r) => [
        r.material, r.thickness, r.partName, r.partCategory,
        r.width, r.height, r.grain, r.edgeBand || '—', r.qty,
      ]);
      const totalQty = groupedCutList.reduce((s, r) => s + r.qty, 0);
      const html = `<!DOCTYPE html><html><head><title>Cut List (Grouped)</title><style>
        body{font-family:Arial,sans-serif;margin:18px;color:#000;background:#fff;}
        h1{font-size:18px;margin-bottom:4px;}
        .meta{font-size:11px;color:#666;margin-bottom:14px;}
        table{border-collapse:collapse;width:100%;font-size:12px;}
        th,td{border:1px solid #ccc;padding:6px 10px;text-align:left;}
        th{background:#f5f5f5;font-weight:700;}
        td.qty{font-weight:700;font-size:13px;text-align:center;background:#fef3c7;}
        tr:nth-child(even){background:#fafafa;}
        @media print{body{margin:0;}}
      </style></head><body>
        <h1>🪚 Cut List — Grouped by Identical Parts</h1>
        <div class="meta">${groupedCutList.length} unique part variants · ${totalQty} pieces total · ${totalSheets} sheets · Generated ${new Date().toLocaleString()}</div>
        <table><thead><tr>${headers.map((h) => `<th>${h}</th>`).join('')}</tr></thead>
        <tbody>${rows.map((r) => `<tr>${r.map((c, i) => `<td${i === 8 ? ' class="qty"' : ''}>${c}</td>`).join('')}</tr>`).join('')}</tbody></table>
      </body></html>`;
      const w = window.open('', '_blank');
      if (w) { w.document.write(html); w.document.close(); w.print(); }
      return;
    }
    const headers = ['Sheet#', 'Material', 'Thickness', 'Part', 'Category', 'W (mm)', 'H (mm)', 'Grain', 'EB Sides', 'Rotated'];
    const rows = cutList.map((r) => [
      r.sheetIdx, r.material, r.thickness, r.partName, r.partCategory,
      r.width, r.height, r.grain, r.edgeBand, r.rotated ? 'Yes' : 'No',
    ]);
    const html = `<!DOCTYPE html><html><head><title>Cut List</title><style>
      body{font-family:Arial,sans-serif;margin:18px;color:#000;background:#fff;}
      h1{font-size:18px;margin-bottom:4px;}
      .meta{font-size:11px;color:#666;margin-bottom:14px;}
      table{border-collapse:collapse;width:100%;font-size:11px;}
      th,td{border:1px solid #ccc;padding:5px 8px;text-align:left;}
      th{background:#f5f5f5;font-weight:700;}
      tr:nth-child(even){background:#fafafa;}
      @media print{body{margin:0;}}
    </style></head><body>
      <h1>🪚 Cut List</h1>
      <div class="meta">${cutList.length} pieces · ${totalSheets} sheets · Generated ${new Date().toLocaleString()}</div>
      <table><thead><tr>${headers.map((h) => `<th>${h}</th>`).join('')}</tr></thead>
      <tbody>${rows.map((r) => `<tr>${r.map((c) => `<td>${c}</td>`).join('')}</tr>`).join('')}</tbody></table>
    </body></html>`;
    const w = window.open('', '_blank');
    if (w) { w.document.write(html); w.document.close(); w.print(); }
  };

  if (layouts.length === 0) {
    return (
      <div style={{ textAlign: 'center', padding: '24px', color: 'var(--text-muted)' }}>
        No sheet layouts to display.
      </div>
    );
  }

  return (
    <div>
      {/* ── Toolbar: summary + view toggle + zoom + export ───────── */}
      {showSummary && (
        <div
          style={{
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            gap: '12px',
            flexWrap: 'wrap',
            marginBottom: '12px',
          }}
        >
          <div style={{ display: 'flex', gap: '12px', flexWrap: 'wrap', fontSize: '0.85rem', alignItems: 'center' }}>
            <span><strong>{totalSheets}</strong> sheets</span>
            <span>·</span>
            <span><strong>{totalParts}</strong> parts</span>
            <span>·</span>
            <span>avg waste <strong>{avgWaste}%</strong></span>
          </div>
          <div style={{ display: 'flex', gap: '6px', alignItems: 'center', flexWrap: 'wrap' }}>
            <div style={{ display: 'flex', gap: '2px', background: 'rgba(255,255,255,0.04)', borderRadius: '6px', padding: '2px' }}>
              <button
                type="button"
                onClick={() => setViewMode('sheets')}
                style={{
                  padding: '4px 10px',
                  borderRadius: '4px',
                  border: 'none',
                  cursor: 'pointer',
                  fontSize: '0.78rem',
                  fontWeight: 700,
                  background: viewMode === 'sheets' ? '#6366f1' : 'transparent',
                  color: viewMode === 'sheets' ? '#fff' : 'var(--text-muted)',
                }}
              >📐 Sheets</button>
              <button
                type="button"
                onClick={() => setViewMode('cutlist')}
                style={{
                  padding: '4px 10px',
                  borderRadius: '4px',
                  border: 'none',
                  cursor: 'pointer',
                  fontSize: '0.78rem',
                  fontWeight: 700,
                  background: viewMode === 'cutlist' ? '#6366f1' : 'transparent',
                  color: viewMode === 'cutlist' ? '#fff' : 'var(--text-muted)',
                }}
              >📋 Cut List</button>
              <button
                type="button"
                onClick={() => setViewMode('grouped')}
                title="Identical parts grouped into one row with quantity"
                style={{
                  padding: '4px 10px',
                  borderRadius: '4px',
                  border: 'none',
                  cursor: 'pointer',
                  fontSize: '0.78rem',
                  fontWeight: 700,
                  background: viewMode === 'grouped' ? '#6366f1' : 'transparent',
                  color: viewMode === 'grouped' ? '#fff' : 'var(--text-muted)',
                }}
              >🔢 Grouped</button>
            </div>
            <button className="btn btn-outline btn-sm" onClick={printCutList} title="Print cut list">🖨️ Print</button>
            <button className="btn btn-outline btn-sm" onClick={exportCsv} title="Export cut list as CSV">📄 CSV</button>
            {viewMode === 'sheets' && (
              <>
                <button className="btn btn-outline btn-sm" onClick={() => setZoom((z) => Math.max(0.5, z - 0.25))} title="Zoom out (-)">−</button>
                <span style={{ fontSize: '0.78rem', fontWeight: 600, minWidth: '50px', textAlign: 'center' }}>
                  {Math.round(zoom * 100)}%
                </span>
                <button className="btn btn-outline btn-sm" onClick={() => setZoom((z) => Math.min(5, z + 0.25))} title="Zoom in (+)">+</button>
                <button className="btn btn-outline btn-sm" onClick={reset} title="Reset view (0)">⟲</button>
              </>
            )}
          </div>
        </div>
      )}

      {/* ── Color legend (skip for partCategory mode — categories self-explain) ── */}
      {colorBy !== 'partCategory' && paletteMap.size > 0 && viewMode === 'sheets' && (
        <div
          style={{
            display: 'flex',
            gap: '8px',
            flexWrap: 'wrap',
            marginBottom: '12px',
            padding: '8px 10px',
            borderRadius: '8px',
            background: 'rgba(255,255,255,0.04)',
            border: '1px solid var(--border-color)',
            fontSize: '0.74rem',
          }}
        >
          <span style={{ fontWeight: 700, color: 'var(--text-muted)' }}>🎨 Legend:</span>
          {Array.from(paletteMap.entries()).slice(0, 20).map(([key, color]) => (
            <span key={key} style={{ display: 'inline-flex', alignItems: 'center', gap: '4px' }}>
              <span style={{ width: '12px', height: '12px', background: color, borderRadius: '3px', display: 'inline-block' }} />
              {key}
            </span>
          ))}
        </div>
      )}

      {/* Category legend (always shown for partCategory) */}
      {colorBy === 'partCategory' && viewMode === 'sheets' && (
        <div
          style={{
            display: 'flex',
            gap: '8px',
            flexWrap: 'wrap',
            marginBottom: '12px',
            padding: '8px 10px',
            borderRadius: '8px',
            background: 'rgba(255,255,255,0.04)',
            border: '1px solid var(--border-color)',
            fontSize: '0.74rem',
          }}
        >
          <span style={{ fontWeight: 700, color: 'var(--text-muted)' }}>🎨 Categories:</span>
          {Array.from(new Set(layouts.flatMap((l) => l.parts.map((p) => (p.partCategory || 'PANEL').toUpperCase())))).map((cat) => {
            const c = CATEGORY_COLORS[cat] || { bg: 'rgba(99,102,241,0.30)', border: '#6366f1', text: '#fff' };
            return (
              <span key={cat} style={{ display: 'inline-flex', alignItems: 'center', gap: '4px' }}>
                <span style={{ width: '12px', height: '12px', background: c.bg, border: `1.5px solid ${c.border}`, borderRadius: '3px', display: 'inline-block' }} />
                {cat}
              </span>
            );
          })}
        </div>
      )}

      {/* ── Cut-list table view ─────────────────────────────────── */}
      {viewMode === 'cutlist' && (
        <div style={{ overflow: 'auto', maxHeight: '70vh', borderRadius: '8px', border: '1px solid var(--border-color)' }}>
          <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '0.82rem' }}>
            <thead style={{ position: 'sticky', top: 0, background: 'var(--bg-primary, #1a1a1a)' }}>
              <tr>
                {['Sheet', 'Material', 'Thk', 'Part', 'Category', 'W (mm)', 'H (mm)', 'Grain', 'EB', 'Rotated'].map((h) => (
                  <th key={h} style={{ padding: '8px 10px', textAlign: 'left', fontWeight: 700, borderBottom: '1px solid var(--border-color)' }}>{h}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {cutList.map((r, i) => (
                <tr key={i} style={{ borderBottom: '1px solid var(--border-color)' }}>
                  <td style={{ padding: '6px 10px' }}>{r.sheetIdx}</td>
                  <td style={{ padding: '6px 10px' }}>{r.material}</td>
                  <td style={{ padding: '6px 10px' }}>{r.thickness}</td>
                  <td style={{ padding: '6px 10px', fontWeight: 600 }}>{r.partName}</td>
                  <td style={{ padding: '6px 10px' }}>{r.partCategory}</td>
                  <td style={{ padding: '6px 10px', fontFamily: 'monospace' }}>{r.width}</td>
                  <td style={{ padding: '6px 10px', fontFamily: 'monospace' }}>{r.height}</td>
                  <td style={{ padding: '6px 10px' }}>{r.grain}</td>
                  <td style={{ padding: '6px 10px' }}>{r.edgeBand || '—'}</td>
                  <td style={{ padding: '6px 10px' }}>{r.rotated ? 'Yes' : '—'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {/* ── Grouped cut-list view: identical parts collapsed with QTY ── */}
      {viewMode === 'grouped' && (
        <div>
          <div style={{
            marginBottom: '10px',
            padding: '8px 12px',
            borderRadius: '8px',
            background: 'rgba(99,102,241,0.08)',
            border: '1px solid rgba(99,102,241,0.25)',
            fontSize: '0.78rem',
          }}>
            🔢 <strong>{groupedCutList.length}</strong> unique part variants ·{' '}
            <strong>{groupedCutList.reduce((s, r) => s + r.qty, 0)}</strong> pieces total ·{' '}
            grouped by part name + material + thickness + dimensions + grain + edge band
          </div>
          <div style={{ overflow: 'auto', maxHeight: '70vh', borderRadius: '8px', border: '1px solid var(--border-color)' }}>
            <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '0.85rem' }}>
              <thead style={{ position: 'sticky', top: 0, background: 'var(--bg-primary, #1a1a1a)', zIndex: 1 }}>
                <tr>
                  {['Material', 'Thk', 'Part', 'Category', 'W (mm)', 'H (mm)', 'Grain', 'EB', 'Qty'].map((h) => (
                    <th key={h} style={{
                      padding: '10px 12px',
                      textAlign: h === 'Qty' ? 'center' : 'left',
                      fontWeight: 700,
                      borderBottom: '1px solid var(--border-color)',
                    }}>{h}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {groupedCutList.map((r) => (
                  <tr key={r.key} style={{ borderBottom: '1px solid var(--border-color)' }}>
                    <td style={{ padding: '8px 12px' }}>{r.material}</td>
                    <td style={{ padding: '8px 12px', fontFamily: 'monospace' }}>{r.thickness}mm</td>
                    <td style={{ padding: '8px 12px', fontWeight: 600 }}>{r.partName}</td>
                    <td style={{ padding: '8px 12px' }}>
                      <span style={{
                        padding: '2px 8px',
                        borderRadius: '4px',
                        fontSize: '0.7rem',
                        fontWeight: 600,
                        ...(CATEGORY_COLORS[(r.partCategory || 'PANEL').toUpperCase()] && {
                          background: CATEGORY_COLORS[r.partCategory.toUpperCase()].bg,
                          border: `1px solid ${CATEGORY_COLORS[r.partCategory.toUpperCase()].border}`,
                          color: CATEGORY_COLORS[r.partCategory.toUpperCase()].text,
                        }),
                      }}>{r.partCategory}</span>
                    </td>
                    <td style={{ padding: '8px 12px', fontFamily: 'monospace' }}>{r.width}</td>
                    <td style={{ padding: '8px 12px', fontFamily: 'monospace' }}>{r.height}</td>
                    <td style={{ padding: '8px 12px' }}>
                      {r.grain !== 'NONE' && <span title={r.grain} style={{ fontSize: '1rem' }}>↕</span>}
                      {r.grain === 'NONE' && <span style={{ color: 'var(--text-muted)' }}>—</span>}
                    </td>
                    <td style={{ padding: '8px 12px' }}>{r.edgeBand || '—'}</td>
                    <td style={{
                      padding: '8px 12px',
                      textAlign: 'center',
                      fontWeight: 700,
                      fontSize: '1rem',
                      background: 'rgba(255,217,59,0.10)',
                      color: '#fbbf24',
                    }}>× {r.qty}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* ── Sheet thumbnail strip (5) ──────────────────────────── */}
      {viewMode === 'sheets' && totalSheets > 1 && (
        <div
          style={{
            display: 'flex',
            gap: '6px',
            marginBottom: '12px',
            padding: '8px',
            background: 'rgba(255,255,255,0.04)',
            borderRadius: '8px',
            border: '1px solid var(--border-color)',
            overflowX: 'auto',
          }}
        >
          {layouts.map((layout, idx) => {
            const wasteColor = layout.wastePct > 30 ? '#ff6b6b' : '#51cf66';
            return (
              <button
                key={layout.sheetId}
                type="button"
                onClick={() => scrollToSheet(layout.sheetId)}
                title={`Sheet ${idx + 1} — ${layout.materialName} ${layout.thickness}mm · ${layout.parts.length} parts · ${layout.wastePct.toFixed(1)}% waste`}
                style={{
                  flexShrink: 0,
                  width: '60px',
                  height: '78px',
                  background: 'rgba(0,0,0,0.3)',
                  border: '1px solid var(--border-color)',
                  borderRadius: '4px',
                  cursor: 'pointer',
                  position: 'relative',
                  padding: 0,
                  overflow: 'hidden',
                }}
              >
                {/* Mini sheet preview */}
                <div style={{
                  position: 'absolute',
                  top: 0, left: 0, right: 0, bottom: '14px',
                  background: 'rgba(0,0,0,0.4)',
                }}>
                  {layout.parts.map((p, pi) => {
                    const c = colorForPart(p, colorBy, paletteMap);
                    return (
                      <div key={pi} style={{
                        position: 'absolute',
                        left: `${(p.x / layout.sheetWidth) * 100}%`,
                        top: `${(p.y / layout.sheetHeight) * 100}%`,
                        width: `${(p.width / layout.sheetWidth) * 100}%`,
                        height: `${(p.height / layout.sheetHeight) * 100}%`,
                        background: c.bg,
                        border: `0.5px solid ${c.border}`,
                      }} />
                    );
                  })}
                </div>
                <div style={{
                  position: 'absolute', bottom: 0, left: 0, right: 0,
                  height: '14px',
                  fontSize: '0.6rem',
                  fontWeight: 700,
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  background: 'rgba(0,0,0,0.6)',
                  color: wasteColor,
                }}>
                  #{idx + 1} · {layout.wastePct.toFixed(0)}%
                </div>
              </button>
            );
          })}
        </div>
      )}

      {/* ── Sheet visualization ────────────────────────────────── */}
      {viewMode === 'sheets' && (
        <div
          ref={containerRef}
          style={{ overflow: 'hidden', cursor: isPanning ? 'grabbing' : 'grab' }}
          onMouseDown={onMouseDown}
          onMouseMove={onMouseMove}
          onMouseUp={onMouseUp}
          onMouseLeave={onMouseUp}
        >
          <div
            style={{
              transform: `scale(${zoom}) translate(${panOffset.x / zoom}px, ${panOffset.y / zoom}px)`,
              transformOrigin: 'top left',
              transition: isPanning ? 'none' : 'transform 0.1s ease',
            }}
          >
            {Object.entries(groups).map(([groupName, sheets]) => (
              <div key={groupName} style={{ marginBottom: '24px' }}>
                <div
                  style={{
                    fontWeight: 700,
                    fontSize: '0.95rem',
                    marginBottom: '12px',
                    padding: '8px 16px',
                    background: 'rgba(255,255,255,0.05)',
                    borderRadius: '8px',
                    borderLeft: '4px solid var(--accent)',
                  }}
                >
                  {groupName} — {sheets.length} sheet(s)
                </div>
                {sheets.map((layout, si) => {
                  const sheetArea = layout.sheetWidth * layout.sheetHeight;
                  const wastePct = sheetArea > 0 ? ((layout.wasteArea / sheetArea) * 100).toFixed(1) : '0';
                  const trim = layout.trimSize ?? 10;
                  const trimPctW = (trim / layout.sheetWidth) * 100;
                  const trimPctH = (trim / layout.sheetHeight) * 100;
                  const partSummary = summarizePartsBySheet(layout.parts);
                  return (
                    <div
                      key={layout.sheetId}
                      ref={(el) => { if (el) sheetRefs.current.set(layout.sheetId, el); }}
                      style={{ marginBottom: '20px' }}
                    >
                      <div
                        style={{
                          display: 'flex',
                          justifyContent: 'space-between',
                          marginBottom: '8px',
                          flexWrap: 'wrap',
                          gap: '8px',
                          alignItems: 'flex-start',
                        }}
                      >
                        <div>
                          <div style={{ fontWeight: 700, fontSize: '0.9rem' }}>
                            Sheet {si + 1} — {layout.sheetWidth}×{layout.sheetHeight} mm
                          </div>
                          <div className="text-muted text-sm" style={{ fontSize: '0.75rem' }}>
                            {layout.parts.length} parts · used {(layout.usedArea / 1_000_000).toFixed(2)} m² · waste {(layout.wasteArea / 1_000_000).toFixed(2)} m² ({wastePct}%)
                          </div>
                          {/* (4) Per-sheet "Side Panel × 5" badges */}
                          <div style={{ display: 'flex', flexWrap: 'wrap', gap: '4px', marginTop: '6px' }}>
                            {partSummary.map((s) => {
                              const c = colorForPart(s.sample, colorBy, paletteMap);
                              return (
                                <span key={s.name} style={{
                                  fontSize: '0.66rem',
                                  fontWeight: 600,
                                  padding: '2px 6px',
                                  borderRadius: '4px',
                                  background: c.bg,
                                  border: `1px solid ${c.border}`,
                                  color: c.text,
                                }}>
                                  {s.name} × {s.count}
                                </span>
                              );
                            })}
                          </div>
                        </div>
                        <span
                          style={{
                            padding: '4px 12px',
                            borderRadius: '999px',
                            fontSize: '0.78rem',
                            fontWeight: 600,
                            background: Number(wastePct) > 30 ? 'rgba(255,107,107,0.2)' : 'rgba(81,207,102,0.2)',
                            color: Number(wastePct) > 30 ? '#ff6b6b' : '#51cf66',
                          }}
                        >
                          {wastePct}% waste
                        </span>
                      </div>
                      <div
                        style={{
                          position: 'relative',
                          width: '100%',
                          paddingTop: `${(layout.sheetHeight / layout.sheetWidth) * 100}%`,
                          background: 'rgba(0,0,0,0.3)',
                          borderRadius: '8px',
                          border: '2px solid var(--border-color)',
                          overflow: 'hidden',
                        }}
                      >
                        {/* (10) Trim band overlay — shows the unusable saw trim */}
                        <div style={{
                          position: 'absolute',
                          top: `${trimPctH}%`,
                          left: `${trimPctW}%`,
                          right: `${trimPctW}%`,
                          bottom: `${trimPctH}%`,
                          border: '1px dashed rgba(255,107,107,0.5)',
                          pointerEvents: 'none',
                          zIndex: 0,
                        }} title={`Saw trim: ${trim}mm per side`} />

                        {/* (15) Material code stripe along the bottom */}
                        <div style={{
                          position: 'absolute',
                          bottom: '4px',
                          left: '50%',
                          transform: 'translateX(-50%)',
                          fontSize: '0.6rem',
                          fontWeight: 700,
                          color: 'rgba(255,255,255,0.45)',
                          letterSpacing: '0.5px',
                          pointerEvents: 'none',
                          zIndex: 0,
                          whiteSpace: 'nowrap',
                        }}>
                          {layout.materialCode} · {layout.materialName} · {layout.thickness}mm
                        </div>

                        {layout.parts.map((part, index) => {
                          const c = colorForPart(part, colorBy, paletteMap);
                          const ebStyle = edgeBandBorders(part);
                          // Cells smaller than ~6% of sheet width get only an emoji label
                          const widthPct = (part.width / layout.sheetWidth) * 100;
                          const heightPct = (part.height / layout.sheetHeight) * 100;
                          const showFullLabel = widthPct >= 6 && heightPct >= 4;
                          const tooltipLines = [
                            `${part.partName ?? part.partId}`,
                            `${part.width}×${part.height} mm${part.rotated ? ' (rotated)' : ''}`,
                            part.partCategory ? `Category: ${part.partCategory}` : null,
                            part.grainDirection && part.grainDirection !== 'NONE' ? `Grain: ${part.grainDirection}` : null,
                            part.edgeBandSides ? `Edge band: ${part.edgeBandSides}${part.edgeBandThickness ? ` · ${part.edgeBandThickness}mm` : ''}` : null,
                            part.configuredItemCode ? `Item: ${part.configuredItemCode}` : null,
                            part.orderNumber ? `Order: ${part.orderNumber}` : null,
                          ].filter(Boolean).join('\n');
                          return (
                            <div
                              key={`${part.partId}-${index}`}
                              title={tooltipLines}
                              style={{
                                position: 'absolute',
                                left: `${(part.x / layout.sheetWidth) * 100}%`,
                                top: `${(part.y / layout.sheetHeight) * 100}%`,
                                width: `${widthPct}%`,
                                height: `${heightPct}%`,
                                background: c.bg,
                                border: `1.5px solid ${c.border}`,
                                borderRadius: '3px',
                                display: 'flex',
                                flexDirection: 'column',
                                alignItems: 'center',
                                justifyContent: 'center',
                                overflow: 'hidden',
                                color: c.text,
                                fontWeight: 600,
                                textShadow: '0 1px 2px rgba(0,0,0,0.5)',
                                zIndex: 1,
                                ...ebStyle,
                              }}
                            >
                              <GrainArrow grain={part.grainDirection} rotated={part.rotated} />
                              {showFullLabel ? (
                                <>
                                  <span style={{
                                    fontSize: '0.66rem',
                                    overflow: 'hidden',
                                    textOverflow: 'ellipsis',
                                    whiteSpace: 'nowrap',
                                    padding: '0 4px',
                                    maxWidth: '95%',
                                  }}>
                                    {part.partName ?? part.partId}
                                  </span>
                                  {/* (1) Dimensions on every part */}
                                  <span style={{
                                    fontSize: '0.58rem',
                                    opacity: 0.85,
                                    fontFamily: 'monospace',
                                  }}>
                                    {part.width}×{part.height}
                                  </span>
                                </>
                              ) : (
                                <span style={{ fontSize: '0.55rem', padding: '0 2px' }}>
                                  {(part.partName ?? '').slice(0, 3)}
                                </span>
                              )}
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  );
                })}
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Footer keyboard hint */}
      {viewMode === 'sheets' && (
        <div style={{ marginTop: '8px', fontSize: '0.68rem', color: 'var(--text-muted)', textAlign: 'center' }}>
          💡 Scroll to zoom · Drag to pan · <kbd>+</kbd>/<kbd>−</kbd> to zoom · <kbd>0</kbd> to reset
        </div>
      )}
    </div>
  );
}
