import { useEffect, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import toast from 'react-hot-toast';
import { planningApi } from '../../api/planning';
import { productConfigApi } from '../../api/productConfig';
import { ConfirmModal } from '../../components/ConfirmModal';
import { SkeletonList, SkeletonTable } from '../../components/Skeleton';
import '../../components/Skeleton.css';
import './ProductConfig.css';

const PAGE_SIZE = 20;

export default function ConfiguredItemsPage() {
  const { t } = useTranslation();
  const [items, setItems] = useState<any[]>([]);
  const [models, setModels] = useState<any[]>([]);
  const [selectedId, setSelectedId] = useState('');
  const [bomPreview, setBomPreview] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [bomLoading, setBomLoading] = useState(false);

  // Enhancement 10: Regenerate BOM + cost display
  const [regenerating, setRegenerating] = useState(false);
  const [costData, setCostData] = useState<any>(null);

  // Filters
  const [searchText, setSearchText] = useState('');
  const [modelFilter, setModelFilter] = useState('');
  const [page, setPage] = useState(0);

  // Enhancement 15: Confirm modal
  const [confirmModal, setConfirmModal] = useState<{ open: boolean; message: string; onConfirm: () => void }>({
    open: false, message: '', onConfirm: () => {},
  });

  const load = async () => {
    setLoading(true);
    try {
      const [{ data }, { data: modelData }] = await Promise.all([
        productConfigApi.listConfiguredItems(),
        productConfigApi.listModels(),
      ]);
      setItems(data);
      setModels(modelData);
      if (!selectedId && data[0]) setSelectedId(data[0].id);
    } catch {
      toast.error(t('common.loadError'));
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => { load(); }, []);

  // Client-side filtering
  const filtered = useMemo(() => {
    let result = items;
    if (searchText.trim()) {
      const q = searchText.toLowerCase();
      result = result.filter(item =>
        (item.generatedCode || '').toLowerCase().includes(q) ||
        (item.model?.name || '').toLowerCase().includes(q) ||
        (item.order?.orderNumber || '').toLowerCase().includes(q)
      );
    }
    if (modelFilter) {
      result = result.filter(item => item.modelId === modelFilter);
    }
    return result;
  }, [items, searchText, modelFilter]);

  // Pagination
  const totalPages = Math.ceil(filtered.length / PAGE_SIZE);
  const paged = useMemo(() => {
    const start = page * PAGE_SIZE;
    return filtered.slice(start, start + PAGE_SIZE);
  }, [filtered, page]);

  // Reset page when filters change
  useEffect(() => { setPage(0); }, [searchText, modelFilter]);

  useEffect(() => {
    if (!selectedId) return;
    setBomLoading(true);
    setCostData(null);
    planningApi.getBom(selectedId)
      .then(({ data }) => {
        setBomPreview(data);
        // Calculate cost from BOM rows
        const totalMaterialCost = (data || []).reduce((sum: number, row: any) => {
          const unitCost = Number(row.material?.currentCost || row.material?.defaultCost || 0);
          const area = (row.width || 0) * (row.height || 0) / 1000000; // m²
          const qty = row.quantity || 1;
          return sum + (unitCost * qty * (area > 0 ? area : 1));
        }, 0);
        setCostData({ materialCost: totalMaterialCost, partCount: data.length });
      })
      .catch(() => setBomPreview([]))
      .finally(() => setBomLoading(false));
  }, [selectedId]);

  // Enhancement 10: Regenerate BOM
  const regenerateBom = async () => {
    if (!selectedId) return;
    setConfirmModal({
      open: true,
      message: t('pc.regenerateBomConfirm', 'Regenerate the BOM for this configured item? This will recalculate all parts based on the current template.'),
      onConfirm: async () => {
        setConfirmModal(prev => ({ ...prev, open: false }));
        setRegenerating(true);
        try {
          const { data } = await planningApi.generateBom(selectedId);
          setBomPreview(data);
          toast.success(t('pc.bomRegenerated', 'BOM regenerated successfully'));
        } catch (err: any) {
          toast.error(err.response?.data?.message || 'Regeneration failed');
        } finally {
          setRegenerating(false);
        }
      },
    });
  };

  return (
    <div className="pc-page">
      <div className="pc-header">
        <div>
          <h1>{t('modules.configuredItems')}</h1>
          <p className="text-muted">{t('pc.modelsDesc')}</p>
        </div>
      </div>

      <div className="pc-grid">
        <div className="pc-card">
          <h3>{t('modules.configuredItems')} <span className="text-muted text-sm">({filtered.length} total)</span></h3>

          {/* Search & Filters */}
          <div style={{ display: 'flex', gap: '8px', marginBottom: '10px', flexWrap: 'wrap' }}>
            <input
              className="input"
              placeholder={t('pc.searchConfiguredItems', 'Search by code, model, or order...')}
              value={searchText}
              onChange={e => setSearchText(e.target.value)}
              style={{ flex: 1, minWidth: '180px', fontSize: '0.82rem' }}
            />
            <select
              className="select"
              value={modelFilter}
              onChange={e => setModelFilter(e.target.value)}
              style={{ minWidth: '150px', fontSize: '0.82rem' }}
            >
              <option value="">{t('pc.allModels', 'All Models')}</option>
              {models.map(m => <option key={m.id} value={m.id}>{m.name}</option>)}
            </select>
          </div>

          {/* Loading skeleton */}
          {loading && <SkeletonList count={6} />}

          {!loading && (
            <div className="pc-list">
              {paged.map((item) => (
                <button
                  key={item.id}
                  className={`pc-list-item ${selectedId === item.id ? 'pc-list-item--active' : ''}`}
                  onClick={() => setSelectedId(item.id)}
                  style={{ textAlign: 'left' }}
                >
                  <div style={{ fontWeight: 700 }}>{item.generatedCode}</div>
                  <div className="text-muted text-sm">{item.model?.name} • {item.order?.orderNumber || '—'}</div>
                  <div className="text-muted text-sm">{item.summaryJson?.lines?.join(' • ') || '—'}</div>
                </button>
              ))}
              {paged.length === 0 && <div className="text-muted" style={{ padding: '12px' }}>{t('pc.noItemsMatch', 'No items match your filters')}</div>}
            </div>
          )}

          {/* Pagination */}
          {!loading && totalPages > 1 && (
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginTop: '10px', fontSize: '0.78rem' }}>
              <button
                className="btn btn-outline btn-sm"
                disabled={page === 0}
                onClick={() => setPage(p => p - 1)}
              >
                ← {t('common.prev')}
              </button>
              <span className="text-muted">
                {t('common.pageOf', { page: page + 1, totalPages })}
              </span>
              <button
                className="btn btn-outline btn-sm"
                disabled={page >= totalPages - 1}
                onClick={() => setPage(p => p + 1)}
              >
                {t('common.next')} →
              </button>
            </div>
          )}
        </div>

        <div className="pc-card">
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '12px' }}>
            <h3 style={{ margin: 0 }}>{t('pco.preview')}</h3>
            {selectedId && (
              <button
                className="btn btn-outline btn-sm"
                onClick={regenerateBom}
                disabled={regenerating}
                title={t('pc.regenerateBom', 'Regenerate BOM from current template')}
              >
                {regenerating ? '⏳' : '🔄'} {t('pc.regenerateBom', 'Regenerate BOM')}
              </button>
            )}
          </div>
          {selectedId ? (
            <>
              <div className="pc-preview-box">
                {items.find((entry) => entry.id === selectedId)?.summaryJson?.lines?.map((line: string) => (
                  <div key={line} style={{ marginBottom: '0.35rem' }}>{line}</div>
                ))}
              </div>

              {/* Enhancement 10: Cost display */}
              {costData && (
                <div style={{
                  display: 'flex', gap: '16px', marginTop: '12px', padding: '10px 14px',
                  borderRadius: '8px', background: 'rgba(16,185,129,0.06)', border: '1px solid rgba(16,185,129,0.2)',
                }}>
                  <div>
                    <div style={{ fontSize: '0.68rem', color: 'var(--text-muted)', fontWeight: 600 }}>{t('pc.partCount', 'Parts')}</div>
                    <div style={{ fontSize: '1.2rem', fontWeight: 700 }}>{costData.partCount}</div>
                  </div>
                  <div>
                    <div style={{ fontSize: '0.68rem', color: 'var(--text-muted)', fontWeight: 600 }}>{t('pc.estimatedCost', 'Est. Material Cost')}</div>
                    <div style={{ fontSize: '1.2rem', fontWeight: 700, color: '#10b981' }}>
                      {costData.materialCost > 0 ? `${costData.materialCost.toFixed(2)} SAR` : '—'}
                    </div>
                  </div>
                </div>
              )}

              <h3 style={{ marginTop: '1rem' }}>{t('modules.bomTemplates')}</h3>

              {/* Loading skeleton for BOM table */}
              {bomLoading && <SkeletonTable rows={4} cols={5} />}

              {!bomLoading && (
                <div className="pc-table-wrap">
                  <table className="pc-table">
                    <thead>
                      <tr>
                        <th>{t('pc.partName')}</th>
                        <th>{t('pc.widthFormula', 'Width')}</th>
                        <th>{t('pc.heightFormula', 'Height')}</th>
                        <th>{t('pc.quantityFormula', 'Qty')}</th>
                        <th>{t('pc.material')}</th>
                      </tr>
                    </thead>
                    <tbody>
                      {bomPreview.map((row) => (
                        <tr key={`${row.partName}-${row.width}-${row.height}`}>
                          <td style={{ fontWeight: 600 }}>{row.partName}</td>
                          <td className="font-mono">{row.width}</td>
                          <td className="font-mono">{row.height}</td>
                          <td className="font-mono">{row.quantity}</td>
                          <td>{row.material?.name || '-'}</td>
                        </tr>
                      ))}
                      {bomPreview.length === 0 && (
                        <tr><td colSpan={5} className="text-muted">{t('pc.noBomData', 'No BOM data. Click "Regenerate BOM" to generate.')}</td></tr>
                      )}
                    </tbody>
                  </table>
                </div>
              )}
            </>
          ) : (
            <div className="text-muted">{t('pco.createFirst')}</div>
          )}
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
    </div>
  );
}
