import { useEffect, useState, useCallback } from 'react';
import { useTranslation } from 'react-i18next';
import toast from 'react-hot-toast';
import api from '../../api/client';
import { planningApi } from '../../api/planning';
import '../ProductConfig/ProductConfig.css';

export default function StockLevelsPage() {
  const { t } = useTranslation();
  const [materials, setMaterials] = useState<any[]>([]);
  const [categories, setCategories] = useState<any[]>([]);
  const [locations, setLocations] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [adjusting, setAdjusting] = useState<string | null>(null);
  const [adjForm, setAdjForm] = useState({ 
    type: 'IN', 
    quantity: 1,
    postToAccounting: false,
    accountingType: 'OPENING',
    transferLocationId: ''
  });

  const [search, setSearch] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');
  const [categoryFilter, setCategoryFilter] = useState('');
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(50);
  const [totalPages, setTotalPages] = useState(1);

  useEffect(() => {
    const timer = setTimeout(() => {
      setDebouncedSearch(search);
      setPage(1); // Reset to page 1 on new search
    }, 300);
    return () => clearTimeout(timer);
  }, [search]);

  const loadCategoriesAndLocations = async () => {
    try {
      const [catRes, locRes] = await Promise.all([
        api.get('/materials/categories'),
        planningApi.listLocations()
      ]);
      setCategories(catRes.data);
      setLocations(locRes.data);
    } catch {}
  };

  const loadData = useCallback(async () => {
    try {
      setLoading(true);
      const { data } = await api.get('/materials', {
        params: { search: debouncedSearch, category: categoryFilter || undefined, page, pageSize, sortField: 'name', sortOrder: 'asc' }
      });
      setMaterials(data.data);
      setTotalPages(data.pagination?.totalPages || 1);
    } catch {
      toast.error(t('common.loadError', 'Failed to load data'));
    } finally {
      setLoading(false);
    }
  }, [debouncedSearch, categoryFilter, page, pageSize, t]);

  useEffect(() => { loadCategoriesAndLocations(); }, []);
  useEffect(() => { loadData(); }, [loadData]);

  const submitAdjustment = async (materialId: string) => {
    if (adjForm.type === 'TRANSFER' && !adjForm.transferLocationId) {
      toast.error('Please select a destination warehouse');
      return;
    }
    
    try {
      await planningApi.createStockMovement({
        materialId,
        type: adjForm.type,
        quantity: Number(adjForm.quantity),
        locationId: undefined, // Backend default to main
        transferLocationId: adjForm.type === 'TRANSFER' ? adjForm.transferLocationId : undefined,
        postToAccounting: adjForm.postToAccounting,
        accountingType: adjForm.accountingType
      });
      toast.success(t('common.saved', 'Saved successfully'));
      setAdjusting(null);
      loadData();
    } catch (error: any) {
      toast.error(error.response?.data?.message || t('common.saveFailed', 'Failed to save'));
    }
  };

  return (
    <div className="pc-page">
      <div className="pc-header">
        <div>
          <h1>{t('modules.stockLevels', 'Stock Levels')}</h1>
          <p className="text-muted">{t('inv.stockLevelsDesc', 'View and adjust current inventory levels for all materials.')}</p>
        </div>
      </div>

      <div className="mat-toolbar" style={{ margin: '1rem', padding: '1rem', background: 'var(--bg-card)', borderRadius: '12px', border: '1px solid var(--border-color)', display: 'flex', gap: '1rem', alignItems: 'center' }}>
        <div className="search-wrap" style={{ flex: 1, position: 'relative' }}>
          <span style={{ position: 'absolute', left: '10px', top: '50%', transform: 'translateY(-50%)' }}>🔍</span>
          <input className="input" type="text" placeholder="Search code, name, brand..." value={search} onChange={e => setSearch(e.target.value)} style={{ width: '100%', paddingLeft: '35px' }} />
        </div>
        <div>
          <select className="select" value={categoryFilter} onChange={e => { setCategoryFilter(e.target.value); setPage(1); }}>
            <option value="">All Categories</option>
            {categories.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}
          </select>
        </div>
      </div>

      <div className="pc-card" style={{ margin: '0 1rem 2rem 1rem' }}>
        {loading ? <div className="text-muted" style={{ padding: '2rem', textAlign: 'center' }}>{t('common.loading', 'Loading...')}</div> : (
          <div className="pc-list">
            {materials.length === 0 ? <div className="text-muted" style={{ padding: '2rem', textAlign: 'center' }}>No materials found.</div> : materials.map((m) => {
              const level = m.stockLevels?.[0] || { quantityAvailable: 0, quantityReserved: 0, quantityOnOrder: 0, location: null };
              const isEmpty = level.quantityAvailable <= 0;
              const isLow = level.quantityAvailable < 10 && !isEmpty;
              return (
                <div key={m.id} className="pc-list-item">
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', flexWrap: 'wrap', gap: '0.5rem' }}>
                    <div style={{ minWidth: 0 }}>
                      <div style={{ fontWeight: 700 }}>
                        {m.name || '—'}
                        {isEmpty && <span className="pc-tag" style={{ marginInlineStart: '0.5rem', color: '#ef4444', background: '#ef444422' }}>⚠ {t('inv.out', 'Out of Stock')}</span>}
                        {isLow && <span className="pc-tag" style={{ marginInlineStart: '0.5rem', color: '#f59e0b', background: '#f59e0b22' }}>{t('inv.lowStock', 'Low Stock')}</span>}
                      </div>
                      <div className="text-muted text-sm" style={{ display: 'flex', gap: '0.75rem', flexWrap: 'wrap', marginTop: '0.2rem' }}>
                        <span><strong>{m.code}</strong></span>
                        {m.brand && <span>| 🏷️ {m.brand}</span>}
                        <span>| 📦 {m.stockUnit}</span>
                        {(m.defaultSheetHeight || m.defaultSheetWidth || m.thickness) ? (
                          <span>| 📏 {m.defaultSheetHeight || 0} × {m.defaultSheetWidth || 0} × {m.thickness || 0}</span>
                        ) : null}
                      </div>
                      <div style={{ display: 'flex', gap: '1rem', marginTop: '0.35rem', fontSize: '0.85rem' }}>
                        <span style={{ fontWeight: 600, color: 'var(--accent-primary)' }}>📍 {level.location?.name || 'Main'}</span>
                        <span style={{ color: '#22c55e' }}>✓ {t('inv.available', 'Available')}: {level.quantityAvailable}</span>
                        <span style={{ color: '#f59e0b' }}>⏳ {t('inv.reserved', 'Reserved')}: {level.quantityReserved}</span>
                        <span style={{ color: '#6366f1' }}>📦 {t('inv.onOrder', 'On Order')}: {level.quantityOnOrder}</span>
                      </div>
                    </div>
                    <button className="btn btn-sm btn-ghost" onClick={() => setAdjusting(adjusting === m.id ? null : m.id)}>
                      {t('inv.adjustStock', 'Adjust Stock')}
                    </button>
                  </div>
                  {adjusting === m.id && (
                    <div className="pc-row" style={{ marginTop: '0.5rem', alignItems: 'flex-start', gap: '0.75rem', flexWrap: 'wrap', padding: '0.5rem', background: 'var(--bg-card)', border: '1px solid var(--border-color)', borderRadius: '8px' }}>
                      <select className="select" value={adjForm.type} onChange={(e) => setAdjForm({ ...adjForm, type: e.target.value })} style={{ maxWidth: 120 }}>
                        <option value="IN">{t('inv.in', 'Stock In')}</option>
                        <option value="OUT">{t('inv.out', 'Stock Out')}</option>
                        <option value="TRANSFER">{t('inv.transfer', 'Transfer')}</option>
                      </select>
                      
                      <input className="input" type="number" min="1" value={adjForm.quantity} onChange={(e) => setAdjForm({ ...adjForm, quantity: Number(e.target.value) })} style={{ maxWidth: 80 }} />
                      
                      {adjForm.type === 'TRANSFER' && (
                        <select className="select" value={adjForm.transferLocationId} onChange={(e) => setAdjForm({ ...adjForm, transferLocationId: e.target.value })} style={{ maxWidth: 200 }}>
                          <option value="">Select Destination...</option>
                          {locations.map(loc => <option key={loc.id} value={loc.id}>{loc.name}</option>)}
                        </select>
                      )}

                      {(adjForm.type === 'IN' || adjForm.type === 'OUT') && (
                        <div style={{ display: 'flex', flexDirection: 'column', gap: '0.25rem' }}>
                          <label style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', fontSize: '0.85rem', cursor: 'pointer' }}>
                            <input type="checkbox" checked={adjForm.postToAccounting} onChange={(e) => setAdjForm({ ...adjForm, postToAccounting: e.target.checked, accountingType: adjForm.type === 'IN' ? 'OPENING' : 'WASTAGE' })} />
                            Auto-Post to Accounting
                          </label>
                          
                          {adjForm.postToAccounting && (
                            <select className="select" value={adjForm.accountingType} onChange={(e) => setAdjForm({ ...adjForm, accountingType: e.target.value })} style={{ maxWidth: 200, fontSize: '0.8rem', padding: '0.25rem' }}>
                              {adjForm.type === 'IN' ? (
                                <>
                                  <option value="OPENING">Start of Period (Equity)</option>
                                  <option value="ADJUSTMENT">Inventory Found (Adj)</option>
                                </>
                              ) : (
                                <>
                                  <option value="WASTAGE">Wastage / Damaged</option>
                                  <option value="ADJUSTMENT">Inventory Correction</option>
                                </>
                              )}
                            </select>
                          )}
                        </div>
                      )}
                      <div style={{ flex: 1 }} />
                      <button className="btn btn-primary btn-sm" onClick={() => submitAdjustment(m.id)}>✓ Submit</button>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
        
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '1rem', borderTop: '1px solid var(--border-color)', fontSize: '0.85rem', color: 'var(--text-muted)' }}>
          <div style={{ display: 'flex', gap: '1rem', alignItems: 'center' }}>
            <span>Showing page {page} of {totalPages || 1}</span>
            <select className="select" value={pageSize} onChange={e => { setPageSize(Number(e.target.value)); setPage(1); }} style={{ padding: '0.2rem 0.5rem', height: 'auto', fontSize: '0.8rem', minHeight: 'unset' }}>
              <option value={20}>20 / page</option>
              <option value={50}>50 / page</option>
              <option value={100}>100 / page</option>
              <option value={500}>500 / page</option>
            </select>
          </div>
          <div style={{ display: 'flex', gap: '0.5rem' }}>
            <button className="btn btn-sm btn-ghost" disabled={page === 1} onClick={() => setPage(page - 1)}>Prev</button>
            <button className="btn btn-sm btn-ghost" disabled={page === totalPages || totalPages === 0} onClick={() => setPage(page + 1)}>Next</button>
          </div>
        </div>

      </div>
    </div>
  );
}
