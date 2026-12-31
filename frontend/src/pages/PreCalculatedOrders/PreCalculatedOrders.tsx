import { useEffect, useMemo, useState, useCallback } from 'react';
import { useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import toast from 'react-hot-toast';
import { productConfigApi } from '../../api/productConfig';
import { precalculatedOrdersApi } from '../../api/precalculatedOrders';
import { usePermissions } from '../../hooks/usePermissions';
import { SubstitutionChoice } from './substitutions.types';
import { ConfirmModal } from '../../components/ConfirmModal';

// ── New modular components ──
import { DraftSidebar } from './components/DraftSidebar';
import { DraftHeader } from './components/DraftHeader';
import { ItemCard } from './components/ItemCard';
import { ItemWizard } from './components/ItemWizard';
import { PreviewNestingModal } from './components/PreviewNestingModal';
import { ItemBreakdownModal } from './components/ItemBreakdownModal';
import './PCOStyles.css';

export default function PreCalculatedOrdersPage() {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const { hasPermission, user } = usePermissions();
  const canViewAll = hasPermission('PCO_VIEW_ALL');

  // ── Draft list state ────────────────────────────────────────
  const [orders, setOrders] = useState<any[]>([]);
  const [models, setModels] = useState<any[]>([]);
  const [selectedOrderId, setSelectedOrderId] = useState('');
  const [viewMode, setViewMode] = useState<'mine' | 'all'>('mine');
  const [searchText, setSearchText] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');

  // ── Model configurator state ────────────────────────────────
  const [selectedModelId, setSelectedModelId] = useState('');
  const [salesConfig, setSalesConfig] = useState<any>(null);
  const [dimOverrides, setDimOverrides] = useState<Record<string, number>>({});
  const [woodOverrides, setWoodOverrides] = useState<Record<string, string>>({});
  const [edgeBandOverrides, setEdgeBandOverrides] = useState<Record<string, string>>({});
  const [metalColorOverrides, setMetalColorOverrides] = useState<Record<string, string>>({});
  const [itemQty, setItemQty] = useState(1);
  const [itemNotes, setItemNotes] = useState('');

  // ── Cost preview state ──────────────────────────────────────
  const [profitPct, setProfitPct] = useState(30);
  const [wastePct, setWastePct] = useState(10);
  const [overheadCost, setOverheadCost] = useState(0);
  const [costPreview, setCostPreview] = useState<any>(null);
  const [costLoading, setCostLoading] = useState(false);
  const [substitutionChoices, setSubstitutionChoices] = useState<Record<string, SubstitutionChoice>>({});
  const [exactSheetCost, setExactSheetCost] = useState<any>(null);
  const [exactSheetLoading, setExactSheetLoading] = useState(false);

  // ── Modal state ─────────────────────────────────────────────
  const [breakdownItem, setBreakdownItem] = useState<any>(null);
  const [nestingModalOpen, setNestingModalOpen] = useState(false);
  const [nestingModalLoading, setNestingModalLoading] = useState(false);
  const [nestingModalData, setNestingModalData] = useState<any>(null);
  const [pinningNesting, setPinningNesting] = useState(false);
  const [confirmModal, setConfirmModal] = useState<{ open: boolean; message: string; onConfirm: () => void }>({
    open: false, message: '', onConfirm: () => {},
  });

  // ── Derived ─────────────────────────────────────────────────
  const selectedOrder = useMemo(
    () => orders.find((o) => o.id === selectedOrderId) || null,
    [orders, selectedOrderId],
  );

  // ── Debounce search ─────────────────────────────────────────
  useEffect(() => {
    const timer = window.setTimeout(() => setDebouncedSearch(searchText), 400);
    return () => window.clearTimeout(timer);
  }, [searchText]);

  // ── Load orders & models ────────────────────────────────────
  const load = useCallback(async () => {
    const params: Record<string, string> = {};
    if (viewMode === 'mine' && user?.id) params.createdById = user.id;
    if (debouncedSearch.trim()) params.search = debouncedSearch.trim();

    const [{ data: orderData }, { data: modelData }] = await Promise.all([
      precalculatedOrdersApi.list(params),
      productConfigApi.listModels(),
    ]);
    setOrders(orderData);
    setModels(modelData);
    if (!selectedOrderId && orderData[0]) setSelectedOrderId(orderData[0].id);
  }, [viewMode, debouncedSearch, user?.id]);

  useEffect(() => { load().catch(() => toast.error(t('common.loadError'))); }, [load]);

  // ── Load sales config when model changes ────────────────────
  useEffect(() => {
    setSubstitutionChoices({});
    if (!selectedModelId) { setSalesConfig(null); return; }
    productConfigApi.getSalesConfig(selectedModelId)
      .then(({ data }) => {
        setSalesConfig(data);
        const dims: Record<string, number> = {};
        if (data.dimensions) {
          Object.entries(data.dimensions).forEach(([key, val]: any) => { dims[key] = val.default; });
        }
        setDimOverrides(dims);
        const wOverrides: Record<string, string> = {};
        (data.woodMaterialGroups || []).forEach((g: any) => { wOverrides[g.materialId] = g.materialId; });
        setWoodOverrides(wOverrides);
        const ebOverrides: Record<string, string> = {};
        (data.edgeBandGroups || []).forEach((g: any) => { ebOverrides[g.materialId] = g.materialId; });
        setEdgeBandOverrides(ebOverrides);
        const mOverrides: Record<string, string> = {};
        (data.metalParts || []).forEach((mp: any) => { if (mp.defaultColor) mOverrides[mp.bomPartId] = mp.defaultColor; });
        setMetalColorOverrides(mOverrides);
        setItemNotes('');
      })
      .catch(() => setSalesConfig(null));
  }, [selectedModelId]);

  // ── Live cost calculation (debounced) ───────────────────────
  useEffect(() => {
    if (!selectedModelId || !selectedOrderId) return;
    setExactSheetCost(null);
    const timer = window.setTimeout(() => {
      const cleanWood: Record<string, string> = {};
      Object.entries(woodOverrides).forEach(([k, v]) => { if (v !== k) cleanWood[k] = v; });
      const cleanEdge: Record<string, string> = {};
      Object.entries(edgeBandOverrides).forEach(([k, v]) => { if (v !== k) cleanEdge[k] = v; });
      setCostLoading(true);
      precalculatedOrdersApi.previewCost({
        modelId: selectedModelId,
        quantity: itemQty,
        parameters: {},
        options: {},
        dimensionOverrides: dimOverrides,
        woodMaterialOverrides: Object.keys(cleanWood).length > 0 ? cleanWood : undefined,
        edgeBandOverrides: Object.keys(cleanEdge).length > 0 ? cleanEdge : undefined,
        metalColorOverrides: Object.keys(metalColorOverrides).length > 0 ? metalColorOverrides : undefined,
        profitPct,
        wastePct,
        overheadCost,
        substitutions: Object.values(substitutionChoices),
      })
        .then(({ data }) => setCostPreview(data))
        .catch(() => setCostPreview(null))
        .finally(() => setCostLoading(false));
    }, 350);
    return () => window.clearTimeout(timer);
  }, [
    selectedModelId, selectedOrderId, itemQty,
    JSON.stringify(dimOverrides), JSON.stringify(woodOverrides),
    JSON.stringify(edgeBandOverrides), JSON.stringify(metalColorOverrides),
    JSON.stringify(substitutionChoices), profitPct, wastePct, overheadCost,
  ]);

  // ── Handlers ────────────────────────────────────────────────

  const handleCreateOrder = async (data: { clientName: string; dueDate: string }) => {
    try {
      const { data: newOrder } = await precalculatedOrdersApi.create({
        clientName: data.clientName,
        dueDate: data.dueDate,
        salesRep: user?.name || '',
        orderDate: new Date().toISOString().split('T')[0],
        priority: 'MEDIUM',
      });
      toast.success(t('common.saved'));
      await load();
      setSelectedOrderId(newOrder.id);
    } catch (error: any) {
      toast.error(error.response?.data?.message || t('common.saveFailed'));
    }
  };

  const handleEditHeader = async (data: { clientName: string; dueDate: string; notes: string; priority: string }) => {
    if (!selectedOrderId) return;
    try {
      await precalculatedOrdersApi.update(selectedOrderId, data);
      toast.success(t('common.saved'));
      await load();
    } catch (error: any) {
      toast.error(error.response?.data?.message || t('common.saveFailed'));
    }
  };

  const handleAddItem = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedOrderId) return toast.error(t('pco.createFirst'));
    const cleanWood: Record<string, string> = {};
    Object.entries(woodOverrides).forEach(([k, v]) => { if (v !== k) cleanWood[k] = v; });
    const cleanEdge: Record<string, string> = {};
    Object.entries(edgeBandOverrides).forEach(([k, v]) => { if (v !== k) cleanEdge[k] = v; });
    try {
      await precalculatedOrdersApi.addItem(selectedOrderId, {
        modelId: selectedModelId,
        quantity: itemQty,
        parameters: {},
        options: {},
        dimensionOverrides: dimOverrides,
        woodMaterialOverrides: Object.keys(cleanWood).length > 0 ? cleanWood : undefined,
        edgeBandOverrides: Object.keys(cleanEdge).length > 0 ? cleanEdge : undefined,
        metalColorOverrides: Object.keys(metalColorOverrides).length > 0 ? metalColorOverrides : undefined,
        profitPct,
        wastePct,
        overheadCost,
        estimatedUnitCost: costPreview?.estimatedUnitCost,
        sellingPrice: costPreview?.sellingPrice,
        notes: itemNotes || undefined,
        substitutions: Object.values(substitutionChoices),
      });
      toast.success(t('common.saved'));
      await load();
    } catch (error: any) {
      toast.error(error.response?.data?.message || t('common.saveFailed'));
    }
  };

  const handlePostOrder = async () => {
    if (!selectedOrderId) return;
    try {
      const { data: pre } = await precalculatedOrdersApi.preflight(selectedOrderId);
      if (pre.status === 'SHORTAGE' && pre.shortages.length) {
        const lines = pre.shortages.slice(0, 5)
          .map((s: any) => `• ${s.material?.name || s.materialId}: need ${s.required.toFixed(2)}, have ${s.available.toFixed(2)}`)
          .join('\n');
        const more = pre.shortages.length > 5 ? `\n…and ${pre.shortages.length - 5} more` : '';
        return new Promise<void>((resolve) => {
          setConfirmModal({
            open: true,
            message: `Stock shortage detected:\n${lines}${more}\n\nPost anyway? (materials can be PO'd later)`,
            onConfirm: async () => {
              setConfirmModal(prev => ({ ...prev, open: false }));
              try {
                const { data } = await precalculatedOrdersApi.post(selectedOrderId);
                const batchCount = data.cuttingBatchIds?.length || 0;
                toast.success(t('pco.postToOrders') + (batchCount > 0 ? ` · ${batchCount} cutting batch(es) ready` : ' ✓'));
                navigate(`/cutting/optimization?orderId=${data.id}`);
              } catch (error: any) {
                toast.error(error.response?.data?.message || t('common.saveFailed'));
              }
              resolve();
            },
          });
        });
      }
    } catch { /* Preflight failures are non-fatal */ }

    try {
      const { data } = await precalculatedOrdersApi.post(selectedOrderId);
      const batchCount = data.cuttingBatchIds?.length || 0;
      toast.success(t('pco.postToOrders') + (batchCount > 0 ? ` · ${batchCount} cutting batch(es) ready` : ' ✓'));
      navigate(`/cutting/optimization?orderId=${data.id}`);
    } catch (error: any) {
      toast.error(error.response?.data?.message || t('common.saveFailed'));
    }
  };

  const handleDeleteDraft = (orderId: string) => {
    setConfirmModal({
      open: true,
      message: t('pco.deleteDraftConfirm', 'Delete this draft order? This cannot be undone.'),
      onConfirm: async () => {
        setConfirmModal(prev => ({ ...prev, open: false }));
        try {
          await precalculatedOrdersApi.remove(orderId);
          toast.success(t('pco.draftDeleted'));
          if (selectedOrderId === orderId) setSelectedOrderId('');
          load();
        } catch (err: any) {
          toast.error(err.response?.data?.message || t('common.error'));
        }
      },
    });
  };

  const handleRemoveItem = (orderId: string, itemId: string) => {
    setConfirmModal({
      open: true,
      message: t('pco.removeItemConfirm', 'Remove this item from the order?'),
      onConfirm: async () => {
        setConfirmModal(prev => ({ ...prev, open: false }));
        try {
          await precalculatedOrdersApi.removeItem(orderId, itemId);
          toast.success(t('pco.itemRemoved'));
          load();
        } catch (err: any) {
          toast.error(err.response?.data?.message || t('common.error'));
        }
      },
    });
  };

  const handleUpdateItemQty = async (orderId: string, itemId: string, qty: number) => {
    try {
      await precalculatedOrdersApi.updateItem(orderId, itemId, { quantity: qty });
      load();
    } catch (err: any) {
      toast.error(err.response?.data?.message || t('common.error'));
    }
  };

  const handleDuplicateOrder = async (orderId: string) => {
    const source = orders.find(o => o.id === orderId);
    if (!source) return;
    try {
      const { data: newOrder } = await precalculatedOrdersApi.create({
        clientName: source.clientName + ' (Copy)',
        salesRep: source.salesRep || '',
        quoteNumber: '',
        orderDate: new Date().toISOString().split('T')[0],
        dueDate: source.dueDate?.split('T')[0] || '',
        priority: source.priority || 'MEDIUM',
        notes: source.notes || '',
      });
      for (const item of (source.items || [])) {
        await precalculatedOrdersApi.addItem(newOrder.id, {
          modelId: item.modelId,
          quantity: item.quantity,
          parameters: item.parametersJson || {},
          options: item.optionsJson || {},
          dimensionOverrides: item.parametersJson?.dimensionOverrides || {},
          woodMaterialOverrides: item.optionsJson?.woodMaterialOverrides,
          edgeBandOverrides: item.optionsJson?.edgeBandOverrides,
          metalColorOverrides: item.optionsJson?.metalColorOverrides,
          profitPct: item.costingJson?.profitPct || 30,
          wastePct: item.costingJson?.wastePct || 10,
          overheadCost: item.costingJson?.overheadCost || 0,
          notes: item.notes,
        });
      }
      toast.success(t('pco.duplicated', 'Order duplicated'));
      await load();
      setSelectedOrderId(newOrder.id);
    } catch (err: any) {
      toast.error(err.response?.data?.message || t('common.error'));
    }
  };

  const handleDownloadPdf = () => {
    if (!selectedOrder) return;
    try {
      const token = JSON.parse(localStorage.getItem('pms-auth') || '{}')?.state?.accessToken;
      const xhr = new XMLHttpRequest();
      xhr.open('GET', `/api/v1/precalculated-orders/${selectedOrder.id}/quote-pdf`, true);
      xhr.responseType = 'blob';
      if (token) xhr.setRequestHeader('Authorization', `Bearer ${token}`);
      xhr.onload = () => {
        if (xhr.status === 200 && xhr.response.size > 0) {
          const url = URL.createObjectURL(xhr.response);
          const a = document.createElement('a');
          a.href = url;
          a.download = `quote-${selectedOrder.orderNumber || selectedOrder.id}.pdf`;
          document.body.appendChild(a);
          a.click();
          document.body.removeChild(a);
          URL.revokeObjectURL(url);
        } else {
          toast.error(`PDF generation failed (HTTP ${xhr.status})`);
        }
      };
      xhr.onerror = () => toast.error('Network error downloading PDF');
      xhr.send();
    } catch (err: any) {
      toast.error(err.message || 'Failed to download PDF');
    }
  };

  const handleNestingLoad = async () => {
    if (!selectedOrderId) return nestingModalData;
    setNestingModalLoading(true);
    try {
      const { data } = await precalculatedOrdersApi.previewNestingForOrder(selectedOrderId);
      setNestingModalData(data);
      return data;
    } catch (err: any) {
      toast.error(err.response?.data?.message || 'Nesting preview failed');
      return null;
    } finally {
      setNestingModalLoading(false);
    }
  };

  const handleNestingPin = async () => {
    if (!selectedOrderId) return;
    setPinningNesting(true);
    try {
      await precalculatedOrdersApi.pinNesting(selectedOrderId);
      toast.success('Nesting pinned — costs updated');
      setNestingModalOpen(false);
      await load();
    } catch (err: any) {
      toast.error(err.response?.data?.message || 'Failed to pin nesting');
    } finally {
      setPinningNesting(false);
    }
  };

  const handleCalculateExact = async () => {
    if (!selectedModelId) return;
    setExactSheetLoading(true);
    const cleanWood: Record<string, string> = {};
    Object.entries(woodOverrides).forEach(([k, v]) => { if (v !== k) cleanWood[k] = v; });
    const cleanEdge: Record<string, string> = {};
    Object.entries(edgeBandOverrides).forEach(([k, v]) => { if (v !== k) cleanEdge[k] = v; });
    try {
      const { data } = await precalculatedOrdersApi.calculateExactSheetCost({
        modelId: selectedModelId,
        quantity: itemQty,
        parameters: {},
        options: {},
        dimensionOverrides: dimOverrides,
        woodMaterialOverrides: Object.keys(cleanWood).length > 0 ? cleanWood : undefined,
        edgeBandOverrides: Object.keys(cleanEdge).length > 0 ? cleanEdge : undefined,
        metalColorOverrides: Object.keys(metalColorOverrides).length > 0 ? metalColorOverrides : undefined,
        profitPct,
        wastePct,
        overheadCost,
        substitutions: Object.values(substitutionChoices),
      });
      setExactSheetCost(data);
    } catch {
      toast.error('Exact sheet calculation failed');
    } finally {
      setExactSheetLoading(false);
    }
  };

  const handleDimChange = (key: string, value: number) => {
    setDimOverrides(prev => ({ ...prev, [key]: value }));
    setSubstitutionChoices({});
  };

  const orderTotal = (order: any) =>
    (order.items || []).reduce((s: number, i: any) => s + Number(i.lineTotal || 0), 0);

  const isPosted = selectedOrder?.status === 'POSTED';
  const items = selectedOrder?.items || [];

  // ── Render ──────────────────────────────────────────────────
  return (
    <div className="pco-page">
      {/* ── Header ─────────────────────────────────────────── */}
      <div className="pco-header">
        <div>
          <h1>{t('pco.title')}</h1>
          <div className="pco-header-sub">{t('pco.desc')}</div>
        </div>
      </div>

      {/* ── Body: Sidebar + Main ───────────────────────────── */}
      <div className="pco-body">
        {/* ── Left: Draft Sidebar ────────────────────────── */}
        <DraftSidebar
          orders={orders}
          selectedOrderId={selectedOrderId}
          onSelectOrder={setSelectedOrderId}
          onCreateOrder={handleCreateOrder}
          onDeleteOrder={handleDeleteDraft}
          onDuplicateOrder={handleDuplicateOrder}
          viewMode={viewMode}
          onViewModeChange={setViewMode}
          canViewAll={canViewAll}
          searchText={searchText}
          onSearchChange={setSearchText}
        />

        {/* ── Right: Main Content ────────────────────────── */}
        <div className="pco-main">
          {selectedOrder ? (
            <>
              {/* ── Draft Header ────────────────────────── */}
              <DraftHeader
                order={selectedOrder}
                onEditHeader={handleEditHeader}
                onDownloadPdf={handleDownloadPdf}
                onPreviewNesting={() => setNestingModalOpen(true)}
                onPostOrder={handlePostOrder}
                canPost={!isPosted && costPreview?.canPost !== false}
                postDisabledReason={
                  isPosted ? 'Already posted' :
                  costPreview?.canPost === false ? (costPreview?.blockingReason || 'Resolve issues first') :
                  undefined
                }
                hasItems={items.length > 0}
              />

              {/* ── Items Area ──────────────────────────── */}
              <div className="pco-items-area">
                {/* ── Saved Items ────────────────────────── */}
                {items.length > 0 && (
                  <div className="pco-items-grid">
                    {items.map((item: any) => (
                      <ItemCard
                        key={item.id}
                        item={item}
                        orderId={selectedOrderId}
                        isPosted={isPosted}
                        onRemove={handleRemoveItem}
                        onUpdateQty={handleUpdateItemQty}
                        onShowBreakdown={setBreakdownItem}
                      />
                    ))}
                  </div>
                )}

                {/* ── Order Footer Stats ─────────────────── */}
                {items.length > 0 && (
                  <div className="pco-order-footer" style={{ borderRadius: '10px', marginBottom: '16px' }}>
                    <div className="pco-order-footer-stats">
                      <span>{items.length} item{items.length !== 1 ? 's' : ''}</span>
                      <span>{items.reduce((s: number, i: any) => s + (i.quantity || 1), 0)} units</span>
                    </div>
                    <div className="pco-order-footer-total">
                      SAR {orderTotal(selectedOrder).toFixed(2)}
                    </div>
                  </div>
                )}

                {/* ── Add Item Wizard ────────────────────── */}
                {!isPosted && (
                  <ItemWizard
                    models={models}
                    selectedModelId={selectedModelId}
                    onModelChange={setSelectedModelId}
                    salesConfig={salesConfig}
                    dimOverrides={dimOverrides}
                    onDimChange={handleDimChange}
                    woodOverrides={woodOverrides}
                    edgeBandOverrides={edgeBandOverrides}
                    metalColorOverrides={metalColorOverrides}
                    onWoodChange={(gId, mId) => setWoodOverrides(prev => ({ ...prev, [gId]: mId }))}
                    onEdgeBandChange={(gId, mId) => setEdgeBandOverrides(prev => ({ ...prev, [gId]: mId }))}
                    onMetalColorChange={(pId, c) => setMetalColorOverrides(prev => ({ ...prev, [pId]: c }))}
                    quantity={itemQty}
                    onQuantityChange={setItemQty}
                    costPreview={costPreview}
                    costLoading={costLoading}
                    profitPct={profitPct}
                    wastePct={wastePct}
                    overheadCost={overheadCost}
                    onProfitChange={setProfitPct}
                    onWasteChange={setWastePct}
                    onOverheadChange={setOverheadCost}
                    itemNotes={itemNotes}
                    onNotesChange={setItemNotes}
                    substitutionChoices={substitutionChoices}
                    onSubstitutionPick={(bomPartId, choice) => {
                      setSubstitutionChoices(prev => choice ? { ...prev, [bomPartId]: choice } : (() => { const n = { ...prev }; delete n[bomPartId]; return n; })());
                    }}
                    exactSheetCost={exactSheetCost}
                    exactSheetLoading={exactSheetLoading}
                    onCalculateExact={handleCalculateExact}
                    onAddItem={handleAddItem}
                    disabled={isPosted}
                  />
                )}
              </div>
            </>
          ) : (
            <div className="pco-empty-state">
              <div className="pco-empty-icon">📋</div>
              <div className="pco-empty-title">No quote selected</div>
              <div className="pco-empty-sub">Select a quote from the sidebar or create a new one</div>
            </div>
          )}
        </div>
      </div>

      {/* ── Modals ───────────────────────────────────────────── */}
      <ConfirmModal
        open={confirmModal.open}
        message={confirmModal.message}
        onConfirm={confirmModal.onConfirm}
        onCancel={() => setConfirmModal(prev => ({ ...prev, open: false }))}
      />

      {nestingModalOpen && selectedOrder && (
        <PreviewNestingModal
          orderId={selectedOrderId}
          onClose={() => setNestingModalOpen(false)}
          onLoad={handleNestingLoad}
          onPin={handleNestingPin}
          loading={nestingModalLoading}
          data={nestingModalData}
          pinning={pinningNesting}
        />
      )}

      {breakdownItem && (
        <ItemBreakdownModal
          item={breakdownItem}
          onClose={() => setBreakdownItem(null)}
        />
      )}
    </div>
  );
}
