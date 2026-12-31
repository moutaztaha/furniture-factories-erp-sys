// ============================================================
// Item Demand Report — Ordered vs Completed analysis by item
// Includes Smart Normalization, AI Semantic & Hybrid Clustering,
// Drill-down by Orders and by Client Breakdown.
// ============================================================

import { useState, useEffect, useCallback, useRef } from 'react';
import { useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import {
  BarChart, Bar, XAxis, YAxis, Tooltip, ResponsiveContainer, CartesianGrid, Legend,
} from 'recharts';
import api from '../../api/client';
import toast from 'react-hot-toast';
import './ItemDemandPage.css';

type Preset = 'today' | 'week' | 'month' | 'quarter' | 'year' | 'custom';
export type GroupingMode = 'RULES' | 'AI' | 'HYBRID' | 'EXACT';

const MATERIAL_TYPES = ['WOOD', 'METAL', 'UPHOLSTERY', 'ACCESSORIES', 'MIXED', 'WAREHOUSE', 'PAINTING', 'PURCHASING'];

const getPresetDates = (preset: Preset): { from: string; to: string } => {
  const now = new Date();
  const fmt = (d: Date) => d.toISOString().slice(0, 10);
  const to = fmt(now);
  switch (preset) {
    case 'today': return { from: to, to };
    case 'week': {
      const d = new Date(now);
      d.setDate(d.getDate() - 7);
      return { from: fmt(d), to };
    }
    case 'month': {
      const d = new Date(now);
      d.setMonth(d.getMonth() - 1);
      return { from: fmt(d), to };
    }
    case 'quarter': {
      const d = new Date(now);
      d.setMonth(d.getMonth() - 3);
      return { from: fmt(d), to };
    }
    case 'year': {
      const d = new Date(now);
      d.setFullYear(d.getFullYear() - 1);
      return { from: fmt(d), to };
    }
    default: return { from: '', to: '' };
  }
};

// --- Multi-select component ---
function MultiSelect({
  options, selected, onChange, placeholder, loading,
}: {
  options: string[];
  selected: string[];
  onChange: (v: string[]) => void;
  placeholder: string;
  loading?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const [search, setSearch] = useState('');
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const handler = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener('mousedown', handler);
    return () => document.removeEventListener('mousedown', handler);
  }, []);

  const filtered = options.filter((o) =>
    o.toLowerCase().includes(search.toLowerCase()),
  );

  const toggle = (name: string) => {
    onChange(
      selected.includes(name)
        ? selected.filter((s) => s !== name)
        : [...selected, name],
    );
  };

  return (
    <div className="idp-multiselect" ref={ref}>
      <div className="idp-ms-trigger" onClick={() => setOpen(!open)}>
        <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
          {selected.length === 0 ? placeholder : selected.length === options.length ? 'All items' : `${selected.length} selected`}
        </span>
        {selected.length > 0 && <span className="count-badge">{selected.length}</span>}
        <span style={{ fontSize: '0.6rem', marginLeft: 'auto' }}>{open ? '▲' : '▼'}</span>
      </div>
      {open && (
        <div className="idp-ms-dropdown">
          <div className="idp-ms-search">
            <input
              placeholder="Search items..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              autoFocus
            />
          </div>
          <div className="idp-ms-actions">
            <button type="button" onClick={() => onChange([...options])}>Select All</button>
            <button type="button" onClick={() => onChange([])}>Clear All</button>
          </div>
          <div className="idp-ms-list">
            {loading && <div style={{ padding: '0.75rem', color: 'var(--text-muted)', fontSize: '0.8rem' }}>Loading items...</div>}
            {!loading && filtered.length === 0 && (
              <div style={{ padding: '0.75rem', color: 'var(--text-muted)', fontSize: '0.8rem' }}>No items found</div>
            )}
            {filtered.map((item) => (
              <label className="idp-ms-option" key={item}>
                <input
                  type="checkbox"
                  checked={selected.includes(item)}
                  onChange={() => toggle(item)}
                />
                {item}
              </label>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}

// --- Status badge ---
const StatusBadge = ({ status }: { status: string }) => {
  const cls =
    status === 'COMPLETED'
      ? 'idp-status idp-status-completed'
      : status === 'IN_PROGRESS'
      ? 'idp-status idp-status-in_progress'
      : 'idp-status idp-status-pending';
  const label = status === 'COMPLETED' ? '✅ Completed' : status === 'IN_PROGRESS' ? '🔄 In Progress' : '⏳ Pending';
  return <span className={cls}>{label}</span>;
};

// --- Main Page ---
export default function ItemDemandPage() {
  const { t } = useTranslation();
  const navigate = useNavigate();

  // Mode state: RULES (default), AI, HYBRID, EXACT
  const [mode, setMode] = useState<GroupingMode>('RULES');

  // Filter state
  const [preset, setPreset] = useState<Preset>('month');
  const [from, setFrom] = useState(() => getPresetDates('month').from);
  const [to, setTo] = useState(() => getPresetDates('month').to);
  const [departmentId, setDepartmentId] = useState('');
  const [materialType, setMaterialType] = useState('');
  const [selectedItems, setSelectedItems] = useState<string[]>([]);

  // Data state
  const [departments, setDepartments] = useState<any[]>([]);
  const [availableItems, setAvailableItems] = useState<string[]>([]);
  const [itemsLoading, setItemsLoading] = useState(false);
  const [data, setData] = useState<any>(null);
  const [loading, setLoading] = useState(false);
  const [expanded, setExpanded] = useState<Record<string, boolean>>({});
  const [itemSubTab, setItemSubTab] = useState<Record<string, 'orders' | 'clients'>>({});

  // Hybrid Mode Custom Alias state
  const [customAliases, setCustomAliases] = useState<Record<string, string>>({});
  const [mergeModalOpen, setMergeModalOpen] = useState(false);
  const [mergeTargetRaw, setMergeTargetRaw] = useState('');
  const [mergeCanonicalInput, setMergeCanonicalInput] = useState('');
  const [aliasSubmitting, setAliasSubmitting] = useState(false);

  // Load departments on mount
  useEffect(() => {
    api.get('/departments').then((r) => setDepartments(r.data)).catch(() => {});
  }, []);

  // Load custom aliases if in HYBRID mode
  const loadCustomAliases = useCallback(async () => {
    try {
      const { data: res } = await api.get('/reports/item-demand/aliases');
      setCustomAliases(res || {});
    } catch {
      setCustomAliases({});
    }
  }, []);

  useEffect(() => {
    if (mode === 'HYBRID') {
      loadCustomAliases();
    }
  }, [mode, loadCustomAliases]);

  // Load available items whenever filters or mode change
  const loadAvailableItems = useCallback(async (activeMode: GroupingMode) => {
    setItemsLoading(true);
    try {
      const params: Record<string, string> = { mode: activeMode };
      if (from) params.from = from;
      if (to) params.to = to;
      if (departmentId) params.departmentId = departmentId;
      if (materialType) params.material = materialType;
      const { data: result } = await api.get('/reports/item-demand/items', { params });
      const items = result.items || [];
      setAvailableItems(items);
      setSelectedItems(items);
    } catch {
      setAvailableItems([]);
    } finally {
      setItemsLoading(false);
    }
  }, [from, to, departmentId, materialType]);

  useEffect(() => {
    loadAvailableItems(mode);
  }, [from, to, departmentId, materialType, mode, loadAvailableItems]);

  const handlePreset = (p: Preset) => {
    setPreset(p);
    if (p !== 'custom') {
      const { from: f, to: t } = getPresetDates(p);
      setFrom(f);
      setTo(t);
    }
  };

  const generateReport = useCallback(async (targetMode?: GroupingMode) => {
    const currentMode = targetMode || mode;
    if (selectedItems.length === 0 && availableItems.length > 0) {
      toast.error('Please select at least one item');
      return;
    }
    setLoading(true);
    try {
      const isAllSelected = selectedItems.length === 0 || (availableItems.length > 0 && selectedItems.length >= availableItems.length);
      const payload: any = {
        mode: currentMode,
        from: from || undefined,
        to: to || undefined,
        departmentId: departmentId || undefined,
        material: materialType || undefined,
      };
      if (!isAllSelected) {
        payload.items = selectedItems;
      }
      const { data: result } = await api.post('/reports/item-demand', payload);
      setData(result);
      setExpanded({});
    } catch {
      toast.error('Failed to generate report');
    } finally {
      setLoading(false);
    }
  }, [from, to, departmentId, materialType, selectedItems, availableItems.length, mode]);

  // Handle Mode Change
  const handleModeChange = (newMode: GroupingMode) => {
    if (newMode === mode) return;
    setMode(newMode);
    loadAvailableItems(newMode);
    if (data) {
      generateReport(newMode);
    }
  };

  const toggleExpand = (name: string) => {
    setExpanded((prev) => ({ ...prev, [name]: !prev[name] }));
  };

  const setSubTab = (productName: string, tab: 'orders' | 'clients') => {
    setItemSubTab((prev) => ({ ...prev, [productName]: tab }));
  };

  // Hybrid Alias actions
  const handleSaveAlias = async () => {
    if (!mergeTargetRaw.trim() || !mergeCanonicalInput.trim()) {
      toast.error('Please specify both the raw item name and target canonical name');
      return;
    }
    setAliasSubmitting(true);
    try {
      await api.post('/reports/item-demand/aliases', {
        rawName: mergeTargetRaw.trim(),
        canonicalName: mergeCanonicalInput.trim(),
      });
      toast.success(`Merged "${mergeTargetRaw}" into "${mergeCanonicalInput}"`);
      setMergeModalOpen(false);
      setMergeTargetRaw('');
      setMergeCanonicalInput('');
      await loadCustomAliases();
      await loadAvailableItems(mode);
      generateReport(mode);
    } catch {
      toast.error('Failed to save merge alias');
    } finally {
      setAliasSubmitting(false);
    }
  };

  const handleDeleteAlias = async (rawName: string) => {
    try {
      await api.delete('/reports/item-demand/aliases', { params: { rawName } });
      toast.success(`Removed custom alias for "${rawName}"`);
      await loadCustomAliases();
      await loadAvailableItems(mode);
      generateReport(mode);
    } catch {
      toast.error('Failed to remove alias');
    }
  };

  // CSV export with UTF-8 BOM, Raw Item Name, and Client Name
  const exportCSV = () => {
    if (!data) return;
    const rows: string[][] = [
      [
        'Canonical Item Name (اسم الصنف الموحد)',
        'Raw Item Name (التسمية في أمر الشغل)',
        'Order Number (رقم أمر الشغل)',
        'Client Name (اسم العميل)',
        'Qty Ordered (الكمية المطلوبة)',
        'Qty Completed (المكتمل)',
        'Qty In Progress (قيد التنفيذ)',
        'Order Date (تاريخ الطلب)',
        'Due Date (تاريخ التسليم)',
        'Order Status (حالة الأمر)',
        'Item Status (حالة الصنف)',
      ],
    ];

    for (const group of data.byItem) {
      for (const ord of group.orders) {
        rows.push([
          group.productName,
          ord.rawProductName || group.productName,
          ord.orderNumber,
          ord.clientName || '',
          String(ord.quantity),
          String(ord.completedQty),
          String(ord.inProgressQty),
          ord.orderDate ? new Date(ord.orderDate).toLocaleDateString() : '',
          ord.dueDate ? new Date(ord.dueDate).toLocaleDateString() : '',
          ord.orderStatus,
          ord.itemStatus,
        ]);
      }
    }

    const csv = rows.map((r) => r.map((c) => `"${(c || '').replace(/"/g, '""')}"`).join(',')).join('\n');
    const blob = new Blob(['\uFEFF' + csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `item-demand-${mode.toLowerCase()}-${from}-to-${to}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const presets: { key: Preset; label: string }[] = [
    { key: 'today', label: 'Today' },
    { key: 'week', label: 'This Week' },
    { key: 'month', label: 'This Month' },
    { key: 'quarter', label: 'This Quarter' },
    { key: 'year', label: 'This Year' },
    { key: 'custom', label: 'Custom' },
  ];

  // Chart data
  const chartData = data?.byItem?.slice(0, 15).map((g: any) => ({
    name: g.productName.length > 20 ? g.productName.slice(0, 20) + '…' : g.productName,
    fullName: g.productName,
    ordered: g.totalOrdered,
    completed: g.totalCompleted,
    inProgress: g.totalInProgress,
  })) || [];

  return (
    <div className="idp-page animate-fade-in">
      {/* Header */}
      <div className="idp-header">
        <div>
          <h1>📊 تقرير تحليل استهلاك الأصناف (Item Demand Report)</h1>
          <p>تحليل دقيق ومجمع للكميات المطلوبة والمنفذة بحسب الصنف والعميل وأوامر الشغل</p>
        </div>
      </div>

      {/* Mode Selector Card */}
      <div className="idp-mode-card">
        <div className="idp-mode-title">
          <span className="idp-mode-title-badge">⚙️ نمط المعالجة والتجميع / Grouping Mode</span>
          <span className="idp-mode-subtitle">اختر الطريقة المناسبة لمطابقة ومقارنة الأصناف المتكررة</span>
        </div>
        <div className="idp-mode-grid">
          <button
            type="button"
            className={`idp-mode-tile ${mode === 'RULES' ? 'active' : ''}`}
            onClick={() => handleModeChange('RULES')}
          >
            <div className="tile-top">
              <span className="tile-icon">⚡</span>
              <strong>القواعد الذكية (Smart Rules)</strong>
              {mode === 'RULES' && <span className="tile-selected">نشط</span>}
            </div>
            <p>دمج فوري للمتغيرات (الرسم، الاتجاه، سمبل/سيمبل) مع حماية أكواد الموديلات كـ كراتوس و S و GS.</p>
          </button>

          <button
            type="button"
            className={`idp-mode-tile ${mode === 'AI' ? 'active' : ''}`}
            onClick={() => handleModeChange('AI')}
          >
            <div className="tile-top">
              <span className="tile-icon">🤖</span>
              <strong>الذكاء الاصطناعي (AI Semantic)</strong>
              {mode === 'AI' && <span className="tile-selected">نشط</span>}
            </div>
            <p>تجميع دلالي بالذكاء الاصطناعي لاكتشاف الصياغات المختلفة للصنف الواحد بدقة عالية.</p>
          </button>

          <button
            type="button"
            className={`idp-mode-tile ${mode === 'HYBRID' ? 'active' : ''}`}
            onClick={() => handleModeChange('HYBRID')}
          >
            <div className="tile-top">
              <span className="tile-icon">🎛️</span>
              <strong>الوضع الهجين (Hybrid & Custom)</strong>
              {mode === 'HYBRID' && <span className="tile-selected">نشط</span>}
            </div>
            <p>القواعد الذكية + إمكانية دمج أو فصل الأصناف يدوياً وتثبيتها بشكل دائم لنظامك.</p>
          </button>

          <button
            type="button"
            className={`idp-mode-tile ${mode === 'EXACT' ? 'active' : ''}`}
            onClick={() => handleModeChange('EXACT')}
          >
            <div className="tile-top">
              <span className="tile-icon">📄</span>
              <strong>مطابقة دقيقة (Exact Match)</strong>
              {mode === 'EXACT' && <span className="tile-selected">نشط</span>}
            </div>
            <p>عرض كل صنف كما تم إدخاله حرفياً بدون أي دمج (الوضع الخام التقليدي).</p>
          </button>
        </div>
      </div>

      {/* Filters */}
      <div className="idp-filters">
        {/* Date presets */}
        <div className="idp-filter-group">
          <label>الفترة (Period)</label>
          <div className="idp-presets">
            {presets.map((p) => (
              <button
                key={p.key}
                type="button"
                className={`idp-preset-btn ${preset === p.key ? 'active' : ''}`}
                onClick={() => handlePreset(p.key)}
              >
                {p.label}
              </button>
            ))}
          </div>
        </div>

        {/* Date range inputs */}
        <div className="idp-filter-group">
          <label>من (From)</label>
          <input type="date" value={from} onChange={(e) => { setFrom(e.target.value); setPreset('custom'); }} />
        </div>
        <div className="idp-filter-group">
          <label>إلى (To)</label>
          <input type="date" value={to} onChange={(e) => { setTo(e.target.value); setPreset('custom'); }} />
        </div>

        {/* Department */}
        <div className="idp-filter-group">
          <label>القسم (Department)</label>
          <select value={departmentId} onChange={(e) => setDepartmentId(e.target.value)}>
            <option value="">جميع الأقسام (All)</option>
            {departments.map((d: any) => (
              <option key={d.id} value={d.id}>{d.nameAr || d.name}</option>
            ))}
          </select>
        </div>

        {/* Material type */}
        <div className="idp-filter-group">
          <label>الخامة (Material)</label>
          <select value={materialType} onChange={(e) => setMaterialType(e.target.value)}>
            <option value="">جميع الخامات (All)</option>
            {MATERIAL_TYPES.map((m) => (
              <option key={m} value={m}>{m}</option>
            ))}
          </select>
        </div>

        {/* Item multi-select */}
        <div className="idp-filter-group" style={{ flex: 1, minWidth: 240 }}>
          <label>الأصناف المحددة (Items)</label>
          <MultiSelect
            options={availableItems}
            selected={selectedItems}
            onChange={setSelectedItems}
            placeholder="اختر الأصناف..."
            loading={itemsLoading}
          />
        </div>

        {/* Generate button */}
        <button
          type="button"
          className="idp-generate-btn"
          onClick={() => generateReport()}
          disabled={loading || selectedItems.length === 0}
        >
          {loading ? '⏳ جاري الحساب...' : '🔍 عرض التقرير (Generate)'}
        </button>
      </div>

      {/* Loading */}
      {loading && (
        <div className="idp-loading">
          <div className="animate-pulse">جاري تجميع البيانات وتحليل الأصناف...</div>
        </div>
      )}

      {/* Results */}
      {!loading && data && (
        <>
          {/* Summary Cards */}
          <div className="idp-summary">
            <div className="idp-stat-card">
              <div className="idp-stat-icon">📦</div>
              <div>
                <div className="idp-stat-value">{data.summary.uniqueItems}</div>
                <div className="idp-stat-label">الأصناف بعد الدمج (Merged Items)</div>
              </div>
            </div>
            <div className="idp-stat-card">
              <div className="idp-stat-icon">📊</div>
              <div>
                <div className="idp-stat-value">{data.summary.totalQtyOrdered}</div>
                <div className="idp-stat-label">إجمالي الكمية المطلوبة</div>
              </div>
            </div>
            <div className="idp-stat-card">
              <div className="idp-stat-icon">✅</div>
              <div>
                <div className="idp-stat-value" style={{ color: 'var(--success, #22c55e)' }}>{data.summary.totalQtyCompleted}</div>
                <div className="idp-stat-label">إجمالي الكمية المنفذة</div>
              </div>
            </div>
            <div className="idp-stat-card">
              <div className="idp-stat-icon">🔄</div>
              <div>
                <div className="idp-stat-value" style={{ color: 'var(--info, #3b82f6)' }}>{data.summary.totalQtyInProgress}</div>
                <div className="idp-stat-label">قيد التنفيذ حالياً</div>
              </div>
            </div>
            <div className="idp-stat-card">
              <div className="idp-stat-icon">📈</div>
              <div>
                <div className="idp-stat-value" style={{ color: data.summary.completionRate >= 80 ? 'var(--success)' : data.summary.completionRate >= 50 ? 'var(--warning)' : 'var(--danger)' }}>
                  {data.summary.completionRate}%
                </div>
                <div className="idp-stat-label">نسبة الإنجاز الإجمالية</div>
              </div>
            </div>
            <div className="idp-stat-card">
              <div className="idp-stat-icon">📋</div>
              <div>
                <div className="idp-stat-value">{data.summary.uniqueOrders}</div>
                <div className="idp-stat-label">أوامر الشغل المعنية</div>
              </div>
            </div>
          </div>

          {/* Charts */}
          <div className="idp-charts">
            {/* Bar chart: Ordered vs Completed */}
            <div className="idp-chart-card">
              <h3>📊 أعلى الأصناف طلباً وإنتاجاً خلال الفترة (Top Demand Items)</h3>
              {chartData.length > 0 ? (
                <ResponsiveContainer width="100%" height={Math.max(280, chartData.length * 36)}>
                  <BarChart data={chartData} layout="vertical" margin={{ top: 5, right: 20, left: 5, bottom: 5 }}>
                    <CartesianGrid strokeDasharray="3 3" stroke="var(--border-color)" />
                    <XAxis type="number" tick={{ fontSize: 11, fill: 'var(--text-muted)' }} />
                    <YAxis dataKey="name" type="category" width={160} tick={{ fontSize: 11, fill: 'var(--text-secondary)' }} />
                    <Tooltip
                      contentStyle={{ background: 'var(--bg-secondary)', border: '1px solid var(--border-color)', borderRadius: '8px', fontSize: '0.8rem' }}
                      labelStyle={{ color: 'var(--text-primary)', fontWeight: 700 }}
                      formatter={(value: number, name: string) => [value, name === 'ordered' ? 'مطلوب' : name === 'completed' ? 'منفذ' : 'قيد التنفيذ']}
                      labelFormatter={(label: string) => {
                        const item = chartData.find((c: any) => c.name === label);
                        return item?.fullName || label;
                      }}
                    />
                    <Legend wrapperStyle={{ fontSize: '0.75rem' }} />
                    <Bar dataKey="ordered" name="مطلوب (Ordered)" fill="var(--accent-primary, #6366f1)" radius={[0, 4, 4, 0]} />
                    <Bar dataKey="completed" name="منفذ (Completed)" fill="var(--success, #22c55e)" radius={[0, 4, 4, 0]} />
                    <Bar dataKey="inProgress" name="قيد التنفيذ (In Progress)" fill="var(--warning, #f59e0b)" radius={[0, 4, 4, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              ) : (
                <div style={{ padding: '2rem', textAlign: 'center', color: 'var(--text-muted)' }}>لا توجد بيانات للرسم البياني</div>
              )}
            </div>

            {/* Department Breakdown */}
            <div className="idp-chart-card">
              <h3>🏭 إنجاز المراحل حسب الأقسام (Department Progress)</h3>
              {data.byDepartment.length > 0 ? (
                <>
                  {data.byDepartment.map((dept: any) => {
                    const completedPct = dept.totalSteps > 0 ? (dept.completedSteps / dept.totalSteps) * 100 : 0;
                    const progressPct = dept.totalSteps > 0 ? (dept.inProgressSteps / dept.totalSteps) * 100 : 0;
                    const delayedPct = dept.totalSteps > 0 ? (dept.delayedSteps / dept.totalSteps) * 100 : 0;
                    return (
                      <div className="idp-dept-row" key={dept.departmentId}>
                        <div className="idp-dept-name" title={dept.departmentName}>{dept.departmentName}</div>
                        <div className="idp-dept-bar-track">
                          <div className="idp-dept-bar-completed" style={{ width: `${completedPct}%` }} />
                          <div className="idp-dept-bar-progress" style={{ width: `${progressPct}%` }} />
                          <div className="idp-dept-bar-delayed" style={{ width: `${delayedPct}%` }} />
                        </div>
                        <div className="idp-dept-pct">{Math.round(completedPct)}%</div>
                      </div>
                    );
                  })}
                  <div className="idp-legend">
                    <div className="idp-legend-item"><div className="idp-legend-dot" style={{ background: 'var(--success, #22c55e)' }} /> مكتمل</div>
                    <div className="idp-legend-item"><div className="idp-legend-dot" style={{ background: 'var(--info, #3b82f6)' }} /> قيد التنفيذ</div>
                    <div className="idp-legend-item"><div className="idp-legend-dot" style={{ background: 'var(--danger, #ef4444)' }} /> متأخر</div>
                  </div>
                </>
              ) : (
                <div style={{ padding: '2rem', textAlign: 'center', color: 'var(--text-muted)' }}>لا توجد بيانات أقسام</div>
              )}
            </div>
          </div>

          {/* Detailed Table Section */}
          <div className="idp-table-section">
            <div className="idp-table-header">
              <div>
                <h3>📋 جدول تفاصيل الأصناف والكميات (انقر على الصنف لعرض الأوامر والعملاء)</h3>
                <span className="idp-table-sub">
                  يحتوي كل صنف على قائمة منسدلة توضح أوامر الشغل وتوزيع الكميات على العملاء
                </span>
              </div>
              <button type="button" className="idp-csv-btn" onClick={exportCSV}>📥 تصدير Excel / CSV</button>
            </div>
            <div style={{ overflowX: 'auto' }}>
              <table className="idp-table">
                <thead>
                  <tr>
                    <th>اسم الصنف (Item Name)</th>
                    <th>إجمالي المطلوب</th>
                    <th>المنجز</th>
                    <th>قيد التنفيذ</th>
                    <th>المتبقي</th>
                    <th>نسبة الإنجاز</th>
                  </tr>
                </thead>
                {data.byItem.map((group: any) => {
                  const isExpanded = !!expanded[group.productName];
                  const activeSubTab = itemSubTab[group.productName] || 'orders';

                  return (
                    <tbody key={group.productName} className="idp-item-tbody">
                      <tr
                        className={`idp-group-row ${isExpanded ? 'is-expanded' : ''}`}
                        onClick={() => toggleExpand(group.productName)}
                      >
                        <td>
                          <span className={`expand-arrow ${isExpanded ? 'open' : ''}`}>▶</span>
                          <span className="idp-item-name-text">{group.productName}</span>
                          {group.rawVariations && group.rawVariations.length > 1 && (
                            <span
                              className="idp-merged-tag"
                              title={group.rawVariations.join('\n')}
                            >
                              🏷️ {group.rawVariations.length} تسميات مدمجة
                            </span>
                          )}
                          <span className="idp-orders-count-badge">
                            ({group.orders.length} أمر شغل)
                          </span>
                        </td>
                        <td style={{ fontWeight: 700 }}>{group.totalOrdered}</td>
                        <td style={{ color: 'var(--success)', fontWeight: 600 }}>{group.totalCompleted}</td>
                        <td style={{ color: 'var(--info)', fontWeight: 600 }}>{group.totalInProgress}</td>
                        <td style={{ color: 'var(--text-muted)' }}>{group.totalPending}</td>
                        <td>
                          <div className="idp-completion-bar">
                            <div className="idp-completion-track">
                              <div
                                className="idp-completion-fill"
                                style={{
                                  width: `${group.completionPct}%`,
                                  background: group.completionPct >= 80 ? 'var(--success)' : group.completionPct >= 50 ? 'var(--warning)' : 'var(--danger)',
                                }}
                              />
                            </div>
                            <span style={{ fontSize: '0.78rem', fontWeight: 700 }}>{group.completionPct}%</span>
                          </div>
                        </td>
                      </tr>

                      {/* Expanded detail box */}
                      {isExpanded && (
                        <tr className="idp-nested-row">
                          <td colSpan={6} style={{ padding: 0 }}>
                            <div className="idp-expanded-container">
                              {/* Subtab bar */}
                              <div className="idp-subtabs">
                                <button
                                  type="button"
                                  className={`idp-subtab-btn ${activeSubTab === 'orders' ? 'active' : ''}`}
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    setSubTab(group.productName, 'orders');
                                  }}
                                >
                                  📋 حسب أوامر الشغل ({group.orders.length})
                                </button>
                                <button
                                  type="button"
                                  className={`idp-subtab-btn ${activeSubTab === 'clients' ? 'active' : ''}`}
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    setSubTab(group.productName, 'clients');
                                  }}
                                >
                                  🏢 التوزيع حسب العملاء ({group.clientBreakdown?.length || 0})
                                </button>
                                {mode === 'HYBRID' && (
                                  <button
                                    type="button"
                                    className="idp-subtab-action"
                                    onClick={(e) => {
                                      e.stopPropagation();
                                      setMergeCanonicalInput(group.productName);
                                      setMergeTargetRaw(group.rawVariations?.[0] || group.productName);
                                      setMergeModalOpen(true);
                                    }}
                                  >
                                    🔗 تخصيص دمج الصنف / Custom Merge
                                  </button>
                                )}
                              </div>

                              {/* Raw variations tags */}
                              {group.rawVariations && group.rawVariations.length > 1 && (
                                <div className="idp-variations-badge-list">
                                  <span className="idp-var-title">التسميات المسجلة لهذا الصنف:</span>
                                  {group.rawVariations.map((v: string) => (
                                    <span key={v} className="idp-variation-tag">
                                      {v}
                                      {customAliases[v] && (
                                        <button
                                          type="button"
                                          className="idp-unmerge-btn"
                                          title="فك الدمج اليدوي لهذا الصنف"
                                          onClick={(e) => {
                                            e.stopPropagation();
                                            handleDeleteAlias(v);
                                          }}
                                        >
                                          ✕
                                        </button>
                                      )}
                                    </span>
                                  ))}
                                </div>
                              )}

                              {/* Subtab 1: Orders View */}
                              {activeSubTab === 'orders' && (
                                <div className="idp-subtable-wrap">
                                  <table className="idp-subtable">
                                    <thead>
                                      <tr>
                                        <th>أمر الشغل</th>
                                        <th>العميل</th>
                                        <th>النص المسجل للصنف في أمر الشغل</th>
                                        <th>الكمية المطلوبة</th>
                                        <th>المكتمل</th>
                                        <th>قيد التنفيذ</th>
                                        <th>الحالة</th>
                                      </tr>
                                    </thead>
                                    <tbody>
                                      {group.orders.map((ord: any, idx: number) => (
                                        <tr key={`${group.productName}-ord-${idx}`}>
                                          <td>
                                            <a
                                              href="#"
                                              onClick={(e) => {
                                                e.preventDefault();
                                                e.stopPropagation();
                                                navigate(`/orders/${ord.orderId}`);
                                              }}
                                              className="idp-order-link"
                                            >
                                              #{ord.orderNumber}
                                            </a>
                                          </td>
                                          <td style={{ fontWeight: 500 }}>{ord.clientName || '—'}</td>
                                          <td className="idp-raw-cell" title={ord.rawProductName}>
                                            {ord.rawProductName || group.productName}
                                          </td>
                                          <td style={{ fontWeight: 600 }}>{ord.quantity}</td>
                                          <td style={{ color: 'var(--success)', fontWeight: 600 }}>{ord.completedQty}</td>
                                          <td style={{ color: 'var(--info)' }}>{ord.inProgressQty}</td>
                                          <td><StatusBadge status={ord.itemStatus} /></td>
                                        </tr>
                                      ))}
                                    </tbody>
                                  </table>
                                </div>
                              )}

                              {/* Subtab 2: Clients View */}
                              {activeSubTab === 'clients' && (
                                <div className="idp-subtable-wrap">
                                  <table className="idp-subtable">
                                    <thead>
                                      <tr>
                                        <th>اسم العميل</th>
                                        <th>إجمالي الكمية المطلوبة</th>
                                        <th>المنجز</th>
                                        <th>المتبقي / قيد التنفيذ</th>
                                        <th>أوامر الشغل المرتبطة</th>
                                      </tr>
                                    </thead>
                                    <tbody>
                                      {group.clientBreakdown?.map((cl: any, idx: number) => (
                                        <tr key={`${group.productName}-cl-${idx}`}>
                                          <td style={{ fontWeight: 600 }}>
                                            🏢 {cl.clientName}
                                          </td>
                                          <td style={{ fontWeight: 700, color: 'var(--accent-primary)' }}>
                                            {cl.totalOrdered}
                                          </td>
                                          <td style={{ color: 'var(--success)', fontWeight: 600 }}>
                                            {cl.totalCompleted}
                                          </td>
                                          <td style={{ color: 'var(--text-muted)' }}>
                                            {cl.totalOrdered - cl.totalCompleted}
                                          </td>
                                          <td>
                                            <div className="idp-client-orders-chips">
                                              {cl.orderNumbers?.map((num: string) => (
                                                <span key={num} className="idp-order-chip">
                                                  #{num}
                                                </span>
                                              ))}
                                            </div>
                                          </td>
                                        </tr>
                                      ))}
                                      {(!group.clientBreakdown || group.clientBreakdown.length === 0) && (
                                        <tr>
                                          <td colSpan={5} style={{ textAlign: 'center', padding: '1.5rem', color: 'var(--text-muted)' }}>
                                            لا توجد تفاصيل عملاء مسجلة لهذا الصنف
                                          </td>
                                        </tr>
                                      )}
                                    </tbody>
                                  </table>
                                </div>
                              )}
                            </div>
                          </td>
                        </tr>
                      )}
                    </tbody>
                  );
                })}
              </table>
            </div>
          </div>
        </>
      )}

      {/* Empty state */}
      {!loading && !data && (
        <div className="idp-empty">
          <div className="empty-icon">📊</div>
          <p>حدد الفترة والأصناف المطلوبة، ثم اضغط على <strong>عرض التقرير (Generate Report)</strong> لتحليل استهلاك وإنتاجية الأصناف.</p>
        </div>
      )}

      {/* Custom Merge Modal (HYBRID Mode) */}
      {mergeModalOpen && (
        <div className="idp-modal-overlay" onClick={() => setMergeModalOpen(false)}>
          <div className="idp-modal-content" onClick={(e) => e.stopPropagation()}>
            <div className="idp-modal-header">
              <h3>🔗 تخصيص دمج صنف (Custom Item Merge)</h3>
              <button type="button" className="idp-modal-close" onClick={() => setMergeModalOpen(false)}>✕</button>
            </div>
            <div className="idp-modal-body">
              <p style={{ fontSize: '0.85rem', color: 'var(--text-secondary)', marginBottom: '1rem' }}>
                يمكنك توجيه أي تسمية خام لتندرج تحت صنف موحد، وسيتم حفظ التخصيص بشكل دائم في النظام.
              </p>
              <div className="idp-modal-field">
                <label>التسمية الخام للصنف (Raw Item Name)</label>
                <input
                  type="text"
                  value={mergeTargetRaw}
                  onChange={(e) => setMergeTargetRaw(e.target.value)}
                  placeholder="مثال: مكتب خشب موديل سمبل مع ملحق..."
                />
              </div>
              <div className="idp-modal-field">
                <label>اسم الصنف الموحد المستهدف (Canonical Target Name)</label>
                <input
                  type="text"
                  value={mergeCanonicalInput}
                  onChange={(e) => setMergeCanonicalInput(e.target.value)}
                  placeholder="مثال: مكتب سمبل مع ملحق"
                />
              </div>
            </div>
            <div className="idp-modal-footer">
              <button
                type="button"
                className="idp-btn-secondary"
                onClick={() => setMergeModalOpen(false)}
              >
                إلغاء
              </button>
              <button
                type="button"
                className="idp-btn-primary"
                onClick={handleSaveAlias}
                disabled={aliasSubmitting || !mergeTargetRaw.trim() || !mergeCanonicalInput.trim()}
              >
                {aliasSubmitting ? 'جاري الحفظ...' : 'حفظ الدمج'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
