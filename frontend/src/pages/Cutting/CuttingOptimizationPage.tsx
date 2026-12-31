import { useEffect, useState, useRef, useCallback } from 'react';
import { useTranslation } from 'react-i18next';
import { useSearchParams } from 'react-router-dom';
import toast from 'react-hot-toast';
import { planningApi } from '../../api/planning';
import { productConfigApi } from '../../api/productConfig';
import api from '../../api/client';
import { ConfirmModal } from '../../components/ConfirmModal';
import { SkeletonTable, SkeletonCard } from '../../components/Skeleton';
import '../../components/Skeleton.css';
import '../ProductConfig/ProductConfig.css';

interface SheetLayout {
  sheetId: string;
  materialId: string;
  materialName: string;
  materialCode: string;
  imagePath?: string;
  thickness: number;
  sheetWidth: number;
  sheetHeight: number;
  usedArea: number;
  wasteArea: number;
  wastePct: number;
  costPerSheet?: number;
  totalCost?: number;
  unplacedCount?: number;
  parts: Array<{
    partId: string;
    partName: string;
    orderNumber?: string;
    configuredItemCode?: string;
    color?: string;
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
  }>;
}

interface OrderSelection {
  orderId: string;
  orderNumber: string;
  clientName: string;
  items: Array<{
    configuredItemId: string;
    code: string;
    modelName: string;
    maxQty: number;
    selectedQty: number;
    selected: boolean;
  }>;
}

const COLORS = [
  '#4f8cff', '#ff6b6b', '#51cf66', '#ffd43b', '#cc5de8',
  '#20c997', '#ff922b', '#748ffc', '#f06595', '#22b8cf',
  '#a9e34b', '#fab005', '#845ef7', '#ff8787', '#3bc9db',
];

const getLayoutFingerprint = (layout: SheetLayout, materialKey: string): string => {
  const sortedParts = [...layout.parts].sort((a, b) => {
    if (a.x !== b.x) return a.x - b.x;
    if (a.y !== b.y) return a.y - b.y;
    if (a.width !== b.width) return a.width - b.width;
    return a.height - b.height;
  });

  const partsFingerprint = sortedParts
    .map(p => `${p.partName}:${p.x}:${p.y}:${p.width}:${p.height}:${p.rotated ? 1 : 0}`)
    .join('|');

  return `${materialKey}:${layout.sheetWidth}x${layout.sheetHeight}:${partsFingerprint}`;
};

const groupSheetsInMaterial = (materialKey: string, sheets: SheetLayout[]) => {
  const grouped: Array<{
    layout: SheetLayout;
    indices: number[];
    count: number;
  }> = [];

  sheets.forEach((layout, index) => {
    const fp = getLayoutFingerprint(layout, materialKey);
    const existing = grouped.find(g => getLayoutFingerprint(g.layout, materialKey) === fp);
    if (existing) {
      existing.indices.push(index + 1);
      existing.count++;
    } else {
      grouped.push({
        layout,
        indices: [index + 1],
        count: 1,
      });
    }
  });

  return grouped;
};

export default function CuttingOptimizationPage() {
  const { t } = useTranslation();
  const [searchParams] = useSearchParams();
  const [orders, setOrders] = useState<any[]>([]);
  const [layouts, setLayouts] = useState<SheetLayout[]>([]);
  const [running, setRunning] = useState(false);
  const [showCutList, setShowCutList] = useState(false);
  const [loading, setLoading] = useState(true);
  const [dryRunLoading, setDryRunLoading] = useState(false);
  const [dryRunResults, setDryRunResults] = useState<any[]>([]);

  const API_BASE = api.defaults.baseURL?.replace('/api/v1', '') || '';
  const resolveImage = (path?: string) => (path ? (path.startsWith('http') ? path : `${API_BASE}${path}`) : '');

  // ── Single-order mode ──────────────────────────────
  const [orderId, setOrderId] = useState('');

  // ── Batch mode ─────────────────────────────────────
  const [batchMode, setBatchMode] = useState(false);
  const [batchSelections, setBatchSelections] = useState<OrderSelection[]>([]);
  const [addingOrderId, setAddingOrderId] = useState('');
  const [loadingItems, setLoadingItems] = useState(false);

  // ── Zoom & Pan state (Enhancement 11) ──────────────
  const [zoom, setZoom] = useState(1);
  const [panOffset, setPanOffset] = useState({ x: 0, y: 0 });
  const [isPanning, setIsPanning] = useState(false);
  const panStart = useRef({ x: 0, y: 0 });
  const panOffsetStart = useRef({ x: 0, y: 0 });

  // ── Layout selector & deduplication state ──────────
  const [selectedSheetKey, setSelectedSheetKey] = useState<string>('all');

  // Reset selected layout when layouts change
  useEffect(() => {
    setSelectedSheetKey('all');
  }, [layouts]);

  // ── Fullscreen modal state ─────────────────────────
  const [fullscreenLayoutFp, setFullscreenLayoutFp] = useState<string | null>(null);

  // ── History panel (Enhancement 7) ──────────────────
  const [showHistory, setShowHistory] = useState(false);
  const [historyLoading, setHistoryLoading] = useState(false);

  // ── Confirm modal (Enhancement 15) ─────────────────
  const [confirmModal, setConfirmModal] = useState<{ open: boolean; message: string; onConfirm: () => void }>({
    open: false, message: '', onConfirm: () => {},
  });

  useEffect(() => {
    setLoading(true);
    api.get('/orders')
      .then(res => {
        const data = res.data?.data || res.data || [];
        setOrders(data);
      })
      .catch((err) => {
        toast.error(err.response?.data?.message || t('cutting.failedLoadOrders', 'Failed to load orders'));
      })
      .finally(() => setLoading(false));
  }, []);

  // Pre-select the order when navigating here from PCO post (Milestone 2).
  useEffect(() => {
    const preselectedOrderId = searchParams.get('orderId');
    if (!preselectedOrderId || loading || orders.length === 0) return;
    if (orders.some((o: any) => o.id === preselectedOrderId)) {
      setBatchMode(false);
      setOrderId(preselectedOrderId);
    }
  }, [searchParams, orders, loading]);

  // ── Add order to batch ─────────────────────────────
  const addOrderToBatch = async () => {
    if (!addingOrderId) return;
    if (batchSelections.some(s => s.orderId === addingOrderId)) {
      toast.error('Order already added');
      return;
    }

    setLoadingItems(true);
    try {
      const order = orders.find(o => o.id === addingOrderId);
      const { data: configuredItems } = await productConfigApi.listConfiguredItems(addingOrderId);

      const items = (configuredItems || []).map((ci: any) => ({
        configuredItemId: ci.id,
        code: ci.generatedCode || ci.id.slice(0, 8),
        modelName: ci.model?.name || 'Unknown',
        maxQty: ci.quantity || 1,
        selectedQty: ci.quantity || 1,
        selected: true,
      }));

      if (items.length === 0) {
        toast.error('No configured items found for this order');
        setLoadingItems(false);
        return;
      }

      setBatchSelections(prev => [...prev, {
        orderId: addingOrderId,
        orderNumber: order?.orderNumber || addingOrderId.slice(0, 8),
        clientName: order?.clientName || '—',
        items,
      }]);
      setAddingOrderId('');
    } catch (err) {
      toast.error('Failed to load items');
    } finally {
      setLoadingItems(false);
    }
  };

  const removeOrderFromBatch = (oid: string) => {
    setConfirmModal({
      open: true,
      message: t('cutting.confirmRemoveOrder', 'Remove this order from the batch?'),
      onConfirm: () => {
        setBatchSelections(prev => prev.filter(s => s.orderId !== oid));
        setConfirmModal(prev => ({ ...prev, open: false }));
      },
    });
  };

  const toggleItem = (orderIdx: number, itemIdx: number) => {
    setBatchSelections(prev => {
      const copy = [...prev];
      const items = [...copy[orderIdx].items];
      items[itemIdx] = { ...items[itemIdx], selected: !items[itemIdx].selected };
      copy[orderIdx] = { ...copy[orderIdx], items };
      return copy;
    });
  };

  const updateItemQty = (orderIdx: number, itemIdx: number, qty: number) => {
    setBatchSelections(prev => {
      const copy = [...prev];
      const items = [...copy[orderIdx].items];
      items[itemIdx] = { ...items[itemIdx], selectedQty: Math.max(1, Math.min(qty, items[itemIdx].maxQty)) };
      copy[orderIdx] = { ...copy[orderIdx], items };
      return copy;
    });
  };

  // ── Run single order ───────────────────────────────
  const generateSingle = async () => {
    if (!orderId) return toast.error('Please select an order');
    setRunning(true);
    try {
      const { data } = await planningApi.generateCutting(orderId, selectedMachine || undefined);
      setLayouts(data);
      setSelectedBatchId(data[0]?.sheetId || '');
      refreshRecentBatches();
      setZoom(1);
      setPanOffset({ x: 0, y: 0 });
      toast.success(`Optimization complete — ${data.length} sheet(s)`);
    } catch (error: any) {
      toast.error(error.response?.data?.message || 'Optimization failed');
    } finally {
      setRunning(false);
    }
  };

  // ── Run batch ──────────────────────────────────────
  const generateBatch = async () => {
    const selections = batchSelections
      .map(sel => ({
        orderId: sel.orderId,
        items: sel.items
          .filter(i => i.selected)
          .map(i => ({ configuredItemId: i.configuredItemId, quantity: i.selectedQty })),
      }))
      .filter(sel => sel.items.length > 0);

    if (selections.length === 0) {
      toast.error('No items selected for nesting');
      return;
    }

    setRunning(true);
    try {
      const { data } = await planningApi.batchOptimize(selections, selectedMachine || undefined);
      setLayouts(data);
      setSelectedBatchId(data[0]?.sheetId || '');
      refreshRecentBatches();
      setZoom(1);
      setPanOffset({ x: 0, y: 0 });
      const totalParts = data.reduce((s: number, l: any) => s + l.parts.length, 0);
      toast.success(`Batch nesting complete — ${data.length} sheet(s), ${totalParts} parts`);
    } catch (error: any) {
      toast.error(error.response?.data?.message || 'Batch optimization failed');
    } finally {
      setRunning(false);
    }
  };

  // ── Dry-run preview (batch mode) ───────────────────
  const runDryRun = async () => {
    const selections = batchSelections
      .map(sel => ({
        orderId: sel.orderId,
        items: sel.items
          .filter(i => i.selected)
          .map(i => ({ configuredItemId: i.configuredItemId, quantity: i.selectedQty })),
      }))
      .filter(sel => sel.items.length > 0);

    if (selections.length === 0) {
      toast.error('No items selected for preview');
      return;
    }

    setDryRunLoading(true);
    try {
      const bomRows: any[] = [];
      for (const sel of selections) {
        for (const item of sel.items) {
          const { data: rows } = await planningApi.generateBom(item.configuredItemId);
          for (const row of rows || []) {
            if (!row.materialId || row.width <= 0 || row.height <= 0 || row.quantity <= 0) continue;
            bomRows.push({
              ...row,
              quantity: (row.quantity || 1) * (item.quantity || 1),
            });
          }
        }
      }
      if (bomRows.length === 0) {
        toast.error('No cuttable parts found for preview');
        setDryRunResults([]);
        return;
      }
      const { data } = await planningApi.dryRunCutting(bomRows, selectedMachine || undefined);
      setDryRunResults(data || []);
      toast.success(`Preview ready — ${(data || []).length} material group(s)`);
    } catch (error: any) {
      toast.error(error.response?.data?.message || 'Dry-run preview failed');
    } finally {
      setDryRunLoading(false);
    }
  };

  // ── Computed stats ─────────────────────────────────
  const groups = layouts.reduce((acc, layout) => {
    const key = `${layout.materialName} (${layout.thickness}mm)`;
    if (!acc[key]) acc[key] = [];
    acc[key].push(layout);
    return acc;
  }, {} as Record<string, SheetLayout[]>);

  const totalSheets = layouts.length;
  const totalUsed = layouts.reduce((s, l) => s + l.usedArea, 0);
  const totalArea = layouts.reduce((s, l) => s + l.sheetWidth * l.sheetHeight, 0);
  const totalWaste = totalArea - totalUsed;
  const avgWaste = totalArea > 0 ? (totalWaste / totalArea * 100).toFixed(1) : '0';
  const totalParts = layouts.reduce((s, l) => s + l.parts.length, 0);
  const totalCost = layouts.reduce((s, l) => s + (l.totalCost || 0), 0);

  // Enhancement 6: Edge banding column data
  const cutList = layouts.flatMap((layout, si) =>
    layout.parts.map(p => ({
      sheet: si + 1,
      material: layout.materialName,
      thickness: layout.thickness,
      configuredItemCode: (p as any).configuredItemCode || '',
      color: (p as any).color || '',
      orderNumber: (p as any).orderNumber || '—',
      partName: p.partName,
      width: p.rotated ? p.height : p.width,
      height: p.rotated ? p.width : p.height,
      rotated: p.rotated,
      grainDirection: (p as any).grainDirection || '',
      edgeBandSides: (p as any).edgeBandSides || (p as any).edgeBand || '',
      edgeBandThickness: (p as any).edgeBandThickness || 0,
    }))
  );

  const totalSelectedItems = batchSelections.reduce(
    (sum, sel) => sum + sel.items.filter(i => i.selected).reduce((s, i) => s + i.selectedQty, 0), 0
  );

  // ── Available orders for dropdown (exclude already added) ──
  const availableOrders = orders.filter(o => !batchSelections.some(s => s.orderId === o.id));

  // ── SCM Gabbiani export state ─────────────────────────────
  const [machines, setMachines] = useState<any[]>([]);
  const [selectedMachine, setSelectedMachine] = useState('');
  const [recentBatches, setRecentBatches] = useState<any[]>([]);
  const [selectedBatchId, setSelectedBatchId] = useState('');
  const refreshRecentBatches = () => {
    planningApi.listCuttingBatches().then((r: any) => setRecentBatches(r.data || [])).catch(() => {});
  };
  useEffect(() => {
    planningApi.listMachines().then((r: any) => setMachines(r.data || [])).catch(() => {});
    refreshRecentBatches();
  }, []);
  const downloadGabbiani = async () => {
    if (!selectedBatchId) return toast.error('Pick a batch first');
    try {
      const res = await api.get(`/cutting/export/gabbiani/${selectedBatchId}`, { responseType: 'blob' });
      const blob = new Blob([res.data], { type: 'text/csv;charset=utf-8' });
      const url = window.URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `gabbiani-${selectedBatchId}.csv`;
      a.click();
      window.URL.revokeObjectURL(url);
    } catch (err: any) {
      toast.error(err.response?.data?.message || 'Export failed');
    }
  };

  // ── Load history batch (Enhancement 7) ─────────────
  const loadHistoryBatch = async (batchId: string) => {
    setHistoryLoading(true);
    try {
      const { data } = await planningApi.getCuttingBatch(batchId);
      const batchLayouts = data.layouts || data;
      setLayouts(Array.isArray(batchLayouts) ? batchLayouts : []);
      setSelectedBatchId(batchId);
      setShowHistory(false);
      setZoom(1);
      setPanOffset({ x: 0, y: 0 });
      toast.success(t('cutting.batchLoaded', 'Batch loaded from history'));
    } catch (err: any) {
      toast.error(err.response?.data?.message || 'Failed to load batch');
    } finally {
      setHistoryLoading(false);
    }
  };

  // ── Color legend for batch mode (Enhancement 13) ───
  const orderColorMap = (() => {
    if (!batchMode || layouts.length === 0) return [];
    const seen = new Map<string, { orderNumber: string; clientName: string; color: string }>();
    let colorIdx = 0;
    for (const layout of layouts) {
      for (const part of layout.parts) {
        const orderNum = (part as any).orderNumber || '—';
        if (!seen.has(orderNum)) {
          const clientName = batchSelections.find(s => s.orderNumber === orderNum)?.clientName || '';
          seen.set(orderNum, { orderNumber: orderNum, clientName, color: COLORS[colorIdx % COLORS.length] });
          colorIdx++;
        }
      }
    }
    return Array.from(seen.values());
  })();

  // ── Zoom/Pan handlers (Enhancement 11) ─────────────
  const handleWheel = useCallback((e: React.WheelEvent) => {
    e.preventDefault();
    const delta = e.deltaY > 0 ? -0.1 : 0.1;
    setZoom(z => Math.max(0.5, Math.min(5, z + delta)));
  }, []);

  const handleMouseDown = useCallback((e: React.MouseEvent) => {
    if (e.button !== 0) return;
    setIsPanning(true);
    panStart.current = { x: e.clientX, y: e.clientY };
    panOffsetStart.current = { ...panOffset };
  }, [panOffset]);

  const handleMouseMove = useCallback((e: React.MouseEvent) => {
    if (!isPanning) return;
    const dx = e.clientX - panStart.current.x;
    const dy = e.clientY - panStart.current.y;
    setPanOffset({ x: panOffsetStart.current.x + dx, y: panOffsetStart.current.y + dy });
  }, [isPanning]);

  const handleMouseUp = useCallback(() => {
    setIsPanning(false);
  }, []);

  const resetView = () => {
    setZoom(1);
    setPanOffset({ x: 0, y: 0 });
  };

  // ── Grain direction arrow helper (Enhancement 12) ──
  const GrainArrow = ({ grain, rotated }: { grain?: string; rotated: boolean }) => {
    if (!grain || grain === 'NONE') return null;
    // LENGTH = grain runs along the longer dimension (width in standard orientation)
    // WIDTH = grain runs along the shorter dimension (height in standard orientation)
    let rotation = 0;
    if (grain === 'LENGTH') rotation = rotated ? 90 : 0;
    else if (grain === 'WIDTH') rotation = rotated ? 0 : 90;
    return (
      <span style={{
        position: 'absolute', top: '2px', right: '2px',
        fontSize: '0.6rem', opacity: 0.8,
        transform: `rotate(${rotation}deg)`,
        lineHeight: 1,
      }} title={`Grain: ${grain}`}>
        ↕
      </span>
    );
  };

  // ── Edge band indicator helper (Enhancement 6 visual) ──
  const getEdgeBandBorders = (part: any) => {
    const sides = (part.edgeBandSides || part.edgeBand || '').toUpperCase();
    const thick = part.edgeBandThickness || 0;
    if (!sides || thick === 0) return {};
    const ebColor = '#ffd43b';
    const ebWidth = '2px';
    const style: React.CSSProperties = {};
    if (sides === 'ALL' || sides === 'LW') {
      style.outline = `${ebWidth} solid ${ebColor}`;
      style.outlineOffset = '-2px';
    } else {
      if (sides.includes('L') || sides === 'L2') {
        style.borderLeft = `${ebWidth} solid ${ebColor}`;
        style.borderRight = `${ebWidth} solid ${ebColor}`;
      }
      if (sides === 'L1') {
        style.borderLeft = `${ebWidth} solid ${ebColor}`;
      }
      if (sides.includes('W') || sides === 'W2') {
        style.borderTop = `${ebWidth} solid ${ebColor}`;
        style.borderBottom = `${ebWidth} solid ${ebColor}`;
      }
      if (sides === 'W1') {
        style.borderTop = `${ebWidth} solid ${ebColor}`;
      }
    }
    return style;
  };

  return (
    <div className="pc-page">
      <div className="pc-header">
        <div>
          <h1>🪚 {t('cutting.title', 'Cutting Optimization')}</h1>
          <p className="text-muted">{t('cutting.desc', 'Nest parts into sheets grouped by material & thickness')}</p>
        </div>
        <div style={{ display: 'flex', gap: '8px', alignItems: 'center', flexWrap: 'wrap' }}>
          <select
            className="select"
            value={selectedMachine}
            onChange={(e) => setSelectedMachine(e.target.value)}
            title="Pick a machine to apply its kerf, trim and max cut length"
            style={{ minWidth: '180px', fontSize: '0.82rem' }}
          >
            <option value="">{t('cutting.defaultKerf', 'Default kerf')}</option>
            {machines.map((m: any) => (
              <option key={m.id} value={m.id}>
                {m.name || m.code}
                {m.metadata?.kerfMm != null ? ` · kerf ${m.metadata.kerfMm}mm` : ''}
                {m.metadata?.trimMm != null ? ` · trim ${m.metadata.trimMm}mm` : ''}
                {m.metadata?.maxCutLengthMm > 0 ? ` · max ${m.metadata.maxCutLengthMm}mm` : ''}
              </option>
            ))}
          </select>
          {selectedMachine && (() => {
            const m = machines.find((x: any) => x.id === selectedMachine);
            if (!m) return null;
            return (
              <span className="text-muted text-sm" style={{ whiteSpace: 'nowrap' }}>
                {m.metadata?.kerfMm != null ? `Kerf ${m.metadata.kerfMm}mm` : ''}
                {m.metadata?.trimMm != null ? ` · Trim ${m.metadata.trimMm}mm` : ''}
                {m.metadata?.maxCutLengthMm > 0 ? ` · Max ${m.metadata.maxCutLengthMm}mm` : ''}
              </span>
            );
          })()}
          <button
            className={`btn ${!batchMode ? 'btn-primary' : 'btn-outline'}`}
            onClick={() => { setBatchMode(false); setLayouts([]); setSelectedBatchId(''); }}
          >
            {t('cutting.singleOrder', 'Single Order')}
          </button>
          <button
            className={`btn ${batchMode ? 'btn-primary' : 'btn-outline'}`}
            onClick={() => { setBatchMode(true); setLayouts([]); setSelectedBatchId(''); }}
          >
            📦 {t('cutting.batchNest', 'Batch Nest')}
          </button>
          <button
            className={`btn ${showHistory ? 'btn-primary' : 'btn-outline'}`}
            onClick={() => setShowHistory(!showHistory)}
          >
            📜 {t('cutting.history', 'History')}
          </button>
        </div>
      </div>

      {/* Loading skeleton */}
      {loading && <SkeletonCard />}

      {/* ═══ SINGLE ORDER MODE ═══════════════════════════ */}
      {!loading && !batchMode && (
        <div className="pc-card" style={{ display: 'flex', gap: '12px', alignItems: 'flex-end', flexWrap: 'wrap' }}>
          <div style={{ flex: 1, minWidth: '300px' }}>
            <label htmlFor="cutting-order-select" style={{ display: 'block', marginBottom: '6px', fontWeight: 600, fontSize: '0.85rem' }}>{t('cutting.selectOrder', 'Select Order')}</label>
            <select id="cutting-order-select" className="select" value={orderId} onChange={e => setOrderId(e.target.value)} style={{ width: '100%' }}>
              <option value="">-- {t('cutting.chooseOrder', 'Choose Order')} --</option>
              {orders.map((o: any) => (
                <option key={o.id} value={o.id}>{o.orderNumber} — {o.clientName} ({o.status})</option>
              ))}
            </select>
          </div>
          <button className="btn btn-primary" onClick={generateSingle} disabled={!orderId || running} style={{ height: '42px', minWidth: '200px' }}>
            {running ? '⏳ ' + t('cutting.running', 'Running...') : '🪚 ' + t('cutting.runOptimization', 'Run Optimization')}
          </button>
        </div>
      )}

      {/* ═══ BATCH MODE ══════════════════════════════════ */}
      {!loading && batchMode && (
        <>
          <div className="pc-card" style={{ display: 'flex', gap: '12px', alignItems: 'flex-end', flexWrap: 'wrap' }}>
            <div style={{ flex: 1, minWidth: '300px' }}>
              <label htmlFor="batch-order-select" style={{ display: 'block', marginBottom: '6px', fontWeight: 600, fontSize: '0.85rem' }}>{t('cutting.addOrderToBatch', 'Add Order to Batch')}</label>
              <select id="batch-order-select" className="select" value={addingOrderId} onChange={e => setAddingOrderId(e.target.value)} style={{ width: '100%' }}>
                <option value="">-- {t('cutting.chooseOrder', 'Choose Order')} --</option>
                {availableOrders.map((o: any) => (
                  <option key={o.id} value={o.id}>{o.orderNumber} — {o.clientName} ({o.status})</option>
                ))}
              </select>
            </div>
            <button className="btn btn-outline" onClick={addOrderToBatch} disabled={!addingOrderId || loadingItems} style={{ height: '42px' }}>
              {loadingItems ? '⏳ ' + t('common.loading') : '+ ' + t('cutting.addOrder', 'Add Order')}
            </button>
            <button
              className="btn btn-outline"
              onClick={runDryRun}
              disabled={batchSelections.length === 0 || dryRunLoading || running}
              style={{ height: '42px', minWidth: '180px' }}
            >
              {dryRunLoading ? '⏳ ' + t('common.loading') : `🔍 ${t('cutting.previewSheets', 'Preview Sheets')}`}
            </button>
            <button
              className="btn btn-primary"
              onClick={generateBatch}
              disabled={batchSelections.length === 0 || running}
              style={{ height: '42px', minWidth: '220px' }}
            >
              {running ? '⏳ ' + t('cutting.running', 'Running...') : `🪚 ${t('cutting.runBatchNest', 'Run Batch Nest')} (${totalSelectedItems} items)`}
            </button>
          </div>

          {batchSelections.length > 0 && (
            <div className="pc-card" style={{ marginTop: '12px' }}>
              <h3 style={{ marginBottom: '16px' }}>📦 {t('cutting.selectedOrders', 'Selected Orders & Items')}</h3>
              {batchSelections.map((sel, oi) => (
                <div key={sel.orderId} style={{
                  marginBottom: '16px', padding: '12px', borderRadius: '8px',
                  background: 'rgba(255,255,255,0.03)', border: '1px solid var(--border-color)',
                }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '10px' }}>
                    <div>
                      <span style={{ fontWeight: 700, fontSize: '1rem' }}>{sel.orderNumber}</span>
                      <span className="text-muted" style={{ marginLeft: '8px' }}>{sel.clientName}</span>
                      <span className="text-muted text-sm" style={{ marginLeft: '8px' }}>
                        ({sel.items.filter(i => i.selected).length}/{sel.items.length} items)
                      </span>
                    </div>
                    <button className="btn btn-ghost btn-sm" onClick={() => removeOrderFromBatch(sel.orderId)} style={{ color: '#ff6b6b' }}>✕ {t('common.delete', 'Remove')}</button>
                  </div>
                  <div className="pc-table-wrap">
                    <table className="pc-table" style={{ fontSize: '0.85rem' }}>
                      <thead>
                        <tr>
                          <th style={{ width: '40px' }}>✓</th>
                          <th>{t('cutting.itemCode', 'Item Code')}</th>
                          <th>{t('cutting.model', 'Model')}</th>
                          <th style={{ width: '100px' }}>{t('cutting.maxQty', 'Max Qty')}</th>
                          <th style={{ width: '120px' }}>{t('cutting.nestQty', 'Nest Qty')}</th>
                        </tr>
                      </thead>
                      <tbody>
                        {sel.items.map((item, ii) => (
                          <tr key={item.configuredItemId} style={{ opacity: item.selected ? 1 : 0.4 }}>
                            <td>
                              <input type="checkbox" checked={item.selected} onChange={() => toggleItem(oi, ii)} />
                            </td>
                            <td style={{ fontWeight: 600, fontFamily: 'monospace' }}>{item.code}</td>
                            <td>{item.modelName}</td>
                            <td className="font-mono">{item.maxQty}</td>
                            <td>
                              <input
                                type="number"
                                className="input"
                                min={1}
                                max={item.maxQty}
                                value={item.selectedQty}
                                onChange={e => updateItemQty(oi, ii, Number(e.target.value))}
                                disabled={!item.selected}
                                style={{ width: '80px', height: '32px', padding: '4px 8px' }}
                              />
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              ))}
            </div>
          )}

          {/* ── Dry-run preview results ── */}
          {dryRunResults.length > 0 && (
            <div className="pc-card" style={{ marginTop: '12px' }}>
              <h3 style={{ marginBottom: '12px' }}>🔍 {t('cutting.previewSheets', 'Preview Sheets')} — {t('cutting.estimates', 'Estimates')}</h3>
              <div className="pc-table-wrap">
                <table className="pc-table" style={{ fontSize: '0.85rem' }}>
                  <thead>
                    <tr>
                      <th>{t('cutting.material', 'Material')}</th>
                      <th>{t('cutting.thickness', 'Thickness')}</th>
                      <th>{t('cutting.sheetSize', 'Sheet Size')}</th>
                      <th>{t('cutting.sheetCount', 'Sheets')}</th>
                      <th>{t('cutting.partsNested', 'Parts')}</th>
                      <th>{t('cutting.waste', 'Waste')}</th>
                      <th>{t('cutting.costPerSheet', 'Cost/Sheet')}</th>
                      <th>{t('cutting.totalCost', 'Total Cost')}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {dryRunResults.map((r, idx) => (
                      <tr key={idx}>
                        <td><strong>{r.materialName}</strong><br /><span className="text-muted text-sm">{r.materialCode}</span></td>
                        <td>{r.thickness} mm</td>
                        <td>{r.sheetWidth} × {r.sheetHeight} mm</td>
                        <td>{r.sheetCount}</td>
                        <td>{r.totalPartsNested}</td>
                        <td>{r.wastePct?.toFixed?.(1) ?? r.wastePct}%</td>
                        <td>{Number(r.costPerSheet || 0).toFixed(2)}</td>
                        <td><strong>{Number(r.totalSheetCost || 0).toFixed(2)}</strong></td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </>
      )}

      {/* ═══ HISTORY PANEL (Enhancement 7) ═══════════════ */}
      {showHistory && (
        <div className="pc-card" style={{ marginTop: '12px' }}>
          <h3 style={{ marginBottom: '12px' }}>📜 {t('cutting.optimizationHistory', 'Optimization History')}</h3>
          {recentBatches.length === 0 ? (
            <div className="text-muted" style={{ padding: '12px' }}>{t('cutting.noHistory', 'No recent batches found.')}</div>
          ) : (
            <div className="pc-table-wrap">
              <table className="pc-table" style={{ fontSize: '0.82rem' }}>
                <thead>
                  <tr>
                    <th>{t('cutting.date', 'Date')}</th>
                    <th>{t('cutting.material', 'Material')}</th>
                    <th>{t('cutting.sheetSize', 'Sheet Size')}</th>
                    <th>{t('cutting.order', 'Order')}</th>
                    <th>{t('cutting.parts', 'Parts')}</th>
                    <th></th>
                  </tr>
                </thead>
                <tbody>
                  {recentBatches.map((b: any) => (
                    <tr key={b.id}>
                      <td>{new Date(b.createdAt).toLocaleString()}</td>
                      <td>{b.material?.name || b.material?.code || '—'}</td>
                      <td className="font-mono">{b.sheetWidth}×{b.sheetHeight}</td>
                      <td style={{ fontFamily: 'monospace', fontWeight: 600 }}>{b.order?.orderNumber || '—'}</td>
                      <td className="font-mono">{b.partCount ?? '—'}</td>
                      <td>
                        <button
                          className="btn btn-outline btn-sm"
                          onClick={() => loadHistoryBatch(b.id)}
                          disabled={historyLoading}
                        >
                          {historyLoading ? '⏳' : '📂 ' + t('cutting.load', 'Load')}
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {/* Toggle cut list + zoom controls */}
      {layouts.length > 0 && (
        <div style={{ marginTop: '12px', display: 'flex', gap: '8px', flexWrap: 'wrap', alignItems: 'center' }}>
          <button className={`btn ${!showCutList ? 'btn-primary' : 'btn-outline'}`} onClick={() => setShowCutList(false)}>📐 {t('cutting.sheetView', 'Sheet View')}</button>
          <button className={`btn ${showCutList ? 'btn-primary' : 'btn-outline'}`} onClick={() => setShowCutList(true)}>📋 {t('cutting.cutList', 'Cut List')}</button>
          {cutList.length > 0 && (
            <>
              <button className="btn btn-outline" onClick={() => {
                const headers = ['Sheet #', batchMode ? 'Order' : '', 'Item', 'Material', 'Color', 'Thickness', 'Part Name', 'Width (mm)', 'Height (mm)', 'Grain', 'Edge Band Sides', 'EB Thickness', 'Rotated'].filter(Boolean);
                const rows = cutList.map(row => [
                  row.sheet,
                  ...(batchMode ? [row.orderNumber] : []),
                  row.configuredItemCode || '—',
                  row.material,
                  row.color || '—',
                  row.thickness,
                  row.partName,
                  row.width,
                  row.height,
                  row.grainDirection || '—',
                  row.edgeBandSides || '—',
                  row.edgeBandThickness || '—',
                  row.rotated ? 'Yes' : 'No',
                ]);
                const html = `<!DOCTYPE html><html><head><title>Cut List</title><style>
                  body { font-family: Arial, sans-serif; margin: 20px; background: #fff; color: #000; }
                  h1 { font-size: 18px; margin-bottom: 4px; }
                  .meta { font-size: 12px; color: #666; margin-bottom: 16px; }
                  table { border-collapse: collapse; width: 100%; font-size: 12px; }
                  th, td { border: 1px solid #ccc; padding: 6px 10px; text-align: left; }
                  th { background: #f5f5f5; font-weight: 700; }
                  tr:nth-child(even) { background: #fafafa; }
                  @media print { body { margin: 0; } }
                </style></head><body>
                  <h1>🪚 Cut List</h1>
                  <div class="meta">${cutList.length} pieces • ${totalSheets} sheets • Generated ${new Date().toLocaleString()}</div>
                  <table><thead><tr>${headers.map(h => `<th>${h}</th>`).join('')}</tr></thead>
                  <tbody>${rows.map(r => `<tr>${r.map(c => `<td>${c}</td>`).join('')}</tr>`).join('')}</tbody></table>
                </body></html>`;
                const w = window.open('', '_blank');
                if (w) { w.document.write(html); w.document.close(); w.print(); }
              }} title="Print cut list">
                🖨️ {t('cutting.print', 'Print')}
              </button>
              <button className="btn btn-outline" onClick={() => {
                const headers = ['Sheet #', ...(batchMode ? ['Order'] : []), 'Item', 'Material', 'Color', 'Thickness', 'Part Name', 'Width (mm)', 'Height (mm)', 'Grain', 'Edge Band Sides', 'EB Thickness (mm)', 'Rotated'];
                const rows = cutList.map(row => [
                  row.sheet,
                  ...(batchMode ? [row.orderNumber] : []),
                  row.configuredItemCode || '',
                  row.material,
                  row.color || '',
                  row.thickness,
                  row.partName,
                  row.width,
                  row.height,
                  row.grainDirection || '',
                  row.edgeBandSides || '',
                  row.edgeBandThickness || '',
                  row.rotated ? 'Yes' : 'No',
                ]);
                const csv = [headers.join(','), ...rows.map(r => r.map(c => `"${c}"`).join(','))].join('\n');
                const blob = new Blob(['\uFEFF' + csv], { type: 'text/csv;charset=utf-8' });
                const url = URL.createObjectURL(blob);
                const a = document.createElement('a');
                a.href = url; a.download = `cut-list-${new Date().toISOString().slice(0,10)}.csv`;
                a.click(); URL.revokeObjectURL(url);
              }} title="Export cut list as CSV">
                📄 {t('cutting.exportCsv', 'Export CSV')}
              </button>
            </>
          )}
          {/* Enhancement 11: Zoom controls */}
          {!showCutList && (
            <div style={{ marginLeft: 'auto', display: 'flex', gap: '6px', alignItems: 'center' }}>
              <button className="btn btn-outline btn-sm" onClick={() => setZoom(z => Math.max(0.5, z - 0.25))} title="Zoom out">−</button>
              <span style={{ fontSize: '0.78rem', fontWeight: 600, minWidth: '50px', textAlign: 'center' }}>{Math.round(zoom * 100)}%</span>
              <button className="btn btn-outline btn-sm" onClick={() => setZoom(z => Math.min(5, z + 0.25))} title="Zoom in">+</button>
              <button className="btn btn-outline btn-sm" onClick={resetView} title="Reset view">⟲</button>
            </div>
          )}
        </div>
      )}

      {/* Enhancement 13: Color legend for batch mode */}
      {batchMode && orderColorMap.length > 0 && !showCutList && (
        <div className="pc-card" style={{ marginTop: '12px', padding: '10px 14px' }}>
          <div style={{ fontSize: '0.78rem', fontWeight: 700, marginBottom: '8px', color: 'var(--text-muted)' }}>
            🎨 {t('cutting.colorLegend', 'Color Legend (by Order)')}
          </div>
          <div style={{ display: 'flex', gap: '12px', flexWrap: 'wrap' }}>
            {orderColorMap.map(entry => (
              <div key={entry.orderNumber} style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                <div style={{ width: '14px', height: '14px', borderRadius: '3px', background: entry.color }} />
                <span style={{ fontSize: '0.78rem', fontWeight: 600 }}>{entry.orderNumber}</span>
                {entry.clientName && <span className="text-muted" style={{ fontSize: '0.72rem' }}>({entry.clientName})</span>}
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Summary Cards */}
      {layouts.length > 0 && (
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(150px, 1fr))', gap: '12px', marginTop: '16px' }}>
          <div className="pc-card" style={{ padding: '16px', textAlign: 'center' }}>
            <div className="text-muted text-sm">{t('cutting.totalSheets', 'Total Sheets')}</div>
            <div style={{ fontSize: '1.8rem', fontWeight: 700 }}>{totalSheets}</div>
          </div>
          <div className="pc-card" style={{ padding: '16px', textAlign: 'center' }}>
            <div className="text-muted text-sm">{t('cutting.totalParts', 'Total Parts')}</div>
            <div style={{ fontSize: '1.8rem', fontWeight: 700 }}>{totalParts}</div>
          </div>
          <div className="pc-card" style={{ padding: '16px', textAlign: 'center' }}>
            <div className="text-muted text-sm">{t('cutting.materialGroups', 'Material Groups')}</div>
            <div style={{ fontSize: '1.8rem', fontWeight: 700 }}>{Object.keys(groups).length}</div>
          </div>
          <div className="pc-card" style={{ padding: '16px', textAlign: 'center' }}>
            <div className="text-muted text-sm">{t('cutting.avgWaste', 'Avg Waste')}</div>
            <div style={{ fontSize: '1.8rem', fontWeight: 700, color: Number(avgWaste) > 30 ? '#ff6b6b' : '#51cf66' }}>
              {avgWaste}%
            </div>
          </div>
          {totalCost > 0 && (
            <div className="pc-card" style={{ padding: '16px', textAlign: 'center' }}>
              <div className="text-muted text-sm">{t('cutting.totalCost', 'Total Cost')}</div>
              <div style={{ fontSize: '1.8rem', fontWeight: 700 }}>{totalCost.toFixed(2)}</div>
            </div>
          )}
        </div>
      )}

      {/* Cut List Table — Enhancement 6: Edge banding columns */}
      {showCutList && cutList.length > 0 && (
        <div className="pc-card" style={{ marginTop: '16px' }}>
          <h3 style={{ marginBottom: '12px' }}>📋 {t('cutting.fullCutList', 'Full Cut List')} ({cutList.length} {t('cutting.pieces', 'pieces')})</h3>
          <div className="pc-table-wrap">
            <table className="pc-table">
              <thead>
                <tr>
                  <th>{t('cutting.sheetNum', 'Sheet #')}</th>
                  {batchMode && <th>{t('cutting.order', 'Order')}</th>}
                  <th>{t('cutting.item', 'Item')}</th>
                  <th>{t('cutting.material', 'Material')}</th>
                  <th>{t('cutting.color', 'Color')}</th>
                  <th>{t('cutting.thickness', 'Thickness')}</th>
                  <th>{t('cutting.partName', 'Part Name')}</th>
                  <th>{t('cutting.widthMm', 'Width (mm)')}</th>
                  <th>{t('cutting.heightMm', 'Height (mm)')}</th>
                  <th>{t('cutting.grain', 'Grain')}</th>
                  <th>{t('cutting.edgeBandSides', 'EB Sides')}</th>
                  <th>{t('cutting.edgeBandThickness', 'EB Thick')}</th>
                  <th>{t('cutting.rotated', 'Rotated')}</th>
                </tr>
              </thead>
              <tbody>
                {cutList.map((row, i) => (
                  <tr key={i}>
                    <td style={{ fontWeight: 600 }}>{row.sheet}</td>
                    {batchMode && <td style={{ fontFamily: 'monospace', fontWeight: 600 }}>{row.orderNumber}</td>}
                    <td style={{ fontFamily: 'monospace' }}>{row.configuredItemCode || '—'}</td>
                    <td>{row.material}</td>
                    <td>{row.color || '—'}</td>
                    <td className="font-mono">{row.thickness}</td>
                    <td style={{ fontWeight: 600 }}>{row.partName}</td>
                    <td className="font-mono">{row.width}</td>
                    <td className="font-mono">{row.height}</td>
                    <td style={{ fontSize: '0.75rem' }}>
                      {row.grainDirection && row.grainDirection !== 'NONE' ? (
                        <span title={row.grainDirection}>
                          {row.grainDirection === 'LENGTH' ? '↔ L' : '↕ W'}
                        </span>
                      ) : '—'}
                    </td>
                    <td>
                      {row.edgeBandSides ? (
                        <span style={{
                          padding: '2px 6px', borderRadius: '4px', fontSize: '0.72rem', fontWeight: 600,
                          background: 'rgba(255,212,59,0.15)', color: '#ffd43b',
                        }}>
                          {row.edgeBandSides}
                        </span>
                      ) : '—'}
                    </td>
                    <td className="font-mono">
                      {row.edgeBandThickness ? `${row.edgeBandThickness}mm` : '—'}
                    </td>
                    <td>{row.rotated ? '↻ Yes' : '—'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
      {!showCutList && layouts.length > 0 && (
        <div className="pc-card" style={{ marginTop: '16px', padding: '12px 14px' }}>
          <div style={{ display: 'flex', gap: '8px', alignItems: 'center', flexWrap: 'wrap' }}>
            <span style={{ fontSize: '0.82rem', fontWeight: 700, color: 'var(--text-muted)' }}>
              📄 {t('cutting.selectSheet', 'Select Layout')}:
            </span>
            <button
              className={`btn btn-sm ${selectedSheetKey === 'all' ? 'btn-primary' : 'btn-outline'}`}
              onClick={() => { setSelectedSheetKey('all'); resetView(); }}
              style={{ borderRadius: '6px' }}
            >
              🌐 {t('cutting.showAll', 'Show All')}
            </button>
            {Object.entries(groups).map(([groupName, sheets]) => {
              const grouped = groupSheetsInMaterial(groupName, sheets);
              return grouped.map((g, gi) => {
                const fp = getLayoutFingerprint(g.layout, groupName);
                const isSelected = selectedSheetKey === fp;
                return (
                  <button
                    key={fp}
                    className={`btn btn-sm ${isSelected ? 'btn-primary' : 'btn-outline'}`}
                    onClick={() => { setSelectedSheetKey(fp); resetView(); }}
                    style={{ borderRadius: '6px', fontSize: '0.78rem' }}
                  >
                    {groupName.split(' ')[0]} — Sheet {g.indices[0]} {g.count > 1 ? `(×${g.count})` : ''}
                  </button>
                );
              });
            })}
          </div>
        </div>
      )}

      {!showCutList && (
        <div
          className="pc-layout-view"
          style={{ marginTop: '16px', overflow: 'hidden' }}
        >
          <div>
            {layouts.length === 0 && (
              <div className="pc-card" style={{ textAlign: 'center', padding: '48px' }}>
                <div className="text-muted">
                  {batchMode
                    ? t('cutting.batchHint', 'Add orders, select items & quantities, then click "Run Batch Nest" to generate optimized sheet layouts.')
                    : t('cutting.singleHint', 'Select an order and click "Run Optimization" to generate sheet layouts.')}
                </div>
              </div>
            )}

            {Object.entries(groups).map(([groupName, sheets]) => {
              const groupUnplaced = sheets[0]?.unplacedCount || 0;
              const grouped = groupSheetsInMaterial(groupName, sheets);
              
              // If we are showing a specific layout, check if this material group contains it
              const hasVisibleLayout = selectedSheetKey === 'all' || grouped.some(g => getLayoutFingerprint(g.layout, groupName) === selectedSheetKey);
              if (!hasVisibleLayout) return null;

              return (
                <div key={groupName} style={{ marginBottom: '32px' }}>
                  <div style={{
                    fontWeight: 700, fontSize: '1.1rem', marginBottom: '12px',
                    padding: '8px 16px', background: 'rgba(255,255,255,0.05)',
                    borderRadius: '8px', borderLeft: '4px solid var(--accent)'
                  }}>
                    {groupName} — {sheets.length} {t('cutting.sheets', 'sheet(s)')}
                  </div>
                  {groupUnplaced > 0 && (
                    <div style={{
                      marginBottom: '12px', padding: '10px 14px', borderRadius: '6px',
                      background: 'rgba(255,107,107,0.15)', color: '#ff6b6b', fontWeight: 600,
                    }}>
                      ⚠️ {t('cutting.unplacedWarning', '{{count}} part(s) could not be placed — check sheet sizes or quantities.', { count: groupUnplaced })}
                    </div>
                  )}

                  {/* Responsive grid of thumbnails */}
                  <div style={{
                    display: 'grid',
                    gridTemplateColumns: 'repeat(auto-fill, minmax(280px, 1fr))',
                    gap: '20px',
                    marginTop: '12px'
                  }}>
                    {grouped.map((g, gi) => {
                      const fp = getLayoutFingerprint(g.layout, groupName);
                      if (selectedSheetKey !== 'all' && selectedSheetKey !== fp) return null;

                      const layout = g.layout;
                      const area = layout.sheetWidth * layout.sheetHeight;
                      const wastePct = area > 0 ? (layout.wasteArea / area * 100).toFixed(1) : '0';

                      return (
                        <div
                          key={layout.sheetId}
                          className="pc-sheet pc-card"
                          onClick={() => setFullscreenLayoutFp(fp)}
                          style={{
                            cursor: 'pointer',
                            padding: '12px',
                            border: '1.5px solid var(--border-color)',
                            borderRadius: '10px',
                            transition: 'all 0.2s ease',
                            background: 'var(--bg-secondary, rgba(255,255,255,0.02))'
                          }}
                          onMouseEnter={(e) => {
                            e.currentTarget.style.borderColor = 'var(--accent, #6366f1)';
                            e.currentTarget.style.transform = 'translateY(-2px)';
                            e.currentTarget.style.boxShadow = '0 6px 20px rgba(0, 0, 0, 0.15)';
                          }}
                          onMouseLeave={(e) => {
                            e.currentTarget.style.borderColor = 'var(--border-color)';
                            e.currentTarget.style.transform = 'none';
                            e.currentTarget.style.boxShadow = 'none';
                          }}
                        >
                          <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: '8px', alignItems: 'flex-start' }}>
                            <div>
                              <div style={{ fontWeight: 700, fontSize: '0.85rem' }}>
                                Sheet {g.indices.join(', ')} {g.count > 1 ? `(×${g.count})` : ''}
                              </div>
                              <div className="text-muted" style={{ fontSize: '0.72rem', marginTop: '2px' }}>
                                {layout.sheetWidth}×{layout.sheetHeight}mm · {layout.parts.length} parts
                              </div>
                            </div>
                            <span style={{
                              padding: '2px 8px', borderRadius: '999px', fontSize: '0.7rem', fontWeight: 700,
                              background: Number(wastePct) > 30 ? 'rgba(255,107,107,0.2)' : 'rgba(81,207,102,0.2)',
                              color: Number(wastePct) > 30 ? '#ff6b6b' : '#51cf66',
                            }}>
                              {wastePct}% waste
                            </span>
                          </div>

                          <div style={{
                            position: 'relative', width: '100%',
                            paddingTop: `${(layout.sheetHeight / layout.sheetWidth) * 100}%`,
                            backgroundImage: layout.imagePath ? `url(${resolveImage(layout.imagePath)})` : 'none',
                            backgroundSize: 'cover',
                            backgroundPosition: 'center',
                            backgroundColor: 'rgba(0,0,0,0.5)',
                            borderRadius: '6px',
                            border: '1px solid rgba(255,255,255,0.1)', overflow: 'hidden',
                            containerType: 'inline-size',
                          }}>
                            {layout.parts.map((part, index) => {
                              const pw = part.width;
                              const ph = part.height;
                              const isVertical = ph > pw;
                              const color = batchMode
                                ? (orderColorMap.find(e => e.orderNumber === ((part as any).orderNumber || '—'))?.color || COLORS[index % COLORS.length])
                                : COLORS[index % COLORS.length];

                              const charCount = Math.max(part.partName.length, 1);
                              const longerSideMm = Math.max(pw, ph);
                              const longerSideCqw = (longerSideMm / layout.sheetWidth) * 100;
                              const maxFSizeWidth = (0.8 * longerSideCqw) / (charCount * 0.55);
                              const maxFSizeHeight = 0.8 * (Math.min(pw, ph) / layout.sheetWidth * 100);
                              
                              const calculatedFontSizeCqw = Math.min(maxFSizeWidth, maxFSizeHeight);
                              const fontSizeValue = (calculatedFontSizeCqw && !isNaN(calculatedFontSizeCqw))
                                ? `calc(min(${calculatedFontSizeCqw}cqw, 1.1rem))`
                                : '0.45rem';

                              return (
                                <div
                                  key={`${part.partId}-${index}`}
                                  style={{
                                    position: 'absolute',
                                    left: `${(part.x / layout.sheetWidth) * 100}%`,
                                    top: `${(part.y / layout.sheetHeight) * 100}%`,
                                    width: `${(pw / layout.sheetWidth) * 100}%`,
                                    height: `${(ph / layout.sheetHeight) * 100}%`,
                                    background: 'transparent',
                                    border: `1px solid ${color}`,
                                    borderRadius: '2px',
                                    display: 'flex', alignItems: 'center', justifyContent: 'center',
                                    overflow: 'hidden', fontSize: fontSizeValue, color: 'rgba(255,255,255,0.85)',
                                    fontWeight: 600,
                                    writingMode: isVertical ? 'vertical-rl' : 'horizontal-tb',
                                    pointerEvents: 'none'
                                  }}
                                >
                                  <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', padding: '0 1px' }}>
                                    {part.partName}
                                  </span>
                                </div>
                              );
                            })}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* ── SCM Gabbiani S feeder export ─────────────────── */}
      <div className="pc-card" style={{ marginTop: '16px', padding: '14px' }}>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '8px' }}>
          <h3 style={{ margin: 0 }}>🏭 SCM Gabbiani / Maestro Ottimo export</h3>
        </div>
        <p className="text-muted" style={{ fontSize: '0.78rem', margin: '0 0 10px 0' }}>
          Download a CSV feeder for Maestro Ottimo. Columns are locked: <code>Reference;Length;Width;Thickness;Qty;Material;Grain;Label</code>.
          Grain = 1 means fixed orientation, 0 = rotatable. UTF-8 with BOM so Windows reads it cleanly.
        </p>
        <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap', alignItems: 'center' }}>
          <select
            className="select"
            value={selectedBatchId}
            onChange={(e) => setSelectedBatchId(e.target.value)}
            style={{ minWidth: '280px', fontSize: '0.82rem' }}
          >
            <option value="">— {t('cutting.pickBatch', 'Pick a recent cutting batch')} —</option>
            {recentBatches.map((b: any) => (
              <option key={b.id} value={b.id}>
                {new Date(b.createdAt).toLocaleString()} · {b.material?.code || 'material'} · {b.sheetWidth}×{b.sheetHeight}
                {b.order?.orderNumber ? ` · ${b.order.orderNumber}` : ''}
              </option>
            ))}
          </select>
          <button className="btn btn-primary" onClick={downloadGabbiani} disabled={!selectedBatchId}>
            ⬇ {t('cutting.downloadCsv', 'Download CSV')}
          </button>
          <a
            className="btn btn-outline"
            href={selectedBatchId ? `/api/v1/cutting/export/labels/${selectedBatchId}` : '#'}
            target="_blank"
            rel="noopener noreferrer"
            style={{ pointerEvents: selectedBatchId ? 'auto' : 'none', opacity: selectedBatchId ? 1 : 0.5 }}
          >
            🏷️ {t('cutting.printLabels', 'Print Labels')}
          </a>
        </div>
      </div>

      {/* Enhancement 15: Styled confirm modal */}
      <ConfirmModal
        open={confirmModal.open}
        message={confirmModal.message}
        variant="warning"
        onConfirm={confirmModal.onConfirm}
        onCancel={() => setConfirmModal(prev => ({ ...prev, open: false }))}
      />

      {/* Fullscreen Layout Inspector Modal */}
      {fullscreenLayoutFp && (() => {
        // Find the selected grouped layout
        let selectedGrouped: any = null;
        let selectedGroupName = '';
        for (const [groupName, sheets] of Object.entries(groups)) {
          const grouped = groupSheetsInMaterial(groupName, sheets);
          const found = grouped.find(g => getLayoutFingerprint(g.layout, groupName) === fullscreenLayoutFp);
          if (found) {
            selectedGrouped = found;
            selectedGroupName = groupName;
            break;
          }
        }

        if (!selectedGrouped) return null;

        const layout = selectedGrouped.layout;
        const area = layout.sheetWidth * layout.sheetHeight;
        const wastePct = area > 0 ? (layout.wasteArea / area * 100).toFixed(1) : '0';

        return (
          <div style={{
            position: 'fixed', top: 0, left: 0, right: 0, bottom: 0,
            background: 'rgba(10,12,18,0.96)', backdropFilter: 'blur(12px)',
            zIndex: 1000, display: 'flex', flexDirection: 'column',
            padding: '24px', boxSizing: 'border-box'
          }}>
            {/* Modal Header */}
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '16px', color: '#fff' }}>
              <div>
                <h2 style={{ margin: 0, fontSize: '1.25rem', display: 'flex', alignItems: 'center', gap: '8px' }}>
                  <span>📋 Layout Details: Sheet {selectedGrouped.indices.join(', ')} {selectedGrouped.count > 1 ? `(×${selectedGrouped.count} layouts)` : ''}</span>
                  <span style={{ fontSize: '0.85rem', color: 'var(--text-muted)', background: 'rgba(255,255,255,0.08)', padding: '2px 8px', borderRadius: '4px' }}>
                    {selectedGroupName} · {layout.sheetWidth}×{layout.sheetHeight}mm
                  </span>
                </h2>
                <div style={{ fontSize: '0.78rem', color: 'var(--text-muted)', marginTop: '4px' }}>
                  {layout.parts.length} parts • Used Area: {Math.round(layout.usedArea).toLocaleString()}mm² • Waste: {Math.round(layout.wasteArea).toLocaleString()}mm² ({wastePct}%)
                </div>
              </div>
              <button
                className="btn btn-outline"
                onClick={() => setFullscreenLayoutFp(null)}
                style={{ padding: '6px 16px', borderRadius: '8px', fontWeight: 600 }}
              >
                ✕ Close Preview
              </button>
            </div>

            {/* Viewport Fitting Sheet Wrapper */}
            <div style={{
              flex: 1, display: 'flex', alignItems: 'center', justifyContent: 'center',
              overflow: 'hidden', position: 'relative'
            }}>
              <div style={{
                position: 'relative',
                // Size perfectly to fit screen width (max 92vw) or screen height (max 78vh) maintaining aspect ratio
                width: `min(92vw, calc(78vh * ${layout.sheetWidth / layout.sheetHeight}))`,
                height: `min(78vh, calc(92vw * ${layout.sheetHeight / layout.sheetWidth}))`,
                backgroundImage: layout.imagePath ? `url(${resolveImage(layout.imagePath)})` : 'none',
                backgroundSize: 'cover',
                backgroundPosition: 'center',
                backgroundColor: 'rgba(0,0,0,0.5)',
                border: '3px solid var(--accent, #6366f1)',
                borderRadius: '12px',
                boxShadow: '0 12px 48px rgba(0,0,0,0.6)',
                overflow: 'hidden',
                containerType: 'inline-size',
              }}>
                {layout.parts.map((part: any, index: number) => {
                  const pw = part.width;
                  const ph = part.height;
                  const isVertical = ph > pw;
                  const charCount = Math.max(part.partName.length, 1);
                  const longerSideMm = Math.max(pw, ph);
                  const shorterSideMm = Math.min(pw, ph);
                  
                  const longerSideCqw = (longerSideMm / layout.sheetWidth) * 100;
                  const shorterSideCqw = (shorterSideMm / layout.sheetWidth) * 100;
                  
                  const maxFSizeWidth = (0.8 * longerSideCqw) / (charCount * 0.55);
                  const maxFSizeHeight = 0.8 * shorterSideCqw;
                  
                  const calculatedFontSizeCqw = Math.min(maxFSizeWidth, maxFSizeHeight);
                  const fontSizeValue = (calculatedFontSizeCqw && !isNaN(calculatedFontSizeCqw))
                    ? `calc(min(${calculatedFontSizeCqw}cqw, 1.5rem))`
                    : '0.55rem';

                  const color = batchMode
                    ? (orderColorMap.find(e => e.orderNumber === ((part as any).orderNumber || '—'))?.color || COLORS[index % COLORS.length])
                    : COLORS[index % COLORS.length];
                  const ebStyle = getEdgeBandBorders(part);
                  
                  const isLargeEnoughForEdgeLabels = pw >= 200 && ph >= 200;
                  const sideFontSize = (calculatedFontSizeCqw && !isNaN(calculatedFontSizeCqw))
                    ? `calc(min(${calculatedFontSizeCqw * 0.75}cqw, 0.75rem))`
                    : '0.45rem';

                  return (
                    <div
                      key={`${part.partId}-${index}`}
                      title={`${part.partName} — ${pw}×${ph}mm`}
                      style={{
                        position: 'absolute',
                        left: `${(part.x / layout.sheetWidth) * 100}%`,
                        top: `${(part.y / layout.sheetHeight) * 100}%`,
                        width: `${(pw / layout.sheetWidth) * 100}%`,
                        height: `${(ph / layout.sheetHeight) * 100}%`,
                        background: 'transparent',
                        border: `2px solid ${color}`,
                        borderRadius: '3px',
                        display: 'flex', alignItems: 'center', justifyContent: 'center',
                        overflow: 'hidden', fontSize: fontSizeValue, color: '#fff', fontWeight: 600,
                        textShadow: '0 1px 2px rgba(0,0,0,0.5)',
                        writingMode: isVertical ? 'vertical-rl' : 'horizontal-tb',
                        ...ebStyle,
                      }}
                    >
                      <GrainArrow grain={(part as any).grainDirection} rotated={part.rotated} />
                      
                      {isLargeEnoughForEdgeLabels ? (
                        <>
                          <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', padding: '0 2px' }}>
                            {part.partName}
                          </span>
                          <span style={{
                            position: 'absolute',
                            bottom: '2px',
                            left: '50%',
                            transform: 'translateX(-50%)',
                            fontSize: sideFontSize,
                            opacity: 0.85,
                            whiteSpace: 'nowrap',
                            pointerEvents: 'none',
                            writingMode: 'horizontal-tb',
                          }}>
                            {pw}
                          </span>
                          <span style={{
                            position: 'absolute',
                            right: '2px',
                            top: '50%',
                            transform: 'translateY(-50%)',
                            fontSize: sideFontSize,
                            opacity: 0.85,
                            whiteSpace: 'nowrap',
                            pointerEvents: 'none',
                            writingMode: 'vertical-rl',
                          }}>
                            {ph}
                          </span>
                        </>
                      ) : (
                        <div style={{
                          display: 'flex',
                          flexDirection: 'column',
                          alignItems: 'center',
                          justifyContent: 'center',
                          gap: '1px',
                          width: '100%',
                          height: '100%',
                        }}>
                          <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', padding: '0 2px' }}>
                            {part.partName}
                          </span>
                          <span style={{
                            fontSize: '85%',
                            opacity: 0.8,
                            whiteSpace: 'nowrap',
                          }}>
                            {pw}×{ph}
                          </span>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          </div>
        );
      })()}
    </div>
  );
}
