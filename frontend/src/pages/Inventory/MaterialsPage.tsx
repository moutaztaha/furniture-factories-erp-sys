import React, { useEffect, useState, useMemo, useRef } from 'react';
import { useTranslation } from 'react-i18next';
import toast from 'react-hot-toast';
import api from '../../api/client';
import { useRuntimeSettingsStore } from '../../store/runtimeSettingsStore';
import { useAuthStore } from '../../store/authStore';
import './Materials.css';

// ── Constants ────────────────────────────────────────────────────────────
const UNIT_CATEGORIES: any = {
  COUNT: { name: 'Count/Pieces', units: ['pcs', 'each', 'units', 'pieces'] },
  LENGTH: { name: 'Length', units: ['mm', 'cm', 'm', 'in', 'ft'] },
  AREA: { name: 'Area', units: ['mm²', 'cm²', 'm²', 'in²', 'ft²'] },
  TIME: { name: 'Time', units: ['min', 'hour'] },
  VOLUME: { name: 'Volume', units: ['ml', 'l', 'gal'] },
  WEIGHT: { name: 'Weight', units: ['mg', 'g', 'kg', 'lb', 'ton'] },
  PACKAGING: { name: 'Packaging', units: ['pack', 'box', 'case', 'pallet', 'roll', 'sheet', 'bottle', 'bundle', 'tube', 'bag', 'carton', 'drum'] },
};
const ALL_UNITS = [...new Set(Object.values(UNIT_CATEGORIES).flatMap((c: any) => c.units))];

export default function MaterialsPage() {
  const { t } = useTranslation();
  const { user } = useAuthStore();
  const { settings } = useRuntimeSettingsStore();
  const currency = settings.regional.currency;
  
  // Data State
  const [materials, setMaterials] = useState<any[]>([]);
  const [categories, setCategories] = useState<any[]>([]);
  const [materialTypes, setMaterialTypes] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [stats, setStats] = useState({ total: 0, value: 0, avg: 0 });
  
  // Pagination & Filter State
  const [search, setSearch] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(20);
  const [totalPages, setTotalPages] = useState(1);
  const [categoryFilter, setCategoryFilter] = useState('');
  const [subCategoryFilter, setSubCategoryFilter] = useState('');
  const [sortField, setSortField] = useState('name');
  const [sortOrder, setSortOrder] = useState<'asc'|'desc'>('asc');
  
  // UI State
  const [showFilters, setShowFilters] = useState(false);
  const [uploadOpen, setUploadOpen] = useState(false);
  const [modalOpen, setModalOpen] = useState(false);
  const [historyOpen, setHistoryOpen] = useState(false);
  const [whereUsedOpen, setWhereUsedOpen] = useState(false);
  const [whereUsedData, setWhereUsedData] = useState<any | null>(null);
  const [historyData, setHistoryData] = useState<any[]>([]);
  const [previewImage, setPreviewImage] = useState<string | null>(null);
  const [categoriesModalOpen, setCategoriesModalOpen] = useState(false);
  const [materialTypesModalOpen, setMaterialTypesModalOpen] = useState(false);

  // Sheet Sizes State
  const [sheetModalOpen, setSheetModalOpen] = useState(false);
  const [sheetMat, setSheetMat] = useState<any>(null);
  const [sheetSizes, setSheetSizes] = useState<any[]>([]);
  const [sheetForm, setSheetForm] = useState({ widthCm: '', heightCm: '', groupLabel: 'A', priority: '0', stockQty: '0', minStock: '0', costPerSheet: '' });

  // Form State
  const [editId, setEditId] = useState<string | null>(null);
  const [form, setForm] = useState<any>({
    code: '', name: '', brand: '', category: '', subCategory: '', description: '',
    materialType: 'PRODUCTION', currentCost: 0, unitCategory: 'COUNT',
    stockUnit: 'pcs', purchaseUnit: 'pcs', issueUnit: 'pcs', bomUnit: 'pcs',
    purchaseToStock: 1, issueToStock: 1, bomToStock: 1, purchasePackSize: 1,
    imagePath: '', colorVariantGroup: ''
  });

  // ── Data Loading ─────────────────────────────────────────────────────────

  useEffect(() => {
    const timer = setTimeout(() => setDebouncedSearch(search), 300);
    return () => clearTimeout(timer);
  }, [search]);

  const loadCategories = async () => {
    try {
      const { data } = await api.get('/materials/categories');
      setCategories(data);
    } catch { toast.error('Failed to load categories'); }
  };

  const loadMaterialTypes = async () => {
    try {
      const { data } = await api.get('/materials/types');
      setMaterialTypes(data);
    } catch { toast.error('Failed to load material types'); }
  };

  const loadData = async () => {
    try {
      setLoading(true);
      const { data } = await api.get('/materials', {
        params: { search: debouncedSearch, page, pageSize, category: categoryFilter || undefined, subCategory: subCategoryFilter || undefined, sortField, sortOrder }
      });
      setMaterials(data.data);
      setTotalPages(data.pagination.totalPages);
      
      const v = data.data.reduce((acc: number, m: any) => acc + (m.currentCost || 0), 0);
      setStats({
        total: data.pagination.total,
        value: v,
        avg: data.data.length ? v / data.data.length : 0
      });
    } catch {
      toast.error(t('common.loadError', 'Failed to load data'));
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => { loadCategories(); loadMaterialTypes(); }, []);
  useEffect(() => { loadData(); }, [debouncedSearch, page, pageSize, categoryFilter, subCategoryFilter, sortField, sortOrder]);

  const handleSort = (field: string) => {
    if (sortField === field) setSortOrder(sortOrder === 'asc' ? 'desc' : 'asc');
    else { setSortField(field); setSortOrder('asc'); }
  };

  // ── Actions ──────────────────────────────────────────────────────────────

  const resetForm = () => {
    setEditId(null);
    setForm({
      code: '', name: '', brand: '', category: 'BOARD', subCategory: '', description: '',
      materialType: 'PRODUCTION', currentCost: 0, unitCategory: 'COUNT',
      stockUnit: 'pcs', purchaseUnit: 'pcs', issueUnit: 'pcs', bomUnit: 'pcs',
      purchaseToStock: 1, issueToStock: 1, bomToStock: 1, purchasePackSize: 1,
      imagePath: '', colorVariantGroup: '', thickness: '', defaultSheetWidth: '', defaultSheetHeight: ''
    });
  };

  const openAdd = () => { resetForm(); setModalOpen(true); };
  
  const openEdit = (mat: any) => {
    setEditId(mat.id);
    setForm({
      code: mat.code, name: mat.name, brand: mat.brand || '', category: mat.category, subCategory: mat.subCategory || '',
      description: mat.description || '', materialType: mat.materialType || 'PRODUCTION',
      currentCost: mat.currentCost || 0, unitCategory: mat.unitCategory || 'COUNT',
      stockUnit: mat.stockUnit || 'pcs', purchaseUnit: mat.purchaseUnit || 'pcs',
      issueUnit: mat.issueUnit || 'pcs', bomUnit: mat.bomUnit || 'pcs',
      purchaseToStock: mat.purchaseToStock || 1, issueToStock: mat.issueToStock || 1,
      bomToStock: mat.bomToStock || 1, purchasePackSize: mat.purchasePackSize || 1,
      imagePath: mat.imagePath || '', colorVariantGroup: mat.colorVariantGroup || '',
      thickness: mat.thickness || '', defaultSheetWidth: mat.defaultSheetWidth || '', defaultSheetHeight: mat.defaultSheetHeight || ''
    });
    setModalOpen(true);
  };

  const duplicateMaterial = async (mat: any) => {
    let newCode = mat.code + '-COPY';
    
    // Attempt to auto-increment code
    const match = mat.code.match(/^(.*?)(\d+)$/);
    if (match) {
      const prefix = match[1];
      const numStr = match[2];
      try {
        const { data } = await api.get('/materials', { 
          params: { search: prefix, sortField: 'code', sortOrder: 'desc', pageSize: 50 } 
        });
        const matching = data.data.filter((m: any) => m.code.startsWith(prefix));
        
        let highestNum = parseInt(numStr, 10);
        for (const m of matching) {
          const mMatch = m.code.match(new RegExp(`^${prefix.replace(/[-/\\^$*+?.()|[\]{}]/g, '\\$&')}(\\d+)$`));
          if (mMatch) {
            const mNum = parseInt(mMatch[1], 10);
            if (mNum > highestNum) highestNum = mNum;
          }
        }
        
        newCode = prefix + String(highestNum + 1).padStart(numStr.length, '0');
      } catch (e) {
        // Fallback to simple increment of the current one if API fails
        newCode = prefix + String(parseInt(numStr, 10) + 1).padStart(numStr.length, '0');
      }
    }

    setEditId(null);
    setForm({
      code: newCode, name: mat.name + ' (Copy)', brand: mat.brand || '', category: mat.category, subCategory: mat.subCategory || '',
      description: mat.description || '', materialType: mat.materialType || 'PRODUCTION',
      currentCost: mat.currentCost || 0, unitCategory: mat.unitCategory || 'COUNT',
      stockUnit: mat.stockUnit || 'pcs', purchaseUnit: mat.purchaseUnit || 'pcs',
      issueUnit: mat.issueUnit || 'pcs', bomUnit: mat.bomUnit || 'pcs',
      purchaseToStock: mat.purchaseToStock || 1, issueToStock: mat.issueToStock || 1,
      bomToStock: mat.bomToStock || 1, purchasePackSize: mat.purchasePackSize || 1,
      imagePath: mat.imagePath || '', colorVariantGroup: mat.colorVariantGroup || '',
      thickness: mat.thickness || '', defaultSheetWidth: mat.defaultSheetWidth || '', defaultSheetHeight: mat.defaultSheetHeight || ''
    });
    setModalOpen(true);
  };

  const submitForm = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const payload = { ...form,
        unit: form.stockUnit,
        currentCost: Number(form.currentCost),
        purchaseToStock: Number(form.purchaseToStock),
        issueToStock: Number(form.issueToStock),
        bomToStock: Number(form.bomToStock),
        purchasePackSize: Number(form.purchasePackSize),
        thickness: form.thickness ? Number(form.thickness) : undefined,
        defaultSheetWidth: form.defaultSheetWidth ? Number(form.defaultSheetWidth) : undefined,
        defaultSheetHeight: form.defaultSheetHeight ? Number(form.defaultSheetHeight) : undefined,
      };
      if (editId) await api.patch(`/materials/${editId}`, payload);
      else await api.post('/materials', payload);
      toast.success(t('common.saved', 'Saved successfully'));
      setModalOpen(false);
      loadData();
    } catch (err: any) {
      toast.error(err.response?.data?.message || 'Error saving material');
    }
  };

  const remove = async (id: string) => {
    if (!confirm(t('common.confirmDelete', 'Are you sure?'))) return;
    try {
      await api.delete(`/materials/${id}`);
      toast.success(t('common.deleted', 'Deleted successfully'));
      loadData();
    } catch (err: any) {
      toast.error(err.response?.data?.message || 'Error deleting material');
    }
  };

  const viewHistory = async (mat: any) => {
    try {
      const { data } = await api.get(`/materials/${mat.id}/price-history`);
      setHistoryData(data);
      setHistoryOpen(true);
    } catch {
      toast.error('Failed to load history');
    }
  };

  const viewWhereUsed = async (mat: any) => {
    try {
      const { data } = await api.get(`/materials/${mat.id}/where-used`);
      setWhereUsedData(data);
      setWhereUsedOpen(true);
    } catch {
      toast.error('Failed to load where-used report');
    }
  };

  const uploadImage = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const fd = new FormData();
    fd.append('image', file);
    try {
      const { data } = await api.post('/materials/upload-image', fd, { headers: { 'Content-Type': 'multipart/form-data' } });
      setForm({ ...form, imagePath: data.imagePath });
      toast.success('Image uploaded');
    } catch {
      toast.error('Image upload failed');
    }
  };

  const importExcel = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const fd = new FormData();
    fd.append('file', file);
    try {
      const { data } = await api.post('/materials/import-excel', fd, { headers: { 'Content-Type': 'multipart/form-data' } });
      toast.success(`Imported: ${data.imported}, Updated: ${data.updated}`);
      if (data.errors?.length) console.warn(data.errors);
      setUploadOpen(false);
      loadData();
    } catch (err: any) {
      toast.error(err.response?.data?.message || 'Import failed');
    }
  };

  const exportExcel = async () => {
    try {
      const { data } = await api.get('/materials/export-excel', { responseType: 'blob' });
      const url = window.URL.createObjectURL(new Blob([data]));
      const link = document.createElement('a');
      link.href = url;
      link.setAttribute('download', `materials_${Date.now()}.xlsx`);
      document.body.appendChild(link);
      link.click();
      link.remove();
    } catch {
      toast.error('Export failed');
    }
  };

  const deleteAll = async () => {
    if (!confirm('Are you ABSOLUTELY SURE you want to delete ALL materials? This cannot be undone. Materials referenced by BOM parts will be skipped.')) return;
    try {
      const { data } = await api.delete('/materials');
      toast.success(`Deleted ${data.deletedCount} materials. ${data.message || ''}`);
      loadData();
    } catch (err: any) {
      toast.error(err.response?.data?.message || 'Failed to delete materials');
    }
  };

  const API_BASE = api.defaults.baseURL?.replace('/api/v1', '') || '';
  const resolveImage = (path: string) => (path ? (path.startsWith('http') ? path : `${API_BASE}${path}`) : '');

  // ── Sheet Sizes ─────────────────────────────────────────────────────────
  const openSheetSizes = async (mat: any) => {
    setSheetMat(mat);
    try {
      const { data } = await api.get(`/materials/${mat.id}/sheet-sizes`);
      setSheetSizes(data);
    } catch { setSheetSizes(mat.sheetSizes || []); }
    setSheetForm({ widthCm: '', heightCm: '', groupLabel: 'A', priority: '0', stockQty: '0', minStock: '0', costPerSheet: '' });
    setSheetModalOpen(true);
  };

  const saveSheetSize = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!sheetMat) return;
    try {
      await api.post(`/materials/${sheetMat.id}/sheet-sizes`, {
        widthCm: Number(sheetForm.widthCm), heightCm: Number(sheetForm.heightCm),
        groupLabel: sheetForm.groupLabel, priority: Number(sheetForm.priority),
        stockQty: Number(sheetForm.stockQty), minStock: Number(sheetForm.minStock),
        costPerSheet: sheetForm.costPerSheet ? Number(sheetForm.costPerSheet) : undefined,
      });
      toast.success('Sheet size saved');
      const { data } = await api.get(`/materials/${sheetMat.id}/sheet-sizes`);
      setSheetSizes(data);
      setSheetForm({ widthCm: '', heightCm: '', groupLabel: 'A', priority: '0', stockQty: '0', minStock: '0', costPerSheet: '' });
    } catch (err: any) { toast.error(err.response?.data?.message || 'Error'); }
  };

  const deleteSheetSize = async (sizeId: string) => {
    if (!sheetMat || !confirm('Delete this sheet size?')) return;
    try {
      await api.delete(`/materials/${sheetMat.id}/sheet-sizes/${sizeId}`);
      toast.success('Deleted');
      const { data } = await api.get(`/materials/${sheetMat.id}/sheet-sizes`);
      setSheetSizes(data);
    } catch { toast.error('Delete failed'); }
  };

  // ── Render ───────────────────────────────────────────────────────────────

  return (
    <div className="mat-page">
      <div className="mat-header">
        <div>
          <h1>{t('modules.materials', 'Materials')}</h1>
          <p>{t('inv.materialsDesc', 'Manage raw materials, components, and consumables.')}</p>
        </div>
      </div>

      <div className="mat-stats">
        <div className="mat-stat-card">
          <div className="label">Total Materials</div>
          <div className="value">{stats.total}</div>
        </div>
        <div className="mat-stat-card">
          <div className="label">Total Value (Current Page)</div>
          <div className="value">{currency} {stats.value.toFixed(2)}</div>
        </div>
        <div className="mat-stat-card">
          <div className="label">Avg Cost (Current Page)</div>
          <div className="value">{currency} {stats.avg.toFixed(2)}</div>
        </div>
      </div>

      <div className="mat-toolbar">
        <div className="search-wrap">
          <span className="search-ico">🔍</span>
          <input type="text" placeholder="Search code, name, brand..." value={search} onChange={e => setSearch(e.target.value)} />
        </div>
        <div className="actions">
          <button className="btn btn-ghost" onClick={() => setShowFilters(!showFilters)}>
            {showFilters ? 'Hide Filters' : 'Advanced Filters'}
          </button>
          <button className="btn btn-ghost" onClick={() => setCategoriesModalOpen(true)}>Manage Categories</button>
          <button className="btn btn-ghost" onClick={() => setMaterialTypesModalOpen(true)}>Manage Types</button>
          <button className="btn btn-ghost" onClick={() => setUploadOpen(true)}>Import Excel</button>
          <button className="btn btn-ghost" onClick={exportExcel}>Export Excel</button>
          <button className="btn btn-ghost" onClick={deleteAll} style={{ color: 'var(--danger-color, #ef4444)' }}>Delete All</button>
          <button className="btn btn-primary" onClick={openAdd}>+ Add Material</button>
        </div>
      </div>

      {showFilters && (
        <div className="mat-filters" style={{ display: 'flex', gap: '16px' }}>
          <div style={{ flex: 1, maxWidth: '300px' }}>
            <label>Category</label>
            <select className="select" value={categoryFilter} onChange={e => { setCategoryFilter(e.target.value); setSubCategoryFilter(''); }} style={{ width: '100%' }}>
              <option value="">All Categories</option>
              {categories.map(c => (
                <option key={c.id} value={c.id}>{c.name}</option>
              ))}
            </select>
          </div>
          {categoryFilter && (
            <div style={{ flex: 1, maxWidth: '300px' }}>
              <label>Sub Category</label>
              <select className="select" value={subCategoryFilter} onChange={e => setSubCategoryFilter(e.target.value)} style={{ width: '100%' }}>
                <option value="">All Sub Categories</option>
                {categories.find(c => c.id === categoryFilter)?.subCategories?.map((s: any) => (
                  <option key={s.id} value={s.id}>{s.name}</option>
                ))}
              </select>
            </div>
          )}
        </div>
      )}

      <div className="mat-table-wrap">
        <table className="mat-table">
          <thead>
            <tr>
              <th>Image</th>
              <th onClick={() => handleSort('code')}>Code {sortField === 'code' ? (sortOrder==='asc'?'↑':'↓'):''}</th>
              <th onClick={() => handleSort('name')}>Name {sortField === 'name' ? (sortOrder==='asc'?'↑':'↓'):''}</th>
              <th>Category</th>
              <th>Size (mm)</th>
              <th onClick={() => handleSort('currentCost')}>Cost ({currency}) {sortField === 'currentCost' ? (sortOrder==='asc'?'↑':'↓'):''}</th>
              <th>Units (P / S / I / B)</th>
              <th>Sheet Sizes</th>
              <th>Actions</th>
            </tr>
          </thead>
          <tbody>
            {loading ? <tr><td colSpan={8} style={{ textAlign:'center' }}>Loading...</td></tr> : materials.length === 0 ? <tr><td colSpan={8} style={{ textAlign:'center' }}>No materials found</td></tr> : materials.map(m => {
              // Phase 6 (parametric-bom-cost spec §7.5): yellow-highlight rows
              // referenced by an active BOM but missing the inputs that area-
              // based costing needs. Without these, BOM preview falls back to
              // flat per-piece cost — surfaces the gap visibly.
              const hasSheet = !!(m.defaultSheetWidth || m.defaultSheetHeight || (m.sheetSizes && m.sheetSizes.length > 0));
              const needsAttention = m.usedInActiveBom && (!m.currentCost || !hasSheet);
              const rowStyle: React.CSSProperties | undefined = needsAttention
                ? { background: 'rgba(255,217,59,0.08)', borderLeft: '3px solid #ffd43b' }
                : undefined;
              return (
              <tr key={m.id} style={rowStyle}>
                <td>
                  {m.imagePath ? <img src={resolveImage(m.imagePath)} alt={m.name} className="mat-thumb" onClick={() => setPreviewImage(resolveImage(m.imagePath))} /> : <div className="mat-thumb-empty">No Img</div>}
                </td>
                <td style={{ fontWeight: 600 }}>{m.code}</td>
                <td>
                  <div>{m.name}</div>
                  {m.brand && <div style={{ fontSize: '0.75rem', color: 'var(--text-muted)' }}>{m.brand}</div>}
                  {needsAttention && (
                    <div
                      style={{ fontSize: '0.68rem', color: '#b58900', marginTop: '4px' }}
                      title={`This material is used by an active BOM template but is missing ${!m.currentCost ? 'currentCost' : ''}${!m.currentCost && !hasSheet ? ' and ' : ''}${!hasSheet ? 'sheet size' : ''}. BOM preview will fall back to flat per-piece cost until you fill these in.`}
                    >
                      ⚠️ Used by BOM — needs {!m.currentCost && !hasSheet ? 'cost & sheet size' : !m.currentCost ? 'cost' : 'sheet size'}
                    </div>
                  )}
                </td>
                <td>
                  <span className="mat-badge mat-badge-blue">
                    {categories.find(c => c.id === m.category)?.name || m.category}
                  </span>
                  {m.subCategory && (
                    <div style={{ fontSize:'0.65rem', color:'#3bc9db', marginTop:'2px' }}>
                      ↳ {categories.find(c => c.id === m.category)?.subCategories?.find((s:any) => s.id === m.subCategory)?.name || m.subCategory}
                    </div>
                  )}
                  <div style={{ fontSize:'0.65rem', color:'var(--text-muted)', marginTop:'2px' }}>
                    Type: {materialTypes.find(t => t.id === m.materialType)?.name || m.materialType}
                  </div>
                  {m.colorVariantGroup && <div style={{ fontSize:'0.65rem', color:'#3bc9db', marginTop:'2px' }}>🔗 {m.colorVariantGroup}</div>}
                </td>
                <td style={{ fontSize: '0.85rem', whiteSpace: 'nowrap' }}>
                  {m.defaultSheetHeight || m.defaultSheetWidth || m.thickness ? (
                    `${m.defaultSheetHeight || 0} × ${m.defaultSheetWidth || 0} × ${m.thickness || 0}`
                  ) : '-'}
                </td>
                <td style={{ fontWeight: 600, color: 'var(--accent-primary)' }}>{currency} {(m.currentCost || 0).toFixed(2)}</td>
                <td>
                  <div style={{ fontSize: '0.75rem' }}>P: {m.purchaseUnit} | S: {m.stockUnit}</div>
                  <div style={{ fontSize: '0.75rem', color: 'var(--text-muted)' }}>I: {m.issueUnit} | B: {m.bomUnit}</div>
                </td>
                <td>
                  {(m.sheetSizes?.length > 0) ? (
                    <button className="btn btn-ghost btn-sm" onClick={() => openSheetSizes(m)} title="Sheet Sizes" style={{ fontSize:'0.72rem' }}>
                      📐 {m.sheetSizes.length} size{m.sheetSizes.length > 1 ? 's' : ''}
                    </button>
                  ) : (
                    <button className="btn btn-ghost btn-sm" onClick={() => openSheetSizes(m)} title="Add Sheet Sizes" style={{ fontSize:'0.72rem', opacity:0.5 }}>
                      + Sheets
                    </button>
                  )}
                </td>
                <td>
                  <div style={{ display: 'flex', gap: '0.5rem' }}>
                    <button className="btn btn-ghost btn-sm" onClick={() => duplicateMaterial(m)} title="Duplicate">📑</button>
                    <button className="btn btn-ghost btn-sm" onClick={() => viewHistory(m)} title="Price History">⏱️</button>
                    <button className="btn btn-ghost btn-sm" onClick={() => viewWhereUsed(m)} title="Where used">🔗</button>
                    <button className="btn btn-ghost btn-sm" onClick={() => openEdit(m)} title="Edit">✏️</button>
                    <button className="btn btn-ghost btn-sm" onClick={() => remove(m.id)} title="Delete" style={{ color: '#ef4444' }}>🗑️</button>
                  </div>
                </td>
              </tr>
              );
            })}
          </tbody>
        </table>
        
        <div className="mat-pagination">
          <div>Showing page {page} of {totalPages}</div>
          <div className="pag-btns">
            <button disabled={page === 1} onClick={() => setPage(page - 1)}>Prev</button>
            <button disabled={page === totalPages || totalPages === 0} onClick={() => setPage(page + 1)}>Next</button>
          </div>
        </div>
      </div>

      {/* ── Add / Edit Modal ── */}
      {modalOpen && (
        <div className="mat-modal-overlay" onMouseDown={(e) => { if (e.target === e.currentTarget) setModalOpen(false); }}>
          <div className="mat-modal">
            <div className="mat-modal-hd">
              <h2>{editId ? 'Edit Material' : 'Add Material'}</h2>
              <button className="btn btn-ghost btn-sm" onClick={() => setModalOpen(false)}>✕</button>
            </div>
            <form onSubmit={submitForm}>
              <div className="mat-modal-body">
                <div className="mat-section-title">Basic Info</div>
                <div className="mat-form-row">
                  <div className="mat-field">
                    <label className="required">Code</label>
                    <input className="input" value={form.code} onChange={e => setForm({...form, code: e.target.value})} required />
                  </div>
                  <div className="mat-field">
                    <label className="required">Name</label>
                    <input className="input" value={form.name} onChange={e => setForm({...form, name: e.target.value})} required />
                  </div>
                </div>
                <div className="mat-form-row cols-3">
                  <div className="mat-field">
                    <label>Brand</label>
                    <input className="input" value={form.brand} onChange={e => setForm({...form, brand: e.target.value})} />
                  </div>
                  <div className="mat-field">
                    <label className="required">Category</label>
                    <select className="select" required value={form.category} onChange={e => setForm({...form, category: e.target.value, subCategory: ''})}>
                      <option value="">Select Category...</option>
                      {categories.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}
                    </select>
                  </div>
                  <div className="mat-field">
                    <label>Sub-Category</label>
                    <select className="select" value={form.subCategory || ''} onChange={e => setForm({...form, subCategory: e.target.value})}>
                      <option value="">None</option>
                      {categories.find(c => c.id === form.category)?.subCategories?.map((s:any) => <option key={s.id} value={s.id}>{s.name}</option>)}
                    </select>
                  </div>
                  <div className="mat-field">
                    <label>Material Type</label>
                    <select className="select" value={form.materialType} onChange={e => setForm({...form, materialType: e.target.value})}>
                      <option value="">Select Type...</option>
                      {materialTypes.map(t => <option key={t.id} value={t.id}>{t.name}</option>)}
                    </select>
                  </div>
                </div>
                <div className="mat-form-row">
                  <div className="mat-field">
                    <label>Color Variant Group</label>
                    <input className="input" value={form.colorVariantGroup} onChange={e => setForm({...form, colorVariantGroup: e.target.value})} placeholder="e.g. METAL_LEG_A — same value for all color variants" />
                  </div>
                </div>
                <div className="mat-form-row full">
                  <div className="mat-field">
                    <label>Description</label>
                    <textarea className="input" rows={2} value={form.description} onChange={e => setForm({...form, description: e.target.value})} />
                  </div>
                </div>
                {(() => {
                  const catName = categories.find(c => c.id === form.category)?.name?.toLowerCase() || '';
                  const subCatName = categories.find(c => c.id === form.category)?.subCategories?.find((s: any) => s.id === form.subCategory)?.name?.toLowerCase() || '';
                  
                  let heightLabel = 'Sheet Height (mm)';
                  let widthLabel = 'Sheet Width (mm)';
                  let thicknessLabel = 'Thickness (mm)';

                  if (catName.includes('panel') || catName.includes('mdf') || catName.includes('plywood')) {
                    heightLabel = 'Sheet Height (mm)';
                    widthLabel = 'Sheet Width (mm)';
                  } else if (catName.includes('metal') || subCatName.includes('profile') || subCatName.includes('linear') || catName.includes('solid wood') || catName.includes('lumber')) {
                    heightLabel = 'Length (mm)';
                    widthLabel = 'Width (mm)';
                  } else if (catName.includes('edge band') || subCatName.includes('edge band') || catName.includes('tape')) {
                    heightLabel = 'Roll Length (m)';
                    widthLabel = 'Tape Width (mm)';
                  } else if (catName.includes('fabric') || catName.includes('leather') || catName.includes('upholstery')) {
                    heightLabel = 'Roll Length (m)';
                    widthLabel = 'Roll Width (mm)';
                    thicknessLabel = 'Thickness / Weight';
                  } else if (catName.includes('hardware') || catName.includes('accessory') || catName.includes('accessories')) {
                    heightLabel = 'Length (mm)';
                    widthLabel = 'Width (mm)';
                    thicknessLabel = 'Depth / Height (mm)';
                  } else if (catName.includes('glass') || catName.includes('mirror')) {
                    heightLabel = 'Height (mm)';
                    widthLabel = 'Width (mm)';
                  } else if (catName.includes('paint') || catName.includes('liquid') || catName.includes('glue') || catName.includes('chemical')) {
                    heightLabel = 'Weight / Volume';
                    widthLabel = 'N/A';
                    thicknessLabel = 'N/A';
                  } else if (catName.includes('consumable') || catName.includes('packaging')) {
                    heightLabel = 'Length / Height (mm) or N/A';
                    widthLabel = 'Width (mm) or N/A';
                    thicknessLabel = 'Thickness / Depth (mm) or N/A';
                  }
                  
                  return (
                    <div className="mat-form-row cols-3">
                      <div className="mat-field">
                        <label>{heightLabel}</label>
                        {heightLabel === 'N/A' ? (
                          <input className="input" disabled value="-" style={{ background: 'var(--bg-body)', cursor: 'not-allowed' }} />
                        ) : (
                          <input className="input" type="number" step="1" min="0" value={form.defaultSheetHeight || ''} onChange={e => setForm({...form, defaultSheetHeight: e.target.value})} />
                        )}
                      </div>
                      <div className="mat-field">
                        <label>{widthLabel}</label>
                        {widthLabel === 'N/A' ? (
                          <input className="input" disabled value="-" style={{ background: 'var(--bg-body)', cursor: 'not-allowed' }} />
                        ) : (
                          <input className="input" type="number" step="1" min="0" value={form.defaultSheetWidth || ''} onChange={e => setForm({...form, defaultSheetWidth: e.target.value})} />
                        )}
                      </div>
                      <div className="mat-field">
                        <label>{thicknessLabel}</label>
                        {thicknessLabel === 'N/A' ? (
                          <input className="input" disabled value="-" style={{ background: 'var(--bg-body)', cursor: 'not-allowed' }} />
                        ) : (
                          <input className="input" type="number" step="0.1" min="0" value={form.thickness || ''} onChange={e => setForm({...form, thickness: e.target.value})} />
                        )}
                      </div>
                      {/* parametric-bom-cost spec §7.5: nudge users to fill these for accurate quoting */}
                      <div className="mat-field" style={{ gridColumn: '1 / -1' }}>
                        <small style={{ color: 'var(--text-muted)', fontSize: '0.72rem', lineHeight: 1.5 }}>
                          💡 Sheet dimensions feed area-based BOM costing. Without them, the live preview falls back to a flat per-piece cost — quotes will be off when this material is used in a configured cabinet.
                        </small>
                      </div>
                    </div>
                  );
                })()}



                <div className="mat-section-title" style={{ marginTop: '0.5rem' }}>Units & Cost</div>
                <div className="mat-form-row cols-3">
                  <div className="mat-field">
                    <label className="required">Current Cost ({currency})</label>
                    <input className="input" type="number" step="0.01" min="0" value={form.currentCost} onChange={e => setForm({...form, currentCost: e.target.value})} required />
                    <small style={{ color: 'var(--text-muted)', fontSize: '0.7rem', display: 'block', marginTop: '4px' }}>
                      💡 Used as cost-per-sheet (or per stock unit) in BOM preview.
                    </small>
                  </div>
                  <div className="mat-field">
                    <label>Stock Unit</label>
                    <select className="select" value={form.stockUnit} onChange={e => setForm({...form, stockUnit: e.target.value})}>
                      {ALL_UNITS.map(u => <option key={u} value={u}>{u}</option>)}
                    </select>
                  </div>
                  <div className="mat-field">
                    <label>Purchase Unit</label>
                    <select className="select" value={form.purchaseUnit} onChange={e => setForm({...form, purchaseUnit: e.target.value})}>
                      {ALL_UNITS.map(u => <option key={u} value={u}>{u}</option>)}
                    </select>
                  </div>
                </div>
                
                <div className="mat-form-row cols-3">
                  <div className="mat-field">
                    <label>Issue Unit</label>
                    <select className="select" value={form.issueUnit} onChange={e => setForm({...form, issueUnit: e.target.value})}>
                      {ALL_UNITS.map(u => <option key={u} value={u}>{u}</option>)}
                    </select>
                  </div>
                  <div className="mat-field">
                    <label>BOM Unit</label>
                    <select className="select" value={form.bomUnit} onChange={e => setForm({...form, bomUnit: e.target.value})}>
                      {ALL_UNITS.map(u => <option key={u} value={u}>{u}</option>)}
                    </select>
                  </div>
                  <div className="mat-field">
                    <label>Purchase Pack Size</label>
                    <input className="input" type="number" step="0.001" min="0" value={form.purchasePackSize} onChange={e => setForm({...form, purchasePackSize: e.target.value})} />
                  </div>
                </div>

                <div className="mat-form-row cols-3">
                  <div className="mat-field">
                    <label>1 Purchase Unit = ? Stock</label>
                    <input className="input" type="number" step="0.0001" min="0" value={form.purchaseToStock} onChange={e => setForm({...form, purchaseToStock: e.target.value})} />
                  </div>
                  <div className="mat-field">
                    <label>1 Issue Unit = ? Stock</label>
                    <input className="input" type="number" step="0.0001" min="0" value={form.issueToStock} onChange={e => setForm({...form, issueToStock: e.target.value})} />
                  </div>
                  <div className="mat-field">
                    <label>1 BOM Unit = ? Stock</label>
                    <input className="input" type="number" step="0.0001" min="0" value={form.bomToStock} onChange={e => setForm({...form, bomToStock: e.target.value})} />
                  </div>
                </div>

                <div className="mat-conv-box">
                  <strong>Conversion Summary:</strong><br />
                  📦 1 {form.purchaseUnit} = {form.purchaseToStock} {form.stockUnit} {form.purchasePackSize > 1 ? `(pack of ${form.purchasePackSize} → ${form.purchaseToStock * form.purchasePackSize} ${form.stockUnit})` : ''}<br />
                  🏭 1 {form.issueUnit} = {form.issueToStock} {form.stockUnit}<br />
                  📋 1 {form.bomUnit} = {form.bomToStock} {form.stockUnit} <strong>(Cost: {((Number(form.currentCost) || 0) * Number(form.bomToStock)).toFixed(4)} {currency})</strong>
                </div>

                <div className="mat-section-title" style={{ marginTop: '0.5rem' }}>Image</div>
                <div className="mat-form-row full">
                  <div className="mat-field" style={{ display: 'flex', alignItems: 'center', gap: '1rem' }}>
                    <label className="btn btn-ghost" style={{ cursor: 'pointer', margin: 0 }}>
                      Upload Image
                      <input type="file" accept="image/*" hidden onChange={uploadImage} />
                    </label>
                    {form.imagePath && <img src={resolveImage(form.imagePath)} alt="preview" style={{ height: '40px', borderRadius: '4px' }} />}
                  </div>
                </div>
              </div>
              <div className="mat-modal-ft">
                <button type="button" className="btn btn-ghost" onClick={() => setModalOpen(false)}>Cancel</button>
                <button type="submit" className="btn btn-primary">Save Material</button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ── Price History Modal ── */}
      {historyOpen && (
        <div className="mat-modal-overlay" onMouseDown={(e) => { if (e.target === e.currentTarget) setHistoryOpen(false); }}>
          <div className="mat-modal" style={{ maxWidth: '400px' }}>
            <div className="mat-modal-hd">
              <h2>Price History</h2>
              <button className="btn btn-ghost btn-sm" onClick={() => setHistoryOpen(false)}>✕</button>
            </div>
            <div className="mat-modal-body">
              {historyData.length === 0 ? <p>No history found.</p> : (
                <div className="mat-ph-list">
                  {historyData.map((h: any) => (
                    <div className="mat-ph-item" key={h.id}>
                      <div>
                        <div style={{ fontSize: '0.8rem' }}>{new Date(h.createdAt).toLocaleString()}</div>
                        <div className="note">{h.notes}</div>
                      </div>
                      <div className="price">{currency} {h.price.toFixed(2)}</div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* ── Where-used Modal ── */}
      {whereUsedOpen && whereUsedData && (
        <div className="mat-modal-overlay" onMouseDown={(e) => { if (e.target === e.currentTarget) setWhereUsedOpen(false); }}>
          <div className="mat-modal" style={{ maxWidth: '720px' }}>
            <div className="mat-modal-hd">
              <h2>Where used: {whereUsedData.material?.name}</h2>
              <button className="btn btn-ghost btn-sm" onClick={() => setWhereUsedOpen(false)}>✕</button>
            </div>
            <div className="mat-modal-body">
              <div style={{ display: 'grid', gap: '1rem' }}>
                <section>
                  <h3 style={{ fontSize: '0.95rem', marginBottom: '0.4rem' }}>BOM templates ({whereUsedData.bomTemplates?.length || 0})</h3>
                  {!whereUsedData.bomTemplates?.length ? <p style={{ fontSize: '0.8rem', color: 'var(--text-muted)' }}>Not referenced.</p> : (
                    <div style={{ maxHeight: '160px', overflowY: 'auto', fontSize: '0.82rem' }}>
                      {whereUsedData.bomTemplates.map((t: any, i: number) => (
                        <div key={i} style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 90px', gap: '6px', padding: '4px 0', borderBottom: '1px solid var(--border, #eee)' }}>
                          <span>{t.modelName || '(model)'} — {t.templateName}</span>
                          <span style={{ color: 'var(--text-muted)' }}>{t.partName}</span>
                          <span style={{ color: '#666', fontSize: '0.72rem' }}>{t.role}</span>
                        </div>
                      ))}
                    </div>
                  )}
                </section>
                <section>
                  <h3 style={{ fontSize: '0.95rem', marginBottom: '0.4rem' }}>Open requirements ({whereUsedData.openRequirements?.length || 0})</h3>
                  {!whereUsedData.openRequirements?.length ? <p style={{ fontSize: '0.8rem', color: 'var(--text-muted)' }}>No active orders need this material.</p> : (
                    <div style={{ maxHeight: '160px', overflowY: 'auto', fontSize: '0.82rem' }}>
                      {whereUsedData.openRequirements.map((r: any, i: number) => (
                        <div key={i} style={{ display: 'grid', gridTemplateColumns: '120px 1fr 90px', gap: '6px', padding: '4px 0', borderBottom: '1px solid var(--border, #eee)' }}>
                          <span>{r.orderNumber || '(draft)'}</span>
                          <span style={{ color: 'var(--text-muted)' }}>{r.modelName}</span>
                          <span style={{ textAlign: 'right' }}>{r.required.toFixed(2)}</span>
                        </div>
                      ))}
                    </div>
                  )}
                </section>
                <section>
                  <h3 style={{ fontSize: '0.95rem', marginBottom: '0.4rem' }}>Open purchase orders ({whereUsedData.openPurchaseOrders?.length || 0})</h3>
                  {!whereUsedData.openPurchaseOrders?.length ? <p style={{ fontSize: '0.8rem', color: 'var(--text-muted)' }}>None in DRAFT or ORDERED state.</p> : (
                    <div style={{ maxHeight: '160px', overflowY: 'auto', fontSize: '0.82rem' }}>
                      {whereUsedData.openPurchaseOrders.map((p: any, i: number) => (
                        <div key={i} style={{ display: 'grid', gridTemplateColumns: '120px 1fr 90px 80px', gap: '6px', padding: '4px 0', borderBottom: '1px solid var(--border, #eee)' }}>
                          <span>{p.poNumber || '(new)'}</span>
                          <span style={{ color: 'var(--text-muted)' }}>{p.supplier}</span>
                          <span style={{ textAlign: 'right' }}>{p.quantity}</span>
                          <span style={{ color: '#666', fontSize: '0.72rem' }}>{p.status}</span>
                        </div>
                      ))}
                    </div>
                  )}
                </section>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* ── Import Modal ── */}
      {uploadOpen && (
        <div className="mat-modal-overlay" onMouseDown={(e) => { if (e.target === e.currentTarget) setUploadOpen(false); }}>
          <div className="mat-modal" style={{ maxWidth: '450px' }}>
            <div className="mat-modal-hd">
              <h2>Import Materials</h2>
              <button className="btn btn-ghost btn-sm" onClick={() => setUploadOpen(false)}>✕</button>
            </div>
            <div className="mat-modal-body">
              <p style={{ fontSize: '0.875rem', color: 'var(--text-muted)' }}>Upload an Excel file (.xlsx). It must contain columns for Code and Name. Existing codes will be updated.</p>
              <label className="mat-dropzone">
                <div style={{ fontSize: '2rem', marginBottom: '1rem' }}>📄</div>
                <div>Click to browse or drag file here</div>
                <input type="file" accept=".xlsx,.xls" hidden onChange={importExcel} />
              </label>
            </div>
          </div>
        </div>
      )}

      {/* Image Preview Overlay */}
      {previewImage && (
        <div className="mat-img-preview-overlay" onClick={() => setPreviewImage(null)}>
          <img src={previewImage} alt="Preview" />
        </div>
      )}

      {/* ── Sheet Sizes Modal ── */}
      {sheetModalOpen && sheetMat && (
        <div className="mat-modal-overlay" onMouseDown={(e) => { if (e.target === e.currentTarget) setSheetModalOpen(false); }}>
          <div className="mat-modal" style={{ maxWidth: '700px' }}>
            <div className="mat-modal-hd">
              <h2>📐 Sheet Sizes — {sheetMat.name}</h2>
              <button className="btn btn-ghost btn-sm" onClick={() => setSheetModalOpen(false)}>✕</button>
            </div>
            <div className="mat-modal-body">
              <div style={{ marginBottom:'12px', padding:'8px 12px', borderRadius:'8px', background:'rgba(99,102,241,0.08)', border:'1px solid rgba(99,102,241,0.2)', fontSize:'0.78rem', color:'#a5b4fc' }}>
                💡 <strong>Group preference:</strong> System always prefers the smallest sheet that fits the part. Priority 0 = most preferred. If part width exceeds Group A size, system auto-selects Group B.
              </div>

              {/* Existing sizes */}
              {sheetSizes.length > 0 ? (
                <table className="mat-table" style={{ fontSize:'0.82rem', marginBottom:'16px' }}>
                  <thead><tr><th>Size (cm)</th><th>Group</th><th>Priority</th><th>Stock</th><th>Reserved</th><th>Min</th><th>Cost/Sheet</th><th></th></tr></thead>
                  <tbody>
                    {sheetSizes.map(s => {
                      const avail = s.stockQty - s.reservedQty;
                      const low = avail <= s.minStock;
                      return (
                        <tr key={s.id}>
                          <td style={{ fontWeight:700 }}>{s.widthCm} × {s.heightCm}</td>
                          <td><span style={{ padding:'2px 8px', borderRadius:'4px', fontWeight:700, fontSize:'0.72rem', background: s.groupLabel === 'A' ? 'rgba(81,207,102,0.15)' : 'rgba(79,140,255,0.15)', color: s.groupLabel === 'A' ? '#51cf66' : '#4f8cff' }}>{s.groupLabel}</span></td>
                          <td style={{ textAlign:'center' }}>{s.priority}</td>
                          <td><span style={{ fontWeight:700, color: low ? '#ef4444' : '#51cf66' }}>{avail}</span> <span style={{ fontSize:'0.68rem', color:'var(--text-muted)' }}>({s.stockQty})</span></td>
                          <td>{s.reservedQty}</td>
                          <td>{s.minStock}</td>
                          <td>{s.costPerSheet != null ? `${currency} ${s.costPerSheet}` : '—'}</td>
                          <td><button className="btn btn-ghost btn-sm" onClick={() => deleteSheetSize(s.id)} style={{ color:'#ef4444' }}>🗑️</button></td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              ) : (
                <div style={{ textAlign:'center', padding:'20px', color:'var(--text-muted)', marginBottom:'16px' }}>No sheet sizes defined yet. Add one below.</div>
              )}

              {/* Add form */}
              <form onSubmit={saveSheetSize} style={{ border:'1px solid var(--border-color)', borderRadius:'8px', padding:'12px' }}>
                <div style={{ fontWeight:700, marginBottom:'8px', fontSize:'0.85rem' }}>➕ Add / Update Sheet Size</div>
                <div className="mat-form-row cols-3" style={{ gap:'8px' }}>
                  <div className="mat-field">
                    <label>Width (mm)</label>
                    <input className="input" type="number" step="1" value={sheetForm.widthCm} onChange={e => setSheetForm({...sheetForm, widthCm: e.target.value})} placeholder="e.g. 2800" required />
                  </div>
                  <div className="mat-field">
                    <label>Height (mm)</label>
                    <input className="input" type="number" step="1" value={sheetForm.heightCm} onChange={e => setSheetForm({...sheetForm, heightCm: e.target.value})} placeholder="e.g. 2100" required />
                  </div>
                  <div className="mat-field">
                    <label>Group</label>
                    <select className="select" value={sheetForm.groupLabel} onChange={e => setSheetForm({...sheetForm, groupLabel: e.target.value})}>
                      <option value="A">A (Preferred)</option>
                      <option value="B">B</option>
                      <option value="C">C</option>
                    </select>
                  </div>
                </div>
                <div className="mat-form-row cols-3" style={{ gap:'8px', marginTop:'8px' }}>
                  <div className="mat-field">
                    <label>Priority (0 = best)</label>
                    <input className="input" type="number" value={sheetForm.priority} onChange={e => setSheetForm({...sheetForm, priority: e.target.value})} />
                  </div>
                  <div className="mat-field">
                    <label>Stock Qty</label>
                    <input className="input" type="number" value={sheetForm.stockQty} onChange={e => setSheetForm({...sheetForm, stockQty: e.target.value})} />
                  </div>
                  <div className="mat-field">
                    <label>Min Stock Alert</label>
                    <input className="input" type="number" value={sheetForm.minStock} onChange={e => setSheetForm({...sheetForm, minStock: e.target.value})} />
                  </div>
                </div>
                <div className="mat-form-row" style={{ gap:'8px', marginTop:'8px' }}>
                  <div className="mat-field">
                    <label>Cost/Sheet (optional)</label>
                    <input className="input" type="number" step="0.01" value={sheetForm.costPerSheet} onChange={e => setSheetForm({...sheetForm, costPerSheet: e.target.value})} placeholder="—" />
                  </div>
                </div>
                <button className="btn btn-primary btn-sm" type="submit" style={{ marginTop:'10px' }}>Save Sheet Size</button>
              </form>
            </div>
          </div>
        </div>
      )}
      {/* ── Categories Modal ── */}
      {categoriesModalOpen && (
        <div className="mat-modal-overlay" onMouseDown={(e) => { if (e.target === e.currentTarget) setCategoriesModalOpen(false); }}>
          <div className="mat-modal" style={{ maxWidth: '600px' }}>
            <div className="mat-modal-hd">
              <h2>Manage Categories</h2>
              <button className="btn btn-ghost btn-sm" onClick={() => setCategoriesModalOpen(false)}>✕</button>
            </div>
            <div className="mat-modal-body" style={{ maxHeight: '70vh', overflowY: 'auto' }}>
              <div style={{ display: 'flex', gap: '8px', marginBottom: '16px' }}>
                <button className="btn btn-primary btn-sm" onClick={async () => {
                  const name = prompt('Category Name:');
                  if (!name) return;
                  const systemType = prompt('System Type (optional, e.g. BOARD, EDGE_BAND, HARDWARE):');
                  try {
                    await api.post('/materials/categories', { name, systemType: systemType || undefined });
                    toast.success('Category created');
                    loadCategories();
                  } catch { toast.error('Failed to create category'); }
                }}>+ New Category</button>
              </div>

              {categories.length === 0 ? (
                <div style={{ textAlign: 'center', padding: '20px', color: 'var(--text-muted)' }}>No categories yet.</div>
              ) : (
                <div style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
                  {categories.map(c => (
                    <div key={c.id} style={{ border: '1px solid var(--border-color)', borderRadius: '8px', padding: '12px' }}>
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '8px' }}>
                        <div>
                          <span style={{ fontWeight: 600, fontSize: '1.05rem' }}>{c.name}</span>
                          {c.systemType && <span className="mat-badge mat-badge-blue" style={{ marginLeft: '8px', fontSize: '0.7rem' }}>{c.systemType}</span>}
                        </div>
                        <div style={{ display: 'flex', gap: '4px' }}>
                          <button className="btn btn-ghost btn-sm" style={{ fontSize: '0.75rem' }} onClick={async () => {
                            const name = prompt('Sub-Category Name:');
                            if (!name) return;
                            try {
                              await api.post('/materials/subcategories', { categoryId: c.id, name });
                              toast.success('Sub-Category created');
                              loadCategories();
                            } catch { toast.error('Failed to create sub-category'); }
                          }}>+ Sub</button>
                          <button className="btn btn-ghost btn-sm" style={{ color: '#ef4444', fontSize: '0.75rem' }} onClick={async () => {
                            if (!confirm('Delete this category?')) return;
                            try {
                              await api.delete(`/materials/categories/${c.id}`);
                              toast.success('Category deleted');
                              loadCategories();
                            } catch (err: any) { toast.error(err.response?.data?.message || 'Failed to delete category'); }
                          }}>🗑️</button>
                        </div>
                      </div>
                      {c.subCategories && c.subCategories.length > 0 && (
                        <div style={{ paddingLeft: '16px', borderLeft: '2px solid var(--border-color)', display: 'flex', flexDirection: 'column', gap: '4px' }}>
                          {c.subCategories.map((s: any) => (
                            <div key={s.id} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', fontSize: '0.9rem', padding: '4px 8px', background: 'var(--bg-secondary)', borderRadius: '4px' }}>
                              <span>{s.name}</span>
                              <button className="btn btn-ghost btn-sm" style={{ color: '#ef4444', padding: '0 4px' }} onClick={async () => {
                                if (!confirm('Delete this sub-category?')) return;
                                try {
                                  await api.delete(`/materials/subcategories/${s.id}`);
                                  toast.success('Sub-category deleted');
                                  loadCategories();
                                } catch { toast.error('Failed to delete sub-category'); }
                              }}>✕</button>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>
      )}
      {/* ── Material Types Modal ── */}
      {materialTypesModalOpen && (
        <div className="mat-modal-overlay" onMouseDown={(e) => { if (e.target === e.currentTarget) setMaterialTypesModalOpen(false); }}>
          <div className="mat-modal" style={{ maxWidth: '500px' }}>
            <div className="mat-modal-hd">
              <h2>Manage Material Types</h2>
              <button className="btn btn-ghost btn-sm" onClick={() => setMaterialTypesModalOpen(false)}>✕</button>
            </div>
            <div className="mat-modal-body" style={{ maxHeight: '70vh', overflowY: 'auto' }}>
              <div style={{ display: 'flex', gap: '8px', marginBottom: '16px' }}>
                <button className="btn btn-primary btn-sm" onClick={async () => {
                  const name = prompt('Material Type Name:');
                  if (!name) return;
                  const description = prompt('Description (optional):');
                  try {
                    await api.post('/materials/types', { name, description: description || undefined });
                    toast.success('Material Type created');
                    loadMaterialTypes();
                  } catch { toast.error('Failed to create material type'); }
                }}>+ New Type</button>
              </div>

              {materialTypes.length === 0 ? (
                <div style={{ textAlign: 'center', padding: '20px', color: 'var(--text-muted)' }}>No custom types yet.</div>
              ) : (
                <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
                  {materialTypes.map(t => (
                    <div key={t.id} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '10px', border: '1px solid var(--border-color)', borderRadius: '8px' }}>
                      <div>
                        <div style={{ fontWeight: 600 }}>{t.name}</div>
                        {t.description && <div style={{ fontSize: '0.8rem', color: 'var(--text-muted)' }}>{t.description}</div>}
                      </div>
                      <button className="btn btn-ghost btn-sm" style={{ color: '#ef4444' }} onClick={async () => {
                        if (!confirm('Delete this material type?')) return;
                        try {
                          await api.delete(`/materials/types/${t.id}`);
                          toast.success('Material Type deleted');
                          loadMaterialTypes();
                        } catch (err: any) { toast.error(err.response?.data?.message || 'Failed to delete type'); }
                      }}>🗑️</button>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
