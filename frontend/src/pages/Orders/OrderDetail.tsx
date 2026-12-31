// ============================================================
// Order Detail Page - Items + sub-process progress + workflow assign
// ============================================================

import { useMemo, useState, useEffect } from 'react';
import ReactDOM from 'react-dom';
import { useParams, useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import {
  buildItemBarcode,
  buildOrderBarcode,
  MACHINE_REQUIRED_STEPS,
  START_STATUSES,
  STEP_VALID_STATUSES,
  TERMINAL_STATUSES,
  StepType,
} from '@pms/shared';
import api from '../../api/client';
import { amendmentsApi } from '../../api/amendments';
import OrderAmendmentModal from '../../components/OrderAmendmentModal/OrderAmendmentModal';
import toast from 'react-hot-toast';
import { planningApi } from '../../api/planning';
import { productConfigApi } from '../../api/productConfig';
import { usePermissions } from '../../hooks/usePermissions';
import { useAuthStore } from '../../store/authStore';
import {
  HiOutlineArrowLeft,
  HiOutlinePlus,
  HiOutlineTrash,
  HiOutlinePencil,
  HiOutlineLightningBolt,
  HiOutlinePrinter,
  HiOutlineArrowRight,
  HiOutlineAdjustments,
  HiOutlineX,
} from 'react-icons/hi';
import QRCode from 'react-qr-code';
import './OrderDetail.css';
import AutocompleteInput from '../../components/AutocompleteInput/AutocompleteInput';

const MATERIAL_TYPES = ['WOOD', 'METAL', 'UPHOLSTERY', 'PAINTING', 'MIXED', 'WAREHOUSE', 'PURCHASING'];
const ITEM_TYPES = ['STANDARD', 'PANEL', 'EDGE', 'HARDWARE', 'ASSEMBLY', 'WAREHOUSE'];

const STATUS_COLORS: Record<string, string> = {
  DRAFT: 'badge-default', CONFIRMED: 'badge-info', IN_PROGRESS: 'badge-warning',
  ON_HOLD: 'badge-danger', COMPLETED: 'badge-success', CANCELLED: 'badge-danger',
};

const STEP_DOT_COLORS: Record<string, string> = {
  PENDING: '#6b7280', WAIT_TO_PROCESS: '#f59e0b', ACKNOWLEDGED: '#3b82f6',
  IN_PROGRESS: '#6366f1', COMPLETED: '#10b981', DELAYED: '#ef4444',
  SKIPPED: '#9ca3af',
};

const ROUTE_COLORS: Record<string, string> = {
  WOOD: '#55a630', METAL: '#4895ef', UPHOLSTERY: '#f4845f', PAINTING: '#e040fb', GENERAL: '#6366f1', WAREHOUSE: '#eab308', PURCHASING: '#db2777',
};

// -- Manager Notes helpers (supports both legacy string and per-route JSON) --
function hasManagerNotes(notes: any): boolean {
  if (!notes) return false;
  if (typeof notes === 'string') return notes.trim().length > 0;
  if (typeof notes === 'object') return Object.values(notes).some((v: any) => v && String(v).trim().length > 0);
  return false;
}

function parseManagerNotes(notes: any): Record<string, string> {
  if (!notes) return {};
  if (typeof notes === 'string') return { _global: notes };
  if (typeof notes === 'object' && !Array.isArray(notes)) return notes as Record<string, string>;
  return {};
}
export default function OrderDetailPage() {
  const { id } = useParams();
  const navigate = useNavigate();
  const { t, i18n } = useTranslation();
  const { user } = useAuthStore();
  const { hasPermission, hasAnyPermission } = usePermissions();
  const canAssignWoodPanelSupervisor = hasPermission('ORDERS_ASSIGN_WOOD_SUPERVISOR');
  
  const getStepName = (step: any) => {
    if (i18n.language === 'ar' && step.nameAr) return step.nameAr;
    if (i18n.language === 'hi' && step.nameHi) return step.nameHi;
    return step.stepName;
  };
  const [order, setOrder] = useState<any>(null);
  const [orderProgress, setOrderProgress] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [showAddItem, setShowAddItem] = useState(false);
  const [editItem, setEditItem] = useState<any>(null);
  const [assignItem, setAssignItem] = useState<any>(null);
  const [viewingItem, setViewingItem] = useState<any>(null);
  const [logsModal, setLogsModal] = useState<{ open: boolean, filterItemId?: string }>({ open: false });
  const [workflows, setWorkflows] = useState<any[]>([]);
  const [machines, setMachines] = useState<any[]>([]);
  const [selectedMachines, setSelectedMachines] = useState<Record<string, string>>({});
  const [selectedStatuses, setSelectedStatuses] = useState<Record<string, string>>({});
  const [qualityNotes, setQualityNotes] = useState<Record<string, string>>({});
  const [completedQtyInputs, setCompletedQtyInputs] = useState<Record<string, string>>({});
  const [printMode, setPrintMode] = useState<'ITEMS' | 'ORDER' | null>(null);
  const [translationDialog, setTranslationDialog] = useState<{ arabic: string; english: string } | null>(null);
  const [woodPanelSupervisors, setWoodPanelSupervisors] = useState<Array<{ id: string; name: string; email?: string }>>([]);
  const [savingWoodSupervisor, setSavingWoodSupervisor] = useState(false);
  const [availabilityResult, setAvailabilityResult] = useState<any>(null);
  const [checkingAvailability, setCheckingAvailability] = useState(false);
  const [showAmendmentModal, setShowAmendmentModal] = useState(false);
  const [amendments, setAmendments] = useState<any[]>([]);
  const [amendmentsExpanded, setAmendmentsExpanded] = useState(false);
  const [showObsoleteItems, setShowObsoleteItems] = useState(false);

  const getEnglishName = (item: any) => {
    const english = item.normalizedName?.trim();
    const arabic = item.productName?.trim();
    if (!english || !arabic) return null;
    if (english.toLowerCase() === arabic.toLowerCase()) return null;
    return english;
  };

  // Monitor print events to clear mode after print dialog closes
  useEffect(() => {
    const handleAfterPrint = () => setPrintMode(null);
    window.addEventListener('afterprint', handleAfterPrint);
    return () => window.removeEventListener('afterprint', handleAfterPrint);
  }, []);

  const triggerPrint = (mode: 'ITEMS' | 'ORDER') => {
    setPrintMode(mode);
    setTimeout(() => window.print(), 100);
  };

  const printEnglishOrderSheet = () => {
    if (!order) return;

    const escapeHtml = (val: any) => String(val ?? '')
      .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;').replace(/'/g, '&#39;');

    const MATERIAL_LABELS: Record<string, string> = {
      WOOD: 'Wood', METAL: 'Metal', UPHOLSTERY: 'Upholstery',
      PAINTING: 'Painting', MIXED: 'Mixed', WAREHOUSE: 'Warehouse',
      PURCHASING: 'Purchasing',
    };

    const formatDimensions = (item: any) => {
      if (!item.length) return '';
      const parts: string[] = [];
      if (item.length) parts.push(`L:${item.length}`);
      if (item.width) parts.push(`W:${item.width}`);
      if (item.height) parts.push(`H:${item.height}`);
      if (item.thickness) parts.push(`T:${item.thickness}`);
      return parts.join('  ') + ' mm';
    };

    const extractEnglishNotes = (notes: string | null): string => {
      if (!notes) return '';
      
      const enIndex = notes.indexOf('Notes (EN):');
      if (enIndex !== -1) {
        let text = notes.substring(enIndex + 'Notes (EN):'.length);
        const sourceIndex = text.lastIndexOf(' | Source:'); // use lastIndexOf in case | Source: is elsewhere, though unlikely
        if (sourceIndex !== -1) {
          text = text.substring(0, sourceIndex);
        }
        return text.trim();
      }

      // Fallback: If no Notes (EN): tag, check if it's purely English (no Arabic characters)
      if (!/[\u0600-\u06FF]/.test(notes)) {
        const sourceIndex = notes.lastIndexOf(' | Source:');
        let text = sourceIndex !== -1 ? notes.substring(0, sourceIndex) : notes;
        return text.replace(/^Notes:\s*/, '').trim();
      }
      
      return '';
    };

    const activeItems = (allDisplayItems || []).filter((i: any) => !i.isDeletedVirtual);
    const itemRows = activeItems.map((item: any, idx: number) => {
      const englishName = item.normalizedName?.trim() || item.productName;
      const dims = formatDimensions(item);
      const englishNotes = extractEnglishNotes(item.notes);

      return `
        <tr>
          <td style="text-align:center;color:#6b7280;">${item.displayNumber || (idx + 1)}</td>
          <td style="font-weight:600;">${escapeHtml(englishName)}</td>
          <td style="text-align:center;">${escapeHtml(item.quantity)}</td>
          <td style="text-align:center;">${item.height || '-'}</td>
          <td style="text-align:center;">${item.width || '-'}</td>
          <td style="text-align:center;">${item.length || '-'}</td>
          <td style="text-align:center;">${item.thickness || '-'}</td>
          <td>${escapeHtml(item.color || '-')}</td>
          <td style="font-size:11px;white-space:pre-wrap;">${escapeHtml(englishNotes)}</td>
        </tr>
      `;
    }).join('');

    const html = `
      <!DOCTYPE html>
      <html lang="en" dir="ltr">
      <head>
        <meta charset="UTF-8" />
        <meta name="viewport" content="width=device-width, initial-scale=1.0" />
        <title>Order ${escapeHtml(order.orderNumber)} - English Sheet</title>
        <style>
          * { box-sizing: border-box; margin: 0; padding: 0; }
          body { font-family: 'Segoe UI', Tahoma, Arial, sans-serif; color: #111827; padding: 24px; }
          .header { display: flex; align-items: center; justify-content: space-between; margin-bottom: 8px; border-bottom: 2px solid #e5e7eb; padding-bottom: 8px; }
          .header-left { display: flex; align-items: center; gap: 14px; }
          .header-logo { width: 40px; height: auto; }
          .header h1 { font-size: 18px; margin: 0; }
          .header-meta { font-size: 12px; color: #6b7280; }
          .info-grid { display: flex; flex-wrap: wrap; gap: 8px; margin-bottom: 12px; }
          .info-box { border: 1px solid #e5e7eb; border-radius: 6px; padding: 6px 10px; min-width: 120px; }
          .info-label { font-size: 10px; text-transform: uppercase; letter-spacing: 0.05em; color: #6b7280; margin-bottom: 2px; }
          .info-value { font-size: 13px; font-weight: 600; color: #111827; }
          table { width: 100%; border-collapse: collapse; font-size: 12px; }
          th { background: #f3f4f6; text-align: left; padding: 6px 8px; font-weight: 700; font-size: 10px; text-transform: uppercase; letter-spacing: 0.05em; color: #374151; border-bottom: 2px solid #d1d5db; }
          td { padding: 6px 8px; border-bottom: 1px solid #e5e7eb; vertical-align: top; }
          tr:nth-child(even) { background: #fafafa; }
          .footer { margin-top: 10px; padding-top: 8px; border-top: 1px solid #e5e7eb; font-size: 10px; color: #9ca3af; display: flex; justify-content: space-between; }
          @page { size: landscape; margin: 10mm; }
          @media print {
            body { padding: 0px; }
            .no-print { display: none; }
          }
        </style>
      </head>
      <body>
        <div class="header">
          <div class="header-left">
            <img class="header-logo" src="/logo.png" alt="PMS" onerror="this.style.display='none'" />
            <div>
              <h1>Production Order — ${escapeHtml(order.orderNumber)}</h1>
              <div class="header-meta">English Translation Sheet</div>
            </div>
          </div>
          <div style="text-align:right;">
            <div style="font-size:13px;font-weight:600;">${escapeHtml(order.clientName)}</div>
            <div style="font-size:11px;color:#6b7280;">Due: ${new Date(order.dueDate).toLocaleDateString('en-US', { year: 'numeric', month: 'short', day: 'numeric' })}</div>
          </div>
        </div>

        <div class="info-grid">
          ${order.salesRep ? `<div class="info-box"><div class="info-label">Sales Rep</div><div class="info-value">${escapeHtml(order.salesRep)}</div></div>` : ''}
          <div class="info-box">
            <div class="info-label">Order Date</div>
            <div class="info-value">${new Date(order.orderDate).toLocaleDateString('en-US', { year: 'numeric', month: 'short', day: 'numeric' })}</div>
          </div>
          <div class="info-box">
            <div class="info-label">Priority</div>
            <div class="info-value">${escapeHtml(order.priority)}</div>
          </div>
          <div class="info-box">
            <div class="info-label">Total Items</div>
            <div class="info-value">${order.items.length}</div>
          </div>
        </div>

        <table>
          <thead>
            <tr>
              <th style="width:40px;text-align:center;">#</th>
              <th style="min-width:200px;">Product Name</th>
              <th style="width:45px;text-align:center;">Qty</th>
              <th style="width:50px;text-align:center;">H</th>
              <th style="width:50px;text-align:center;">W/D</th>
              <th style="width:50px;text-align:center;">L</th>
              <th style="width:50px;text-align:center;">T</th>
              <th style="min-width:130px;">Color / Finish</th>
              <th style="min-width:180px;">Notes</th>
            </tr>
          </thead>
          <tbody>
            ${itemRows}
          </tbody>
        </table>

        <div class="footer">
          <span>Generated: ${new Date().toLocaleString('en-US')}</span>
          <span>PMS - Production Management System</span>
        </div>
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
    }, 300);
  };

  const stopCardClick = (e: React.SyntheticEvent) => {
    e.stopPropagation();
  };

  const loadOrder = async () => {
    try {
      const [orderRes, progressRes, wfRes, woodSupRes] = await Promise.all([
        api.get(`/orders/${id}`),
        api.get(`/workflows/progress/order/${id}`).catch(() => ({ data: null })),
        api.get('/workflows').catch(() => ({ data: [] })),
        api.get('/orders/wood-panel-supervisors/list').catch(() => ({ data: [] })),
      ]);
      setOrder(orderRes.data);
      setOrderProgress(progressRes.data);
      setWorkflows(wfRes.data?.data || wfRes.data || []);
      setWoodPanelSupervisors(woodSupRes.data || []);
    } catch {
      toast.error(t('orderDetail.notFound'));
      navigate('/orders');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => { loadOrder(); }, [id]);

  // Load amendments for this order
  const loadAmendments = async () => {
    if (!id) return;
    try {
      const { data } = await amendmentsApi.list(id);
      setAmendments(data || []);
    } catch { /* silent */ }
  };
  useEffect(() => { loadAmendments(); }, [id]);

  // Load machines for assignment
  useEffect(() => {
    api.get('/machines').then(r => setMachines(r.data || [])).catch(() => {});
  }, []);

  const handleWoodSupervisorChange = async (woodPanelSupervisorId: string) => {
    if (!order || savingWoodSupervisor) return;
    setSavingWoodSupervisor(true);
    try {
      const { data } = await api.patch(`/orders/${order.id}/wood-panel-supervisor`, {
        woodPanelSupervisorId: woodPanelSupervisorId || null,
      });
      setOrder((prev: any) => ({ ...prev, ...data }));
      toast.success(t('orderDetail.woodSupervisorSaved', 'Wood panel supervisor updated'));
    } catch {
      toast.error(t('common.error'));
    } finally {
      setSavingWoodSupervisor(false);
    }
  };

  const handleAutoAssign = async () => {
    try {
      const { data } = await api.post('/workflows/auto-assign', { orderId: id });
      const assigned = data.filter((r: any) => r.status === 'assigned').length;
      const errors = data.filter((r: any) => r.status === 'error').length;
      const noTemplate = data.filter((r: any) => r.status === 'no_template').length;
      if (assigned > 0) toast.success(t('orderDetail.autoAssignSuccess', { count: assigned }));
      if (errors > 0) toast.error(t('orderDetail.autoAssignError', { count: errors }));
      if (noTemplate > 0) toast(t('orderDetail.noTemplateWarning', { count: noTemplate }), { icon: '⚠️' });
      loadOrder();
    } catch (err: any) {
      toast.error(err.response?.data?.message || t('orderDetail.autoAssignFailed', 'Failed to auto-assign'));
    }
  };

  const handleCheckAvailability = async () => {
    if (!id) return;
    setCheckingAvailability(true);
    try {
      const { data } = await planningApi.checkAvailability(id);
      setAvailabilityResult(data);
      if (data.status === 'OK') {
        toast.success('All required materials are available');
      } else {
        toast.error(`Material shortage detected for ${data.shortages.length} material(s)`);
      }
    } catch (err: any) {
      toast.error(err.response?.data?.message || 'Failed to check material availability');
    } finally {
      setCheckingAvailability(false);
    }
  };

  const handleDeleteItem = async (itemId: string) => {
    if (!confirm(t('orderDetail.deleteConfirm'))) return;
    try {
      await api.delete(`/items/${itemId}`);
      toast.success(t('orderDetail.itemDeleted'));
      loadOrder();
    } catch {
      toast.error(t('common.error'));
    }
  };

  const handleStepAction = async (action: 'acknowledge' | 'update', stepId: string, stepType?: string) => {
    try {
      if (action === 'acknowledge') {
        await api.post(`/workflows/steps/${stepId}/acknowledge`);
      } else {
        const customStatus = selectedStatuses[stepId];
        if (!customStatus) return toast.error(t('orderDetail.statusSelectPrompt'));
        
        const body: any = { customStatus };
        
        // Quality notes for issues or Hold reasons
        if (customStatus === 'PART_QUALITY_ISSUE' || customStatus === 'REWORK_REQUIRED') {
           if (!qualityNotes[stepId]) return toast.error(t('orderDetail.qualityNotesPrompt'));
           body.qualityNotes = qualityNotes[stepId];
        } else if (customStatus === 'HOLD' || customStatus === 'ON_HOLD' || customStatus === 'REJECTED') {
           if (!qualityNotes[stepId]) return toast.error(t('orderDetail.reasonPrompt'));
           body.notes = qualityNotes[stepId];
        }

        // Attach machine if selected and required
        if (START_STATUSES.includes(customStatus) && stepType && (MACHINE_REQUIRED_STEPS as readonly string[]).includes(stepType)) {
          if (!selectedMachines[stepId]) return toast.error(t('orderDetail.machinePrompt'));
          body.machineId = selectedMachines[stepId];
        }

        // Attach completed quantity for partial handoffs
        if (TERMINAL_STATUSES.includes(customStatus) && completedQtyInputs[stepId]) {
          const qty = parseInt(completedQtyInputs[stepId], 10);
          if (qty > 0) body.completedQty = qty;
        }

        await api.post(`/workflows/steps/${stepId}/status`, body);
      }
      toast.success(t('orderDetail.stepUpdateSuccess'));
      loadOrder();
    } catch (err: any) {
      toast.error(err.response?.data?.message || t('common.error'));
    }
  };

  const getItemProgress = (item: any) => {
    if (!item.workflowSteps?.length) return 0;
    
    let totalScore = 0;
    item.workflowSteps.forEach((s: any) => {
      if (['COMPLETED', 'SKIPPED'].includes(s.status)) {
        totalScore += 1;
      } else if (s.totalQty > 0 && (s.completedQty || 0) > 0) {
        // Grant partial percentage points based on units completed
        totalScore += (s.completedQty / s.totalQty);
      }
    });

    return Math.round((totalScore / item.workflowSteps.length) * 100);
  };

  // Find enriched progress for an item
  const getItemProgressData = (itemId: string) => {
    return orderProgress?.items?.find((ip: any) => ip.itemId === itemId) || null;
  };

  const modifiedItemIds = useMemo(() => {
    const set = new Set<string>();
    for (const amd of (amendments || [])) {
      if (['APPROVED', 'APPLIED'].includes(amd.status)) {
        const changes = Array.isArray(amd.changesJson) ? amd.changesJson : [];
        for (const c of changes) {
          if (c.itemId) set.add(c.itemId);
        }
      }
    }
    return set;
  }, [amendments]);

  const allDisplayItems = useMemo(() => {
    if (!order) return [];
    // 1. Keep all items except old obsolete replaced versions
    const items = (order.items || []).filter((i: any) => !(i.notes || '').includes('[AMENDED → replaced'));
    const existingItemIds = new Set(items.map((i: any) => i.id));
    const existingItemNames = new Set(items.map((i: any) => (i.productName || '').trim()));

    // 2. Reconstruct deleted item cards from Order Amendments for items physically deleted in earlier database versions
    if (order.amendments && Array.isArray(order.amendments)) {
      for (const amd of order.amendments) {
        if (!['APPROVED', 'APPLIED'].includes(amd.status)) continue;
        const changesArr = Array.isArray(amd.changesJson) ? amd.changesJson : [];
        for (const c of changesArr) {
          const isDeleted = c.field === 'deletedItem' ||
                            (c.productionStatus && c.productionStatus.includes('Removed')) ||
                            (c.newValue && String(c.newValue).includes('deleted'));
          if (isDeleted) {
            const deletedId = c.itemId || `virtual-deleted-${c.itemName}`;
            const deletedName = c.itemName || c.oldValue || 'Cancelled Item';
            if (deletedName && !existingItemIds.has(deletedId) && !existingItemNames.has((deletedName || '').trim())) {
              items.push({
                id: deletedId,
                productName: deletedName,
                material: 'WOOD',
                quantity: c.oldQuantity || 1,
                notes: `[DELETED in ${amd.amendmentNumber}]`,
                isDeletedVirtual: true,
                sortLabel: '—',
                subProcesses: [],
                workflowSteps: [],
              });
              existingItemIds.add(deletedId);
              existingItemNames.add((deletedName || '').trim());
            }
          }
        }
      }
    }
    items.sort((a: any, b: any) => {
      const aOrder = a.sortOrder != null ? Number(a.sortOrder) : 999999;
      const bOrder = b.sortOrder != null ? Number(b.sortOrder) : 999999;
      if (aOrder !== bOrder) return aOrder - bOrder;
      return (a.createdAt ? new Date(a.createdAt).getTime() : 0) - (b.createdAt ? new Date(b.createdAt).getTime() : 0);
    });

    let displayIndex = 1;
    for (const it of items) {
      if (!it.isDeletedVirtual) {
        it.displayNumber = displayIndex++;
      }
    }

    return items;
  }, [order]);

  if (loading) return <div className="text-center text-muted mt-4 animate-pulse">{t('common.loading')}</div>;
  if (!order) return null;

  const totalProgress = order.items.length > 0
    ? Math.round(order.items.reduce((sum: number, item: any) => sum + getItemProgress(item), 0) / order.items.length)
    : 0;

  return (
    <div className="order-detail animate-fade-in">
      {/* -- Standard UI (Hidden during print) -- */}
      <div className="no-print">
        {/* -- Header -- */}
        <div className="detail-header">
          <button className="btn btn-ghost btn-sm" onClick={() => navigate('/orders')}>
            <HiOutlineArrowLeft size={18} /> {t('common.back')}
          </button>
          <div className="detail-title">
            <h1 style={{ display: 'flex', alignItems: 'center', gap: '0.6rem' }}>
              {order.orderNumber}
              <span className="badge" style={{
                background: order.hasPendingAmendment
                  ? 'linear-gradient(135deg, #ef4444, #f59e0b)'
                  : order.isAmended
                  ? 'linear-gradient(135deg, #f59e0b, #d97706)'
                  : 'rgba(255,255,255,0.12)',
                color: '#fff',
                WebkitTextFillColor: '#fff',
                fontWeight: 700,
                fontSize: '0.75rem',
                padding: '4px 10px',
                borderRadius: '6px',
                border: order.isAmended ? '1px solid rgba(245,158,11,0.5)' : '1px solid rgba(255,255,255,0.2)',
              }}>
                {order.hasPendingAmendment ? '⚡ PENDING V2' : (order.versionLabel || `v${order.version || 1}.0`)} {order.isAmended && 'AMENDED'}
              </span>
            </h1>
            <span className={`badge ${STATUS_COLORS[order.status]}`}>{t(`orders.statuses.${order.status}`, order.status.replace(/_/g, ' ')) as string}</span>
          </div>
        </div>

        {/* -- Order Info Cards -- */}
        <div className="order-info-grid">
          <div className="info-card glass-card">
            <div className="info-label">{t('orders.client')}</div>
            <div className="info-value">{order.clientName}</div>
          </div>
          {order.salesRep && (
            <div className="info-card glass-card">
              <div className="info-label">{t('import.salesRep', 'Sales Rep')}</div>
              <div className="info-value">{order.salesRep}</div>
            </div>
          )}
          {order.quoteNumber && (
            <div className="info-card glass-card">
              <div className="info-label">{t('import.quoteNumber', 'Quote Number')}</div>
              <div className="info-value">{order.quoteNumber}</div>
            </div>
          )}
          <div className="info-card glass-card">
            <div className="info-label">{t('orders.dueDate')}</div>
            <div className="info-value" style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
              <span>{new Date(order.dueDate).toLocaleDateString()}</span>
              {order.isOriginalDueDate ? (
                <span className="badge" style={{ fontSize: '0.65rem', padding: '1px 5px', background: '#e0e7ff', color: '#3730a3', border: '1px solid #c7d2fe' }} title="موعد أصلي نهائي (بدون مهلة إضافية)">
                  أصلي
                </span>
              ) : (
                <span className="badge" style={{ fontSize: '0.65rem', padding: '1px 5px', background: '#ecfdf5', color: '#065f46', border: '1px solid #a7f3d0' }} title="ما زال هناك يومان إضافيان للموعد الأصلي (+2d)">
                  +2d
                </span>
              )}
            </div>
          </div>
          {order.status === 'COMPLETED' && (
            <div className="info-card glass-card" style={{ borderLeft: '3px solid #10b981' }}>
              <div className="info-label">✅ {t('orders.actualCompletion', 'تاريخ الإنجاز الفعلي')}</div>
              <div className="info-value" style={{ color: '#10b981' }}>
                {order.completedAt ? new Date(order.completedAt).toLocaleDateString() : (order.updatedAt ? new Date(order.updatedAt).toLocaleDateString() : '-')}
              </div>
            </div>
          )}
          {order.status === 'COMPLETED' && order.delayReason && (
            <div className="info-card glass-card" style={{ borderLeft: '3px solid #f59e0b' }}>
              <div className="info-label">⏱️ {t('orders.delayReason', 'سبب التأخير')}</div>
              <div className="info-value text-sm" style={{ color: '#d97706' }}>
                {order.delayReason}
              </div>
            </div>
          )}
          <div className="info-card glass-card">
            <div className="info-label">{t('orders.items')}</div>
            <div className="info-value">{allDisplayItems.length}</div>
          </div>
          <div className="info-card glass-card">
            <div className="info-label">{t('orderDetail.woodPanelSupervisor', 'Wood Panel Supervisor')}</div>
            {hasPermission('ORDERS_EDIT') ? (
              <select
                className="input text-xs"
                value={order.woodPanelSupervisorId || ''}
                onChange={(e) => handleWoodSupervisorChange(e.target.value)}
                disabled={savingWoodSupervisor}
                style={{ marginTop: '0.35rem' }}
              >
                <option value="">{t('common.unassigned', 'Unassigned')}</option>
                {woodPanelSupervisors.map((sup) => (
                  <option key={sup.id} value={sup.id}>{sup.name}</option>
                ))}
              </select>
            ) : (
              <div className="info-value">{order.woodPanelSupervisor?.name || t('common.unassigned', 'Unassigned')}</div>
            )}
          </div>
          <div className="info-card glass-card">
            <div className="info-label">{t('tracking.progress', 'Progress')}</div>
            <div className="info-value">{totalProgress}%</div>
            <div className="progress-bar mt-2">
              <div className="progress-bar-fill" style={{ width: `${totalProgress}%` }} />
            </div>
          </div>
          {order.city && (
            <div className="info-card glass-card">
              <div className="info-label">📍 {t('orderForm.city', 'City')}</div>
              <div className="info-value">{order.city}</div>
            </div>
          )}
          {order.locationUrl && (
            <div className="info-card glass-card">
              <div className="info-label">📍 {t('orderForm.locationUrl', 'Location')}</div>
              <div className="info-value">
                <a href={order.locationUrl} target="_blank" rel="noopener noreferrer"
                  style={{ color: 'var(--accent-primary)', fontSize: '0.85rem', textDecoration: 'underline' }}>
                  🗺️ {t('orderDetail.openMap', 'Open Map')}
                </a>
              </div>
            </div>
          )}
        </div>

        {/* -- Items Section -- */}
        <div className="items-section">
          <div className="section-header">
            <h2 style={{ display: 'flex', alignItems: 'center', gap: '0.6rem', flexWrap: 'wrap' }}>
              {t('orders.items')} ({allDisplayItems.length})
              {user && !['ADMIN', 'PRODUCTION_MANAGER'].includes(user.role) && (
                <span className="badge badge-sm badge-info text-xs" style={{ fontWeight: 'normal', marginTop: '2px' }}>
                  {t('orders.filteredBySection')}
                </span>
              )}
            </h2>
            <div className="section-actions" style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
              {hasPermission('AUDIT_LOG_VIEW') && (
                <button className="btn btn-outline btn-sm" onClick={() => setLogsModal({ open: true })} title={t('orderDetail.auditLogs')}>
                  <span style={{ marginRight: '4px' }}>📜</span> {t('orderDetail.auditLogs')}
                </button>
              )}
              {hasPermission('ORDERS_PRINT_QR') && (
                <>
                  <button className="btn btn-outline btn-sm" onClick={() => triggerPrint('ITEMS')} title={t('orderDetail.printItems')}>
                    <HiOutlinePrinter size={16} /> {t('orderDetail.printItems')}
                  </button>
                  <button className="btn btn-outline btn-sm" onClick={() => triggerPrint('ORDER')} title={t('orderDetail.printOrder')}>
                    <HiOutlinePrinter size={16} /> {t('orderDetail.printOrder')}
                  </button>
                  <button className="btn btn-outline btn-sm" onClick={printEnglishOrderSheet} title={t('orderDetail.printEnglishSheet', 'Print English Sheet')}>
                    <HiOutlinePrinter size={16} /> {t('orderDetail.printEnglishSheet', 'English Sheet')}
                  </button>
                </>
              )}
              {hasPermission('WORKFLOW_ASSIGN') && (
                <button className="btn btn-secondary btn-sm" onClick={handleAutoAssign}>
                  <HiOutlineLightningBolt size={16} /> {t('orderDetail.autoAssign')}
                </button>
              )}
              <button className="btn btn-outline btn-sm" onClick={handleCheckAvailability} disabled={checkingAvailability}>
                <HiOutlineAdjustments size={16} /> {checkingAvailability ? 'Checking...' : 'Check Availability'}
              </button>
              {hasPermission('ORDER_ITEMS_ADD') && (
                <button className="btn btn-primary btn-sm" onClick={() => setShowAddItem(true)}>
                  <HiOutlinePlus size={16} /> {t('common.create', 'Add Item')}
                </button>
              )}
              {hasPermission('ORDERS_EDIT') && !['COMPLETED', 'CANCELLED', 'DRAFT'].includes(order.status) && (
                <button
                  className="btn btn-sm"
                  style={{ background: 'linear-gradient(135deg, #f59e0b, #ef4444)', color: '#fff', border: 'none', fontWeight: 700 }}
                  onClick={() => setShowAmendmentModal(true)}
                  id="request-amendment-btn"
                >
                  ✏️ {t('amendment.requestAmendment', 'Request Amendment')}
                </button>
              )}
            </div>
          </div>

          {availabilityResult && (
            <div className="glass-card" style={{ marginBottom: '1rem', padding: '0.9rem 1rem' }}>
              <div style={{ fontWeight: 700, marginBottom: '0.5rem' }}>
                Material Availability: {availabilityResult.status}
              </div>
              {availabilityResult.status === 'OK' ? (
                <div className="text-muted text-sm">All current configured items in this order are covered by available stock.</div>
              ) : (
                <div style={{ display: 'flex', flexDirection: 'column', gap: '0.4rem' }}>
                  {availabilityResult.shortages.map((row: any) => (
                    <div key={row.materialId} className="text-sm">
                      <strong>{row.material?.name}</strong> - required {row.required}, available {row.available}, suggested PO {row.suggestedPurchaseQuantity}
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

        {allDisplayItems.length === 0 ? (
          <div className="empty-state glass-card">
            <p>{t('orderDetail.noItems')}</p>
          </div>
        ) : (
          <div className="items-grid">
            {allDisplayItems.map((item: any) => {
              const isDeletedItem = item.isDeletedVirtual || (item.notes || '').includes('[DELETED') || (item.notes || '').includes('deleted in v') || (item.notes || '').includes('Removed in v') || (item.notes || '').includes('AMENDED → deleted') || (item.notes || '').includes('Manually deleted');
              const isNewItem = !isDeletedItem && ((item.notes || '').includes('NEW ITEM') || (item.notes || '').includes('new item'));
              const isAmendedItem = !isDeletedItem && !isNewItem && (modifiedItemIds.has(item.id) || (item.notes || '').includes('[AMENDED') || (item.notes || '').includes('[v'));
              const prog = getItemProgressData(item.id);
              // Has workflow if either: progress API shows steps, OR item has subProcesses from order API
              const spFromProg = prog?.subProcesses || [];
              const spFromItem = item.subProcesses || [];
              const hasWorkflow = spFromProg.some((sp: any) => sp.steps?.length > 0)
                || spFromItem.length > 0;
              return (
                <div
                  key={item.id}
                  className="item-card glass-card"
                  style={{
                    cursor: 'pointer',
                    position: 'relative',
                    opacity: isDeletedItem ? 0.82 : 1,
                    filter: isDeletedItem ? 'grayscale(35%)' : 'none',
                    background: isDeletedItem
                      ? 'rgba(239, 68, 68, 0.08)'
                      : isNewItem
                      ? 'linear-gradient(135deg, rgba(34, 197, 94, 0.14), rgba(16, 185, 129, 0.05))'
                      : isAmendedItem
                      ? 'linear-gradient(135deg, rgba(245, 158, 11, 0.16), rgba(217, 119, 6, 0.07))'
                      : undefined,
                    border: isDeletedItem
                      ? '2px solid rgba(239, 68, 68, 0.75)'
                      : isNewItem
                      ? '1.5px solid rgba(34, 197, 94, 0.65)'
                      : isAmendedItem
                      ? '1.5px solid rgba(245, 158, 11, 0.65)'
                      : undefined,
                    boxShadow: isDeletedItem
                      ? '0 0 15px rgba(239, 68, 68, 0.25)'
                      : isNewItem
                      ? '0 0 15px rgba(34, 197, 94, 0.16)'
                      : isAmendedItem
                      ? '0 0 15px rgba(245, 158, 11, 0.18)'
                      : undefined,
                  }}
                  onClick={() => setViewingItem(item)}
                >
                  {isDeletedItem && (
                    <div style={{
                      position: 'absolute',
                      top: '48%',
                      left: '50%',
                      transform: 'translate(-50%, -50%) rotate(-12deg)',
                      padding: '8px 22px',
                      background: 'rgba(220, 38, 38, 0.95)',
                      color: '#ffffff',
                      fontWeight: 900,
                      fontSize: '0.95rem',
                      letterSpacing: '0.08em',
                      borderRadius: '8px',
                      border: '3px double #ffffff',
                      boxShadow: '0 6px 25px rgba(0, 0, 0, 0.6)',
                      pointerEvents: 'none',
                      zIndex: 10,
                      textAlign: 'center',
                      whiteSpace: 'nowrap',
                      textTransform: 'uppercase',
                    }}>
                      🚫 CANCELLED / DELETED
                    </div>
                  )}
                  <div className="item-header">
                    <div className="item-header-main">
                      <div className="item-header-title">
                        {(item.displayNumber || item.sortLabel) && (
                          <span style={{
                            display: 'inline-flex',
                            alignItems: 'center',
                            justifyContent: 'center',
                            minWidth: 28,
                            height: 22,
                            borderRadius: 6,
                            background: 'rgba(99,102,241,0.15)',
                            color: '#818cf8',
                            fontSize: '0.7rem',
                            fontWeight: 700,
                            padding: '0 6px',
                            marginRight: 6,
                            flexShrink: 0,
                          }}>#{item.displayNumber || item.sortLabel}</span>
                        )}
                        <h3 style={{
                          textDecoration: isDeletedItem ? 'line-through' : 'none',
                          color: isDeletedItem ? '#ef4444' : undefined,
                        }}>
                          {item.productName}
                        </h3>
                        {getEnglishName(item) && (
                          <button
                            type="button"
                            className="od-translation-trigger"
                            onClick={(e) => { e.stopPropagation(); setTranslationDialog({ arabic: item.productName, english: getEnglishName(item)! }); }}
                            aria-label="Show English translation"
                            title={getEnglishName(item)!}
                          >
                            ?
                          </button>
                        )}
                      </div>
                      <div className="item-specs text-muted text-xs">
                        <span className="od-material" style={{ color: ROUTE_COLORS[item.material] || '#6b7280' }}>
                          {t(`materials.${item.material}`, item.material) as string}
                        </span>
                        {' - '}{t('reports.items', 'Qty')}: {item.quantity}
                        {item.length && ` - ${item.height ? `${item.length}x${item.width}x${item.height}x${item.thickness}` : `${item.length}x${item.width}x${item.thickness}`}mm`}
                        {item.color && ` - ${item.color}`}
                        {isDeletedItem ? (
                          <span className="badge" style={{
                            fontSize: '0.68rem',
                            padding: '2px 7px',
                            fontWeight: 700,
                            background: '#dc2626',
                            color: '#fff',
                            WebkitTextFillColor: '#fff',
                            borderRadius: '4px',
                            marginLeft: '6px',
                            border: '1px solid #ef4444',
                          }}>
                            🚫 DELETED ITEM
                          </span>
                        ) : isNewItem ? (
                          <span className="badge" style={{
                            fontSize: '0.68rem',
                            padding: '2px 7px',
                            fontWeight: 700,
                            background: 'linear-gradient(135deg, #22c55e, #16a34a)',
                            color: '#fff',
                            WebkitTextFillColor: '#fff',
                            borderRadius: '4px',
                            marginLeft: '6px',
                            border: '1px solid rgba(34, 197, 94, 0.8)',
                            cursor: 'pointer',
                          }}
                          onClick={(e) => {
                            e.stopPropagation();
                            setLogsModal({ open: true, filterItemId: item.id });
                          }}
                          title="New item added to order"
                          >
                            ✨ {order.versionLabel || `v${order.version || 2}.0`} NEW ITEM
                          </span>
                        ) : isAmendedItem ? (
                          <span className="badge" style={{
                            fontSize: '0.68rem',
                            padding: '2px 7px',
                            fontWeight: 700,
                            background: 'linear-gradient(135deg, #f59e0b, #d97706)',
                            color: '#fff',
                            WebkitTextFillColor: '#fff',
                            borderRadius: '4px',
                            marginLeft: '6px',
                            border: '1px solid rgba(245, 158, 11, 0.8)',
                            cursor: 'pointer',
                          }}
                          onClick={(e) => {
                            e.stopPropagation();
                            setLogsModal({ open: true, filterItemId: item.id });
                          }}
                          title="Click to view V1 vs V2 changes audit log"
                          >
                            ⚡ {order.versionLabel || `v${order.version || 2}.0`} AMENDED
                          </span>
                        ) : null}
                      </div>
                    </div>
                    <div className="item-header-actions">
                      {(!hasWorkflow || (hasWorkflow && ['ADMIN', 'PRODUCTION_MANAGER'].includes(user?.role || ''))) && hasPermission('WORKFLOW_ASSIGN') && (
                        <button className={`btn btn-sm ${hasWorkflow ? 'btn-ghost text-muted' : 'btn-primary'}`} title={hasWorkflow ? t('orderDetail.editWorkflows') : t('orderDetail.assignWorkflow')}
                          onClick={(e) => { e.stopPropagation(); setAssignItem(item); }}>
                          <HiOutlineAdjustments size={14} /> {!hasWorkflow && (t('orderDetail.assignWorkflow') as string)}
                        </button>
                      )}
                      
                      {hasPermission('ORDER_ITEMS_EDIT') && (
                        <button className="btn btn-ghost btn-sm" title={t('itemForm.editTitle')} onClick={(e) => { e.stopPropagation(); setEditItem(item); }}>
                          <HiOutlinePencil size={14} />
                        </button>
                      )}

                      {hasPermission('ORDER_ITEMS_DELETE') && (
                        <button className="btn btn-ghost btn-sm" title={t('common.delete')} onClick={(e) => { e.stopPropagation(); handleDeleteItem(item.id); }}>
                          <HiOutlineTrash size={14} />
                        </button>
                      )}
                    </div>
                  </div>

                  {(hasManagerNotes(item.managerNotes) || item.notes) && (
                    <div className="od-collab-badges">
                      {hasManagerNotes(item.managerNotes) && <span className="od-collab-badge od-collab-badge-manager">{t('orderDetail.managerInstructions', 'Manager instructions')}</span>}
                      {item.notes && <span className="od-collab-badge">{t('orderDetail.originalNotes', 'Original notes')}</span>}
                    </div>
                  )}

                  {/* Progress bar */}
                  <div className="item-progress">
                    <div className="flex items-center justify-between mb-2">
                      <span className="text-xs text-muted">
                        {getItemProgress(item) === 100 ? t('tracking.completed') : hasWorkflow ? t('tracking.inProgress') : t('orderDetail.notStarted')}
                      </span>
                      <span className="text-xs font-semibold">{getItemProgress(item)}%</span>
                    </div>
                    <div className="progress-bar">
                      <div className="progress-bar-fill" style={{ width: `${getItemProgress(item)}%` }} />
                    </div>
                  </div>

                  {/* -- Workflow Steps (expandable) ---------------- */}
                  {hasWorkflow && (
                    <div className="od-tracks">
                      {(prog?.subProcesses || []).map((sp: any, spIndex: number, arr: any[]) => {
                        const waitingStep = sp.steps?.find((s: any) => s.status === 'WAIT_TO_PROCESS' && (['ADMIN', 'PRODUCTION_MANAGER'].includes(user?.role || '') || s.departmentId === user?.departmentId));
                        return (
                        <div 
                          key={sp.subProcessId || sp.route} 
                          className="od-track"
                          style={{
                            paddingBottom: spIndex < arr.length - 1 ? '20px' : '0',
                            marginBottom: spIndex < arr.length - 1 ? '20px' : '0'
                          }}
                        >
                          <div className="od-track-label" style={{ 
                            borderColor: ROUTE_COLORS[sp.route] || '#6b7280', 
                            color: ROUTE_COLORS[sp.route] || 'var(--text-secondary)',
                            display: 'flex',
                            alignItems: 'center',
                            gap: '8px'
                          }}>
                            <span>{t(`materials.${sp.route}`, sp.route) as string}</span>
                            <span className="od-track-count" style={{ opacity: 0.8 }}>{sp.completedSteps}/{sp.totalSteps}</span>
                            {waitingStep && hasPermission('STEP_ACKNOWLEDGE') && (
                              <button className="btn btn-xs btn-primary"
                                style={{ marginLeft: '12px', padding: '0 8px', height: '24px', fontSize: '0.75rem', borderRadius: '4px' }}
                                onClick={(e) => { e.stopPropagation(); handleStepAction('acknowledge', waitingStep.stepId); }}>
                                  {t('orderDetail.acknowledge')}
                              </button>
                            )}
                          </div>
                          <div className="od-pipeline">
                            {sp.steps?.map((step: any, i: number) => (
                              <div key={step.stepId || i} className="od-step">
                                <div className="od-step-dot"
                                  style={{ background: STEP_DOT_COLORS[step.status] || '#6b7280' }}
                                  title={`${getStepName(step)}: ${t(`tracking.status.${step.status}`, step.status.replace(/_/g, ' '))}${step.totalQty > 1 ? ` (${step.completedQty}/${step.totalQty} pcs)` : ''}`} />
                                <span className="od-step-name">{getStepName(step)}</span>
                                {step.totalQty > 1 && step.completedQty > 0 && step.status !== 'COMPLETED' && (
                                  <span className="badge badge-xs" style={{ background: 'rgba(99,102,241,0.15)', color: '#6366f1', fontSize: '0.6rem', marginLeft: 2 }}>
                                    {step.completedQty}/{step.totalQty}
                                  </span>
                                )}
                                {i < (sp.steps?.length || 0) - 1 && <HiOutlineArrowRight size={10} className="od-step-arrow" />}
                              </div>
                            ))}
                          </div>

                          {/* Step controls - show actionable buttons for active steps (excluding WAIT_TO_PROCESS) */}
                          <div className="od-step-controls" onClick={stopCardClick}>
                            {sp.steps?.filter((s: any) =>
                              ['ACKNOWLEDGED', 'IN_PROGRESS', 'DELAYED'].includes(s.status) &&
                              (['ADMIN', 'PRODUCTION_MANAGER'].includes(user?.role || '') || s.departmentId === user?.departmentId)
                            ).map((step: any) => (
                              <div key={step.stepId} className="od-step-action" onClick={stopCardClick}>
                                <span className="od-action-name">{getStepName(step)}</span>
                                <span className={`badge badge-xs ${
                                  step.status === 'ACKNOWLEDGED' ? 'badge-info' : 'badge-primary'
                                }`}>{t(`tracking.status.${step.status}`, step.status.replace(/_/g, ' ')) as string}</span>
                                {step.totalQty > 1 && (
                                  <span className="badge badge-xs" style={{ background: 'rgba(16,185,129,0.15)', color: '#10b981', fontSize: '0.65rem' }}>
                                    {step.completedQty}/{step.totalQty} {t('reports.items')}
                                  </span>
                                )}
                                {['ACKNOWLEDGED', 'IN_PROGRESS', 'DELAYED'].includes(step.status) && hasAnyPermission(['STEP_START', 'STEP_COMPLETE', 'STEP_PAUSE']) && (() => {
                                  const validStatuses = step.stepType && STEP_VALID_STATUSES[step.stepType as StepType] ? STEP_VALID_STATUSES[step.stepType as StepType] : ['STARTED', 'IN_PROGRESS', 'FINISHED'];
                                  const currentSelection = selectedStatuses[step.stepId] || step.customStatus || validStatuses[0];
                                  // initialize if blank inside component to sync visual default
                                  if (!selectedStatuses[step.stepId] && currentSelection) {
                                      setTimeout(() => setSelectedStatuses(prev => ({...prev, [step.stepId]: currentSelection})), 0);
                                  }

                                  const needsMachine = (MACHINE_REQUIRED_STEPS as readonly string[]).includes(step.stepType) && START_STATUSES.includes(currentSelection);
                                  
                                  return (
                                  <div className="od-machine-start" onClick={stopCardClick}>
                                    <select 
                                      className="form-select form-select-sm"
                                      value={currentSelection}
                                      onClick={stopCardClick}
                                      onChange={e => setSelectedStatuses(prev => ({ ...prev, [step.stepId]: e.target.value }))}
                                    >
                                      {validStatuses.map(vs => <option key={vs} value={vs}>{t(`tracking.status.${vs}`, vs.replace(/_/g, ' ')) as string}</option>)}
                                    </select>

                                    {needsMachine && (
                                      <select
                                        className="form-select form-select-sm"
                                        value={selectedMachines[step.stepId] || ''}
                                        onClick={stopCardClick}
                                        onChange={e => setSelectedMachines(prev => ({ ...prev, [step.stepId]: e.target.value }))}
                                      >
                                        <option value="">{t('orderDetail.assignMachine')}</option>
                                        {machines
                                          .filter((m: any) => m.departmentId === step.departmentId || !step.departmentId)
                                          .map((m: any) => (
                                            <option key={m.id} value={m.id}>{m.name} ({m.code})</option>
                                          ))
                                        }
                                        {machines.filter((m: any) => m.departmentId === step.departmentId).length === 0 &&
                                          machines.map((m: any) => (
                                            <option key={m.id} value={m.id}>{m.name} ({m.code}) - {m.department?.name}</option>
                                          ))
                                        }
                                      </select>
                                    )}

                                    {(currentSelection === 'PART_QUALITY_ISSUE' || currentSelection === 'HOLD' || currentSelection === 'ON_HOLD') && (
                                      <input 
                                        type="text" 
                                        className="form-control form-control-sm" 
                                        placeholder={currentSelection === 'PART_QUALITY_ISSUE' ? t('orderDetail.qualityNotes') : t('orderDetail.holdReason')}
                                        style={{ maxWidth: '140px' }}
                                        value={qualityNotes[step.stepId] || ''}
                                        onClick={stopCardClick}
                                        onChange={e => setQualityNotes(prev => ({...prev, [step.stepId]: e.target.value}))}
                                      />
                                    )}

                                    {/* Quantity input for partial handoffs */}
                                    {step.totalQty > 1 && step.stepType !== 'RAW_MATERIAL_ISSUE' && TERMINAL_STATUSES.includes(currentSelection) && (
                                      <input
                                        type="number"
                                        className="form-control form-control-sm"
                                        placeholder={t('orderDetail.qtyMax', { max: step.totalQty - (step.completedQty || 0) }) as string}
                                        style={{ maxWidth: '120px' }}
                                        min={1}
                                        max={step.totalQty - (step.completedQty || 0)}
                                        value={completedQtyInputs[step.stepId] || ''}
                                        onClick={stopCardClick}
                                        onChange={e => setCompletedQtyInputs(prev => ({...prev, [step.stepId]: e.target.value}))}
                                      />
                                    )}
                                    
                                    <button
                                      className="btn btn-sm btn-primary"
                                      onClick={(e) => { e.stopPropagation(); handleStepAction('update', step.stepId, step.stepType); }}
                                    >
                                      {t('orderDetail.update')}
                                    </button>
                                  </div>
                                )})()}
                              </div>
                            ))}
                          </div>
                          
                          {/* Glowing Separator Line */}
                          {spIndex < arr.length - 1 && (
                            <div style={{
                              height: '2px',
                              background: 'linear-gradient(90deg, rgba(99,102,241,0.1) 0%, rgba(99,102,241,0.8) 50%, rgba(99,102,241,0.1) 100%)',
                              boxShadow: '0 0 10px rgba(99,102,241,0.6)',
                              marginTop: '24px',
                              borderRadius: '2px',
                              width: '100%'
                            }} />
                          )}
                        </div>
                      )})}
                    </div>
                  )}

                  {!hasWorkflow && (
                    <p className="text-xs text-muted" style={{ margin: '0.5rem 0 0' }}>
                      {t('orderDetail.noWorkflow')}
                    </p>
                  )}
                </div>
              );
            })}
          </div>
        )}
        </div>{/* closes items-section */}

        {/* ── Amendment History ──────────────────────────────── */}
        {amendments.length > 0 && (
          <div className="glass-card" style={{ marginTop: '1.5rem', padding: '1rem 1.25rem' }}>
            <div
              style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', cursor: 'pointer' }}
              onClick={() => setAmendmentsExpanded(!amendmentsExpanded)}
            >
              <h3 style={{ margin: 0, fontSize: '1rem', display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                📝 {t('amendment.history', 'Amendment History')}
                <span className="badge badge-sm badge-default">{amendments.length}</span>
              </h3>
              <span style={{ color: 'var(--text-muted)', fontSize: '0.85rem' }}>
                {amendmentsExpanded ? '▲' : '▼'}
              </span>
            </div>
            {amendmentsExpanded && (
              <div style={{ marginTop: '0.75rem', display: 'flex', flexDirection: 'column', gap: '0.75rem' }}>
                {amendments.map((amd: any) => {
                  const changes = amd.changesJson || [];
                  const statusColor = amd.status === 'APPLIED' ? '#22c55e' : amd.status === 'REJECTED' ? '#ef4444' : amd.status === 'PENDING' ? '#f59e0b' : '#6b7280';
                  return (
                    <div key={amd.id} style={{ border: '1px solid var(--border-color)', borderRadius: '10px', padding: '0.75rem 1rem', background: 'rgba(255,255,255,0.02)' }}>
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '0.5rem' }}>
                        <div>
                          <strong style={{ fontSize: '0.88rem' }}>{amd.amendmentNumber}</strong>
                          <span style={{ fontSize: '0.75rem', color: 'var(--text-muted)', marginLeft: '0.5rem' }}>by {amd.requestedBy?.name}</span>
                        </div>
                        <div style={{ display: 'flex', gap: '0.5rem', alignItems: 'center' }}>
                          <span style={{ padding: '2px 8px', borderRadius: '6px', fontSize: '0.7rem', fontWeight: 700, color: statusColor, background: `${statusColor}20`, border: `1px solid ${statusColor}40`, textTransform: 'uppercase' }}>
                            {amd.status}
                          </span>
                          <span style={{ padding: '2px 8px', borderRadius: '6px', fontSize: '0.7rem', fontWeight: 700, color: amd.impactLevel === 'CRITICAL' ? '#ef4444' : amd.impactLevel === 'HIGH' ? '#f59e0b' : '#6366f1', background: amd.impactLevel === 'CRITICAL' ? 'rgba(239,68,68,0.1)' : amd.impactLevel === 'HIGH' ? 'rgba(245,158,11,0.1)' : 'rgba(99,102,241,0.1)', textTransform: 'uppercase' }}>
                            {amd.impactLevel}
                          </span>
                        </div>
                      </div>
                      <div style={{ fontSize: '0.82rem', color: 'var(--text-muted)', marginBottom: '0.5rem' }}>
                        <em>Reason:</em> {amd.reason}
                      </div>
                      {amd.rejectionReason && (
                        <div style={{ fontSize: '0.82rem', color: '#ef4444', marginBottom: '0.5rem' }}>
                          <em>Rejection:</em> {amd.rejectionReason}
                        </div>
                      )}
                      <table style={{ width: '100%', fontSize: '0.78rem', borderCollapse: 'collapse' }}>
                        <thead>
                          <tr style={{ borderBottom: '1px solid var(--border-color)' }}>
                            <th style={{ padding: '4px 6px', textAlign: 'left', color: 'var(--text-muted)', fontWeight: 600 }}>Item</th>
                            <th style={{ padding: '4px 6px', textAlign: 'left', color: 'var(--text-muted)', fontWeight: 600 }}>Field</th>
                            <th style={{ padding: '4px 6px', textAlign: 'left', color: '#ef4444', fontWeight: 600 }}>Before</th>
                            <th style={{ padding: '4px 6px', textAlign: 'left', color: '#22c55e', fontWeight: 600 }}>After</th>
                            <th style={{ padding: '4px 6px', textAlign: 'left', color: 'var(--text-muted)', fontWeight: 600 }}>Status</th>
                          </tr>
                        </thead>
                        <tbody>
                          {changes.map((c: any, ci: number) => (
                            <tr key={ci} style={{ borderBottom: '1px solid rgba(255,255,255,0.04)' }}>
                              <td style={{ padding: '4px 6px', fontWeight: 600 }}>{c.itemName}</td>
                              <td style={{ padding: '4px 6px', textTransform: 'capitalize' }}>{c.field}</td>
                              <td style={{ padding: '4px 6px', color: '#ef4444', textDecoration: 'line-through' }}>{c.oldValue || '—'}</td>
                              <td style={{ padding: '4px 6px', color: '#22c55e', fontWeight: 700 }}>{c.newValue || '—'}</td>
                              <td style={{ padding: '4px 6px', fontSize: '0.7rem', color: 'var(--text-muted)' }}>{c.productionStatus}</td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                      {amd.status === 'PENDING' && ['ADMIN', 'PRODUCTION_MANAGER'].includes(user?.role || '') && (
                        <div style={{ display: 'flex', gap: '0.5rem', marginTop: '0.75rem', justifyContent: 'flex-end' }}>
                          <button
                            className="btn btn-sm"
                            style={{ background: '#22c55e', color: '#fff', border: 'none', fontWeight: 700 }}
                            onClick={async () => {
                              if (!confirm('Approve and apply this amendment?')) return;
                              try {
                                await amendmentsApi.approve(order.id, amd.id);
                                toast.success('Amendment approved and applied');
                                loadOrder();
                                loadAmendments();
                              } catch (err: any) {
                                toast.error(err.response?.data?.message || 'Failed to approve');
                              }
                            }}
                          >
                            ✓ Approve & Apply
                          </button>
                          <button
                            className="btn btn-sm"
                            style={{ background: '#ef4444', color: '#fff', border: 'none', fontWeight: 700 }}
                            onClick={async () => {
                              const reason = prompt('Rejection reason:');
                              if (!reason) return;
                              try {
                                await amendmentsApi.reject(order.id, amd.id, reason);
                                toast.success('Amendment rejected');
                                loadAmendments();
                              } catch (err: any) {
                                toast.error(err.response?.data?.message || 'Failed to reject');
                              }
                            }}
                          >
                            ✗ Reject
                          </button>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        )}
      </div>{/* closes no-print */}

      {/* -- Printable Routing Tickets (Only visible during print) -- */}
      <div className="print-only">
        {printMode === 'ITEMS' && order?.items?.map((item: any) => (
          <div key={`print-item-${item.id}`} className="print-label-item-page">
            <div className="print-item-qr-section">
              <QRCode value={buildItemBarcode(item.id)} size={400} />
            </div>
            <div className="print-item-info-section">
              <h2>{order.orderNumber}</h2>
              <h3>{item.sortLabel ? `#${item.sortLabel} - ` : ''}{item.productName}</h3>
              <p>
                {t('itemForm.quantity')}: {item.quantity} | {t(`materials.${item.material}`, item.material) as string}<br/>
                {item.length && `${item.height ? `${item.length}x${item.width}x${item.height}x${item.thickness}` : `${item.length}x${item.width}x${item.thickness}`}mm | `}
                {item.color && `${t('itemForm.colorFinish')}: ${item.color}`}<br/>
                {t('orderDetail.orderDue')}: {new Date(order.dueDate).toLocaleDateString()}
              </p>
            </div>
          </div>
        ))}

        {printMode === 'ORDER' && (
          <div className="print-label-order-page">
            <div className="print-order-qr-section">
              <QRCode value={buildOrderBarcode(order.orderNumber)} size={400} />
            </div>
            <div className="print-order-info-section">
              <h2>{order.orderNumber} - {order.clientName}</h2>
              <h3>{t('orderDetail.orderDue')}: {new Date(order.dueDate).toLocaleDateString()}</h3>
              <div className="order-items-list">
                {order?.items?.map((item: any) => (
                  <div key={`print-order-item-${item.id}`}>
                    • {item.quantity}x {item.productName} ({item.material})
                  </div>
                ))}
              </div>
            </div>
          </div>
        )}
      </div>

      {/* -- Modals (won't render unless triggered) -- */}
      {showAddItem && (
        <AddItemModal
          orderId={order.id}
          onClose={() => setShowAddItem(false)}
          onSaved={() => { setShowAddItem(false); loadOrder(); }}
        />
      )}

      {editItem && (
        <EditItemModal
          item={editItem}
          onClose={() => setEditItem(null)}
          onSaved={() => { setEditItem(null); loadOrder(); }}
        />
      )}

      {assignItem && (
        <AssignWorkflowModal
          item={assignItem}
          workflows={workflows}
          onClose={() => setAssignItem(null)}
          onSaved={() => { setAssignItem(null); loadOrder(); }}
        />
      )}

      {viewingItem && (
        <ItemDetailsModal 
          item={viewingItem} 
          amendments={amendments}
          onClose={() => setViewingItem(null)} 
          onSaved={() => { setViewingItem(null); loadOrder(); }}
          onOpenLogs={() => { setLogsModal({ open: true, filterItemId: viewingItem.id }); }}
        />
      )}

      {/* -- Translation Dialog -- */}
      {translationDialog && (
        <div className="modal-overlay" onClick={() => setTranslationDialog(null)}>
          <div className="modal-content glass-card" style={{ maxWidth: 460, display: 'flex', flexDirection: 'column', gap: '0.75rem' }} onClick={(e) => e.stopPropagation()}>
            <h3 style={{ margin: '0 0 0.75rem', fontSize: '1rem' }}>{t('orderDetail.translationTitle', 'Translation')}</h3>
            <div>
              <div style={{ fontSize: '0.75rem', fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.05em', color: 'var(--text-muted)', marginBottom: '0.3rem' }}>{t('orderDetail.arabicName', 'Arabic')}</div>
              <div style={{ padding: '0.85rem 1rem', borderRadius: 'var(--radius-md)', border: '1px solid var(--border-color)', background: 'rgba(255,255,255,0.03)', lineHeight: 1.6, direction: 'rtl', textAlign: 'right' }}>{translationDialog.arabic}</div>
            </div>
            <div>
              <div style={{ fontSize: '0.75rem', fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.05em', color: 'var(--text-muted)', marginBottom: '0.3rem' }}>{t('orderDetail.englishName', 'English')}</div>
              <div style={{ padding: '0.85rem 1rem', borderRadius: 'var(--radius-md)', border: '1px solid var(--border-color)', background: 'rgba(255,255,255,0.03)', lineHeight: 1.6 }}>{translationDialog.english}</div>
            </div>
            <div style={{ display: 'flex', justifyContent: 'flex-end', marginTop: '0.5rem' }}>
              <button className="btn btn-ghost btn-sm" onClick={() => setTranslationDialog(null)}>{t('common.cancel')}</button>
            </div>
          </div>
        </div>
      )}

      {logsModal.open && id && (
        <AuditLogsModal
          orderId={id}
          itemId={logsModal.filterItemId}
          onClose={() => setLogsModal({ open: false })}
        />
      )}

      {showAmendmentModal && order && (
        <OrderAmendmentModal
          order={order}
          onClose={() => setShowAmendmentModal(false)}
          onSubmitted={() => {
            setShowAmendmentModal(false);
            loadOrder();
            loadAmendments();
          }}
        />
      )}
    </div>
  );
}

// -- Add Item Modal ------------------------------------------

function AddItemModal({ orderId, onClose, onSaved }: { orderId: string; onClose: () => void; onSaved: () => void }) {
  const { t } = useTranslation();
  const [mode, setMode] = useState<'CONFIGURED' | 'LEGACY'>('CONFIGURED');
  const [form, setForm] = useState({
    orderId,
    productName: '',
    type: 'STANDARD',
    quantity: 1,
    length: '',
    width: '',
    height: '',
    thickness: '',
    color: '',
    material: 'WOOD',
    notes: '',
  });
  const [saving, setSaving] = useState(false);
  const [pendingFiles, setPendingFiles] = useState<File[]>([]);
  const [models, setModels] = useState<any[]>([]);
  const [selectedModelId, setSelectedModelId] = useState('');
  const [modelConfig, setModelConfig] = useState<any>(null);
  const [configuredQuantity, setConfiguredQuantity] = useState(1);
  const [parameters, setParameters] = useState<Record<string, any>>({});
  const [options, setOptions] = useState<Record<string, any>>({});
  const [summary, setSummary] = useState<string>('');

  useEffect(() => {
    productConfigApi.listModels()
      .then(({ data }) => {
        setModels(data);
        if (data[0]) setSelectedModelId(data[0].id);
      })
      .catch(() => {});
  }, []);

  useEffect(() => {
    if (!selectedModelId) return;
    productConfigApi.getModelConfig(selectedModelId)
      .then(({ data }) => {
        setModelConfig(data);
        const nextParameters: Record<string, any> = {};
        const nextOptions: Record<string, any> = {};
        (data.configurationGroups || []).forEach((group: any) => {
          const key = group.parameterKey || group.name;
          if (group.inputKind === 'NUMBER') {
            nextParameters[key] = group.validationJson?.min ?? '';
          } else if (group.inputKind === 'BOOLEAN') {
            nextParameters[key] = false;
          } else if (group.inputKind === 'OPTION' && group.options?.[0]) {
            nextOptions[key] = group.options[0].id;
          } else {
            nextParameters[key] = '';
          }
        });
        setParameters(nextParameters);
        setOptions(nextOptions);
      })
      .catch(() => {});
  }, [selectedModelId]);

  useEffect(() => {
    if (mode !== 'CONFIGURED' || !selectedModelId) return;
    productConfigApi.getConfigurationSummary({ modelId: selectedModelId, parameters, options })
      .then(({ data }) => setSummary(data.summary))
      .catch(() => setSummary(''));
  }, [mode, selectedModelId, JSON.stringify(parameters), JSON.stringify(options)]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      let newItem: any;
      if (mode === 'CONFIGURED') {
        const { data } = await productConfigApi.createConfiguredItem({
          orderId,
          modelId: selectedModelId,
          quantity: configuredQuantity,
          parameters,
          options,
        });
        newItem = data.item;
      } else {
        const { data } = await api.post('/items', {
          ...form,
          type: ['STANDARD', 'CUSTOM'].includes(form.type) ? form.type : 'STANDARD',
          length: form.length ? Number(form.length) : undefined,
          width: form.width ? Number(form.width) : undefined,
          height: form.height ? Number(form.height) : undefined,
          thickness: form.thickness ? Number(form.thickness) : undefined,
        });
        newItem = data;
      }
      // Upload queued files
      let uploadError = false;
      if (newItem?.id) {
        for (const file of pendingFiles) {
          const fd = new FormData();
          fd.append('file', file);
          try {
            await api.post(`/items/${newItem.id}/attachments`, fd, {
              headers: { 'Content-Type': 'multipart/form-data' },
            });
          } catch (uploadErr: any) {
            uploadError = true;
            toast.error(`Failed to upload ${file.name}: ${uploadErr.response?.data?.message || uploadErr.message}`);
          }
        }
      }
      
      if (!uploadError) {
        toast.success(t('orderDetail.itemAdded', 'Item added'));
      } else {
        toast.success(t('orderDetail.itemAddedWithAttachmentErrors', 'Item added, but some attachments failed to upload'));
      }
      onSaved();
    } catch (err: any) {
      toast.error(err.response?.data?.message || t('orderDetail.addItemFailed', 'Failed to add item'));
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="modal-overlay" onClick={onClose}>
      <div className="modal-content" onClick={(e) => e.stopPropagation()}>
        <h2 className="mb-4">{t('itemForm.addTitle')}</h2>
        <div className="pc-row" style={{ marginBottom: '1rem' }}>
          <button type="button" className={`btn btn-sm ${mode === 'CONFIGURED' ? 'btn-primary' : 'btn-ghost'}`} onClick={() => setMode('CONFIGURED')}>
            Structured Configuration
          </button>
          <button type="button" className={`btn btn-sm ${mode === 'LEGACY' ? 'btn-primary' : 'btn-ghost'}`} onClick={() => setMode('LEGACY')}>
            Legacy Manual Item
          </button>
        </div>
        <form onSubmit={handleSubmit} className="modal-form">
          {mode === 'CONFIGURED' ? (
            <>
              <div className="form-row">
                <div className="form-group">
                  <label className="label">Model</label>
                  <select className="select" value={selectedModelId} onChange={(e) => setSelectedModelId(e.target.value)}>
                    <option value="">Select model</option>
                    {models.map((model) => <option key={model.id} value={model.id}>{model.code} - {model.name}</option>)}
                  </select>
                </div>
                <div className="form-group">
                  <label className="label">{t('itemForm.quantity')}</label>
                  <input type="number" min={1} className="input" value={configuredQuantity} onChange={(e) => setConfiguredQuantity(Number(e.target.value) || 1)} />
                </div>
              </div>

              {(modelConfig?.configurationGroups || []).map((group: any) => {
                const key = group.parameterKey || group.name;
                if (group.inputKind === 'OPTION') {
                  return (
                    <div className="form-group" key={group.id}>
                      <label className="label">{group.name}</label>
                      <select className="select" value={options[key] || ''} onChange={(e) => setOptions({ ...options, [key]: e.target.value })}>
                        <option value="">Select</option>
                        {(group.options || []).map((option: any) => (
                          <option key={option.id} value={option.id}>{option.name}</option>
                        ))}
                      </select>
                    </div>
                  );
                }

                if (group.inputKind === 'BOOLEAN') {
                  return (
                    <label key={group.id} className="form-group" style={{ display: 'flex', gap: '0.5rem', alignItems: 'center' }}>
                      <input type="checkbox" checked={!!parameters[key]} onChange={(e) => setParameters({ ...parameters, [key]: e.target.checked })} />
                      {group.name}
                    </label>
                  );
                }

                return (
                  <div className="form-group" key={group.id}>
                    <label className="label">{group.name}</label>
                    <input
                      className="input"
                      type={group.inputKind === 'NUMBER' ? 'number' : 'text'}
                      value={parameters[key] ?? ''}
                      onChange={(e) => setParameters({ ...parameters, [key]: group.inputKind === 'NUMBER' ? Number(e.target.value) : e.target.value })}
                    />
                  </div>
                );
              })}

              <div className="form-group">
                <label className="label">Preview Summary</label>
                <div className="glass-card" style={{ padding: '0.85rem', minHeight: '52px' }}>
                  {summary || 'Select a model and complete the configuration to preview the generated item summary.'}
                </div>
              </div>
            </>
          ) : (
            <>
              <div className="form-group">
                <label className="label">{t('itemForm.productName')}</label>
                <AutocompleteInput
                  type="PRODUCT_NAME"
                  value={form.productName}
                  onChange={(v) => setForm({ ...form, productName: v })}
                  placeholder={t('itemForm.productNamePlaceholder') as string}
                  required
                />
              </div>

              <div className="form-row">
                <div className="form-group">
                  <label className="label">{t('itemForm.material')}</label>
                  <select className="select" value={form.material} onChange={(e) => setForm({ ...form, material: e.target.value })}>
                    {MATERIAL_TYPES.map((m) => <option key={m} value={m}>{t(`materials.${m}`, m) as string}</option>)}
                  </select>
                </div>
                <div className="form-group">
                  <label className="label">{t('itemForm.type')}</label>
                  <select className="select" value={form.type} onChange={(e) => setForm({ ...form, type: e.target.value })}>
                    {ITEM_TYPES.map((it) => <option key={it} value={it}>{t(`itemTypes.${it}`, it) as string}</option>)}
                  </select>
                </div>
                <div className="form-group">
                  <label className="label">{t('itemForm.quantity')}</label>
                  <input type="number" className="input" min={1} required
                    value={form.quantity} onChange={(e) => setForm({ ...form, quantity: Number(e.target.value) })} />
                </div>
              </div>

              <div className="form-row">
                <div className="form-group">
                  <label className="label">{t('itemForm.length')}</label>
                  <input type="number" className="input" placeholder="1200"
                    value={form.length} onChange={(e) => setForm({ ...form, length: e.target.value })} />
                </div>
                <div className="form-group">
                  <label className="label">{t('itemForm.width')}</label>
                  <input type="number" className="input" placeholder="600"
                    value={form.width} onChange={(e) => setForm({ ...form, width: e.target.value })} />
                </div>
                <div className="form-group">
                  <label className="label">{t('itemForm.height')}</label>
                  <input type="number" className="input" placeholder="750"
                    value={form.height} onChange={(e) => setForm({ ...form, height: e.target.value })} />
                </div>
                <div className="form-group">
                  <label className="label">{t('itemForm.thickness')}</label>
                  <input type="number" className="input" placeholder="18"
                    value={form.thickness} onChange={(e) => setForm({ ...form, thickness: e.target.value })} />
                </div>
              </div>

              <div className="form-group">
                <label className="label">{t('itemForm.colorFinish')}</label>
                <input className="input" placeholder={t('itemForm.colorPlaceholder') as string}
                  value={form.color} onChange={(e) => setForm({ ...form, color: e.target.value })} />
              </div>
              <div className="form-group">
                <label className="label">{t('itemForm.notes')}</label>
                <textarea className="input" rows={2} placeholder={t('itemForm.optional') as string}
                  value={form.notes} onChange={(e) => setForm({ ...form, notes: e.target.value })} />
              </div>
            </>
          )}

          {/* Attachments (queued for upload after item creation) */}
          <div className="form-group">
            <label className="label">{t('itemForm.attachments', 'Attachments (Design files, photos, PDFs)')}</label>
            <label
              style={{
                display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '0.5rem',
                padding: '0.75rem', border: '2px dashed var(--border-color)', borderRadius: '8px',
                cursor: 'pointer', color: 'var(--accent-primary)', fontSize: '0.85rem', fontWeight: 600,
                background: 'rgba(99, 102, 241, 0.05)',
              }}
            >
              📎 {t('itemForm.addFiles', 'Click to add files')}
              <input
                type="file"
                style={{ display: 'none' }}
                accept="image/png,image/jpeg,image/webp,.jpg,.jpeg,.png,.webp,.pdf,.doc,.docx,.xls,.xlsx,.dxf,.dwg"
                multiple
                onChange={e => {
                  if (e.target.files) setPendingFiles(prev => [...prev, ...Array.from(e.target.files!)]);
                  e.target.value = '';
                }}
              />
            </label>
            {pendingFiles.length > 0 && (
              <div style={{ display: 'flex', flexDirection: 'column', gap: '0.3rem', marginTop: '0.5rem' }}>
                {pendingFiles.map((f, i) => (
                  <div key={i} style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '0.3rem 0.5rem', borderRadius: '6px', background: 'rgba(255,255,255,0.03)', border: '1px solid var(--border-color)', fontSize: '0.8rem' }}>
                    <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', flex: 1 }}>{f.name}</span>
                    <span style={{ color: 'var(--text-muted)', marginLeft: '0.5rem', flexShrink: 0 }}>{Math.round(f.size / 1024)} KB</span>
                    <button type="button" onClick={() => setPendingFiles(prev => prev.filter((_, idx) => idx !== i))} style={{ background: 'none', border: 'none', color: '#ef4444', cursor: 'pointer', marginLeft: '0.5rem', padding: '2px' }}>✕</button>
                  </div>
                ))}
              </div>
            )}
          </div>

          <div className="modal-actions">
            <button type="button" className="btn btn-secondary" onClick={onClose}>{t('common.cancel')}</button>
            <button type="submit" className="btn btn-primary" disabled={saving}>
              {saving ? t('itemForm.adding') : t('itemForm.addBtn')}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

// -- Edit Item Modal ------------------------------------------

function EditItemModal({ item, onClose, onSaved }: { item: any; onClose: () => void; onSaved: () => void }) {
  const { t } = useTranslation();
  const [form, setForm] = useState({
    productName: item.productName || '',
    type: item.type || 'STANDARD',
    quantity: item.quantity || 1,
    length: item.length?.toString() || '',
    width: item.width?.toString() || '',
    height: item.height?.toString() || '',
    thickness: item.thickness?.toString() || '',
    color: item.color || '',
    material: item.material || 'WOOD',
    notes: item.notes || '',
    sortLabel: item.sortLabel || '',
  });
  const [saving, setSaving] = useState(false);
  const [attachments, setAttachments] = useState<any[]>([]);
  const [uploading, setUploading] = useState(false);

  // Load existing attachments
  useEffect(() => {
    api.get(`/items/${item.id}/attachments`)
      .then(r => setAttachments(r.data))
      .catch(() => {});
  }, [item.id]);

  const handleUpload = async (file: File) => {
    setUploading(true);
    try {
      const fd = new FormData();
      fd.append('file', file);
      await api.post(`/items/${item.id}/attachments`, fd, {
        headers: { 'Content-Type': 'multipart/form-data' },
      });
      const res = await api.get(`/items/${item.id}/attachments`);
      setAttachments(res.data);
      toast.success(t('workCenter.attachmentUploaded', 'File uploaded'));
    } catch (e: any) {
      toast.error(e.response?.data?.message || e.message || 'Upload failed');
    } finally {
      setUploading(false);
    }
  };

  const handleDelete = async (attId: string) => {
    try {
      await api.delete(`/items/${item.id}/attachments/${attId}`);
      setAttachments(prev => prev.filter(a => a.id !== attId));
      toast.success(t('workCenter.attachmentDeleted', 'Deleted'));
    } catch (e: any) {
      toast.error(e.response?.data?.message || 'Delete failed');
    }
  };

  const [preview, setPreview] = useState<{ url: string; mime: string } | null>(null);

  /** Load file content as base64 via API (100% IDM-proof) */
  const viewFile = async (itemId: string, attachmentId: string) => {
    try {
      const res = await api.get(`/items/${itemId}/attachments/${attachmentId}/preview`);
      setPreview({ url: res.data.dataUrl, mime: res.data.mimeType });
    } catch {
      toast.error('Failed to load preview');
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      const sortLabel = form.sortLabel.trim() || undefined;
      let sortOrder: number | undefined;
      if (sortLabel) {
        // Convert label like '1-3' → 1.003, '2-15' → 2.015, '5' → 5.0
        const parts = sortLabel.split('-').map(Number);
        if (parts.length === 2 && !isNaN(parts[0]) && !isNaN(parts[1])) {
          sortOrder = parts[0] + parts[1] / 1000;
        } else if (parts.length === 1 && !isNaN(parts[0])) {
          sortOrder = parts[0];
        }
      }
      await api.patch(`/items/${item.id}`, {
        ...form,
        length: form.length ? Number(form.length) : undefined,
        width: form.width ? Number(form.width) : undefined,
        height: form.height ? Number(form.height) : undefined,
        thickness: form.thickness ? Number(form.thickness) : undefined,
        sortLabel: sortLabel || null,
        sortOrder: sortOrder ?? null,
      });
      toast.success('Item updated');
      onSaved();
    } catch (err: any) {
      toast.error(err.response?.data?.message || 'Failed to update item');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="modal-overlay" onClick={onClose}>
      <div className="modal-content" onClick={(e) => e.stopPropagation()}>
        <h2 className="mb-4">{t('itemForm.editTitle')}</h2>
        <form onSubmit={handleSubmit} className="modal-form">
          <div className="form-row">
            <div className="form-group" style={{ flex: '0 0 80px' }}>
              <label className="label">Item #</label>
              <input className="input" placeholder="e.g. 1-3"
                value={form.sortLabel} onChange={(e) => setForm({ ...form, sortLabel: e.target.value })} />
            </div>
            <div className="form-group" style={{ flex: 1 }}>
              <label className="label">{t('itemForm.productName')}</label>
              <input className="input" required placeholder={t('itemForm.productNamePlaceholder') as string}
                value={form.productName} onChange={(e) => setForm({ ...form, productName: e.target.value })} />
            </div>
          </div>

          <div className="form-row">
            <div className="form-group">
              <label className="label">{t('itemForm.material')}</label>
              <select className="select" value={form.material} onChange={(e) => setForm({ ...form, material: e.target.value })}>
                {MATERIAL_TYPES.map((m) => <option key={m} value={m}>{t(`materials.${m}`, m) as string}</option>)}
              </select>
            </div>
            <div className="form-group">
              <label className="label">{t('itemForm.type')}</label>
              <select className="select" value={form.type} onChange={(e) => setForm({ ...form, type: e.target.value })}>
                {ITEM_TYPES.map((it) => <option key={it} value={it}>{t(`itemTypes.${it}`, it) as string}</option>)}
              </select>
            </div>
            <div className="form-group">
              <label className="label">{t('itemForm.quantity')}</label>
              <input type="number" className="input" min={1} required
                value={form.quantity} onChange={(e) => setForm({ ...form, quantity: Number(e.target.value) })} />
            </div>
          </div>

          <div className="form-row">
            <div className="form-group">
              <label className="label">{t('itemForm.length')}</label>
              <input type="number" className="input" placeholder="1200"
                value={form.length} onChange={(e) => setForm({ ...form, length: e.target.value })} />
            </div>
            <div className="form-group">
              <label className="label">{t('itemForm.width')}</label>
              <input type="number" className="input" placeholder="600"
                value={form.width} onChange={(e) => setForm({ ...form, width: e.target.value })} />
            </div>
            <div className="form-group">
              <label className="label">{t('itemForm.height')}</label>
              <input type="number" className="input" placeholder="750"
                value={form.height} onChange={(e) => setForm({ ...form, height: e.target.value })} />
            </div>
            <div className="form-group">
              <label className="label">{t('itemForm.thickness')}</label>
              <input type="number" className="input" placeholder="18"
                value={form.thickness} onChange={(e) => setForm({ ...form, thickness: e.target.value })} />
            </div>
          </div>

          <div className="form-group">
            <label className="label">{t('itemForm.colorFinish')}</label>
            <input className="input" placeholder={t('itemForm.colorPlaceholder') as string}
              value={form.color} onChange={(e) => setForm({ ...form, color: e.target.value })} />
          </div>

          <div className="form-group">
            <label className="label">{t('itemForm.notes')}</label>
            <textarea className="input" rows={2} placeholder={t('itemForm.optional') as string}
              value={form.notes} onChange={(e) => setForm({ ...form, notes: e.target.value })} />
          </div>

          {/* Attachments (live upload/delete for existing item) */}
          <div className="form-group">
            <label className="label">{t('itemForm.attachments', 'Attachments (Design files, photos, PDFs)')}</label>
            <label
              style={{
                display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '0.5rem',
                padding: '0.75rem', border: '2px dashed var(--border-color)', borderRadius: '8px',
                cursor: uploading ? 'wait' : 'pointer', color: 'var(--accent-primary)', fontSize: '0.85rem', fontWeight: 600,
                background: 'rgba(99, 102, 241, 0.05)',
              }}
            >
              📎 {uploading ? t('workCenter.uploading', 'Uploading...') : t('itemForm.addFiles', 'Click to add files')}
              <input
                type="file"
                style={{ display: 'none' }}
                accept="image/png,image/jpeg,image/webp,.jpg,.jpeg,.png,.webp,.pdf,.doc,.docx,.xls,.xlsx,.dxf,.dwg"
                onChange={e => {
                  const file = e.target.files?.[0];
                  if (file) handleUpload(file);
                  e.target.value = '';
                }}
                disabled={uploading}
              />
            </label>
            {attachments.length > 0 && (
              <div style={{ display: 'flex', flexDirection: 'column', gap: '0.3rem', marginTop: '0.5rem' }}>
                {attachments.map(att => {
                  const isImage = att.mimeType?.startsWith('image/');
                  return (
                    <div key={att.id} style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '0.4rem 0.5rem', borderRadius: '6px', background: 'rgba(255,255,255,0.03)', border: '1px solid var(--border-color)', fontSize: '0.8rem' }}>
                      {isImage && <img src={att.filePath} alt="" style={{ width: 32, height: 32, objectFit: 'cover', borderRadius: '4px', marginRight: '0.5rem', cursor: 'pointer' }} onClick={() => viewFile(item.id, att.id)} />}
                      <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', flex: 1 }}>{att.fileName}</span>
                      <button type="button" onClick={() => viewFile(item.id, att.id)} style={{ background: 'none', border: 'none', color: 'var(--accent-primary)', cursor: 'pointer', marginLeft: '0.5rem', fontSize: '0.75rem' }}>{t('workCenter.viewFile', 'View')}</button>
                      <button type="button" onClick={() => handleDelete(att.id)} style={{ background: 'none', border: 'none', color: '#ef4444', cursor: 'pointer', marginLeft: '0.5rem', padding: '2px' }}>✕</button>
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          <div className="modal-actions">
            <button type="button" className="btn btn-secondary" onClick={onClose}>{t('common.cancel')}</button>
            <button type="submit" className="btn btn-primary" disabled={saving}>
              {saving ? t('itemForm.updating') : t('itemForm.updateBtn')}
            </button>
          </div>
        </form>
      </div>
      {/* File Preview Lightbox — portal to body so it's not clipped by modal overflow */}
      {preview && ReactDOM.createPortal(
        <div
          style={{
            position: 'fixed', inset: 0, zIndex: 10000,
            background: 'rgba(0,0,0,0.92)', display: 'flex',
            alignItems: 'center', justifyContent: 'center',
            cursor: 'pointer',
          }}
          onClick={() => setPreview(null)}
        >
          <button
            onClick={() => setPreview(null)}
            style={{
              position: 'absolute', top: '1rem', right: '1rem',
              background: 'rgba(255,255,255,0.15)', border: 'none',
              borderRadius: '50%', width: 40, height: 40,
              color: '#fff', fontSize: '1.4rem', cursor: 'pointer',
              display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 10001,
            }}
          >✕</button>
          {preview.mime?.startsWith('image/') ? (
            <img
              src={preview.url}
              alt="Preview"
              onClick={e => e.stopPropagation()}
              style={{
                maxWidth: '92vw', maxHeight: '92vh',
                objectFit: 'contain', borderRadius: '8px',
                boxShadow: '0 8px 32px rgba(0,0,0,0.5)',
              }}
            />
          ) : (
            <iframe
              src={preview.url}
              title="Document Preview"
              onClick={e => e.stopPropagation()}
              style={{
                width: '90vw', height: '90vh',
                border: 'none', borderRadius: '8px',
                background: '#fff',
              }}
            />
          )}
        </div>,
        document.body,
      )}
    </div>
  );
}

// -- Assign Workflow Modal -------------------------------------

const ROUTE_FOR_MATERIAL: Record<string, string> = {
  WOOD: 'WOOD', METAL: 'METAL', UPHOLSTERY: 'UPHOLSTERY', PAINTING: 'PAINTING', WAREHOUSE: 'WAREHOUSE', PURCHASING: 'PURCHASING'
};

function AssignWorkflowModal({ item, workflows, onClose, onSaved }: {
  item: any;
  workflows: any[];
  onClose: () => void;
  onSaved: () => void;
}) {
  const { t } = useTranslation();
  const isMixed = item.material === 'MIXED';
  const hasExisting = item.subProcesses?.length > 0 || item.workflowSteps?.length > 0;
  
  const initialRoutes = hasExisting && isMixed && item.subProcesses 
    ? item.subProcesses.map((sp: any) => ({ route: sp.route, workflowId: '', dependsOnIndex: '' as number | '' })) 
    : isMixed ? [{ route: 'WOOD', workflowId: '', dependsOnIndex: '' as number | '' }] : [];

  const [selectedId, setSelectedId] = useState('');
  const [routeAssignments, setRouteAssignments] = useState<{ route: string; workflowId: string; dependsOnIndex?: number | '' }[]>(initialRoutes);
  const [saving, setSaving] = useState(false);

  // Filter workflows matching item material route (show all if none match)
  const materialRoute = ROUTE_FOR_MATERIAL[item.material];
  const matching = workflows.filter((w: any) => w.route === materialRoute);
  const displayed = matching.length > 0 ? matching : workflows;

  const handleAssign = async () => {
    if (!isMixed && !selectedId) return;
    if (isMixed && (routeAssignments.length === 0 || routeAssignments.some(ra => !ra.workflowId))) {
      toast.error(t('orderDetail.mixedAssignmentError', 'Please assign a workflow template to every selected route.'));
      return;
    }
    
    setSaving(true);
    try {
      const payload = isMixed
        ? { itemId: item.id, routeAssignments, forceReset: hasExisting }
        : { itemId: item.id, workflowId: selectedId, forceReset: hasExisting };

      await api.post('/workflows/assign', payload);
      toast.success(t('orderDetail.workflowAssigned', 'Workflow assigned successfully'));
      onSaved();
    } catch (err: any) {
      toast.error(err.response?.data?.message || t('orderDetail.assignFailed', 'Failed to assign workflow'));
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="modal-overlay" onClick={onClose}>
      <div className="modal-content" onClick={e => e.stopPropagation()} style={{ maxWidth: '750px', width: '95vw' }}>
        <h2 className="mb-1">{hasExisting ? t('orderDetail.editWorkflowReset', 'Edit Workflow (Reset)') : t('orderDetail.assignWorkflow')}</h2>
        <p className="text-muted text-sm mb-4">
          {t('tracking.item')}: <strong>{item.productName}</strong> - {t('itemForm.material')}: <strong>{t(`materials.${item.material}`, item.material) as string}</strong>
        </p>

        {hasExisting && (
          <div style={{ background: 'rgba(239, 68, 68, 0.1)', borderLeft: '4px solid #ef4444', padding: '12px', marginBottom: '16px', borderRadius: '4px' }}>
            <p style={{ color: '#ef4444', fontSize: '0.9rem', margin: 0, fontWeight: 500 }}>
              ⚠️ {t('orderDetail.workflowResetWarning', 'Warning: Re-assigning workflows will perfectly reset this item. All current tracking progress, issues, and logged operator time will be permanently lost.')}
            </p>
          </div>
        )}

        {isMixed ? (
          <div>
            <p className="text-sm text-muted mb-3" style={{ lineHeight: 1.4 }}>
              {t('orderDetail.mixedDescription', 'This item requires a Mixed material workflow. Configure parallel routes below to assign multiple templates simultaneously.')}
            </p>
            {routeAssignments.map((ra, idx) => (
              <div key={idx} className="glass-card mb-2" style={{ padding: '0.75rem', display: 'flex', flexWrap: 'wrap', gap: '12px', alignItems: 'center' }}>
                <select 
                  className="form-select form-select-sm" 
                  value={ra.route} 
                  onChange={e => {
                    const newRoutes = [...routeAssignments];
                    newRoutes[idx].route = e.target.value;
                    // Reset template selection when route changes
                    newRoutes[idx].workflowId = '';
                    setRouteAssignments(newRoutes);
                  }}
                  style={{ width: '130px', flexShrink: 0 }}
                >
                  {Object.keys(ROUTE_FOR_MATERIAL).map(r => <option key={r} value={r}>{t(`materials.${r}`, r) as string}</option>)}
                </select>
                <select 
                  className="form-select form-select-sm" 
                  value={ra.workflowId} 
                  onChange={e => {
                    const newRoutes = [...routeAssignments];
                    newRoutes[idx].workflowId = e.target.value;
                    setRouteAssignments(newRoutes);
                  }}
                  style={{ flexGrow: 1, flexBasis: '40%' }}
                >
                  <option value="">-- {t('orderDetail.selectTemplate', 'Select Template')} --</option>
                  {workflows.filter(w => w.route === ra.route || !w.route || w.route === 'GENERAL').map(wf => (
                    <option key={wf.id} value={wf.id}>{wf.name} ({wf.steps?.length || 0} {t('workflows.steps')})</option>
                  ))}
                </select>

                <select
                  className="form-select form-select-sm"
                  value={ra.dependsOnIndex ?? ''}
                  title="Force Sequence: Delay this route until parent finishes"
                  onChange={e => {
                    const newRoutes = [...routeAssignments];
                    newRoutes[idx].dependsOnIndex = e.target.value === '' ? '' : parseInt(e.target.value, 10);
                    setRouteAssignments(newRoutes);
                  }}
                  style={{ width: '150px', flexShrink: 0 }}
                >
                  <option value="">{t('orderDetail.dependsOn', 'Depends On...')}</option>
                  {routeAssignments.map((other, otherIdx) => {
                    if (idx === otherIdx || !other.workflowId) return null;
                    return <option key={otherIdx} value={otherIdx}>{otherIdx + 1}. {t(`materials.${other.route}`, other.route) as string}</option>
                  })}
                </select>

                <button 
                  className="btn btn-ghost btn-sm text-danger" 
                  onClick={() => setRouteAssignments(routeAssignments.filter((_, i) => i !== idx))} 
                  title="Remove"
                  style={{ padding: '4px' }}
                >
                  <HiOutlineX size={16} />
                </button>
              </div>
            ))}
            
            <button 
              className="btn btn-outline btn-sm mt-3 w-100" 
              onClick={() => setRouteAssignments([...routeAssignments, { route: 'WOOD', workflowId: '', dependsOnIndex: '' }])}
              style={{ borderStyle: 'dashed', opacity: 0.8 }}
            >
              <HiOutlinePlus size={16} /> {t('orderDetail.addAnotherRoute', 'Add Another Route')}
            </button>
          </div>
        ) : displayed.length === 0 ? (
          <div className="text-muted text-sm" style={{ padding: '1rem', textAlign: 'center' }}>
            {t('orderDetail.noTemplatesFound', 'No workflow templates found. Go to Workflows page and create one first.')}
          </div>
        ) : (
          <div style={{ display: 'flex', flexDirection: 'column', gap: '0.5rem', marginBottom: '1.25rem' }}>
            {displayed.map((wf: any) => (
              <label key={wf.id} className={`wf-option ${selectedId === wf.id ? 'wf-option--selected' : ''}`}
                onClick={() => setSelectedId(wf.id)}>
                <input type="radio" name="wf" value={wf.id} checked={selectedId === wf.id}
                  onChange={() => setSelectedId(wf.id)} style={{ marginRight: '0.5rem' }} />
                <div>
                  <div style={{ fontWeight: 600, fontSize: '0.9rem' }}>{wf.name}</div>
                  <div className="text-muted text-xs">
                    {t('workflows.route')}: {wf.route ? t(`materials.${wf.route}`, wf.route) : t('materials.GENERAL')} - {wf.steps?.length ?? '?'} {t('workflows.steps')}
                  </div>
                </div>
              </label>
            ))}
          </div>
        )}

        <div className="modal-actions">
          <button className="btn btn-secondary" onClick={onClose}>{t('common.cancel')}</button>
          <button 
            className="btn btn-primary" 
            disabled={saving || (!isMixed && !selectedId) || (isMixed && routeAssignments.length === 0)} 
            onClick={handleAssign}
          >
            {saving ? t('orderDetail.assigning', 'Assigning...') : t('orderDetail.assignWorkflow')}
          </button>
        </div>
      </div>
    </div>
  );
}

// -- Item Details & Notes Modal ------------------------------------------

function ItemDetailsModal({ item, amendments = [], onClose, onSaved, onOpenLogs }: { 
  item: any; 
  amendments?: any[];
  onClose: () => void; 
  onSaved: () => void;
  onOpenLogs: () => void;
}) {
  const { t } = useTranslation();
  const { hasPermission } = usePermissions();
  const isMixed = item.material === 'MIXED';
  
  const itemRoutes: string[] = isMixed && item.subProcesses?.length > 0
    ? [...new Set(item.subProcesses.map((sp: any) => sp.route))] as string[]
    : [item.material];

  const [routeNotes, setRouteNotes] = useState<Record<string, string>>(() => parseManagerNotes(item.managerNotes));

  const itemVersionChanges = useMemo(() => {
    const list: Array<{ amendmentNumber: string; date: string; user: string; reason: string; changes: Record<string, { old: any; new: any }> }> = [];
    for (const amd of (amendments || [])) {
      if (!['APPROVED', 'APPLIED'].includes(amd.status)) continue;
      const changesArr = Array.isArray(amd.changesJson) ? amd.changesJson : [];
      for (const c of changesArr) {
        const isMatch = (c.itemId && c.itemId === item.id) ||
                        (c.newItemId && c.newItemId === item.id) ||
                        (c.itemName && (c.itemName === item.productName || c.itemName === item.rawImportText));
        if (isMatch) {
          const fieldMap = c.changes || (c.field ? { [c.field]: { old: c.oldValue, new: c.newValue } } : {});
          if (Object.keys(fieldMap).length > 0) {
            list.push({
              amendmentNumber: amd.amendmentNumber,
              date: amd.createdAt || amd.approvedAt,
              user: amd.approvedBy?.name || amd.requestedBy?.name || 'System',
              reason: amd.reason || 'Order Amendment',
              changes: fieldMap,
            });
          }
        }
      }
    }
    return list;
  }, [amendments, item.id, item.productName, item.rawImportText]);

  const [activeTab, setActiveTab] = useState<string>(isMixed && itemRoutes.length > 0 ? itemRoutes[0] : '_global');
  const [saving, setSaving] = useState(false);
  const recentWorkflowNotes = (item.workflowSteps || [])
    .filter((step: any) => step.notes || step.qualityNotes || step.customStatus === 'PART_QUALITY_ISSUE' || step.status === 'DELAYED')
    .sort((a: any, b: any) => new Date(b.updatedAt || b.createdAt).getTime() - new Date(a.updatedAt || a.createdAt).getTime())
    .slice(0, 6);

  const handleSave = async () => {
    setSaving(true);
    try {
      await api.patch(`/items/${item.id}`, { managerNotes: routeNotes });
      toast.success(t('orderDetail.managerNotesUpdated', 'Manager notes updated'));
      onSaved();
    } catch (err: any) {
      toast.error(err.response?.data?.message || t('orderDetail.failedToUpdateNotes', 'Failed to update notes'));
    } finally {
      setSaving(false);
    }
  };

  const [itemAttachments, setItemAttachments] = useState<any[]>([]);
  useEffect(() => {
    api.get(`/items/${item.id}/attachments`)
      .then(r => setItemAttachments(r.data || []))
      .catch(() => {});
  }, [item.id]);

  const imageAttachments = itemAttachments.filter((a: any) => a.mimeType?.startsWith('image/'));

  const isModalItemDeleted = (item.notes || '').includes('[DELETED') || (item.notes || '').includes('deleted in v') || (item.notes || '').includes('Removed in v');

  return (
    <div className="modal-overlay" onClick={onClose}>
      <div className="modal-content" onClick={e => e.stopPropagation()} style={{ maxWidth: '600px' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: '1rem' }}>
          <div>
            <h2 className="mb-0" style={{ textDecoration: isModalItemDeleted ? 'line-through' : 'none', color: isModalItemDeleted ? '#ef4444' : undefined }}>
              {(item.displayNumber || item.sortLabel) && (
                <span style={{
                  display: 'inline-flex', alignItems: 'center', justifyContent: 'center',
                  minWidth: 28, height: 24, borderRadius: 6,
                  background: 'rgba(99,102,241,0.15)', color: '#818cf8',
                  fontSize: '0.75rem', fontWeight: 700, padding: '0 6px', marginRight: 8,
                }}>#{item.displayNumber || item.sortLabel}</span>
              )}
              {item.productName}
            </h2>
            <div className="text-muted text-sm mt-1">
              {t('itemForm.material')}: <strong>{t(`materials.${item.material}`, item.material) as string}</strong> | {t('itemForm.quantity')}: <strong>{item.quantity}</strong>
              {item.length && ` | ${t('itemForm.lengthShort', 'L')}: ${item.height ? `${item.length}x${item.width}x${item.height}x${item.thickness}` : `${item.length}x${item.width}x${item.thickness}`}mm`}
            </div>
          </div>
          {hasPermission('AUDIT_LOG_VIEW') && (
            <button className="btn btn-outline btn-sm" onClick={onOpenLogs}>
              📜 {t('orderDetail.auditLogs')}
            </button>
          )}
        </div>

        {/* Cancelled Item Warning Banner */}
        {isModalItemDeleted && (
          <div style={{
            marginBottom: '16px',
            padding: '14px 16px',
            background: 'rgba(239, 68, 68, 0.18)',
            border: '2px solid #ef4444',
            borderRadius: '8px',
            display: 'flex',
            alignItems: 'center',
            gap: '12px',
            color: '#ef4444',
          }}>
            <span style={{ fontSize: '1.8rem' }}>🚫</span>
            <div>
              <div style={{ fontSize: '1.05rem', fontWeight: 900, textTransform: 'uppercase', letterSpacing: '0.04em' }}>
                WARNING: THIS ITEM WAS CANCELLED / DELETED
              </div>
              <div style={{ fontSize: '0.82rem', fontWeight: 500, color: 'var(--text-muted)', marginTop: '2px' }}>
                Do not process, cut, or manufacture this item on the shop floor. It has been cancelled in the latest order version.
              </div>
            </div>
          </div>
        )}

        {/* Version Revision Breakdown Banner (V1.0 ➔ V2.0) */}
        {itemVersionChanges.length > 0 && (
          <div style={{
            marginBottom: '16px',
            padding: '12px 14px',
            background: 'rgba(245,158,11,0.1)',
            border: '1px solid rgba(245,158,11,0.35)',
            borderRadius: '8px',
          }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '8px' }}>
              <span style={{ fontWeight: 700, color: '#f59e0b', fontSize: '0.88rem', display: 'flex', alignItems: 'center', gap: '6px' }}>
                ⚡ Version 2.0 Revision Breakdown (What Changed)
              </span>
              <button
                type="button"
                className="btn btn-xs"
                style={{ background: 'rgba(245,158,11,0.2)', color: '#f59e0b', border: 'none', fontWeight: 700, cursor: 'pointer' }}
                onClick={onOpenLogs}
              >
                📜 Audit Logs ➔
              </button>
            </div>
            {itemVersionChanges.map((vc, idx) => (
              <div key={idx} style={{ fontSize: '0.82rem' }}>
                {Object.entries(vc.changes).map(([field, vals]) => (
                  <div key={field} style={{ display: 'flex', gap: '8px', alignItems: 'center', padding: '3px 0' }}>
                    <span style={{ fontWeight: 600, minWidth: '100px', textTransform: 'capitalize', color: '#818cf8' }}>
                      {field === 'quantity' ? '📦 Quantity' : field === 'color' ? '🎨 Color/Finish' : field === 'productName' ? '🏷️ Name' : field}:
                    </span>
                    <span style={{ color: '#ef4444', textDecoration: 'line-through' }}>{String(vals.old ?? '—')}</span>
                    <span style={{ color: '#818cf8' }}>➔</span>
                    <span style={{ color: '#22c55e', fontWeight: 700, background: 'rgba(34,197,94,0.15)', padding: '2px 8px', borderRadius: '4px' }}>
                      {String(vals.new ?? '—')}
                    </span>
                  </div>
                ))}
              </div>
            ))}
          </div>
        )}

        {/* Image attachments gallery */}
        {imageAttachments.length > 0 && (
          <div style={{
            display: 'flex', gap: 8, flexWrap: 'wrap',
            marginBottom: 16, padding: '12px',
            background: 'rgba(255,255,255,0.03)',
            borderRadius: 8, border: '1px solid rgba(255,255,255,0.08)',
          }}>
            {imageAttachments.map((att: any) => (
              <img
                key={att.id}
                src={att.filePath}
                alt={att.fileName}
                style={{
                  width: 80, height: 80, objectFit: 'cover',
                  borderRadius: 6, cursor: 'pointer',
                  border: '1px solid rgba(255,255,255,0.15)',
                  transition: 'transform 0.15s',
                }}
                onClick={() => window.open(att.filePath, '_blank')}
                onMouseOver={(e) => (e.currentTarget.style.transform = 'scale(1.05)')}
                onMouseOut={(e) => (e.currentTarget.style.transform = 'scale(1)')}
              />
            ))}
          </div>
        )}

        {item.notes && (
          <div className="mb-4 p-3 bg-gray-50 rounded border">
            <h4 className="text-xs font-semibold text-muted mb-1">{t('orderDetail.originalNotesLabel', 'Original Notes / Sales Description')}</h4>
            <p className="text-sm m-0" style={{ whiteSpace: 'pre-wrap' }}>{item.notes}</p>
          </div>
        )}

        {recentWorkflowNotes.length > 0 && (
          <div className="od-collab-panel mb-4">
            <h4 className="od-collab-title">{t('orderDetail.recentNotesLabel', 'Recent Shop Floor Notes')}</h4>
            <div className="od-collab-list">
              {recentWorkflowNotes.map((step: any) => (
                <div key={step.id} className="od-collab-entry">
                  <div className="od-collab-entry-head">
                    <strong>{step.workflowStep?.name || t(`workflows.stepTypes.${step.stepType}`, step.stepType)}</strong>
                    <span className="text-muted text-xs">{t(`tracking.status.${step.customStatus || step.status}`, (step.customStatus || step.status || '').replace(/_/g, ' ')) as string}</span>
                  </div>
                  <div className="od-collab-entry-body" style={{ whiteSpace: 'pre-wrap' }}>
                    {step.qualityNotes || step.notes || t('tracking.statusUpdate', 'Status updated')}
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}

        <div className="form-group mb-4">
          <label className="label">{t('orderDetail.managerInstructionsLabel', 'Production Manager Instructions')}</label>
          
          {/* Route tabs for MIXED items */}
          {isMixed && itemRoutes.length > 1 && (
            <div style={{ display: 'flex', gap: '4px', marginBottom: '8px' }}>
              {itemRoutes.map(route => (
                <button
                  key={route}
                  type="button"
                  onClick={() => setActiveTab(route)}
                  style={{
                    padding: '6px 14px',
                    borderRadius: '6px',
                    border: activeTab === route ? '2px solid ' + (ROUTE_COLORS[route] || '#6b7280') : '1px solid var(--border)',
                    background: activeTab === route ? (ROUTE_COLORS[route] || '#6b7280') + '22' : 'transparent',
                    color: activeTab === route ? (ROUTE_COLORS[route] || '#fff') : 'var(--text-muted)',
                    cursor: 'pointer',
                    fontSize: '0.85rem',
                    fontWeight: activeTab === route ? 600 : 400,
                    transition: 'all 0.15s',
                  }}
                >
                  {t(`materials.${route}`, route) as string}
                  {routeNotes[route]?.trim() ? ' ✓' : ''}
                </button>
              ))}
            </div>
          )}
          
          <textarea 
            className="input" 
            rows={4} 
            placeholder={isMixed && itemRoutes.length > 1 
              ? t('orderDetail.managerInstructionsRoutePlaceholder', `Instructions for ${t(`materials.${activeTab}`, activeTab)} section...`) as string
              : t('orderDetail.managerInstructionsPlaceholder', 'Add shop floor instructions here...') as string
            }
            value={routeNotes[activeTab] || ''}
            onChange={(e) => setRouteNotes({ ...routeNotes, [activeTab]: e.target.value })}
          />
          {isMixed && itemRoutes.length > 1 && (
            <p className="text-xs text-muted" style={{ marginTop: '4px' }}>
              {t('orderDetail.perRouteHint', 'Each section will only see their own instructions in the Work Center.')}
            </p>
          )}
        </div>

        <div className="modal-actions mt-4">
          <button className="btn btn-ghost" onClick={onClose}>{t('common.close')}</button>
          <button className="btn btn-primary" disabled={saving || JSON.stringify(routeNotes) === JSON.stringify(parseManagerNotes(item.managerNotes))} onClick={handleSave}>
            {saving ? t('common.saving') : t('orderDetail.saveNotes', 'Save Notes')}
          </button>
        </div>
      </div>
    </div>
  );
}

// -- Audit Logs Modal ------------------------------------------

function AuditLogsModal({ orderId, itemId, onClose }: { orderId: string; itemId?: string; onClose: () => void }) {
  const { t } = useTranslation();
  const [logs, setLogs] = useState<any[]>([]);
  const [amendments, setAmendments] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    Promise.all([
      api.get(`/orders/${orderId}/logs${itemId ? `?itemId=${itemId}` : ''}`),
      api.get(`/orders/${orderId}/amendments`),
    ])
      .then(([logsRes, amdRes]) => {
        setLogs(logsRes.data || []);
        setAmendments(amdRes.data || []);
      })
      .catch(() => toast.error(t('orderDetail.logsLoadFailed', 'Failed to load audit logs')))
      .finally(() => setLoading(false));
  }, [orderId, itemId, t]);

  const itemAmendments = useMemo(() => {
    const list: Array<{ amendmentNumber: string; date: string; user: string; reason: string; changes: any[] }> = [];
    for (const amd of amendments) {
      if (!['APPROVED', 'APPLIED'].includes(amd.status)) continue;
      const changesArr = Array.isArray(amd.changesJson) ? amd.changesJson : [];
      const itemChanges = changesArr.filter((c: any) =>
        !itemId || c.itemId === itemId || c.newItemId === itemId
      );
      if (itemChanges.length > 0) {
        list.push({
          amendmentNumber: amd.amendmentNumber,
          date: amd.createdAt || amd.approvedAt,
          user: amd.approvedBy?.name || amd.requestedBy?.name || 'System',
          reason: amd.reason || 'Order Amendment',
          changes: itemChanges,
        });
      }
    }
    // Fallback: Only for whole-order logs (!itemId), if filtered list is empty, show all amendments
    if (!itemId && list.length === 0 && amendments.length > 0) {
      for (const amd of amendments) {
        if (!['APPROVED', 'APPLIED'].includes(amd.status)) continue;
        const changesArr = Array.isArray(amd.changesJson) ? amd.changesJson : [];
        if (changesArr.length > 0) {
          list.push({
            amendmentNumber: amd.amendmentNumber,
            date: amd.createdAt || amd.approvedAt,
            user: amd.approvedBy?.name || amd.requestedBy?.name || 'System',
            reason: amd.reason || 'Order Amendment',
            changes: changesArr,
          });
        }
      }
    }
    return list;
  }, [amendments, itemId]);

  return (
    <div className="modal-overlay" onClick={onClose}>
      <div className="modal-content" onClick={e => e.stopPropagation()} style={{ maxWidth: '650px', maxHeight: '80vh', display: 'flex', flexDirection: 'column' }}>
        <div className="flex justify-between items-center mb-4">
          <h2>{t('orderDetail.auditLogs')} {itemId && t('orderDetail.itemSpecificLogs')}</h2>
          <button className="btn btn-ghost btn-sm" onClick={onClose}><HiOutlineX size={20} /></button>
        </div>

        <div style={{ flex: 1, overflowY: 'auto', paddingRight: '0.5rem' }}>
          {loading ? (
            <div className="text-center p-4 text-muted">{t('common.loading')}</div>
          ) : (
            <>
              {/* Highlighted Version Revision Comparison (V1.0 ➔ V2.0) */}
              {itemAmendments.length > 0 && (
                <div style={{ marginBottom: '1.25rem', padding: '1rem', background: 'rgba(245,158,11,0.08)', borderRadius: '8px', border: '1px solid rgba(245,158,11,0.3)' }}>
                  <h3 style={{ margin: '0 0 0.5rem', color: '#f59e0b', fontSize: '0.95rem', display: 'flex', alignItems: 'center', gap: '0.4rem' }}>
                    ⚡ Order Version Revision History (V1.0 ➔ V2.0)
                  </h3>
                  {itemAmendments.map((amd, idx) => (
                    <div key={idx} style={{ marginBottom: idx < itemAmendments.length - 1 ? '0.75rem' : 0 }}>
                      <div style={{ fontSize: '0.75rem', color: 'var(--text-muted)', marginBottom: '0.4rem', display: 'flex', justifyContent: 'space-between' }}>
                        <span><strong>{amd.amendmentNumber}</strong> — {amd.reason}</span>
                        <span>👤 {amd.user} | 📅 {new Date(amd.date).toLocaleString()}</span>
                      </div>
                      <table style={{ width: '100%', fontSize: '0.8rem', borderCollapse: 'collapse', background: 'rgba(0,0,0,0.2)', borderRadius: '6px', overflow: 'hidden' }}>
                        <thead>
                          <tr style={{ background: 'rgba(255,255,255,0.06)', color: 'var(--text-muted)', textAlign: 'left' }}>
                            <th style={{ padding: '6px 10px' }}>Field</th>
                            <th style={{ padding: '6px 10px' }}>Previous (V1.0)</th>
                            <th style={{ padding: '6px 10px' }}>Updated (V2.0)</th>
                          </tr>
                        </thead>
                        <tbody>
                          {amd.changes.map((c: any, ci: number) => {
                            const fieldMap = c.changes || (c.field ? { [c.field]: { old: c.oldValue, new: c.newValue } } : {});
                            return Object.entries(fieldMap).map(([fieldName, vals]: [string, any]) => (
                              <tr key={`${ci}-${fieldName}`} style={{ borderBottom: '1px solid rgba(255,255,255,0.04)' }}>
                                <td style={{ padding: '6px 10px', fontWeight: 600, textTransform: 'capitalize', color: '#818cf8' }}>
                                  {fieldName === 'quantity' ? '📦 Quantity' : fieldName === 'color' ? '🎨 Color/Finish' : fieldName === 'productName' ? '🏷️ Product Name' : fieldName}
                                </td>
                                <td style={{ padding: '6px 10px', color: '#ef4444', textDecoration: 'line-through' }}>
                                  {String(vals?.old ?? '—')}
                                </td>
                                <td style={{ padding: '6px 10px', color: '#22c55e', fontWeight: 700 }}>
                                  {String(vals?.new ?? '—')}
                                </td>
                              </tr>
                            ));
                          })}
                        </tbody>
                      </table>
                    </div>
                  ))}
                </div>
              )}

              {logs.length === 0 && itemAmendments.length === 0 ? (
                <div className="text-center p-4 text-muted">{t('common.noData')}</div>
              ) : (
                <div style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
                  {logs.map((log) => (
                    <div key={log.id} className="p-3 border rounded bg-gray-50 text-sm">
                      <div className="flex justify-between mb-2">
                        <span className="font-semibold text-primary">{log.entity} {log.action}</span>
                        <span className="text-muted">{new Date(log.createdAt).toLocaleString()}</span>
                      </div>
                      <div className="mb-2">
                        {t('orderDetail.byUser')} <strong>{log.user?.name || t('orderDetail.unknownUser')}</strong>
                      </div>
                      
                      {log.oldValue && log.newValue && (
                        <div className="grid" style={{ gridTemplateColumns: '1fr 1fr', gap: '0.5rem', background: 'var(--bg-secondary)', padding: '0.5rem', borderRadius: '4px', border: '1px solid var(--border-color)' }}>
                          <div>
                            <div className="text-xs text-muted mb-1 font-semibold">{t('orderDetail.previousValue')}</div>
                            <pre style={{ fontSize: '0.75rem', margin: 0, whiteSpace: 'pre-wrap', color: '#c53030' }}>
                              {JSON.stringify(log.oldValue, null, 2)}
                            </pre>
                          </div>
                          <div>
                            <div className="text-xs text-muted mb-1 font-semibold">{t('orderDetail.newValue')}</div>
                            <pre style={{ fontSize: '0.75rem', margin: 0, whiteSpace: 'pre-wrap', color: '#2f855a' }}>
                              {JSON.stringify(log.newValue, null, 2)}
                            </pre>
                          </div>
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </>
          )}
        </div>
      </div>
    </div>
  );
}

// ── Amendment Request Modal ──────────────────────────────────────
function OrderAmendmentModalWrapper({ order, onClose, onSubmitted }: { order: any; onClose: () => void; onSubmitted: () => void }) {
  return (
    <OrderAmendmentModal
      order={order}
      onClose={onClose}
      onSubmitted={onSubmitted}
    />
  );
}

const AMENDABLE_FIELDS = ['quantity', 'color', 'length', 'width', 'height', 'thickness', 'notes', 'productName'];

function AmendmentRequestModal({ order, onClose, onSubmitted }: {
  order: any;
  onClose: () => void;
  onSubmitted: () => void;
}) {
  const { t } = useTranslation();
  const [reason, setReason] = useState('');
  const [selectedItems, setSelectedItems] = useState<Record<string, boolean>>({});
  const [itemEdits, setItemEdits] = useState<Record<string, Record<string, string>>>({});
  const [submitting, setSubmitting] = useState(false);

  const toggleItem = (itemId: string) => {
    setSelectedItems(prev => ({ ...prev, [itemId]: !prev[itemId] }));
  };

  const updateField = (itemId: string, field: string, value: string) => {
    setItemEdits(prev => ({
      ...prev,
      [itemId]: { ...(prev[itemId] || {}), [field]: value },
    }));
  };

  const getOriginalValue = (item: any, field: string): string => {
    return String(item[field] ?? '');
  };

  const hasChanges = (itemId: string) => {
    const item = order.items.find((i: any) => i.id === itemId);
    if (!item || !itemEdits[itemId]) return false;
    return Object.entries(itemEdits[itemId]).some(([field, val]) => val !== getOriginalValue(item, field));
  };

  const handleSubmit = async () => {
    const itemChanges: any[] = [];
    for (const [itemId, selected] of Object.entries(selectedItems)) {
      if (!selected || !hasChanges(itemId)) continue;
      const item = order.items.find((i: any) => i.id === itemId);
      if (!item) continue;

      const changes: Record<string, { old: any; new: any }> = {};
      for (const [field, newVal] of Object.entries(itemEdits[itemId] || {})) {
        const oldVal = getOriginalValue(item, field);
        if (newVal !== oldVal) {
          changes[field] = { old: oldVal, new: newVal };
        }
      }
      if (Object.keys(changes).length > 0) {
        itemChanges.push({ itemId, changes });
      }
    }

    if (itemChanges.length === 0) {
      toast.error(t('amendment.noChanges', 'No changes detected'));
      return;
    }
    if (!reason.trim()) {
      toast.error(t('amendment.reasonRequired', 'Please provide a reason for the change'));
      return;
    }

    setSubmitting(true);
    try {
      await amendmentsApi.create(order.id, { reason: reason.trim(), itemChanges });
      toast.success(t('amendment.submitted', 'Amendment request submitted for manager approval'));
      onSubmitted();
    } catch (err: any) {
      toast.error(err.response?.data?.message || 'Failed to submit amendment');
    } finally {
      setSubmitting(false);
    }
  };

  const selectedCount = Object.values(selectedItems).filter(Boolean).length;
  const changedCount = Object.keys(selectedItems).filter(id => selectedItems[id] && hasChanges(id)).length;

  return ReactDOM.createPortal(
    <div className="modal-overlay" onClick={onClose}>
      <div className="modal-content" onClick={e => e.stopPropagation()} style={{ maxWidth: 780, maxHeight: '85vh', overflow: 'auto' }}>
        <h2 style={{ margin: '0 0 0.5rem', display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
          ✏️ {t('amendment.requestAmendment', 'Request Amendment')}
          <span className="badge badge-sm badge-warning">{order.orderNumber}</span>
        </h2>
        <p style={{ fontSize: '0.82rem', color: 'var(--text-muted)', margin: '0 0 1rem' }}>
          {t('amendment.description', 'Select items to change and modify their values. A manager must approve before changes are applied.')}
        </p>

        {/* Reason */}
        <div className="form-group" style={{ marginBottom: '1rem' }}>
          <label className="label">{t('amendment.reason', 'Reason for Change')} *</label>
          <textarea
            className="input"
            rows={2}
            placeholder={t('amendment.reasonPlaceholder', 'e.g. Client requested color change from Walnut to White Oak') as string}
            value={reason}
            onChange={e => setReason(e.target.value)}
          />
        </div>

        {/* Items List */}
        <div style={{ display: 'flex', flexDirection: 'column', gap: '0.5rem' }}>
          {order.items.map((item: any) => {
            const isSelected = selectedItems[item.id];
            const stepStatuses = (item.workflowSteps || []).map((s: any) => s.status);
            let statusLabel = 'Not Started';
            let statusColor = '#6b7280';
            if (stepStatuses.some((s: string) => s === 'COMPLETED')) { statusLabel = 'Completed'; statusColor = '#ef4444'; }
            else if (stepStatuses.some((s: string) => s === 'IN_PROGRESS')) { statusLabel = 'In Progress'; statusColor = '#f59e0b'; }
            else if (stepStatuses.some((s: string) => s === 'ACKNOWLEDGED')) { statusLabel = 'Acknowledged'; statusColor = '#3b82f6'; }

            return (
              <div key={item.id} style={{
                border: isSelected ? '2px solid var(--accent-primary)' : '1px solid var(--border-color)',
                borderRadius: '10px', padding: '0.75rem', background: isSelected ? 'rgba(99,102,241,0.05)' : 'transparent',
                transition: 'all 0.15s ease',
              }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem', cursor: 'pointer' }}
                  onClick={() => toggleItem(item.id)}>
                  <input type="checkbox" checked={isSelected || false} readOnly style={{ accentColor: 'var(--accent-primary)' }} />
                  <div style={{ flex: 1 }}>
                    <div style={{ fontWeight: 600, fontSize: '0.88rem' }}>{item.productName}</div>
                    <div style={{ fontSize: '0.75rem', color: 'var(--text-muted)' }}>
                      Qty: {item.quantity} | {item.color || 'No color'} | {item.material}
                    </div>
                  </div>
                  <span style={{ padding: '2px 8px', borderRadius: '6px', fontSize: '0.68rem', fontWeight: 700, color: statusColor, background: `${statusColor}15`, border: `1px solid ${statusColor}30` }}>
                    {statusLabel}
                  </span>
                </div>

                {isSelected && (
                  <div style={{ marginTop: '0.75rem', display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(160px, 1fr))', gap: '0.5rem' }}>
                    {AMENDABLE_FIELDS.map(field => {
                      const currentVal = getOriginalValue(item, field);
                      if (!currentVal && !['quantity', 'color', 'notes'].includes(field)) return null;
                      const editVal = itemEdits[item.id]?.[field] ?? currentVal;
                      const isChanged = editVal !== currentVal;
                      return (
                        <div key={field} className="form-group" style={{ margin: 0 }}>
                          <label className="label" style={{
                            fontSize: '0.7rem', textTransform: 'capitalize',
                            color: isChanged ? '#f59e0b' : 'var(--text-muted)'
                          }}>
                            {field} {isChanged && '✎'}
                          </label>
                          <input
                            className="input"
                            style={{
                              fontSize: '0.82rem', padding: '0.4rem 0.6rem',
                              borderColor: isChanged ? '#f59e0b' : undefined,
                            }}
                            value={editVal}
                            onChange={e => updateField(item.id, field, e.target.value)}
                          />
                          {isChanged && (
                            <div style={{ fontSize: '0.65rem', color: '#ef4444', textDecoration: 'line-through', marginTop: '2px' }}>
                              was: {currentVal || '—'}
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            );
          })}
        </div>

        {/* Footer */}
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginTop: '1.25rem', paddingTop: '1rem', borderTop: '1px solid var(--border-color)' }}>
          <span style={{ fontSize: '0.8rem', color: 'var(--text-muted)' }}>
            {selectedCount} item(s) selected, {changedCount} with changes
          </span>
          <div style={{ display: 'flex', gap: '0.5rem' }}>
            <button className="btn btn-secondary btn-sm" onClick={onClose}>
              {t('common.cancel')}
            </button>
            <button
              className="btn btn-sm"
              style={{ background: 'linear-gradient(135deg, #f59e0b, #ef4444)', color: '#fff', border: 'none', fontWeight: 700 }}
              disabled={submitting || changedCount === 0}
              onClick={handleSubmit}
            >
              {submitting ? t('common.saving') : t('amendment.submitForApproval', 'Submit for Approval')}
            </button>
          </div>
        </div>
      </div>
    </div>,
    document.body
  );
}
