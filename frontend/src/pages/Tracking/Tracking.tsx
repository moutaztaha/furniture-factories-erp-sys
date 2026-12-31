// ============================================================
// Tracking Page - MES production board with multi-route view
// ============================================================

import { useState, useEffect, useCallback, useMemo, memo, useRef } from 'react';
import { useTranslation } from 'react-i18next';
import { useAuthStore } from '../../store/authStore';
import { usePermissions } from '../../hooks/usePermissions';
import api from '../../api/client';
import toast from 'react-hot-toast';
import {
  HiOutlineRefresh,
  HiOutlineClock,
  HiOutlineArrowRight,
  HiOutlineArrowLeft,
  HiOutlineDocumentText,
  HiOutlineSearch,
  HiOutlinePrinter,
  HiOutlineChatAlt,
} from 'react-icons/hi';
import './Tracking.css';

const STATUS_COLORS: Record<string, string> = {
  WAIT_TO_PROCESS: '#f59e0b',
  ACKNOWLEDGED: '#3b82f6',
  IN_PROGRESS: '#6366f1',
  COMPLETED: '#10b981',
  DELAYED: '#ef4444',
  PENDING: '#6b7280',
  SKIPPED: '#9ca3af',
};

const ROUTE_COLORS: Record<string, string> = {
  WOOD: '#55a630',
  METAL: '#4895ef',
  UPHOLSTERY: '#f4845f',
  PAINTING: '#e040fb',
  GENERAL: '#6366f1',
  WAREHOUSE: '#eab308',
};

// Per-department-type unique colors so Carpentry ≠ Wood Panels, Metal Painting ≠ Wood Painting etc.
const DEPT_TYPE_COLOR: Record<string, string> = {
  WOOD_PANELS:       '#55a630',   // bright green
  CARPENTRY:         '#8ecae6',   // sky blue-green (distinct from wood panels)
  UPHOLSTERY:        '#f4845f',   // coral
  METAL_FABRICATION: '#4895ef',   // blue
  METAL_PAINTING:    '#9d4edd',   // violet
  WOOD_PAINTING:     '#e040fb',   // magenta
  WAREHOUSE:         '#eab308',   // amber
  FINISHED_PRODUCT:  '#10b981',   // emerald
};

interface Department {
  id: string;
  name: string;
  type: string;
}

// ── Pure helpers (no hooks – safe at module scope) ────────────────────────────
const calcOrderProgress = (order: any): number => {
  if (!order.progress?.items?.length) return 0;
  let total = 0, done = 0;
  order.progress.items.forEach((item: any) => {
    (item.subProcesses || []).forEach((sp: any) => {
      total += sp.totalSteps || 0;
      done += sp.completedSteps || 0;
    });
  });
  return total > 0 ? Math.round((done / total) * 100) : 0;
};

const escHtml = (value: any) => String(value ?? '')
  .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
  .replace(/"/g, '&quot;').replace(/'/g, '&#39;');

// ── ReportModal ───────────────────────────────────────────────────────────────
interface ReportModalProps {
  visibleOrders: any[];
  onClose: () => void;
  onGenerate: (orders: any[]) => void;
}

const ReportModal = memo(function ReportModal({ visibleOrders, onClose, onGenerate }: ReportModalProps) {
  const { t } = useTranslation();
  const [reportMode, setReportMode] = useState<'all' | 'selected'>('all');
  const [selectedIds, setSelectedIds] = useState<Set<string>>(
    () => new Set(visibleOrders.map((o: any) => String(o.id)))
  );

  const sortedOrders = useMemo(() =>
    [...visibleOrders].sort((a: any, b: any) =>
      String(a.orderNumber || '').localeCompare(String(b.orderNumber || ''), undefined, { numeric: true })
    ), [visibleOrders]);

  const allSelected = sortedOrders.length > 0 && sortedOrders.every((o: any) => selectedIds.has(String(o.id)));

  const toggle = useCallback((id: string) => {
    setSelectedIds(cur => {
      const next = new Set(cur);
      if (next.has(id)) next.delete(id); else next.add(id);
      return next;
    });
  }, []);

  const handleGenerate = useCallback(() => {
    const orders = reportMode === 'all'
      ? visibleOrders
      : visibleOrders.filter((o: any) => selectedIds.has(String(o.id)));
    onGenerate(orders);
  }, [reportMode, visibleOrders, selectedIds, onGenerate]);

  return (
    <div className="trk-report-modal-overlay" onClick={onClose}>
      <div className="trk-report-modal glass-card" onClick={e => e.stopPropagation()}>
        <h3>{t('tracking.reportModalTitle')}</h3>
        <div className="trk-report-mode">
          <label>
            <input type="radio" name="trkReportMode" checked={reportMode === 'all'} onChange={() => setReportMode('all')} />
            <span>{t('tracking.reportModeAll')}</span>
          </label>
          <label>
            <input type="radio" name="trkReportMode" checked={reportMode === 'selected'} onChange={() => setReportMode('selected')} />
            <span>{t('tracking.reportModeSelected')}</span>
          </label>
        </div>
        {reportMode === 'selected' && (
          <div className="trk-report-order-list">
            <div style={{ display: 'flex', justifyContent: 'flex-end', marginBottom: '8px' }}>
              <button className="btn btn-ghost btn-sm" style={{ fontSize: '12px', padding: '3px 10px' }}
                onClick={() => allSelected ? setSelectedIds(new Set()) : setSelectedIds(new Set(sortedOrders.map((o: any) => String(o.id))))}>
                {allSelected ? t('common.selectNone', 'Select None') : t('common.selectAll', 'Select All')}
              </button>
            </div>
            {sortedOrders.map((order: any) => (
              <label key={order.id} className="trk-report-order-row">
                <input type="checkbox" checked={selectedIds.has(String(order.id))} onChange={() => toggle(String(order.id))} />
                <span>{order.orderNumber} - {order.clientName}</span>
                <small>{t('tracking.dueDate')}: {new Date(order.dueDate).toLocaleDateString()}</small>
              </label>
            ))}
          </div>
        )}
        <div className="trk-report-actions">
          <button className="btn btn-ghost btn-sm" onClick={onClose}>{t('common.cancel')}</button>
          <button className="btn btn-primary btn-sm" onClick={handleGenerate}>{t('tracking.reportGenerate')}</button>
        </div>
      </div>
    </div>
  );
});

// ── PrintViewModal ────────────────────────────────────────────────────────────
interface PrintViewModalProps {
  visibleOrders: any[];
  onClose: () => void;
  onPrint: (orders: any[]) => void;
}

const PrintViewModal = memo(function PrintViewModal({ visibleOrders, onClose, onPrint }: PrintViewModalProps) {
  const { t } = useTranslation();
  const [selectedIds, setSelectedIds] = useState<string[]>([]);

  // Preserve the sort order from the main tracking view
  const sortedOrders = visibleOrders;

  const allSelected = sortedOrders.length > 0 && sortedOrders.every((o: any) => selectedIds.includes(String(o.id)));

  const toggle = useCallback((id: string) => {
    setSelectedIds(cur => cur.includes(id) ? cur.filter(x => x !== id) : [...cur, id]);
  }, []);

  const handlePrint = useCallback(() => {
    const orders = selectedIds.length > 0
      ? selectedIds.map(id => visibleOrders.find((o: any) => String(o.id) === id)).filter(Boolean) as any[]
      : visibleOrders;
    onPrint(orders);
  }, [selectedIds, visibleOrders, onPrint]);

  return (
    <div className="trk-report-modal-overlay" onClick={onClose}>
      <div className="trk-report-modal glass-card" onClick={e => e.stopPropagation()}>
        <h3>{t('tracking.printViewModalTitle', 'Print Order View')}</h3>
        <p style={{ fontSize: '12px', color: 'var(--text-muted)', marginBottom: '8px' }}>
          {t('tracking.printViewModalHint', 'Select orders to print in order. Leave all unchecked to print all visible orders.')}
        </p>
        <div className="trk-report-order-list">
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '8px' }}>
            <span style={{ fontSize: '12px', color: 'var(--text-muted)' }}>
              {selectedIds.length > 0
                ? `${selectedIds.length} ${t('common.selected', 'selected')}`
                : t('tracking.printViewAllHint', 'All visible orders')}
            </span>
            <button className="btn btn-ghost btn-sm" style={{ fontSize: '12px', padding: '3px 10px' }}
              onClick={() => allSelected ? setSelectedIds([]) : setSelectedIds(sortedOrders.map((o: any) => String(o.id)))}>
              {allSelected ? t('common.selectNone', 'Select None') : t('common.selectAll', 'Select All')}
            </button>
          </div>
          {sortedOrders.map((order: any) => {
            const selIdx = selectedIds.indexOf(String(order.id));
            const isSel = selIdx !== -1;
            return (
              <label key={order.id} className="trk-report-order-row" style={isSel ? { background: 'rgba(99,102,241,0.12)', borderRadius: '6px' } : {}}>
                <span style={{
                  background: isSel ? '#6366f1' : 'transparent', color: isSel ? '#fff' : 'transparent',
                  borderRadius: '50%', width: '18px', height: '18px', display: 'inline-flex',
                  alignItems: 'center', justifyContent: 'center', fontSize: '10px', fontWeight: 700, flexShrink: 0,
                  border: isSel ? 'none' : '1px solid var(--border-color)',
                }}>{isSel ? selIdx + 1 : ''}</span>
                <input type="checkbox" checked={isSel} onChange={() => toggle(String(order.id))} />
                <span>{order.orderNumber} - {order.clientName}</span>
                <small>{t('tracking.dueDate')}: {new Date(order.dueDate).toLocaleDateString()}</small>
              </label>
            );
          })}
        </div>
        <div className="trk-report-actions">
          <button className="btn btn-ghost btn-sm" onClick={onClose}>{t('common.cancel')}</button>
          <button className="btn btn-primary btn-sm" onClick={handlePrint}>
            <HiOutlinePrinter size={14} /> {t('tracking.printViewGenerate', 'Print View')}
          </button>
        </div>
      </div>
    </div>
  );
});


export default function TrackingPage() {
  const { t, i18n } = useTranslation();
  const { user } = useAuthStore();
  const { hasPermission } = usePermissions();
  const isRtl = i18n.dir() === 'rtl';
  const ArrowIcon = isRtl ? HiOutlineArrowLeft : HiOutlineArrowRight;
  const [departments, setDepartments] = useState<Department[]>([]);
  // Default to user's department if they are not an admin/manager
  const isAdmin = user?.role === 'ADMIN';
  const isManager = user && ['ADMIN', 'PRODUCTION_MANAGER'].includes(user.role);
  const [selectedDept, setSelectedDept] = useState(isManager ? '' : (user?.departmentId || ''));
  const [orders, setOrders] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [lastRefresh, setLastRefresh] = useState(new Date());
  const [viewMode, setViewMode] = useState<'orders' | 'departments'>(isManager ? 'orders' : 'departments');
  const [adminFastForwardEnabled, setAdminFastForwardEnabled] = useState(false);
  const [fastForwardingStepId, setFastForwardingStepId] = useState<string | null>(null);
  const [reportModalOpen, setReportModalOpen] = useState(false);
  const [printViewModalOpen, setPrintViewModalOpen] = useState(false);
  const [orderSearchQuery, setOrderSearchQuery] = useState('');
  const [dateFilter, setDateFilter] = useState<'ALL' | 'TODAY' | 'TOMORROW' | 'WEEK'>('ALL');
  const [deptFilter, setDeptFilter] = useState<string>('ALL');
  const [sortMode, setSortMode] = useState<'dueDate' | 'orderNumber'>('dueDate');

  // ── Item delay comments (persisted in localStorage keyed by itemId) ─────────
  const [itemComments, setItemComments] = useState<Record<string, string>>(() => {
    try { return JSON.parse(localStorage.getItem('trk_item_comments') || '{}'); } catch { return {}; }
  });
  const [editingCommentId, setEditingCommentId] = useState<string | null>(null);
  const [commentDraft, setCommentDraft] = useState('');
  const commentInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    localStorage.setItem('trk_item_comments', JSON.stringify(itemComments));
  }, [itemComments]);

  const startEditComment = useCallback((itemId: string) => {
    setCommentDraft(itemComments[itemId] || '');
    setEditingCommentId(itemId);
    setTimeout(() => commentInputRef.current?.focus(), 30);
  }, [itemComments]);

  const saveComment = useCallback((itemId: string) => {
    setItemComments(prev => {
      const next = { ...prev };
      if (commentDraft.trim()) {
        next[itemId] = commentDraft.trim();
      } else {
        delete next[itemId];
      }
      return next;
    });
    setEditingCommentId(null);
  }, [commentDraft]);

  const handleCommentKeyDown = useCallback((e: React.KeyboardEvent, itemId: string) => {
    if (e.key === 'Enter') saveComment(itemId);
    if (e.key === 'Escape') setEditingCommentId(null);
  }, [saveComment]);

  const loadData = useCallback(async () => {
    try {
      const [deptRes, ordersRes] = await Promise.all([
        api.get('/departments'),
        api.get('/orders', { params: { status: 'IN_PROGRESS,CONFIRMED,ON_HOLD', limit: 500 } }),
      ]);
      setDepartments(deptRes.data);

      // Load progress for each order
      const orderList = ordersRes.data?.data || ordersRes.data || [];
      const progressPromises = orderList.map((o: any) =>
        api.get(`/workflows/progress/order/${o.id}`).catch(() => ({ data: null }))
      );
      const progressResults = await Promise.all(progressPromises);

      const enriched = orderList.map((o: any, i: number) => ({
        ...o,
        progress: progressResults[i]?.data || null,
      }));

      // Filter out orders that the supervisor does not interact with
      const isMgmt = ['ADMIN', 'PRODUCTION_MANAGER'].includes(user?.role || '');
      const filteredOrders = isMgmt ? enriched : enriched.filter((o: any) => {
        if (!o.progress?.items) return false;
        return o.progress.items.some((item: any) => {
          const hasSubProcess = (item.subProcesses || []).some((sp: any) => sp.steps?.some((s: any) => s.departmentId === user?.departmentId));
          const hasFlatStep = (item.steps || []).some((s: any) => s.departmentId === user?.departmentId);
          return hasSubProcess || hasFlatStep;
        });
      });



      setOrders(filteredOrders);
      setLastRefresh(new Date());
    } catch {
      toast.error(t('common.error'));
    } finally {
      setLoading(false);
    }
  }, [t]);

  useEffect(() => { loadData(); }, [loadData]);
  useEffect(() => {
    const interval = setInterval(loadData, 20000);
    return () => clearInterval(interval);
  }, [loadData]);

  const PRIORITY_WEIGHT_MEMO: Record<string, number> = { URGENT: 4, HIGH: 3, MEDIUM: 2, LOW: 1 };

  const visibleOrders = useMemo(() => {
    const filtered = orders.filter((o: any) => {
      if (orderSearchQuery && !String(o.orderNumber || '').toLowerCase().includes(orderSearchQuery.toLowerCase()) && !String(o.clientName || '').toLowerCase().includes(orderSearchQuery.toLowerCase())) {
        return false;
      }
      if (dateFilter !== 'ALL') {
        if (!o.dueDate) return false;
        const today = new Date(); today.setHours(0, 0, 0, 0);
        const due = new Date(o.dueDate); due.setHours(0, 0, 0, 0);
        const diffDays = Math.ceil((due.getTime() - today.getTime()) / (1000 * 60 * 60 * 24));
        if (dateFilter === 'TODAY' && diffDays > 0) return false;
        if (dateFilter === 'TOMORROW' && diffDays !== 1 && diffDays > 0) return false;
        if (dateFilter === 'WEEK' && diffDays > 7) return false;
      }
      return true;
    });

    // Sort based on sortMode
    filtered.sort((a: any, b: any) => {
      if (a.status === 'ON_HOLD' && b.status !== 'ON_HOLD') return 1;
      if (a.status !== 'ON_HOLD' && b.status === 'ON_HOLD') return -1;

      if (sortMode === 'orderNumber') {
        const aNum = parseInt(String(a.orderNumber).replace(/\D/g, ''), 10) || 0;
        const bNum = parseInt(String(b.orderNumber).replace(/\D/g, ''), 10) || 0;
        if (aNum !== bNum) return aNum - bNum;
        return (PRIORITY_WEIGHT_MEMO[b.priority] || 0) - (PRIORITY_WEIGHT_MEMO[a.priority] || 0);
      }

      // Default: due date nearest first
      const dateDiff = new Date(a.dueDate).getTime() - new Date(b.dueDate).getTime();
      if (dateDiff === 0) {
        return (PRIORITY_WEIGHT_MEMO[b.priority] || 0) - (PRIORITY_WEIGHT_MEMO[a.priority] || 0);
      }
      return dateDiff;
    });

    return filtered;
  }, [orders, orderSearchQuery, dateFilter, sortMode]);

  // Collect all active steps for department view
  const allSteps: any[] = [];
  visibleOrders.forEach(order => {
    if (!order.progress?.items) return;
    order.progress.items.forEach((item: any) => {
      (item.subProcesses || []).forEach((sp: any) => {
        (sp.steps || []).forEach((step: any) => {
          if (['WAIT_TO_PROCESS', 'ACKNOWLEDGED', 'IN_PROGRESS', 'DELAYED'].includes(step.status)) {
            allSteps.push({ ...step, itemName: item.productName, orderNumber: order.orderNumber, orderDueDate: order.dueDate, route: sp.route });
          }
        });
      });
      // Also direct steps (no subprocess)
      (item.steps || []).forEach((step: any) => {
        if (['WAIT_TO_PROCESS', 'ACKNOWLEDGED', 'IN_PROGRESS', 'DELAYED'].includes(step.status)) {
          allSteps.push({ ...step, itemName: item.productName, orderNumber: order.orderNumber, orderDueDate: order.dueDate, route: null });
        }
      });
    });
  });

  const stepsByDept = departments.reduce((acc: Record<string, any[]>, dept) => {
    acc[dept.id] = allSteps.filter(s => s.departmentId === dept.id || s.department === dept.name);
    return acc;
  }, {});

  const getOrderProgress = (order: any) => calcOrderProgress(order);

  const getDueDateStatus = (dueDate: string, status: string, isOriginalDueDate?: boolean) => {
    if (status === 'ON_HOLD') {
      return { borderColor: '#6b7280', borderWidth: '2px', animation: 'none' }; // Grey for On Hold
    }
    
    if (!dueDate) return { borderColor: 'var(--border-color)', animation: 'none' };
    
    // Normalize to start of day
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    const due = new Date(dueDate);
    if (!isOriginalDueDate) {
      due.setDate(due.getDate() + 2);
    }
    due.setHours(0, 0, 0, 0);
    
    const diffTime = due.getTime() - today.getTime();
    const diffDays = Math.ceil(diffTime / (1000 * 60 * 60 * 24));

    if (diffDays <= 1) {
      return { borderColor: '#ef4444', borderWidth: '2px', animation: 'flash-border 2s infinite' }; // <= 1 Day (Tomorrow/Overdue)
    } else if (diffDays <= 2) {
      return { borderColor: '#ef4444', borderWidth: '2px', animation: 'none' }; // 2 days
    } else if (diffDays <= 7) {
      return { borderColor: '#f59e0b', borderWidth: '2px', animation: 'none' }; // 3 to 7 days
    } else {
      return { borderColor: '#10b981', borderWidth: '2px', animation: 'none' }; // > 7 days
    }
  };

  const canFastForwardStep = (step: any) => {
    if (!adminFastForwardEnabled || !hasPermission('STEP_FAST_FORWARD')) return false;
    if (!step?.stepId) return false;
    return !['COMPLETED', 'SKIPPED'].includes(step.status);
  };

  const handleFastForward = async (step: any) => {
    if (!canFastForwardStep(step) || !step?.stepId) return;
    const stepName = t(
      `workflows.stepNames.${(step.stepName || '').replace(/\s+/g, ' ').trim()}`,
      (step.stepName || '').trim(),
    );
    const confirmed = window.confirm(t('tracking.fastForwardConfirm', { step: stepName }));
    if (!confirmed) return;

    try {
      setFastForwardingStepId(step.stepId);
      const { data } = await api.post(`/workflows/steps/${step.stepId}/admin-fast-forward`);
      const doneCount = Number(data?.completedCount || 0);
      toast.success(t('tracking.fastForwardSuccess', { count: doneCount }));
      await loadData();
    } catch {
      toast.error(t('tracking.fastForwardFailed'));
    } finally {
      setFastForwardingStepId(null);
    }
  };

  const closeReportModal = useCallback(() => setReportModalOpen(false), []);
  const closePrintViewModal = useCallback(() => setPrintViewModalOpen(false), []);

  const generatePrintViewReport = useCallback((ordersToShow: any[]) => {
    if (ordersToShow.length === 0) {
      toast.error(t('tracking.reportNoOrders'));
      return;
    }

    const STA_COLORS: Record<string, string> = {
      WAIT_TO_PROCESS: '#f59e0b', ACKNOWLEDGED: '#3b82f6', IN_PROGRESS: '#6366f1',
      COMPLETED: '#10b981', DELAYED: '#ef4444', PENDING: '#6b7280', SKIPPED: '#9ca3af',
    };
    const RTE_COLORS: Record<string, string> = {
      WOOD: '#55a630', METAL: '#4895ef', UPHOLSTERY: '#f4845f',
      PAINTING: '#e040fb', GENERAL: '#6366f1', WAREHOUSE: '#eab308',
    };
    const STEP_SHORT: Record<string, string> = {
      'Raw Material Issue': 'Raw Mat.',
      'Raw material Issue': 'Raw Mat.',
      'Raw Material Preparation': 'Raw Mat.',
      'Material Preparation': 'Mat. Prep',
      'Cutting': 'Cutting',
      'Cutting / Adjustment': 'Cut/Adj',
      'Edge Banding': 'Edge Band',
      'Drilling': 'Drilling',
      'Drilling / Rework': 'Drill/Rw',
      'Drilling / Punching': 'Drill/Pch',
      'Drilling & Joinery Preparation': 'Drill&Join',
      'First Quality Check': '1st QC',
      'Accessories Issue': 'Acc.Issue',
      'Accessories': 'Acc.',
      'Assembly': 'Assembly',
      'Frame Assembly': 'Fr.Assem.',
      'Final QA & Packing': 'Final QA',
      'Quality Check & Packing': 'QC&Pack',
      'Quality Check/packing': 'QC&Pack',
      'Finished Product': 'Finished',
      'Send To finished Products': 'To Finish',
      'Move To finished Products': 'To Finish',
      'Issue Component': 'Iss.Comp',
      'Receive Items From Fabtication': 'Recv.Fab',
      'Receive Items From Fabrication': 'Recv.Fab',
      'Receive from Warehouse': 'Recv.WH',
      'Receive the item from Warehouse': 'Recv.WH',
      'Receive Frame': 'Recv.Fr.',
      'Surface Inspection': 'Surf.Insp',
      'Surface Preparation': 'Surf.Prep',
      'Surface Repair': 'Surf.Rep',
      'Putty / Repair': 'Putty',
      'Primer Application': 'Primer',
      'Drying (After Primer)': 'Dry(Pr)',
      'Paint Application': 'Paint App',
      'Final Drying / Curing': 'Dry/Cure',
      'QC Check': 'QC Chk',
      'QA': 'QA',
      'Packing': 'Packing',
      'Send to Metal Painting': 'To Paint',
      'Welding': 'Welding',
      'Bending / Forming (if needed)': 'Bend/Form',
      'Grinding & Surface Finishing': 'Grind&Fin',
      'Dimensional & QC': 'Dim.QC',
      'Dimension & Structure QC': 'Dim.QC',
      'Wood Cutting (Frame Parts)': 'Wd.Cut',
      'Shaping & Routing': 'Shape&Rte',
      'Reinforcement': 'Reinforce',
      'Sanding & Finishing': 'Sand&Fin',
      'Transfer to Upholstery': 'To Uphol.',
      'Webbing / Support Installation': 'Webbing',
      'Foam Cutting & Fixing': 'Foam Cut',
      'Fabric Cutting': 'Fab.Cut',
      'Sewing': 'Sewing',
      'Upholstery Installation': 'Uphol.Ins',
      'Cushion Making (if applicable)': 'Cushion',
      'Cleaning & Finishing': 'Clean&Fin',
      'Upholstery QA': 'Uphol.QA',
      'Issue Item to Upholstery': 'To Uphol.',
      'Issue Item to Mtal Panting': 'To Paint',
      'Issue New Fabric': 'New Fab.',
      'Remove Old Fabric': 'Rm.Fabric',
      'Foam Adjustment (Optional)': 'Foam Adj',
      'New Fabric Cutting': 'New FabCt',
      'Issue Item to Metal Painting': 'To Paint',
      'CNC Processing': 'CNC',
      'Metal Fabrication': 'Metal Fab',
      'Metal Painting': 'Metal Pnt',
    };
    const shortStep = (name: string) => STEP_SHORT[name] ?? name;

    const getOrderBorderColor = (order: any) => {
      if (order.status === 'ON_HOLD') return '#6b7280';
      if (!order.dueDate) return '#374151';
      const today = new Date(); today.setHours(0, 0, 0, 0);
      const due = new Date(order.dueDate); due.setHours(0, 0, 0, 0);
      const diffDays = Math.ceil((due.getTime() - today.getTime()) / (1000 * 60 * 60 * 24));
      return diffDays <= 2 ? '#ef4444' : diffDays <= 7 ? '#f59e0b' : '#10b981';
    };

    const pvEscape = (value: any) => String(value ?? '')
      .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;').replace(/'/g, '&#39;');

    const printCss = `
      * { box-sizing: border-box; margin: 0; padding: 0; }
      body { background: #ffffff; color: #111827; font-family: Tahoma, Arial, sans-serif; padding: 16px; direction: rtl; -webkit-print-color-adjust: exact; print-color-adjust: exact; }
      .page-title { font-size: 20px; font-weight: 700; color: #4f46e5; margin-bottom: 4px; }
      .page-meta { font-size: 11px; color: #6b7280; margin-bottom: 16px; }
      .order-card { border-radius: 8px; padding: 12px; margin-bottom: 12px; background: #ffffff; }
      .order-header { display: flex; justify-content: space-between; align-items: flex-start; gap: 10px; margin-bottom: 4px; }
      .order-num { font-weight: 700; font-size: 15px; unicode-bidi: plaintext; color: #111827; }
      .order-client { color: #6b7280; font-size: 13px; }
      .order-meta { display: flex; align-items: center; gap: 8px; flex-shrink: 0; }
      .badge { border-radius: 999px; padding: 2px 10px; font-size: 11px; font-weight: 700; background: #f3f4f6; color: #374151; border: 1px solid #d1d5db; }
      .progress-pct { font-size: 13px; font-weight: 700; color: #374151; }
      .order-dates { font-size: 11px; color: #6b7280; margin-bottom: 8px; display: flex; gap: 10px; align-items: center; }
      .progress-bar { height: 3px; background: #e5e7eb; border-radius: 2px; margin-bottom: 10px; overflow: hidden; }
      .progress-fill { height: 100%; background: #10b981; border-radius: 2px; }
      .item { border-top: 1px solid #e5e7eb; padding-top: 8px; margin-top: 8px; }
      .item-header { display: flex; justify-content: space-between; align-items: center; margin-bottom: 4px; }
      .item-name { font-size: 13px; font-weight: 600; unicode-bidi: plaintext; color: #111827; }
      .item-qty { font-size: 12px; color: #6b7280; }
      .item-comment { display: inline-block; font-size: 11px; font-weight: 600; color: #b45309; background: #fef3c7; border: 1px solid #fcd34d; border-radius: 999px; padding: 1px 8px; margin-bottom: 5px; unicode-bidi: plaintext; }
      .route-tag { font-size: 11px; font-weight: 700; }
      .track { display: flex; align-items: center; gap: 8px; margin-bottom: 6px; flex-wrap: wrap; }
      .track-label { font-size: 11px; font-weight: 700; padding: 2px 8px; border-radius: 4px; border-right: 3px solid; min-width: 100px; white-space: nowrap; text-align: right; }
      .pipeline { display: flex; align-items: center; gap: 3px; flex-wrap: wrap; }
      .step-node { display: flex; align-items: center; gap: 3px; }
      .step-dot { width: 10px; height: 10px; border-radius: 50%; flex-shrink: 0; }
      .step-label { font-size: 9px; color: #6b7280; max-width: 56px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
      .step-arrow { color: #9ca3af; font-size: 10px; margin: 0 1px; }
      @media print { body { padding: 8px; } }
    `;

    const sections = ordersToShow.map((order: any) => {
      const borderColor = getOrderBorderColor(order);
      const prog = getOrderProgress(order);
      const today = new Date(); today.setHours(0, 0, 0, 0);
      const dueObj = order.dueDate ? (() => { const d = new Date(order.dueDate); d.setHours(0, 0, 0, 0); return d; })() : null;
      const diffDays = dueObj ? Math.ceil((dueObj.getTime() - today.getTime()) / (1000 * 60 * 60 * 24)) : null;
      const dueDateColor = diffDays !== null ? (diffDays <= 2 ? '#ef4444' : diffDays <= 7 ? '#f59e0b' : '#10b981') : '#6b7280';

      // Filter items by active department filter (uses step.departmentId for precision)
      const orderItems = (order.progress?.items || []).filter((item: any) => {
        if (deptFilter === 'ALL') return true;
        return (
          (item.subProcesses || []).some((sp: any) =>
            (sp.steps || []).some((s: any) => s.departmentId === deptFilter)
          ) ||
          (item.steps || []).some((s: any) => s.departmentId === deptFilter)
        );
      });

      const itemsHtml = orderItems.map((item: any) => {
        const rc = RTE_COLORS[item.material] || '#6b7280';
        const tracks: any[] = [];
        if ((item.subProcesses || []).length > 0) {
          (item.subProcesses || []).forEach((sp: any) => {
            // When dept filter is active only include tracks that contain a step for that dept
            if (deptFilter !== 'ALL' && !(sp.steps || []).some((s: any) => s.departmentId === deptFilter)) return;
            tracks.push({
              route: sp.route || item.material || 'GENERAL',
              steps: [...(sp.steps || [])].sort((a: any, b: any) => (a.sequenceOrder || 0) - (b.sequenceOrder || 0)),
              done: sp.completedSteps || 0, total: sp.totalSteps || (sp.steps || []).length,
            });
          });
        } else if ((item.steps || []).length > 0) {
          const flatSteps = [...(item.steps || [])].sort((a: any, b: any) => (a.sequenceOrder || 0) - (b.sequenceOrder || 0));
          tracks.push({ route: item.material || 'GENERAL', steps: flatSteps, done: flatSteps.filter((s: any) => ['COMPLETED', 'SKIPPED'].includes(s.status)).length, total: flatSteps.length });
        }

        const tracksHtml = tracks.map((track: any) => {
          const tc = RTE_COLORS[track.route] || '#6b7280';
          const stepsHtml = track.steps.map((step: any, idx: number) => {
            const sc = STA_COLORS[step.status] || '#6b7280';
            const sName = String(t(`workflows.stepNames.${(step.stepName || '').replace(/\s+/g, ' ').trim()}`, (step.stepName || '').trim()));
            const shortName = shortStep(sName);
            const arrowHtml = idx < track.steps.length - 1 ? `<span class="step-arrow">&#8594;</span>` : '';
            return `<div class="step-node"><div class="step-dot" style="background:${pvEscape(sc)}" title="${pvEscape(sName)}"></div><span class="step-label">${pvEscape(shortName)}</span>${arrowHtml}</div>`;
          }).join('');
          const trackLbl = String(t(`materials.${(track.route || '').trim()}`, track.route));
          return `<div class="track"><div class="track-label" style="border-right-color:${pvEscape(tc)};color:${pvEscape(tc)};background:${pvEscape(tc)}22">${pvEscape(trackLbl)} ${pvEscape(String(track.done))}/${pvEscape(String(track.total))}</div><div class="pipeline">${stepsHtml}</div></div>`;
        }).join('');

        const matLbl = String(t(`materials.${(item.material || '').trim()}`, item.material || ''));
        const qtyHtml = item.quantity ? ` <span class="item-qty">(Qty: ${pvEscape(String(item.quantity))})</span>` : '';
        const pvComment = itemComments[item.itemId] || '';
        const commentHtml = pvComment ? `<div><span class="item-comment">&#9888; ${pvEscape(pvComment)}</span></div>` : '';
        return `<div class="item"><div class="item-header"><span class="item-name">${pvEscape(String(item.productName || '').trim())}${qtyHtml}</span><span class="route-tag" style="color:${pvEscape(rc)}">${pvEscape(matLbl)}</span></div>${commentHtml}${tracksHtml}</div>`;
      }).join('');

      const onHoldBadge = order.status === 'ON_HOLD' ? `<span class="badge" style="color:#fbbf24">ON HOLD</span>` : '';
      const orderDateStr = order.orderDate ? new Date(order.orderDate).toLocaleDateString() : '-';
      const dueDateStr = order.dueDate ? new Date(order.dueDate).toLocaleDateString() : '-';

      return `
        <div class="order-card" style="border:2px solid ${pvEscape(borderColor)}">
          <div class="order-header">
            <div>
              <span class="order-num">${pvEscape(order.orderNumber)}</span>
              <span class="order-client"> - ${pvEscape(order.clientName || '')}</span>
            </div>
            <div class="order-meta">
              ${onHoldBadge}
              <span class="badge">${pvEscape(order.priority || '')}</span>
              <span class="progress-pct">${pvEscape(String(prog))}%</span>
            </div>
          </div>
          <div class="order-dates">
            <span>${pvEscape(t('tracking.orderDate'))}: ${pvEscape(orderDateStr)}</span>
            <span>|</span>
            <span style="color:${pvEscape(dueDateColor)};font-weight:700">${pvEscape(t('tracking.dueDate'))}: ${pvEscape(dueDateStr)}</span>
          </div>
          <div class="progress-bar"><div class="progress-fill" style="width:${pvEscape(String(prog))}%"></div></div>
          ${itemsHtml}
        </div>
      `;
    }).join('');

    const fullHtml = `<!DOCTYPE html><html lang="ar" dir="rtl"><head><meta charset="UTF-8"/><title>${pvEscape(t('tracking.title'))}</title><style>${printCss}</style></head><body>${sections}</body></html>`;
    const win = window.open('', '_blank', 'width=1200,height=860');
    if (!win) { toast.error(t('common.error')); return; }
    win.document.write(fullHtml);
    win.document.close();
    setTimeout(() => { win.print(); win.close(); }, 350);
    setPrintViewModalOpen(false);
  }, [t, i18n, itemComments, deptFilter]);

  const escapeHtml = escHtml;

  const generateTrackingPdfReport = useCallback((reportOrders: any[]) => {
    const tAr = (key: string, defaultValue?: string) =>
      i18n.t(key, { lng: 'ar', defaultValue }) as string;

    if (reportOrders.length === 0) {
      toast.error(t('tracking.reportNoOrders'));
      return;
    }

    const formatDate = (value?: string) => value ? new Date(value).toLocaleDateString('ar-SA') : '-';

    // Compute days remaining from today to dueDate
    const getDaysRemainingForPdf = (dueDate?: string, isOriginalDueDate?: boolean): { days: number; label: string; color: string; bg: string; border: string } | null => {
      if (!dueDate) return null;
      const due = new Date(dueDate);
      if (!isOriginalDueDate) {
        due.setDate(due.getDate() + 2);
      }
      due.setHours(23, 59, 59, 999);
      const today = new Date();
      today.setHours(0, 0, 0, 0);
      const days = Math.ceil((due.getTime() - today.getTime()) / (1000 * 60 * 60 * 24));
      if (days < 0) {
        return { days, label: `⚠ ${Math.abs(days)} ${tAr('reports.daysOverdue', 'أيام متأخرة')}`, color: '#b91c1c', bg: '#fee2e2', border: '#ef4444' };
      } else if (days === 0) {
        return { days, label: `⏰ ${tAr('reports.dueToday', 'موعد التسليم اليوم')}`, color: '#92400e', bg: '#fef3c7', border: '#f59e0b' };
      } else {
        return { days, label: `✓ ${days} ${tAr('reports.daysLeft', 'أيام متبقية')}`, color: '#166534', bg: '#dcfce7', border: '#16a34a' };
      }
    };
    const style = `
      * { box-sizing: border-box; }
      body { font-family: Tahoma, Arial, sans-serif; color: #111827; padding: 20px; direction: rtl; }
      h1 { margin: 0 0 8px; font-size: 22px; text-align: right; }
      .meta { color: #4b5563; font-size: 12px; margin-bottom: 18px; text-align: right; unicode-bidi: plaintext; }
      .rpt-header { display: flex; align-items: center; justify-content: space-between; gap: 12px; margin-bottom: 8px; }
      .rpt-logo { width: 54px; height: auto; flex-shrink: 0; }
      .rpt-title { flex: 1; text-align: right; }
      .order { border: 1px solid #d1d5db; border-radius: 10px; padding: 12px; margin-bottom: 14px; }
      .order-head { display: flex; justify-content: space-between; gap: 10px; margin-bottom: 10px; }
      .order-num { font-weight: 700; font-size: 16px; unicode-bidi: plaintext; }
      .order-sub { color: #4b5563; font-size: 12px; margin-top: 3px; text-align: right; unicode-bidi: plaintext; }
      .order-pri { font-weight: 700; font-size: 12px; color: #4338ca; }
      .item { border-top: 1px solid #e5e7eb; padding-top: 8px; margin-top: 8px; }
      .item-top { display: flex; justify-content: space-between; gap: 10px; font-size: 13px; font-weight: 600; margin-bottom: 4px; }
      .item-name { unicode-bidi: plaintext; text-align: right; }
      .item-comment { display: inline-block; font-size: 11px; font-weight: 600; color: #b45309; background: #fef3c7; border: 1px solid #fcd34d; border-radius: 999px; padding: 1px 8px; margin-bottom: 5px; unicode-bidi: plaintext; }
      .route { color: #065f46; font-weight: 700; text-transform: none; font-size: 11px; unicode-bidi: plaintext; }
      .track { display: flex; gap: 10px; align-items: baseline; margin-bottom: 6px; font-size: 11px; color: #374151; direction: rtl; }
      .track-route { font-weight: 700; margin-right: 6px; min-width: 140px; text-align: right; unicode-bidi: plaintext; }
      .track-steps { color: #111827; text-align: right; unicode-bidi: plaintext; }
      .trk-chip { display: inline-block; border-radius: 999px; padding: 2px 8px; font-size: 10px; font-weight: 700; margin-right: 6px; }
      .trk-chip-done { background: #dcfce7; color: #166534; }
      .trk-chip-current { background: #dbeafe; color: #1d4ed8; }
      .trk-chip-not-started { background: #fef3c7; color: #92400e; }
      .footer { margin-top: 16px; color: #6b7280; font-size: 11px; }
      @media print {
        body { padding: 8px; }
      }
    `;

    const orderSections = reportOrders.map((order: any) => {
      // Filter items by active department filter (uses step.departmentId for precision)
      const items = (order.progress?.items || []).filter((item: any) => {
        if (deptFilter === 'ALL') return true;
        return (
          (item.subProcesses || []).some((sp: any) =>
            (sp.steps || []).some((s: any) => s.departmentId === deptFilter)
          ) ||
          (item.steps || []).some((s: any) => s.departmentId === deptFilter)
        );
      });
      const itemSections = items.map((item: any) => {
        const tracks: Array<{ route: string; steps: any[]; done: number; total: number }> = [];

        if ((item.subProcesses || []).length > 0) {
          (item.subProcesses || []).forEach((sp: any) => {
            // When dept filter is active only include tracks that contain a step for that dept
            if (deptFilter !== 'ALL' && !(sp.steps || []).some((s: any) => s.departmentId === deptFilter)) return;
            tracks.push({
              route: sp.route || item.material || 'GENERAL',
              steps: sp.steps || [],
              done: sp.completedSteps || 0,
              total: sp.totalSteps || (sp.steps || []).length,
            });
          });
        } else if ((item.steps || []).length > 0) {
          const flatSteps = item.steps || [];
          const done = flatSteps.filter((s: any) => ['COMPLETED', 'SKIPPED'].includes(s.status)).length;
          tracks.push({
            route: item.material || 'GENERAL',
            steps: flatSteps,
            done,
            total: flatSteps.length,
          });
        }

        const trackHtml = tracks.map((track) => {
          const orderedSteps = [...(track.steps || [])].sort((a: any, b: any) => (a.sequenceOrder || 0) - (b.sequenceOrder || 0));
          const completedSteps = orderedSteps.filter((step: any) => ['COMPLETED', 'SKIPPED'].includes(step.status));
          const lastFinished = completedSteps.length > 0 ? completedSteps[completedSteps.length - 1] : null;
          const currentStep = orderedSteps.find((step: any) =>
            ['WAIT_TO_PROCESS', 'ACKNOWLEDGED', 'IN_PROGRESS', 'DELAYED'].includes(step.status),
          ) || null;
          const firstStep = orderedSteps[0] || null;

          const hasStarted = orderedSteps.some((step: any) =>
            ['COMPLETED', 'SKIPPED', 'ACKNOWLEDGED', 'IN_PROGRESS', 'DELAYED'].includes(step.status),
          );

          const stepLabel = (step: any) => tAr(
            `workflows.stepNames.${(step?.stepName || '').replace(/\s+/g, ' ').trim()}`,
            (step?.stepName || '').trim(),
          ) as string;

          let summaryHtml = '';
          if (!hasStarted && firstStep) {
            summaryHtml = `
              <span class="trk-chip trk-chip-not-started">${escapeHtml(tAr('tracking.reportNotStarted', 'لم يبدأ'))}</span>
              <span>${escapeHtml(stepLabel(firstStep))}</span>
            `;
          } else {
            const parts: string[] = [];
            if (lastFinished) {
              parts.push(
                `<span class="trk-chip trk-chip-done">${escapeHtml(tAr('tracking.reportLastFinished', 'آخر خطوة مكتملة'))}</span>
                 <span>${escapeHtml(stepLabel(lastFinished))}</span>`,
              );
            }
            if (currentStep) {
              parts.push(
                `<span class="trk-chip trk-chip-current">${escapeHtml(tAr('tracking.reportCurrentStep', 'الخطوة الحالية'))}</span>
                 <span>${escapeHtml(stepLabel(currentStep))}</span>`,
              );
            }
            summaryHtml = parts.join(' &nbsp; | &nbsp; ');
          }

          const routeLabel = tAr(`materials.${(track.route || '').trim()}`, track.route) as string;

          return `
            <div class="track">
              <span class="track-route">${escapeHtml(routeLabel)} ${escapeHtml(track.done)}/${escapeHtml(track.total)}</span>
              <span class="track-steps">${summaryHtml}</span>
            </div>
          `;
        }).join('');

        const itemName = String(item.productName || '').trim();
        const quantityText = item.quantity ? ` (Qty: ${item.quantity})` : '';
        const pdfComment = itemComments[item.itemId] || '';
        const pdfCommentHtml = pdfComment
          ? `<div class="item-comment">&#9888; ${escapeHtml(pdfComment)}</div>`
          : '';

        return `
          <div class="item">
            <div class="item-top">
              <span class="item-name">${escapeHtml(itemName)}${escapeHtml(quantityText)}</span>
              <span class="route">${escapeHtml(tAr(`materials.${(item.material || '').trim()}`, (item.material || '').trim()))}</span>
            </div>
            ${pdfCommentHtml}
            ${trackHtml}
          </div>
        `;
      }).join('');

      const daysInfo = getDaysRemainingForPdf(order.dueDate, order.isOriginalDueDate);
      const daysBadgeHtml = daysInfo
        ? `<span style="display:inline-block;padding:2px 10px;border-radius:12px;font-size:11px;font-weight:700;background:${daysInfo.bg};color:${daysInfo.color};border:1px solid ${daysInfo.border};margin-right:8px;">${escapeHtml(daysInfo.label)}</span>`
        : '';

      return `
        <section class="order">
          <div class="order-head">
            <div>
              <div class="order-num">${escapeHtml(order.orderNumber)} - ${escapeHtml(order.clientName || '')}</div>
              <div class="order-sub" style="display:flex;align-items:center;gap:8px;flex-wrap:wrap;">
                <span>${escapeHtml(tAr('tracking.orderDate'))}: ${escapeHtml(formatDate(order.orderDate))}</span>
                <span>|</span>
                <span>${escapeHtml(tAr('tracking.dueDate'))}: ${escapeHtml(formatDate(order.dueDate))}</span>
                ${daysBadgeHtml}
              </div>
            </div>
            <div>
              <div class="order-pri">${escapeHtml(tAr(`orders.priorities.${(order.priority || '').trim()}`, order.priority || ''))}</div>
              <div class="order-pri">${escapeHtml(getOrderProgress(order))}%</div>
            </div>
          </div>
          ${itemSections}
        </section>
      `;
    }).join('');

    const html = `
      <!DOCTYPE html>
      <html lang="ar" dir="rtl">
      <head>
        <meta charset="UTF-8" />
        <meta name="viewport" content="width=device-width, initial-scale=1.0" />
        <title>${escapeHtml(tAr('tracking.reportTitle'))}</title>
        <style>${style}</style>
      </head>
      <body>
        <div class="rpt-header">
          <img class="rpt-logo" src="/logo.png" alt="PMS" />
          <div class="rpt-title">
            <h1>${escapeHtml(tAr('tracking.reportTitle'))}</h1>
            <div class="meta">${escapeHtml(tAr('tracking.reportGeneratedAt'))}: ${escapeHtml(new Date().toLocaleString('ar-SA'))}</div>
          </div>
        </div>
        ${orderSections}
        <div class="footer">${escapeHtml(tAr('tracking.reportFooter'))}</div>
      </body>
      </html>
    `;

    const win = window.open('', '_blank', 'width=1100,height=800');
    if (!win) {
      toast.error(t('common.error'));
      return;
    }
    win.document.write(html);
    win.document.close();
    setTimeout(() => {
      win.print();
      win.close();
    }, 350);
    setReportModalOpen(false);
  }, [t, i18n, itemComments, deptFilter]);

  if (loading) return <div className="text-center text-muted mt-4 animate-pulse">{t('common.loading')}</div>;

  // Pre-compute dept-filtered orders for the Order View
  // Uses step.departmentId — separates e.g. Carpentry from Wood Panels, Metal Painting from Wood Painting
  const routeFilteredOrders = deptFilter === 'ALL'
    ? visibleOrders
    : visibleOrders.filter(order =>
        (order.progress?.items || []).some((item: any) =>
          (item.subProcesses || []).some((sp: any) =>
            (sp.steps || []).some((s: any) => s.departmentId === deptFilter)
          ) ||
          (item.steps || []).some((s: any) => s.departmentId === deptFilter)
        )
      );

  return (
    <div className="tracking-page animate-fade-in">
      <div className="page-header">
        <h1>{t('tracking.title')}</h1>
        <div className="tracking-actions">
          <span className="text-xs text-muted">
            <HiOutlineClock size={14} /> {lastRefresh.toLocaleTimeString()}
          </span>

          <div className="trk-view-toggle">
            <button className={`trk-toggle-btn ${viewMode === 'orders' ? 'active' : ''}`}
              onClick={() => setViewMode('orders')}>{t('tracking.byOrder')}</button>
            <button className={`trk-toggle-btn ${viewMode === 'departments' ? 'active' : ''}`}
              onClick={() => setViewMode('departments')}>{t('tracking.byDept')}</button>
          </div>

          <div className="trk-view-toggle" style={{ marginLeft: isRtl ? 0 : '8px', marginRight: isRtl ? '8px' : 0 }}>
             <button className={`trk-toggle-btn ${dateFilter === 'ALL' ? 'active' : ''}`}
              onClick={() => setDateFilter('ALL')}>{t('tracking.filterAll', 'All')}</button>
             <button className={`trk-toggle-btn ${dateFilter === 'TODAY' ? 'active' : ''}`}
              onClick={() => setDateFilter('TODAY')}>{t('tracking.filterToday', 'Today')}</button>
             <button className={`trk-toggle-btn ${dateFilter === 'TOMORROW' ? 'active' : ''}`}
              onClick={() => setDateFilter('TOMORROW')}>{t('tracking.filterTomorrow', 'Tomorrow')}</button>
             <button className={`trk-toggle-btn ${dateFilter === 'WEEK' ? 'active' : ''}`}
              onClick={() => setDateFilter('WEEK')}>{t('tracking.filterWeek', '7 Days')}</button>
          </div>

          <div className="trk-view-toggle" style={{ marginLeft: isRtl ? 0 : '8px', marginRight: isRtl ? '8px' : 0 }}>
            <button className={`trk-toggle-btn ${sortMode === 'dueDate' ? 'active' : ''}`}
              onClick={() => setSortMode('dueDate')} title="Sort by due date">📅 {t('tracking.sortDueDate', 'Due Date')}</button>
            <button className={`trk-toggle-btn ${sortMode === 'orderNumber' ? 'active' : ''}`}
              onClick={() => setSortMode('orderNumber')} title="Sort by order number"># {t('tracking.sortOrderNum', 'Order #')}</button>
          </div>

          {/* Department filter – only in Order view, uses actual departments from DB */}
          {viewMode === 'orders' && (
            <select
              className="select filter-select"
              value={deptFilter}
              onChange={e => setDeptFilter(e.target.value)}
              title="Filter by department"
              style={{ minWidth: '150px' }}
            >
              <option value="ALL">All Departments</option>
              {departments.map(dept => (
                <option key={dept.id} value={dept.id}>
                  {t(`departments.${dept.name}`, { defaultValue: dept.name })}
                </option>
              ))}
            </select>
          )}

          <div className="search-bar" style={{ display: 'flex', alignItems: 'center', background: 'var(--bg-card)', border: '1px solid var(--border-color)', borderRadius: '6px', padding: '2px 8px' }}>
            <HiOutlineSearch size={16} className="text-muted" style={{ marginRight: isRtl ? '0' : '4px', marginLeft: isRtl ? '4px' : '0' }} />
            <input 
              type="text" 
              placeholder={t('tracking.searchOrder', 'Search Order...')} 
              value={orderSearchQuery}
              onChange={e => setOrderSearchQuery(e.target.value)}
              style={{ border: 'none', background: 'transparent', outline: 'none', fontSize: '13px', width: '130px', color: 'var(--text-color)' }}
            />
          </div>

          {viewMode === 'departments' && (
            <select 
              className="select filter-select" 
              value={selectedDept} 
              onChange={e => setSelectedDept(e.target.value)}
              disabled={!isManager}
              title={!isManager ? t('tracking.lockedToDept') : ""}
            >
                {isManager && <option value="">{t('reports.allDepartments')}</option>}
                {departments.map(d => <option key={d.id} value={d.id}>{t(`departments.${d.name}`, { defaultValue: d.name })}</option>)}
            </select>
          )}

          <button className="btn btn-secondary btn-sm" onClick={loadData}>
            <HiOutlineRefresh size={16} /> {t('common.refresh')}
          </button>
          <button className="btn btn-secondary btn-sm" onClick={() => setReportModalOpen(true)}>
            <HiOutlineDocumentText size={16} /> {t('tracking.reportButton')}
          </button>
          <button className="btn btn-secondary btn-sm" onClick={() => setPrintViewModalOpen(true)}>
            <HiOutlinePrinter size={16} /> {t('tracking.printViewButton', 'Print View')}
          </button>

          {hasPermission('STEP_FAST_FORWARD') && (
            <button
              className={`btn btn-sm ${adminFastForwardEnabled ? 'btn-danger' : 'btn-ghost'}`}
              onClick={() => setAdminFastForwardEnabled(prev => !prev)}
              title={t('tracking.fastForwardToggleHint')}
            >
              {adminFastForwardEnabled ? t('tracking.fastForwardOn') : t('tracking.fastForwardOff')}
            </button>
          )}
        </div>
      </div>

      {/* -- Order View ------------------------------------ */}
      {viewMode === 'orders' && (
        <div className="trk-orders">
          {routeFilteredOrders.length === 0 ? (
            <div className="glass-card p-6 text-center text-muted">
              {visibleOrders.length === 0
                ? t('tracking.noActiveSteps')
                : t('tracking.noItemsForRoute', 'No orders contain items for the selected department.')}
            </div>
          ) : routeFilteredOrders.map(order => {
            const dueStatus = getDueDateStatus(order.dueDate, order.status, order.isOriginalDueDate);
            return (
            <div key={order.id} className="trk-order-card glass-card" style={dueStatus}>
              <div className="trk-order-header">
                <div style={{ display: 'flex', flexDirection: 'column', gap: '4px' }}>
                  <div>
                    <span className="trk-order-num">{order.orderNumber}</span>
                    <span className="text-muted text-xs"> - {order.clientName}</span>
                  </div>
                  <div className="text-xs text-muted" style={{ display: 'flex', gap: '8px' }}>
                    <span>{t('tracking.orderDate')}: {new Date(order.orderDate).toLocaleDateString()}</span>
                    <span>|</span>
                    <span style={{ color: dueStatus.borderColor }}>{t('tracking.dueDate')}: {new Date(order.dueDate).toLocaleDateString()}</span>
                  </div>
                </div>
                <div className="trk-order-meta">
                  {order.status === 'ON_HOLD' && <span className="badge badge-sm badge-warning">{t('tracking.onHold')}</span>}
                  <span className={`badge badge-sm badge-${order.priority?.toLowerCase()}`}>{order.priority}</span>
                  <span className="trk-progress-text">{getOrderProgress(order)}%</span>
                </div>
              </div>

              <div className="trk-progress-bar">
                <div className="trk-progress-fill" style={{ width: `${getOrderProgress(order)}%` }} />
              </div>

              {/* Items with sub-processes */}
              {order.progress?.items?.map((item: any) => {
                const isMgmt = ['ADMIN', 'PRODUCTION_MANAGER'].includes(user?.role || '');
                let filteredSubProcesses = isMgmt 
                  ? item.subProcesses || []
                  : (item.subProcesses || []).filter((sp: any) => sp.steps?.some((s: any) => s.departmentId === user?.departmentId));
                
                let filteredSteps = isMgmt
                  ? item.steps || []
                  : (item.steps || []).some((s: any) => s.departmentId === user?.departmentId) ? item.steps : [];

                if (!isMgmt && filteredSubProcesses.length === 0 && filteredSteps.length === 0) return null;

                // Apply dept filter by step.departmentId
                if (deptFilter !== 'ALL') {
                  const itemHasDept =
                    filteredSubProcesses.some((sp: any) =>
                      (sp.steps || []).some((s: any) => s.departmentId === deptFilter)
                    ) ||
                    filteredSteps.some((s: any) => s.departmentId === deptFilter);
                  if (!itemHasDept) return null;
                  // Narrow sub-processes to only tracks containing the selected dept's steps
                  filteredSubProcesses = filteredSubProcesses.filter((sp: any) =>
                    (sp.steps || []).some((s: any) => s.departmentId === deptFilter)
                  );
                }

                return (
                  <div key={item.itemId} className="trk-item">
                    <div className="trk-item-header">
                      <div className="trk-item-name-row">
                        <span className="trk-item-name">
                          {t(`workflows.templates.${(item.productName || '').replace(/\s+/g, ' ').trim()}`, (item.productName || '').trim()) as string}
                          {item.quantity && <span style={{ marginLeft: isRtl ? 0 : '6px', marginRight: isRtl ? '6px' : 0, color: 'var(--text-muted)', fontSize: '0.85em', fontWeight: 500 }}> (Qty: {item.quantity})</span>}
                        </span>
                        {/* Inline delay comment */}
                        {editingCommentId === item.itemId ? (
                          <div className="trk-comment-edit-wrap">
                            <input
                              ref={commentInputRef}
                              className="trk-comment-input"
                              value={commentDraft}
                              onChange={e => setCommentDraft(e.target.value)}
                              onBlur={() => saveComment(item.itemId)}
                              onKeyDown={e => handleCommentKeyDown(e, item.itemId)}
                              placeholder={t('tracking.commentPlaceholder', 'Delay reason...')}
                              maxLength={120}
                            />
                          </div>
                        ) : (
                          <button
                            className={`trk-comment-btn ${itemComments[item.itemId] ? 'has-comment' : ''}`}
                            onClick={() => startEditComment(item.itemId)}
                            title={t('tracking.commentEditHint', 'Click to add/edit delay note')}
                          >
                            <HiOutlineChatAlt size={12} />
                            {itemComments[item.itemId]
                              ? <span className="trk-comment-text">{itemComments[item.itemId]}</span>
                              : <span className="trk-comment-placeholder">{t('tracking.commentAdd', 'Add note')}</span>
                            }
                          </button>
                        )}
                      </div>
                      {/* Material / dept badge — show distinct dept names from sub-processes */}
                      {filteredSubProcesses.length > 0 ? (
                        <div style={{ display: 'flex', gap: '4px', flexWrap: 'wrap' }}>
                          {[...new Map(
                            filteredSubProcesses.map((sp: any) => {
                              const spDeptId = sp.steps?.[0]?.departmentId;
                              const spDept = spDeptId ? departments.find((d: any) => d.id === spDeptId) : null;
                              return [spDept?.id || sp.route, { sp, spDept }];
                            })
                          ).values()].map(({ sp, spDept }: any) => {
                            const col = spDept
                              ? (DEPT_TYPE_COLOR[spDept.type] || ROUTE_COLORS[sp.route] || '#6b7280')
                              : (ROUTE_COLORS[sp.route] || '#6b7280');
                            const lbl = spDept
                              ? t(`departments.${spDept.name}`, { defaultValue: spDept.name })
                              : t(`materials.${sp.route}`, sp.route) as string;
                            return (
                              <span key={spDept?.id || sp.route} className="trk-material-tag" style={{ color: col }}>
                                {lbl}
                              </span>
                            );
                          })}
                        </div>
                      ) : (
                        <span className="trk-material-tag" style={{ color: ROUTE_COLORS[item.material] || '#6b7280' }}>
                          {t(`materials.${(item.material || '').trim()}`, (item.material || '').trim()) as string}
                        </span>
                      )}
                    </div>{/* end trk-item-header */}

                    {/* Sub-process tracks */}
                    {filteredSubProcesses.length > 0 ? (
                      <div className="trk-tracks">
                        {filteredSubProcesses.map((sp: any) => (
                        <div key={sp.subProcessId} className="trk-track">
                          {(() => {
                            // Look up department from first step's departmentId for precise name+color
                            const spDeptId = sp.steps?.[0]?.departmentId;
                            const spDept = spDeptId
                              ? departments.find((d: any) => d.id === spDeptId)
                              : null;
                            const trackColor = spDept
                              ? (DEPT_TYPE_COLOR[spDept.type] || ROUTE_COLORS[sp.route] || '#6b7280')
                              : (ROUTE_COLORS[sp.route] || '#6b7280');
                            const trackLabel = spDept
                              ? t(`departments.${spDept.name}`, { defaultValue: spDept.name })
                              : (t(`materials.${sp.route}`, sp.route) as string);
                            return (
                              <div className="trk-track-label" style={{ 
                                borderColor: trackColor,
                                color: trackColor,
                              }}>
                                {trackLabel}
                                <span className="trk-track-progress" style={{ opacity: 0.8 }}>{sp.completedSteps}/{sp.totalSteps}</span>
                              </div>
                            );
                          })()}
                          <div className="trk-pipeline">
                            {sp.steps?.map((step: any, i: number) => (
                              <div
                                key={step.stepId || i}
                                className={`trk-step-node ${canFastForwardStep(step) ? 'trk-step-node-fast' : ''}`}
                              >
                                <div
                                  className="trk-step-dot"
                                  style={{ background: STATUS_COLORS[step.status] || '#6b7280' }}
                                  title={`${t(`workflows.stepNames.${(step.stepName || '').replace(/\s+/g, ' ').trim()}`, (step.stepName || '').trim())}: ${t(`workCenter.messages.${step.status?.toLowerCase()}`, step.status)}${canFastForwardStep(step) ? ` - ${t('tracking.fastForwardClickHint')}` : ''}`}
                                  onClick={() => void handleFastForward(step)}
                                />
                                <span
                                  className={`trk-step-label ${canFastForwardStep(step) ? 'trk-step-label-fast' : ''}`}
                                  onClick={() => void handleFastForward(step)}
                                >
                                  {t(`workflows.stepNames.${(step.stepName || '').replace(/\s+/g, ' ').trim()}`, (step.stepName || '').trim()) as string}
                                  {fastForwardingStepId === step.stepId ? ` ${t('tracking.fastForwardWorking')}` : ''}
                                </span>
                                {i < (sp.steps?.length || 0) - 1 && (
                                  <ArrowIcon size={10} className="trk-step-arrow" />
                                )}
                              </div>
                            ))}
                          </div>
                        </div>
                      ))}
                    </div>
                  ) : filteredSteps.length > 0 ? (
                    /* Flat steps (no sub-processes) */
                    <div className="trk-pipeline">
                      {filteredSteps.map((step: any, i: number) => (
                        <div
                          key={step.stepId || i}
                          className={`trk-step-node ${canFastForwardStep(step) ? 'trk-step-node-fast' : ''}`}
                        >
                          <div
                            className="trk-step-dot"
                            style={{ background: STATUS_COLORS[step.status] || '#6b7280' }}
                            title={`${t(`workflows.stepNames.${(step.stepName || '').replace(/\s+/g, ' ').trim()}`, (step.stepName || '').trim()) as string}: ${t(`workCenter.messages.${step.status?.toLowerCase()}`, step.status) as string}${canFastForwardStep(step) ? ` - ${t('tracking.fastForwardClickHint')}` : ''}`}
                            onClick={() => void handleFastForward(step)}
                          />
                          <span
                            className={`trk-step-label ${canFastForwardStep(step) ? 'trk-step-label-fast' : ''}`}
                            onClick={() => void handleFastForward(step)}
                          >
                            {t(`workflows.stepNames.${(step.stepName || '').replace(/\s+/g, ' ').trim()}`, (step.stepName || '').trim()) as string}
                            {fastForwardingStepId === step.stepId ? ` ${t('tracking.fastForwardWorking')}` : ''}
                          </span>
                          {i < (filteredSteps.length || 0) - 1 && (
                            <ArrowIcon size={10} className="trk-step-arrow" />
                          )}
                        </div>
                      ))}
                    </div>
                  ) : null}
                  </div>
                );
                })}
              </div>
            );
          })}
        </div>
      )}

      {/* -- Department View ------------------------------- */}
      {viewMode === 'departments' && (
        <div className="dept-lanes">
          {departments
            .filter(d => !selectedDept || d.id === selectedDept)
            .map(dept => {
              const steps = stepsByDept[dept.id] || [];
              return (
                <div key={dept.id} className="dept-lane">
                  <div className="lane-header">
                    <h3>{t(`departments.${dept.name}`, { defaultValue: dept.name })}</h3>
                    <span className="lane-count">{steps.length}</span>
                  </div>
                  <div className="lane-cards">
                    {steps.length === 0 ? (
                      <div className="lane-empty text-muted text-xs">{t('tracking.noActiveItems')}</div>
                    ) : steps.map((step: any, i: number) => (
                      <div key={`${step.stepId}-${i}`} className="tracking-card glass-card">
                        <div className="tc-header">
                          <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem' }}>
                            <span className="tc-order">{step.orderNumber}</span>
                            {step.orderDueDate && (
                              <span style={{ fontSize: '0.75rem', color: 'var(--text-muted)', fontWeight: 600 }}>
                                {new Date(step.orderDueDate).toLocaleDateString(undefined, { month: 'short', day: 'numeric' })}
                              </span>
                            )}
                          </div>
                          <span className="tc-status-badge" style={{ background: STATUS_COLORS[step.status] }}>
                            {t(`tracking.${step.status.toLowerCase()}`, step.status.replace(/_/g, ' ')) as string}
                          </span>
                        </div>
                        <h4 className="tc-product">{step.itemName}</h4>
                        <div className="tc-meta text-xs text-muted">
                          {step.stepName}
                          {step.route && <span className="trk-route-badge">{step.route}</span>}
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              );
            })}
        </div>
      )}

      {reportModalOpen && (
        <ReportModal
          visibleOrders={routeFilteredOrders}
          onClose={closeReportModal}
          onGenerate={generateTrackingPdfReport}
        />
      )}

      {/* -- Print View Modal ------------------------------ */}
      {printViewModalOpen && (
        <PrintViewModal
          visibleOrders={routeFilteredOrders}
          onClose={closePrintViewModal}
          onPrint={generatePrintViewReport}
        />
      )}
    </div>
  );
}

