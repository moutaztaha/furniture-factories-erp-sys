// ============================================================
// Orders Page - Full CRUD with status management
// ============================================================

import { useState, useEffect, useCallback } from 'react';
import ReactDOM from 'react-dom';
import { useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { useAuthStore } from '../../store/authStore';
import { useRuntimeSettingsStore, DEFAULT_DELAY_REASONS } from '../../store/runtimeSettingsStore';
import { usePermissions } from '../../hooks/usePermissions';
import api from '../../api/client';
import toast from 'react-hot-toast';
import {
  HiOutlinePlus,
  HiOutlineSearch,
  HiOutlineFilter,
  HiOutlineChevronLeft,
  HiOutlineChevronRight,
  HiOutlineEye,
  HiOutlinePencil,
  HiOutlineTrash,
  HiOutlinePaperClip,
  HiOutlinePhotograph,
  HiOutlineDocumentText,
  HiOutlineTable,
  HiOutlineX,
  HiOutlineSortAscending,
  HiOutlineCloudUpload,
  HiOutlineCheckCircle,
  HiOutlineClipboardList,
  HiOutlineDownload,
} from 'react-icons/hi';
import './Orders.css';
import AutocompleteInput from '../../components/AutocompleteInput/AutocompleteInput';
import OrderAmendmentModal from '../../components/OrderAmendmentModal/OrderAmendmentModal';

interface Order {
  id: string;
  orderNumber: string;
  clientName: string;
  salesRep?: string | null;
  quoteNumber?: string | null;
  orderDate: string;
  dueDate: string;
  priority: string;
  status: string;
  notes: string | null;
  createdBy: { id: string; name: string };
  _count: { items: number, attachments?: number };
  previousStatus?: string | null;
  version?: number;
  versionLabel?: string;
  isAmended?: boolean;
  hasPendingAmendment?: boolean;
  amendmentsCount?: number;
  isOriginalDueDate?: boolean;
  completedAt?: string | null;
  delayReason?: string | null;
  delayDepartment?: string | null;
}

interface PaginatedOrders {
  data: Order[];
  meta: { total: number; page: number; limit: number; totalPages: number };
}

const STATUS_COLORS: Record<string, string> = {
  DRAFT: 'badge-default',
  CONFIRMED: 'badge-info',
  IN_PROGRESS: 'badge-warning',
  ON_HOLD: 'badge-danger',
  COMPLETED: 'badge-success',
  CANCELLED: 'badge-danger',
};

const PRIORITY_COLORS: Record<string, string> = {
  LOW: 'badge-default',
  MEDIUM: 'badge-info',
  HIGH: 'badge-warning',
  URGENT: 'badge-danger',
};

const STATUSES = ['DRAFT', 'CONFIRMED', 'IN_PROGRESS', 'ON_HOLD', 'COMPLETED', 'CANCELLED'];
const PRIORITIES = ['LOW', 'MEDIUM', 'HIGH', 'URGENT'];

const STATUS_TRANSITIONS: Record<string, string[]> = {
  DRAFT: ['DRAFT', 'CONFIRMED', 'CANCELLED'],
  CONFIRMED: ['CONFIRMED', 'IN_PROGRESS', 'ON_HOLD', 'CANCELLED'],
  IN_PROGRESS: ['IN_PROGRESS', 'COMPLETED', 'ON_HOLD', 'CANCELLED'],
  ON_HOLD: ['ON_HOLD', 'IN_PROGRESS', 'CANCELLED'],
};

const getStatusOptions = (order: Order | null) => {
  if (!order) return ['DRAFT'];
  if (order.status === 'CANCELLED' || order.status === 'COMPLETED') {
    const prev = order.previousStatus;
    return [order.status, prev].filter(Boolean) as string[];
  }
  return STATUS_TRANSITIONS[order.status] || [order.status];
};

export default function OrdersPage() {
  const { t } = useTranslation();
  const { user } = useAuthStore();
  const { hasPermission } = usePermissions();
  
  const canCreate = hasPermission('ORDERS_CREATE');
  const canEdit = hasPermission('ORDERS_EDIT');
  const canDelete = hasPermission('ORDERS_DELETE');
  const canImport = hasPermission('ORDERS_IMPORT');
  const isAdmin = user?.role === 'ADMIN';

  const navigate = useNavigate();
  const [orders, setOrders] = useState<Order[]>([]);
  const [meta, setMeta] = useState({ total: 0, page: 1, limit: 20, totalPages: 0 });
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('ACTIVE');
  const [priorityFilter, setPriorityFilter] = useState('');
  const [sortBy, setSortBy] = useState('orderNumber');
  const [sortOrder, setSortOrder] = useState('desc');
  const [showCreateModal, setShowCreateModal] = useState(false);
  const [editingOrder, setEditingOrder] = useState<Order | null>(null);
  const [attachmentModalOrder, setAttachmentModalOrder] = useState<Order | null>(null);
  const [showExportModal, setShowExportModal] = useState(false);
  const [showExportDeptModal, setShowExportDeptModal] = useState(false);
  const [amendingOrder, setAmendingOrder] = useState<Order | null>(null);
  const [overdueCompleteOrder, setOverdueCompleteOrder] = useState<Order | null>(null);
  const [deptProgressOrder, setDeptProgressOrder] = useState<Order | null>(null);

  const { settings: runtimeSettings, fetchSettings: fetchRuntimeSettings } = useRuntimeSettingsStore();

  useEffect(() => {
    fetchRuntimeSettings();
  }, [fetchRuntimeSettings]);

  const configuredDelayReasons = (runtimeSettings?.operations?.delayReasons && runtimeSettings.operations.delayReasons.length > 0)
    ? runtimeSettings.operations.delayReasons
    : DEFAULT_DELAY_REASONS;

  const loadOrders = useCallback(async (page = 1) => {
    setLoading(true);
    try {
      const params: any = { page, limit: 20, sortBy, sortOrder };
      if (search) params.search = search;
      if (statusFilter) {
        if (statusFilter === 'ACTIVE') {
          params.status = 'DRAFT,CONFIRMED,IN_PROGRESS,ON_HOLD';
        } else if (statusFilter === 'ARCHIVED') {
          params.status = 'COMPLETED,CANCELLED';
        } else if (statusFilter !== 'ALL') {
          params.status = statusFilter;
        }
      }
      if (priorityFilter) params.priority = priorityFilter;

      const { data } = await api.get<PaginatedOrders>('/orders', { params });
      setOrders(data.data);
      setMeta(data.meta);
    } catch (err) {
      toast.error(t('common.error'));
    } finally {
      setLoading(false);
    }
  }, [search, statusFilter, priorityFilter, sortBy, sortOrder]);

  useEffect(() => {
    loadOrders();
  }, [loadOrders]);

  const handleDelete = async (id: string) => {
    if (!confirm(t('orders.confirmDelete'))) return;
    try {
      await api.delete(`/orders/${id}`);
      toast.success(t('orders.deleteSuccess'));
      loadOrders(meta.page);
    } catch (err: any) {
      toast.error(err.response?.data?.message || t('common.error'));
    }
  };

  const isOrderOverdue = (order: Order) => {
    if (['COMPLETED', 'CANCELLED'].includes(order.status)) return false;
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    const due = new Date(order.dueDate);
    if (!order.isOriginalDueDate) {
      due.setDate(due.getDate() + 2);
    }
    due.setHours(0, 0, 0, 0);
    return due.getTime() < today.getTime();
  };

  const handleCompleteAll = async (order: Order) => {
    if (isOrderOverdue(order)) {
      setOverdueCompleteOrder(order);
      return;
    }

    if (!confirm(`⚡ Force-complete order ${order.orderNumber}?\n\nThis will mark ALL items and ALL steps as COMPLETED. This action cannot be undone.`)) return;
    try {
      await api.post(`/orders/${order.id}/complete-all`);
      toast.success(`Order ${order.orderNumber} completed`);
      loadOrders(meta.page);
    } catch (err: any) {
      toast.error(err.response?.data?.message || 'Failed to complete order');
    }
  };

  const handleToggleOriginalDueDate = async (order: Order, checked: boolean) => {
    // Optimistic update
    setOrders((prev) =>
      prev.map((o) => (o.id === order.id ? { ...o, isOriginalDueDate: checked } : o))
    );
    try {
      await api.patch(`/orders/${order.id}`, { isOriginalDueDate: checked });
      toast.success(
        checked
          ? `طلب ${order.orderNumber}: تم تحديد الموعد كموعد أصلي نهائي`
          : `طلب ${order.orderNumber}: تم تحديد وجود يومين إضافيين للموعد الأصلي (+2d)`
      );
    } catch (err: any) {
      // Revert on error
      setOrders((prev) =>
        prev.map((o) => (o.id === order.id ? { ...o, isOriginalDueDate: !checked } : o))
      );
      toast.error(err.response?.data?.message || 'Failed to update order due date status');
    }
  };

  const formatDate = (d: string) =>
    new Date(d).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });

  const isOverdue = (dueDate: string, status: string, isOriginalDueDate?: boolean) => {
    if (['COMPLETED', 'CANCELLED'].includes(status)) return false;
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    const due = new Date(dueDate);
    if (!isOriginalDueDate) {
      due.setDate(due.getDate() + 2);
    }
    due.setHours(0, 0, 0, 0);
    return due.getTime() < today.getTime();
  };

  return (
    <div className="orders-page animate-fade-in">
      <div className="page-header">
        <div>
          <h1 style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
            {t('orders.title')}
            {user && !['ADMIN', 'PRODUCTION_MANAGER'].includes(user.role) && (
              <span className="badge badge-sm badge-info text-xs" style={{ fontWeight: 'normal', marginTop: '4px' }}>
                {t('orders.filteredBySection')}
              </span>
            )}
          </h1>
        </div>
        <div style={{ display: 'flex', gap: '0.5rem', alignItems: 'center', flexWrap: 'wrap' }}>
          {canImport && (
            <>
              <button
                className="btn btn-secondary btn-sm"
                onClick={() => navigate('/import?template=STANDARD')}
                title="Import Standard Excel order"
                id="import-standard-btn"
              >
                <HiOutlineDocumentText size={16} />
                {t('import.standardExcel', 'Standard Excel')}
              </button>
              <button
                className="btn btn-secondary btn-sm"
                onClick={() => navigate('/import?template=UNIFIED_B4')}
                title="Import Unified B4 Excel order"
                id="import-b4-btn"
              >
                <HiOutlineDocumentText size={16} />
                {t('import.unifiedB4', 'Unified B4 Excel')}
              </button>
              <button
                className="btn btn-ghost btn-sm"
                onClick={() => navigate('/import?template=AUTO')}
                title="Auto-detect Excel template"
                id="import-auto-btn"
              >
                <HiOutlineCloudUpload size={16} />
                {t('import.autoDetect', 'Auto Detect')}
              </button>
            </>
          )}
          <button
            className="btn btn-secondary btn-sm"
            onClick={() => setShowExportModal(true)}
            title="Export orders list to Excel"
            id="export-excel-btn"
          >
            <HiOutlineDownload size={16} />
            {t('orders.exportExcel', 'Export Excel')}
          </button>
          <button
            className="btn btn-secondary btn-sm"
            onClick={() => setShowExportDeptModal(true)}
            title="Export orders list by department to Excel"
            id="export-dept-excel-btn"
          >
            <HiOutlineDownload size={16} />
            {t('orders.exportDeptExcel', 'Export by Department')}
          </button>
          {canCreate && (
            <button className="btn btn-primary" onClick={() => setShowCreateModal(true)} id="create-order-btn">
              <HiOutlinePlus size={18} />
              {t('orders.createOrder')}
            </button>
          )}
        </div>
      </div>

      {/* -- Filters -------------------------------------------- */}
      <div className="orders-filters glass-card">
        <div className="search-box">
          <HiOutlineSearch size={18} className="search-icon" />
          <input
            type="text"
            className="input search-input"
            placeholder={t('orders.searchPlaceholder')}
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            id="order-search"
          />
        </div>
        <div className="filter-group">
          <HiOutlineFilter size={16} />
          <select className="select filter-select" value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)}>
            <option value="ACTIVE">{t('orders.statusActive')}</option>
            <option value="ALL">{t('orders.statusAll')}</option>
            <option value="ARCHIVED">{t('orders.statusArchived')}</option>
            {/* Divider for specific statuses */}
            <option disabled>──────────</option>
            {STATUSES.map((s) => <option key={s} value={s}>{t(`orders.statuses.${s}`, s.replace(/_/g, ' '))}</option>)}
          </select>
          <select className="select filter-select" value={priorityFilter} onChange={(e) => setPriorityFilter(e.target.value)}>
            <option value="">{t('orders.allPriorities')}</option>
            {PRIORITIES.map((p) => <option key={p} value={p}>{t(`orders.priorities.${p}`, p)}</option>)}
          </select>
          <div style={{ width: '1px', background: 'var(--border-color)', margin: '0 0.5rem', height: '24px' }} />
          <HiOutlineSortAscending size={16} />
          <select className="select filter-select" value={`${sortBy}-${sortOrder}`} onChange={(e) => {
            const [by, order] = e.target.value.split('-');
            setSortBy(by);
            setSortOrder(order);
          }}>
            <option value="createdAt-desc">{t('orders.sortNewest', 'Newest First')}</option>
            <option value="createdAt-asc">{t('orders.sortOldest', 'Oldest First')}</option>
            <option disabled>──────────</option>
            <option value="orderNumber-asc">{t('orders.sortOrderAsc', 'Order # (Ascending)')}</option>
            <option value="orderNumber-desc">{t('orders.sortOrderDesc', 'Order # (Descending)')}</option>
            <option disabled>──────────</option>
            <option value="dueDate-asc">{t('orders.sortDueAsc', 'Due Date (Earliest)')}</option>
            <option value="dueDate-desc">{t('orders.sortDueDesc', 'Due Date (Latest)')}</option>
          </select>
        </div>
      </div>

      {/* -- Table ---------------------------------------------- */}
      <div className="table-container mt-4">
        <table>
          <thead>
            <tr>
              <th>{t('orders.orderNumber')}</th>
              <th>{t('orders.client')}</th>
              <th>{t('workCenter.attachments', 'Attachments')}</th>
              <th>{t('orderForm.orderDate')}</th>
              <th>{t('orders.dueDate')}</th>
              <th>{t('orders.priority')}</th>
              <th>{t('orders.status')}</th>
              <th>{t('orders.items')}</th>
              <th>{t('orders.actions')}</th>
            </tr>
          </thead>
          <tbody>
            {loading ? (
              <tr><td colSpan={9} className="text-center text-muted" style={{ padding: 40 }}>
                <span className="animate-pulse">{t('orders.loading')}</span>
              </td></tr>
            ) : orders.length === 0 ? (
              <tr><td colSpan={9} className="text-center text-muted" style={{ padding: 40 }}>
                {t('orders.noOrders')}
              </td></tr>
            ) : (
              orders.map((order) => (
                <tr key={order.id} className={isOverdue(order.dueDate, order.status, order.isOriginalDueDate) ? 'row-overdue' : ''}>
                  <td className="font-semibold">
                    <div style={{ display: 'flex', alignItems: 'center', gap: '6px', flexWrap: 'wrap' }}>
                      <span>{order.orderNumber}</span>
                      {order.isAmended ? (
                        <span className="badge" style={{
                          background: 'linear-gradient(135deg, #f59e0b, #d97706)',
                          color: '#fff',
                          fontWeight: 700,
                          fontSize: '0.68rem',
                          padding: '2px 6px',
                          borderRadius: '4px',
                          boxShadow: '0 1px 3px rgba(245,158,11,0.3)',
                        }} title={`Order was amended to ${order.versionLabel || 'v2.0'}`}>
                          {order.versionLabel || 'v2.0'} AMENDED
                        </span>
                      ) : order.hasPendingAmendment ? (
                        <span className="badge badge-warning animate-pulse" style={{ fontSize: '0.68rem', padding: '2px 6px' }} title="Pending amendment request waiting for approval">
                          ⚡ PENDING V{(order.version || 1) + 1}
                        </span>
                      ) : (
                        <span className="badge badge-default" style={{ fontSize: '0.65rem', padding: '1px 5px', opacity: 0.7 }} title="Original order version">
                          {order.versionLabel || 'v1.0'}
                        </span>
                      )}
                    </div>
                  </td>
                  <td>{order.clientName}</td>
                  <td className="text-center">
                    <button className="btn btn-ghost btn-sm" onClick={() => setAttachmentModalOrder(order)} title={t('workCenter.attachments', 'Attachments')}>
                      <HiOutlinePaperClip size={18} style={{ color: order._count.attachments ? 'var(--accent-primary)' : 'inherit' }} />
                    </button>
                  </td>
                  <td className="text-sm">
                    {order.orderDate ? formatDate(order.orderDate) : '-'}
                  </td>
                  <td>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'nowrap' }}>
                      <input
                        type="checkbox"
                        checked={!!order.isOriginalDueDate}
                        onChange={(e) => handleToggleOriginalDueDate(order, e.target.checked)}
                        title={
                          order.isOriginalDueDate
                            ? 'الموعد هو التاريخ الأصلي النهائي (لا توجد أيام إضافية)'
                            : 'يوجد يومان إضافيان للموعد الأصلي (+2 Extra days buffer)'
                        }
                        style={{
                          cursor: 'pointer',
                          width: '15px',
                          height: '15px',
                          accentColor: '#2563eb',
                        }}
                      />
                      <span className={isOverdue(order.dueDate, order.status, order.isOriginalDueDate) ? 'text-danger font-semibold text-sm' : 'text-sm'}>
                        {formatDate(order.dueDate)}
                      </span>
                      {order.isOriginalDueDate ? (
                        <span
                          className="badge"
                          style={{
                            fontSize: '0.65rem',
                            padding: '1px 5px',
                            background: '#e0e7ff',
                            color: '#3730a3',
                            border: '1px solid #c7d2fe',
                          }}
                          title="موعد أصلي نهائي (بدون مهلة إضافية)"
                        >
                          أصلي
                        </span>
                      ) : (
                        <span
                          className="badge"
                          style={{
                            fontSize: '0.65rem',
                            padding: '1px 5px',
                            background: '#ecfdf5',
                            color: '#065f46',
                            border: '1px solid #a7f3d0',
                          }}
                          title="ما زال هناك يومان إضافيان للموعد الأصلي (+2d)"
                        >
                          +2d
                        </span>
                      )}
                      {isOverdue(order.dueDate, order.status, order.isOriginalDueDate) && <span className="overdue-tag">{t('orders.overdue')}</span>}
                    </div>
                  </td>
                  <td><span className={`badge ${PRIORITY_COLORS[order.priority]}`}>{t(`orders.priorities.${order.priority}`, order.priority)}</span></td>
                  <td><span className={`badge ${STATUS_COLORS[order.status]}`}>{t(`orders.statuses.${order.status}`, order.status.replace(/_/g, ' '))}</span></td>
                  <td className="text-center">{order._count.items}</td>
                  <td>
                    <div className="action-btns">
                      <button className="btn btn-ghost btn-sm" title="View Order" onClick={() => navigate(`/orders/${order.id}`)}>
                        <HiOutlineEye size={16} />
                      </button>
                      {canEdit && !['COMPLETED', 'CANCELLED', 'DRAFT'].includes(order.status) && (
                        <button
                          className="btn btn-ghost btn-sm"
                          title="Amend Order Specs (Create V2/V3 Version)"
                          onClick={() => setAmendingOrder(order)}
                          style={{ color: '#f59e0b', fontWeight: 'bold' }}
                        >
                          ✏️
                        </button>
                      )}
                      {canEdit && (
                        <button className="btn btn-ghost btn-sm" title="Edit Order Header" onClick={() => setEditingOrder(order)}>
                          <HiOutlinePencil size={16} />
                        </button>
                      )}
                      {canDelete && order.status !== 'CANCELLED' && (
                        <button className="btn btn-ghost btn-sm" title="Cancel" onClick={() => handleDelete(order.id)}>
                          <HiOutlineTrash size={16} />
                        </button>
                      )}
                      {isAdmin && !['COMPLETED', 'CANCELLED'].includes(order.status) && (
                        <>
                          <button
                            className="btn btn-ghost btn-sm"
                            title="متابعة وتحديث إنجاز الأقسام والبنود (Department & Item Progress)"
                            onClick={() => setDeptProgressOrder(order)}
                            style={{ color: '#4f46e5' }}
                          >
                            <HiOutlineClipboardList size={16} />
                          </button>
                          <button
                            className="btn btn-ghost btn-sm"
                            title="Complete All (Admin)"
                            onClick={() => handleCompleteAll(order)}
                            style={{ color: '#22c55e' }}
                          >
                            <HiOutlineCheckCircle size={16} />
                          </button>
                        </>
                      )}
                    </div>
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>

      {/* -- Pagination ----------------------------------------- */}
      {meta.totalPages > 1 && (
        <div className="pagination">
          <button
            className="btn btn-ghost btn-sm"
            disabled={meta.page <= 1}
            onClick={() => loadOrders(meta.page - 1)}
          >
            <HiOutlineChevronLeft size={16} /> {t('common.prev')}
          </button>
          <span className="pagination-info text-muted text-sm">
            {t('common.pageOf', { page: meta.page, totalPages: meta.totalPages, total: meta.total })}
          </span>
          <button
            className="btn btn-ghost btn-sm"
            disabled={meta.page >= meta.totalPages}
            onClick={() => loadOrders(meta.page + 1)}
          >
            {t('common.next')} <HiOutlineChevronRight size={16} />
          </button>
        </div>
      )}

      {/* -- Create / Edit Modal -------------------------------- */}
      {(showCreateModal || editingOrder) && (
        <OrderFormModal
          order={editingOrder}
          delayReasons={configuredDelayReasons}
          onClose={() => { setShowCreateModal(false); setEditingOrder(null); }}
          onSaved={() => { setShowCreateModal(false); setEditingOrder(null); loadOrders(meta.page); }}
        />
      )}

      {amendingOrder && (
        <OrderAmendmentModal
          order={amendingOrder}
          onClose={() => setAmendingOrder(null)}
          onSubmitted={() => {
            setAmendingOrder(null);
            loadOrders(meta.page);
          }}
        />
      )}

      {/* -- Attachments Modal -------------------------------- */}
      {attachmentModalOrder && (
        <OrderAttachmentsModal
          order={attachmentModalOrder}
          onClose={() => setAttachmentModalOrder(null)}
        />
      )}

      {/* -- Export Excel Modal -------------------------------- */}
      {showExportModal && (
        <OrderExportModal
          onClose={() => setShowExportModal(false)}
        />
      )}

      {/* -- Export by Department Modal ------------------------ */}
      {showExportDeptModal && (
        <OrderExportDeptModal
          onClose={() => setShowExportDeptModal(false)}
        />
      )}

      {/* -- Overdue Force Complete Modal ----------------------- */}
      {overdueCompleteOrder && (
        <OverdueCompleteModal
          order={overdueCompleteOrder}
          delayReasons={configuredDelayReasons}
          onClose={() => setOverdueCompleteOrder(null)}
          onSuccess={() => {
            setOverdueCompleteOrder(null);
            loadOrders(meta.page);
          }}
        />
      )}

      {/* -- Department & Item Progress Modal -------------------- */}
      {deptProgressOrder && (
        <OrderDeptProgressModal
          order={deptProgressOrder}
          delayReasons={configuredDelayReasons}
          onClose={() => setDeptProgressOrder(null)}
          onSuccess={() => {
            setDeptProgressOrder(null);
            loadOrders(meta.page);
          }}
        />
      )}
    </div>
  );
}

// -- Factory Departments & Delay Reasons ---------------------

export const FACTORY_DEPARTMENTS = [
  'المسطحات',
  'النجارة والدهان',
  'التنجيد',
  'معادن والحدادة',
  'الدهان',
  'المستودع',
  'المشتريات والتوريدات',
  'سبب خارجي / العميل',
];

const PRESET_DELAY_REASONS = [
  'تأخر توريد المواد الخام',
  'أعطال وصيانة ماكينات',
  'تعديل مواصفات أو تصميم من العميل',
  'ضغط وجدولة خطوط الإنتاج',
  'تأخر اعتمادات العينات',
];

interface OverdueCompleteModalProps {
  order: Order;
  delayReasons?: string[];
  onClose: () => void;
  onSuccess: () => void;
}

function OverdueCompleteModal({ order, delayReasons, onClose, onSuccess }: OverdueCompleteModalProps) {
  const { t } = useTranslation();
  const reasons = delayReasons && delayReasons.length > 0 ? delayReasons : PRESET_DELAY_REASONS;
  const [selectedReason, setSelectedReason] = useState(order.delayReason || '');
  const [customReason, setCustomReason] = useState('');
  const [selectedDepts, setSelectedDepts] = useState<string[]>(() => {
    if (!order.delayDepartment) return [];
    return order.delayDepartment.split(/[,،+]|\s+و\s+/).map((s) => s.trim()).filter(Boolean);
  });
  const [customDept, setCustomDept] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const toggleDept = (dept: string) => {
    setSelectedDepts((prev) =>
      prev.includes(dept) ? prev.filter((d) => d !== dept) : [...prev, dept]
    );
  };

  const effectiveReason = selectedReason === 'OTHER' ? customReason.trim() : selectedReason;
  const effectiveDepts = [...selectedDepts, ...(customDept.trim() ? [customDept.trim()] : [])];
  const effectiveDept = effectiveDepts.join('، ');
  const canSubmit = effectiveReason.length > 0 && effectiveDepts.length > 0;

  const handleConfirm = async () => {
    if (!canSubmit) return;
    setSubmitting(true);
    try {
      await api.post(`/orders/${order.id}/complete-all`, {
        delayReason: effectiveReason,
        delayDepartment: effectiveDept,
      });
      toast.success(`تم إنهاء الطلب ${order.orderNumber} مع توثيق سبب وتفاصيل التأخير`);
      onSuccess();
    } catch (err: any) {
      toast.error(err.response?.data?.message || 'Failed to complete order');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="modal-overlay" onClick={onClose}>
      <div className="modal-content" onClick={(e) => e.stopPropagation()} style={{ maxWidth: 540 }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: '12px', marginBottom: '16px' }}>
          <div style={{
            width: '42px', height: '42px', borderRadius: '50%', background: '#fee2e2',
            color: '#dc2626', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: '22px'
          }}>
            ⚠️
          </div>
          <div>
            <h3 style={{ margin: 0, fontSize: '1.2rem', color: '#1e293b' }}>إكمال طلب متأخر عن موعده</h3>
            <span style={{ fontSize: '0.85rem', color: '#64748b' }}>أمر شغل: <strong>{order.orderNumber}</strong> — {order.clientName}</span>
          </div>
        </div>

        <div style={{
          background: '#fff1f2', border: '1px solid #fecdd3', borderRadius: '8px',
          padding: '12px 14px', marginBottom: '16px', fontSize: '0.88rem', color: '#9f1239', lineHeight: 1.5
        }}>
          هذا الطلب تجاوز موعد التسليم المحدد (<strong>{(() => {
            const d = new Date(order.dueDate);
            if (!order.isOriginalDueDate) d.setDate(d.getDate() + 2);
            return d.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
          })()}</strong>{!order.isOriginalDueDate ? ' — بعد احتساب مهلة اليومين (+2d)' : ''}).
          <br />
          <strong>يجب اختيار سبب التأخير والقسم (أو الأقسام) المتسببة بالتأخير</strong> حتى يتم السماح بإنهاء الطلب وتوثيقه في تقارير الإدارة والإكسيل.
        </div>

        {/* Delay Department Multi-Selection */}
        <div className="form-group" style={{ marginBottom: '16px' }}>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '6px' }}>
            <label className="label" style={{ fontWeight: 600, margin: 0, color: '#334155' }}>
              القسم المتسبب بالتأخير: <span style={{ color: '#dc2626' }}>*</span>
            </label>
            <span style={{ fontSize: '0.78rem', color: '#64748b' }}>
              (يمكن تحديد أكثر من قسم معاً)
            </span>
          </div>

          {/* Interactive Multi-Select Department Chips */}
          <div style={{ display: 'flex', gap: '6px', flexWrap: 'wrap', marginBottom: '8px' }}>
            {FACTORY_DEPARTMENTS.map((d) => {
              const isSelected = selectedDepts.includes(d);
              return (
                <button
                  key={d}
                  type="button"
                  className="btn btn-ghost btn-xs"
                  style={{
                    fontSize: '0.8rem',
                    padding: '5px 10px',
                    background: isSelected ? '#059669' : '#f8fafc',
                    color: isSelected ? '#fff' : '#334155',
                    border: isSelected ? '1px solid #059669' : '1px solid #cbd5e1',
                    borderRadius: '6px',
                    fontWeight: isSelected ? 700 : 500,
                    display: 'flex',
                    alignItems: 'center',
                    gap: '4px',
                    cursor: 'pointer',
                  }}
                  onClick={() => toggleDept(d)}
                >
                  <span>{isSelected ? '✓' : '+'}</span>
                  <span>{d}</span>
                </button>
              );
            })}
          </div>

          {/* Selected Summary Badge */}
          {selectedDepts.length > 0 && (
            <div style={{
              background: '#ecfdf5',
              border: '1px solid #a7f3d0',
              borderRadius: '6px',
              padding: '6px 10px',
              fontSize: '0.82rem',
              color: '#065f46',
              marginBottom: '8px',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
            }}>
              <span>
                <strong>الأقسام المحددة ({selectedDepts.length}):</strong> {selectedDepts.join('، ')}
              </span>
              <button
                type="button"
                onClick={() => setSelectedDepts([])}
                style={{ background: 'none', border: 'none', color: '#059669', cursor: 'pointer', fontSize: '0.75rem', textDecoration: 'underline' }}
              >
                مسح التحديد
              </button>
            </div>
          )}

          {/* Custom Department / Extra Notes */}
          <div style={{ marginTop: '6px' }}>
            <input
              type="text"
              className="input"
              style={{ fontSize: '0.85rem', padding: '6px 10px' }}
              placeholder="إضافة قسم آخر أو ملاحظة مخصصة (اختياري)..."
              value={customDept}
              onChange={(e) => setCustomDept(e.target.value)}
            />
          </div>
        </div>

        {/* Delay Reason Selection */}
        <div className="form-group" style={{ marginBottom: '14px' }}>
          <label className="label" style={{ fontWeight: 600, marginBottom: '6px', color: '#334155' }}>
            اختر سبب التأخير من القائمة: <span style={{ color: '#dc2626' }}>*</span>
          </label>
          <select
            className="select"
            value={selectedReason}
            onChange={(e) => setSelectedReason(e.target.value)}
            style={{ width: '100%', padding: '9px 12px', fontSize: '0.95rem', marginBottom: '6px' }}
          >
            <option value="">-- اختر سبب التأخير من القائمة --</option>
            {reasons.map((r) => (
              <option key={r} value={r}>{r}</option>
            ))}
            <option value="OTHER">سبب آخر (كتابة مخصصة)...</option>
          </select>
          <div style={{ display: 'flex', gap: '6px', flexWrap: 'wrap' }}>
            {reasons.map((r) => (
              <button
                key={r}
                type="button"
                className="btn btn-ghost btn-xs"
                style={{
                  fontSize: '0.75rem',
                  padding: '3px 8px',
                  background: selectedReason === r ? '#2563eb' : '#f1f5f9',
                  color: selectedReason === r ? '#fff' : '#475569',
                  border: '1px solid #cbd5e1',
                  borderRadius: '4px',
                }}
                onClick={() => setSelectedReason(r)}
              >
                {r}
              </button>
            ))}
          </div>
          {selectedReason === 'OTHER' && (
            <div style={{ marginTop: '8px' }}>
              <textarea
                className="input"
                rows={3}
                placeholder="اكتب سبب التأخير هنا..."
                value={customReason}
                onChange={(e) => setCustomReason(e.target.value)}
                autoFocus
              />
            </div>
          )}
        </div>

        <div className="modal-actions" style={{ display: 'flex', justifyContent: 'flex-end', gap: '10px', marginTop: '20px' }}>
          <button type="button" className="btn btn-secondary" onClick={onClose} disabled={submitting}>
            {t('common.cancel', 'إلغاء')}
          </button>
          <button
            type="button"
            className="btn btn-primary"
            disabled={!canSubmit || submitting}
            onClick={handleConfirm}
            style={{
              background: canSubmit ? '#16a34a' : '#94a3b8',
              borderColor: canSubmit ? '#16a34a' : '#94a3b8',
              cursor: canSubmit ? 'pointer' : 'not-allowed',
            }}
          >
            {submitting ? 'جاري الإنهاء...' : 'تأكيد إكمال الطلب'}
          </button>
        </div>
      </div>
    </div>
  );
}

// -- Department & Item Progress Modal -----------------------

interface OrderDeptProgressModalProps {
  order: Order;
  delayReasons?: string[];
  onClose: () => void;
  onSuccess: () => void;
}

const PROGRESS_DEPTS = [
  { key: 'WOOD_PANELS', name: 'المسطحات', label: 'المسطحات (Wood Panels)', icon: '🪵', types: ['WOOD_PANELS'] },
  { key: 'CARPENTRY', name: 'النجارة', label: 'النجارة والدهان (Carpentry & Paint)', icon: '🪚', types: ['CARPENTRY', 'WOOD_PAINTING'] },
  { key: 'UPHOLSTERY', name: 'التنجيد', label: 'التنجيد (Upholstery)', icon: '🛋️', types: ['UPHOLSTERY'] },
  { key: 'METAL', name: 'معادن وحدادة', label: 'معادن وحدادة ودهان (Metal & Paint)', icon: '⚙️', types: ['METAL_FABRICATION', 'METAL_PAINTING'] },
  { key: 'WAREHOUSE', name: 'المستودع', label: 'المستودع (Warehouse)', icon: '📦', types: ['WAREHOUSE'] },
  { key: 'PURCHASING', name: 'المشتريات', label: 'المشتريات والتوريدات (Purchasing)', icon: '🛒', types: ['PURCHASING'] },
];

const STEP_STATUS_MAP: Record<string, { label: string; color: string; bg: string; border: string }> = {
  COMPLETED: { label: 'مكتمل', color: '#15803d', bg: '#dcfce7', border: '#86efac' },
  IN_PROGRESS: { label: 'تحت التشغيل', color: '#1d4ed8', bg: '#dbeafe', border: '#93c5fd' },
  ON_HOLD: { label: 'توقف', color: '#c2410c', bg: '#ffedd5', border: '#fed7aa' },
  PENDING: { label: 'لم يبدأ', color: '#854d0e', bg: '#fef9c3', border: '#fde047' },
};

function OrderDeptProgressModal({ order, delayReasons, onClose, onSuccess }: OrderDeptProgressModalProps) {
  const { t } = useTranslation();
  const reasons = delayReasons && delayReasons.length > 0 ? delayReasons : PRESET_DELAY_REASONS;

  const [loading, setLoading] = useState(true);
  const [items, setItems] = useState<any[]>([]);
  const [deptPendingUpdates, setDeptPendingUpdates] = useState<Record<string, 'COMPLETED' | 'IN_PROGRESS' | 'ON_HOLD' | 'PENDING'>>({});
  const [stepPendingUpdates, setStepPendingUpdates] = useState<Record<string, 'COMPLETED' | 'IN_PROGRESS' | 'ON_HOLD' | 'PENDING'>>({});

  const [selectedDelayDepts, setSelectedDelayDepts] = useState<string[]>(() => {
    if (!order.delayDepartment) return [];
    return order.delayDepartment.split(/[,،+]|\s+و\s+/).map((s) => s.trim()).filter(Boolean);
  });
  const [customDelayDept, setCustomDelayDept] = useState('');
  const [delayReason, setDelayReason] = useState(order.delayReason || '');
  const [customDelayReason, setCustomDelayReason] = useState('');

  const [saving, setSaving] = useState(false);
  const [completingAll, setCompletingAll] = useState(false);
  const [showItemDetails, setShowItemDetails] = useState(true);

  // Load complete order with items and steps
  useEffect(() => {
    let isMounted = true;
    (async () => {
      try {
        setLoading(true);
        const { data } = await api.get(`/orders/${order.id}`);
        if (isMounted) {
          setItems(data.items || []);
          if (data.delayDepartment) {
            const parsed = data.delayDepartment.split(/[,،+]|\s+و\s+/).map((s: string) => s.trim()).filter(Boolean);
            setSelectedDelayDepts(parsed);
          }
          if (data.delayReason) setDelayReason(data.delayReason);
        }
      } catch (err: any) {
        toast.error('Failed to load order items');
      } finally {
        if (isMounted) setLoading(false);
      }
    })();
    return () => {
      isMounted = false;
    };
  }, [order.id]);

  // Compute aggregate status for a department
  const getDeptStatus = (deptDef: typeof PROGRESS_DEPTS[0]) => {
    // If user clicked quick button for this dept in this modal session:
    if (deptPendingUpdates[deptDef.key]) {
      return deptPendingUpdates[deptDef.key];
    }

    // Otherwise calculate from current items & steps
    const matchingSteps: any[] = [];
    for (const item of items) {
      for (const step of item.workflowSteps || []) {
        const dtype = step.workflowStep?.department?.type;
        if (deptDef.types.includes(dtype)) {
          // Check if there is an override in stepPendingUpdates
          const currentStepStatus = stepPendingUpdates[step.id] || step.status;
          matchingSteps.push(currentStepStatus);
        }
      }
    }

    if (matchingSteps.length === 0) return 'NOT_REQUIRED';
    if (matchingSteps.every((s) => s === 'COMPLETED')) return 'COMPLETED';
    if (matchingSteps.some((s) => s === 'ON_HOLD')) return 'ON_HOLD';
    if (matchingSteps.some((s) => ['IN_PROGRESS', 'ACKNOWLEDGED', 'COMPLETED'].includes(s))) return 'IN_PROGRESS';
    return 'PENDING';
  };

  // 1-Click quick bulk status change for a department
  const handleSetDeptStatus = (deptDef: typeof PROGRESS_DEPTS[0], newStatus: 'COMPLETED' | 'IN_PROGRESS' | 'ON_HOLD' | 'PENDING') => {
    // 1. Record dept pending update
    setDeptPendingUpdates((prev) => ({ ...prev, [deptDef.key]: newStatus }));

    // 2. Update all matching steps in local items
    const updatedStepMap: Record<string, 'COMPLETED' | 'IN_PROGRESS' | 'ON_HOLD' | 'PENDING'> = { ...stepPendingUpdates };
    const updatedItems = items.map((item) => {
      const updatedSteps = (item.workflowSteps || []).map((step: any) => {
        const dtype = step.workflowStep?.department?.type;
        if (deptDef.types.includes(dtype)) {
          updatedStepMap[step.id] = newStatus;
          return { ...step, status: newStatus };
        }
        return step;
      });
      return { ...item, workflowSteps: updatedSteps };
    });

    setStepPendingUpdates(updatedStepMap);
    setItems(updatedItems);

    toast.success(`تم تحديث قسم ${deptDef.name} إلى: ${STEP_STATUS_MAP[newStatus]?.label || newStatus}`);
  };

  // Group item workflow steps by department so each department appears once per item
  const getItemDeptGroups = (item: any) => {
    const steps = item.workflowSteps || [];
    if (steps.length === 0) return [];

    const groupsMap: Record<string, { key: string; name: string; icon: string; steps: any[]; status: 'COMPLETED' | 'IN_PROGRESS' | 'ON_HOLD' | 'PENDING' }> = {};

    for (const step of steps) {
      const dtype = step.workflowStep?.department?.type;
      const matchedDef = PROGRESS_DEPTS.find((pd) => pd.types.includes(dtype));
      const groupKey = matchedDef ? matchedDef.key : (dtype || 'WOOD_PANELS');
      const groupName = matchedDef ? matchedDef.name : (step.workflowStep?.department?.name || 'المسطحات');
      const groupIcon = matchedDef ? matchedDef.icon : '🪵';

      if (!groupsMap[groupKey]) {
        groupsMap[groupKey] = {
          key: groupKey,
          name: groupName,
          icon: groupIcon,
          steps: [],
          status: 'PENDING',
        };
      }
      groupsMap[groupKey].steps.push(step);
    }

    return Object.values(groupsMap).map((grp) => {
      const statuses = grp.steps.map((s) => stepPendingUpdates[s.id] || s.status);
      let status: 'COMPLETED' | 'IN_PROGRESS' | 'ON_HOLD' | 'PENDING' = 'PENDING';
      if (statuses.every((s) => s === 'COMPLETED')) {
        status = 'COMPLETED';
      } else if (statuses.some((s) => s === 'ON_HOLD')) {
        status = 'ON_HOLD';
      } else if (statuses.some((s) => ['IN_PROGRESS', 'ACKNOWLEDGED', 'COMPLETED'].includes(s))) {
        status = 'IN_PROGRESS';
      } else {
        status = 'PENDING';
      }
      return { ...grp, status };
    });
  };

  // Set department status for a specific item (updates all matching steps of that item)
  const handleSetItemDeptStatus = (
    item: any,
    deptGroup: { name: string; steps: any[] },
    newStatus: 'COMPLETED' | 'IN_PROGRESS' | 'ON_HOLD' | 'PENDING'
  ) => {
    const updatedStepMap = { ...stepPendingUpdates };
    for (const s of deptGroup.steps) {
      updatedStepMap[s.id] = newStatus;
    }
    setStepPendingUpdates(updatedStepMap);

    setItems((prev) =>
      prev.map((it) => {
        if (it.id !== item.id) return it;
        const updatedSteps = (it.workflowSteps || []).map((s: any) => {
          if (deptGroup.steps.some((ds: any) => ds.id === s.id)) {
            return { ...s, status: newStatus };
          }
          return s;
        });
        return { ...it, workflowSteps: updatedSteps };
      })
    );

    toast.success(`تم تحديث ${deptGroup.name} للبند "${item.productName || item.itemDescription}"`);
  };

  // Step status change on item level
  const handleSetStepStatus = (stepId: string, newStatus: 'COMPLETED' | 'IN_PROGRESS' | 'ON_HOLD' | 'PENDING') => {
    setStepPendingUpdates((prev) => ({ ...prev, [stepId]: newStatus }));
    setItems((prev) =>
      prev.map((item) => ({
        ...item,
        workflowSteps: (item.workflowSteps || []).map((s: any) =>
          s.id === stepId ? { ...s, status: newStatus } : s
        ),
      }))
    );
  };

  const toggleDelayDept = (dept: string) => {
    setSelectedDelayDepts((prev) =>
      prev.includes(dept) ? prev.filter((d) => d !== dept) : [...prev, dept]
    );
  };

  const effectiveDelayDepts = [...selectedDelayDepts, ...(customDelayDept.trim() ? [customDelayDept.trim()] : [])];
  const effectiveDelayDept = effectiveDelayDepts.join('، ');
  const effectiveDelayReason = delayReason === 'OTHER' ? customDelayReason.trim() : delayReason;

  // Save changes
  const handleSave = async () => {
    setSaving(true);
    try {
      const deptUpdates = Object.entries(deptPendingUpdates).map(([deptType, status]) => ({
        deptType,
        status,
      }));
      const itemStepUpdates = Object.entries(stepPendingUpdates).map(([stepId, status]) => ({
        stepId,
        status,
      }));

      await api.post(`/orders/${order.id}/department-progress`, {
        deptUpdates: deptUpdates.length > 0 ? deptUpdates : undefined,
        itemStepUpdates: itemStepUpdates.length > 0 ? itemStepUpdates : undefined,
        delayDepartment: effectiveDelayDept || undefined,
        delayReason: effectiveDelayReason || undefined,
      });

      toast.success(`تم حفظ إنجاز الأقسام والبنود بنجاح للطلب ${order.orderNumber}`);
      onSuccess();
    } catch (err: any) {
      toast.error(err.response?.data?.message || 'Failed to save department progress');
    } finally {
      setSaving(false);
    }
  };

  // Force Complete All directly from modal
  const handleCompleteAll = async () => {
    const isOverdue = (() => {
      const today = new Date();
      today.setHours(0, 0, 0, 0);
      const due = new Date(order.dueDate);
      if (!order.isOriginalDueDate) {
        due.setDate(due.getDate() + 2);
      }
      due.setHours(0, 0, 0, 0);
      return due.getTime() < today.getTime();
    })();

    if (isOverdue && (!effectiveDelayDept || !effectiveDelayReason)) {
      toast.error('الطلب متأخر: يرجى تحديد القسم المتسبب بالتأخير وسبب التأخير أدناه قبل إكمال الطلب');
      return;
    }

    if (!confirm(`⚡ إنهاء الطلب ${order.orderNumber} بالكامل؟ سيتم اعتبار كافة البنود والأقسام مكتملة.`)) return;

    setCompletingAll(true);
    try {
      await api.post(`/orders/${order.id}/complete-all`, {
        delayReason: effectiveDelayReason || undefined,
        delayDepartment: effectiveDelayDept || undefined,
      });
      toast.success(`تم إنهاء الطلب ${order.orderNumber} بالكامل`);
      onSuccess();
    } catch (err: any) {
      toast.error(err.response?.data?.message || 'Failed to complete order');
    } finally {
      setCompletingAll(false);
    }
  };

  const isOverdue = (() => {
    if (['COMPLETED', 'CANCELLED'].includes(order.status)) return false;
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    const due = new Date(order.dueDate);
    if (!order.isOriginalDueDate) {
      due.setDate(due.getDate() + 2);
    }
    due.setHours(0, 0, 0, 0);
    return due.getTime() < today.getTime();
  })();

  return (
    <div className="modal-overlay" onClick={onClose}>
      <div
        className="modal-content"
        onClick={(e) => e.stopPropagation()}
        style={{ maxWidth: 840, width: '95%', maxHeight: '90vh', display: 'flex', flexDirection: 'column' }}
      >
        {/* Header */}
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', borderBottom: '1px solid #e2e8f0', paddingBottom: '14px', marginBottom: '16px' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
            <div style={{
              width: '42px', height: '42px', borderRadius: '10px', background: '#e0e7ff',
              color: '#4338ca', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: '22px'
            }}>
              🏢
            </div>
            <div>
              <h3 style={{ margin: 0, fontSize: '1.25rem', color: '#1e293b', display: 'flex', alignItems: 'center', gap: '8px' }}>
                متابعة وإنجاز الأقسام والبنود
                <span style={{ fontSize: '0.8rem', background: '#f1f5f9', color: '#475569', padding: '2px 8px', borderRadius: '4px', fontWeight: 'normal' }}>
                  {order.orderNumber}
                </span>
                {isOverdue && (
                  <span style={{ fontSize: '0.75rem', background: '#fee2e2', color: '#dc2626', padding: '2px 8px', borderRadius: '4px', fontWeight: 'bold' }}>
                    متأخر ⚠️
                  </span>
                )}
              </h3>
              <span style={{ fontSize: '0.85rem', color: '#64748b' }}>
                العميل: <strong>{order.clientName}</strong> | موعد التسليم: <strong>{(() => {
                  const d = new Date(order.dueDate);
                  if (!order.isOriginalDueDate) d.setDate(d.getDate() + 2);
                  return d.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
                })()}</strong>{!order.isOriginalDueDate ? ' (+2d)' : ''}
              </span>
            </div>
          </div>
          <button
            type="button"
            className="btn btn-ghost btn-sm"
            onClick={onClose}
            style={{ fontSize: '1.2rem', padding: '4px 8px' }}
          >
            ✕
          </button>
        </div>

        {/* Modal Body (Scrollable) */}
        <div style={{ overflowY: 'auto', flex: 1, paddingRight: '4px' }}>
          {loading ? (
            <div style={{ textAlign: 'center', padding: '40px 0', color: '#64748b' }}>
              جاري تحميل بيانات بنود وأقسام الطلب...
            </div>
          ) : (
            <>
              {/* Top Banner: Quick Department 1-Click Update Grid */}
              <div style={{ marginBottom: '20px' }}>
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '10px' }}>
                  <span style={{ fontWeight: 700, fontSize: '0.95rem', color: '#334155' }}>
                    ⚡ تحديث إنجاز الأقسام بنقرة واحدة (Quick Department Updates):
                  </span>
                  <span style={{ fontSize: '0.75rem', color: '#64748b' }}>
                    الأقسام المرتبطة ببنود هذا الطلب فقط
                  </span>
                </div>

                {(() => {
                  const activeDepts = PROGRESS_DEPTS.filter((dept) => getDeptStatus(dept) !== 'NOT_REQUIRED');
                  if (activeDepts.length === 0) {
                    return (
                      <div style={{
                        background: '#f8fafc',
                        border: '1px solid #e2e8f0',
                        borderRadius: '8px',
                        padding: '14px 16px',
                        color: '#64748b',
                        fontSize: '0.85rem',
                        textAlign: 'center',
                      }}>
                        لا توجد أقسام إنتاج مسندة لبنود هذا الطلب حالياً.
                      </div>
                    );
                  }

                  return (
                    <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(260px, 1fr))', gap: '10px' }}>
                      {activeDepts.map((dept) => {
                        const status = getDeptStatus(dept);
                        const statusInfo = STEP_STATUS_MAP[status] || { label: status, color: '#334155', bg: '#e2e8f0', border: '#cbd5e1' };

                        return (
                          <div
                            key={dept.key}
                            style={{
                              background: '#f8fafc',
                              border: '1px solid #e2e8f0',
                              borderRadius: '8px',
                              padding: '10px 12px',
                              display: 'flex',
                              flexDirection: 'column',
                              gap: '8px',
                            }}
                          >
                            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                              <span style={{ fontWeight: 600, fontSize: '0.88rem', color: '#1e293b', display: 'flex', alignItems: 'center', gap: '6px' }}>
                                <span>{dept.icon}</span>
                                <span>{dept.name}</span>
                              </span>
                              <span
                                style={{
                                  fontSize: '0.75rem',
                                  fontWeight: 700,
                                  color: statusInfo.color,
                                  background: statusInfo.bg,
                                  border: `1px solid ${statusInfo.border}`,
                                  padding: '2px 7px',
                                  borderRadius: '4px',
                                }}
                              >
                                {statusInfo.label}
                              </span>
                            </div>

                            {/* Quick 1-Click Status Buttons */}
                            <div style={{ display: 'flex', gap: '4px' }}>
                              <button
                                type="button"
                                className="btn btn-ghost btn-xs"
                                style={{
                                  flex: 1,
                                  fontSize: '0.72rem',
                                  padding: '4px 2px',
                                  background: status === 'COMPLETED' ? '#15803d' : '#fff',
                                  color: status === 'COMPLETED' ? '#fff' : '#15803d',
                                  border: '1px solid #86efac',
                                  borderRadius: '4px',
                                  fontWeight: 600,
                                }}
                                title="مكتمل"
                                onClick={() => handleSetDeptStatus(dept, 'COMPLETED')}
                              >
                                ✓ مكتمل
                              </button>
                              <button
                                type="button"
                                className="btn btn-ghost btn-xs"
                                style={{
                                  flex: 1,
                                  fontSize: '0.72rem',
                                  padding: '4px 2px',
                                  background: status === 'IN_PROGRESS' ? '#1d4ed8' : '#fff',
                                  color: status === 'IN_PROGRESS' ? '#fff' : '#1d4ed8',
                                  border: '1px solid #93c5fd',
                                  borderRadius: '4px',
                                  fontWeight: 600,
                                }}
                                title="تحت التشغيل"
                                onClick={() => handleSetDeptStatus(dept, 'IN_PROGRESS')}
                              >
                                ⚙️ تشغيل
                              </button>
                              <button
                                type="button"
                                className="btn btn-ghost btn-xs"
                                style={{
                                  flex: 1,
                                  fontSize: '0.72rem',
                                  padding: '4px 2px',
                                  background: status === 'ON_HOLD' ? '#c2410c' : '#fff',
                                  color: status === 'ON_HOLD' ? '#fff' : '#c2410c',
                                  border: '1px solid #fed7aa',
                                  borderRadius: '4px',
                                  fontWeight: 600,
                                }}
                                title="توقف"
                                onClick={() => handleSetDeptStatus(dept, 'ON_HOLD')}
                              >
                                ⏸️ توقف
                              </button>
                              <button
                                type="button"
                                className="btn btn-ghost btn-xs"
                                style={{
                                  flex: 1,
                                  fontSize: '0.72rem',
                                  padding: '4px 2px',
                                  background: status === 'PENDING' ? '#854d0e' : '#fff',
                                  color: status === 'PENDING' ? '#fff' : '#854d0e',
                                  border: '1px solid #fde047',
                                  borderRadius: '4px',
                                  fontWeight: 600,
                                }}
                                title="لم يبدأ"
                                onClick={() => handleSetDeptStatus(dept, 'PENDING')}
                              >
                                ⏳ انتظار
                              </button>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  );
                })()}
              </div>

              {/* Items Breakdown Accordion */}
              <div style={{ marginBottom: '20px' }}>
                <div
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    padding: '8px 12px',
                    background: '#f1f5f9',
                    borderRadius: '6px',
                    cursor: 'pointer',
                    userSelect: 'none',
                    marginBottom: showItemDetails ? '10px' : '0',
                  }}
                  onClick={() => setShowItemDetails(!showItemDetails)}
                >
                  <span style={{ fontWeight: 700, fontSize: '0.92rem', color: '#334155' }}>
                    📦 تفاصيل بنود الطلب ومراحل الأقسام ({items.length} بند)
                  </span>
                  <span style={{ fontSize: '0.85rem', color: '#64748b' }}>
                    {showItemDetails ? '▲ إخفاء البنود' : '▼ عرض تفاصيل بنود الطلب'}
                  </span>
                </div>

                {showItemDetails && (
                  <div style={{ border: '1px solid #e2e8f0', borderRadius: '8px', overflow: 'hidden' }}>
                    {items.length === 0 ? (
                      <div style={{ padding: '16px', textAlign: 'center', color: '#64748b', fontSize: '0.88rem' }}>
                        لا توجد بنود مضافة لهذا الطلب بعد.
                      </div>
                    ) : (
                      <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '0.85rem' }}>
                        <thead>
                          <tr style={{ background: '#f8fafc', borderBottom: '1px solid #e2e8f0', textAlign: 'right' }}>
                            <th style={{ padding: '8px 10px', width: '50px' }}>#</th>
                            <th style={{ padding: '8px 10px' }}>اسم البند / المنتج</th>
                            <th style={{ padding: '8px 10px', width: '60px', textAlign: 'center' }}>الكمية</th>
                            <th style={{ padding: '8px 10px' }}>الأقسام المسندة للبند (تعديل فردي)</th>
                          </tr>
                        </thead>
                        <tbody>
                          {items.map((item, idx) => {
                            const deptGroups = getItemDeptGroups(item);
                            return (
                              <tr key={item.id} style={{ borderBottom: '1px solid #f1f5f9' }}>
                                <td style={{ padding: '8px 10px', color: '#64748b' }}>{idx + 1}</td>
                                <td style={{ padding: '8px 10px', fontWeight: 600, color: '#1e293b' }}>
                                  {item.productName || item.itemDescription || `بند #${idx + 1}`}
                                </td>
                                <td style={{ padding: '8px 10px', textAlign: 'center', color: '#475569' }}>
                                  {item.quantity || 1}
                                </td>
                                <td style={{ padding: '8px 10px' }}>
                                  {deptGroups.length === 0 ? (
                                    <span style={{ color: '#94a3b8', fontStyle: 'italic', fontSize: '0.8rem' }}>
                                      لا توجد أقسام مسندة
                                    </span>
                                  ) : (
                                    <div style={{ display: 'flex', flexWrap: 'wrap', gap: '8px' }}>
                                      {deptGroups.map((grp) => {
                                        const statusInfo = STEP_STATUS_MAP[grp.status] || {
                                          label: grp.status,
                                          color: '#334155',
                                          bg: '#f1f5f9',
                                        };

                                        return (
                                          <div
                                            key={grp.key}
                                            style={{
                                              display: 'flex',
                                              alignItems: 'center',
                                              gap: '6px',
                                              background: '#fff',
                                              border: '1px solid #cbd5e1',
                                              borderRadius: '6px',
                                              padding: '4px 8px',
                                            }}
                                          >
                                            <span style={{ fontSize: '0.82rem', color: '#1e293b', fontWeight: 600 }}>
                                              {grp.icon} {grp.name}:
                                            </span>
                                            <select
                                              value={grp.status}
                                              onChange={(e) => handleSetItemDeptStatus(item, grp, e.target.value as any)}
                                              style={{
                                                fontSize: '0.78rem',
                                                padding: '2px 6px',
                                                borderRadius: '4px',
                                                border: 'none',
                                                background: statusInfo.bg,
                                                color: statusInfo.color,
                                                fontWeight: 700,
                                                cursor: 'pointer',
                                              }}
                                            >
                                              <option value="COMPLETED">مكتمل</option>
                                              <option value="IN_PROGRESS">تحت التشغيل</option>
                                              <option value="ON_HOLD">توقف</option>
                                              <option value="PENDING">لم يبدأ</option>
                                            </select>
                                          </div>
                                        );
                                      })}
                                    </div>
                                  )}
                                </td>
                              </tr>
                            );
                          })}
                        </tbody>
                      </table>
                    )}
                  </div>
                )}
              </div>

              {/* Delay Attribution Section */}
              <div
                style={{
                  background: isOverdue ? '#fff1f2' : '#f8fafc',
                  border: isOverdue ? '1px solid #fecdd3' : '1px solid #e2e8f0',
                  borderRadius: '8px',
                  padding: '14px',
                  marginBottom: '16px',
                }}
              >
                <div style={{ display: 'flex', alignItems: 'center', gap: '8px', marginBottom: '10px' }}>
                  <span style={{ fontSize: '1.1rem' }}>⏱️</span>
                  <span style={{ fontWeight: 700, fontSize: '0.92rem', color: isOverdue ? '#9f1239' : '#334155' }}>
                    توثيق سبب التأخير والقسم المتسبب (يظهر بتقارير الإكسيل):
                  </span>
                  {isOverdue && (
                    <span style={{ fontSize: '0.75rem', background: '#dc2626', color: '#fff', padding: '1px 6px', borderRadius: '4px' }}>
                      مطلوب
                    </span>
                  )}
                </div>

                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(280px, 1fr))', gap: '14px' }}>
                  {/* Delay Department Multi-Selection */}
                  <div>
                    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '4px' }}>
                      <label style={{ display: 'block', fontSize: '0.82rem', fontWeight: 600, margin: 0, color: '#475569' }}>
                        القسم المتسبب بالتأخير:
                      </label>
                      <span style={{ fontSize: '0.72rem', color: '#64748b' }}>(تحديد متعدد)</span>
                    </div>

                    <div style={{ display: 'flex', gap: '4px', flexWrap: 'wrap', marginBottom: '6px' }}>
                      {FACTORY_DEPARTMENTS.map((d) => {
                        const isSelected = selectedDelayDepts.includes(d);
                        return (
                          <button
                            key={d}
                            type="button"
                            className="btn btn-ghost btn-xs"
                            style={{
                              fontSize: '0.74rem',
                              padding: '3px 8px',
                              background: isSelected ? '#059669' : '#fff',
                              color: isSelected ? '#fff' : '#475569',
                              border: isSelected ? '1px solid #059669' : '1px solid #cbd5e1',
                              borderRadius: '4px',
                              fontWeight: isSelected ? 700 : 500,
                              cursor: 'pointer',
                            }}
                            onClick={() => toggleDelayDept(d)}
                          >
                            <span>{isSelected ? '✓ ' : '+ '}</span>
                            <span>{d}</span>
                          </button>
                        );
                      })}
                    </div>

                    {selectedDelayDepts.length > 0 && (
                      <div style={{
                        background: '#ecfdf5',
                        border: '1px solid #a7f3d0',
                        borderRadius: '4px',
                        padding: '4px 8px',
                        fontSize: '0.78rem',
                        color: '#065f46',
                        marginBottom: '6px',
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'space-between',
                      }}>
                        <span>
                          <strong>المحدد ({selectedDelayDepts.length}):</strong> {selectedDelayDepts.join('، ')}
                        </span>
                        <button
                          type="button"
                          onClick={() => setSelectedDelayDepts([])}
                          style={{ background: 'none', border: 'none', color: '#059669', cursor: 'pointer', fontSize: '0.72rem', textDecoration: 'underline' }}
                        >
                          مسح
                        </button>
                      </div>
                    )}

                    <input
                      type="text"
                      className="input"
                      style={{ fontSize: '0.82rem', padding: '5px 8px' }}
                      placeholder="إضافة قسم آخر أو ملاحظة (اختياري)..."
                      value={customDelayDept}
                      onChange={(e) => setCustomDelayDept(e.target.value)}
                    />
                  </div>

                  {/* Delay Reason */}
                  <div>
                    <label style={{ display: 'block', fontSize: '0.82rem', fontWeight: 600, marginBottom: '4px', color: '#475569' }}>
                      سبب التأخير:
                    </label>
                    <select
                      className="select"
                      value={delayReason}
                      onChange={(e) => setDelayReason(e.target.value)}
                      style={{ width: '100%', padding: '7px 10px', fontSize: '0.88rem', marginBottom: '6px' }}
                    >
                      <option value="">-- اختياري: حدد سبب التأخير --</option>
                      {reasons.map((r) => (
                        <option key={r} value={r}>{r}</option>
                      ))}
                      <option value="OTHER">سبب آخر (كتابة مخصصة)...</option>
                    </select>
                    <div style={{ display: 'flex', gap: '4px', flexWrap: 'wrap' }}>
                      {reasons.slice(0, 3).map((r) => (
                        <button
                          key={r}
                          type="button"
                          className="btn btn-ghost btn-xs"
                          style={{
                            fontSize: '0.72rem',
                            padding: '2px 6px',
                            background: delayReason === r ? '#2563eb' : '#fff',
                            color: delayReason === r ? '#fff' : '#475569',
                            border: '1px solid #cbd5e1',
                            borderRadius: '3px',
                          }}
                          onClick={() => setDelayReason(r)}
                        >
                          {r}
                        </button>
                      ))}
                    </div>
                    {delayReason === 'OTHER' && (
                      <input
                        type="text"
                        className="input"
                        style={{ marginTop: '6px', fontSize: '0.85rem', padding: '6px 8px' }}
                        placeholder="اكتب سبب التأخير بالتفصيل..."
                        value={customDelayReason}
                        onChange={(e) => setCustomDelayReason(e.target.value)}
                      />
                    )}
                  </div>
                </div>
              </div>
            </>
          )}
        </div>

        {/* Modal Footer Actions */}
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            borderTop: '1px solid #e2e8f0',
            paddingTop: '14px',
            marginTop: '10px',
          }}
        >
          <div>
            <button
              type="button"
              className="btn btn-ghost btn-sm"
              disabled={saving || completingAll}
              onClick={handleCompleteAll}
              style={{
                color: '#15803d',
                borderColor: '#86efac',
                background: '#f0fdf4',
                fontWeight: 600,
                fontSize: '0.85rem',
              }}
              title="إنهاء كافة البنود والأقسام وإكمال أمر الشغل كاملاً"
            >
              {completingAll ? 'جاري الإكمال...' : '⚡ إنهاء الطلب بالكامل (Complete All)'}
            </button>
          </div>

          <div style={{ display: 'flex', gap: '8px' }}>
            <button
              type="button"
              className="btn btn-secondary"
              onClick={onClose}
              disabled={saving || completingAll}
            >
              {t('common.cancel', 'إلغاء')}
            </button>
            <button
              type="button"
              className="btn btn-primary"
              disabled={saving || completingAll}
              onClick={handleSave}
              style={{
                background: '#4f46e5',
                borderColor: '#4f46e5',
                fontWeight: 600,
                minWidth: '120px',
              }}
            >
              {saving ? 'جاري الحفظ...' : 'حفظ التحديثات'}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

// -- Order Form Modal ----------------------------------------

const KSA_CITIES = [
  'Riyadh', 'Jeddah', 'Makkah', 'Madinah', 'Dammam', 'Khobar', 'Dhahran',
  'Jubail', 'Yanbu', 'Taif', 'Abha', 'Tabuk', "Ha'il", 'Buraidah',
  'Khamis Mushait', 'Najran', 'Jazan', 'Al Ahsa', 'Al Qatif', 'Arar',
  'Sakaka', 'Bisha', 'Al Baha', 'Qunfudhah', 'Rabigh', 'Unaizah',
];

interface ModalProps {
  order: Order | null;
  delayReasons?: string[];
  onClose: () => void;
  onSaved: () => void;
}

function OrderFormModal({ order, delayReasons, onClose, onSaved }: ModalProps) {
  const { t } = useTranslation();
  const isEdit = !!order;
  const [form, setForm] = useState({
    orderNumber: order?.orderNumber || '',
    clientName: order?.clientName || '',
    salesRep: (order as any)?.salesRep || '',
    quoteNumber: (order as any)?.quoteNumber || '',
    orderDate: order?.orderDate?.split('T')[0] || new Date().toISOString().split('T')[0],
    dueDate: order?.dueDate?.split('T')[0] || '',
    isOriginalDueDate: (order as any)?.isOriginalDueDate || false,
    delayReason: (order as any)?.delayReason || '',
    priority: order?.priority || 'MEDIUM',
    status: order?.status || 'DRAFT',
    notes: order?.notes || '',
    locationUrl: (order as any)?.locationUrl || '',
    city: (order as any)?.city || '',
  });
  const [saving, setSaving] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      if (isEdit) {
        await api.patch(`/orders/${order.id}`, {
          clientName: form.clientName,
          salesRep: form.salesRep || undefined,
          quoteNumber: form.quoteNumber || undefined,
          dueDate: form.dueDate,
          isOriginalDueDate: form.isOriginalDueDate,
          delayReason: form.delayReason || undefined,
          priority: form.priority,
          status: form.status,
          notes: form.notes,
          locationUrl: form.locationUrl || undefined,
          city: form.city || undefined,
        });
        toast.success('Order updated');
      } else {
        const { status, ...createPayload } = form;
        await api.post('/orders', {
          ...createPayload,
          isOriginalDueDate: form.isOriginalDueDate,
          salesRep: createPayload.salesRep || undefined,
          quoteNumber: createPayload.quoteNumber || undefined,
          notes: createPayload.notes || undefined,
          locationUrl: createPayload.locationUrl || undefined,
          city: createPayload.city || undefined,
        });
        toast.success('Order created');
      }
      onSaved();
    } catch (err: any) {
      toast.error(err.response?.data?.message || 'Failed to save order');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="modal-overlay" onClick={onClose}>
      <div className="modal-content" onClick={(e) => e.stopPropagation()} style={{ maxWidth: 600 }}>
        <h2 className="mb-4">{isEdit ? t('orders.editOrder') : t('orders.newProductionOrder')}</h2>

        <form onSubmit={handleSubmit} className="modal-form">
          {!isEdit && (
            <div className="form-group">
              <label className="label">{t('orderForm.orderNumber')}</label>
              <input className="input" placeholder="ORD-2026-001" required
                value={form.orderNumber} onChange={(e) => setForm({ ...form, orderNumber: e.target.value })} />
            </div>
          )}
          <div className="form-group">
            <label className="label">{t('orderForm.clientName')}</label>
            <AutocompleteInput
              type="CLIENT_NAME"
              value={form.clientName}
              onChange={(v) => setForm({ ...form, clientName: v })}
              placeholder="ABC Furniture Co."
              required
            />
          </div>
          <div className="form-row">
            <div className="form-group">
              <label className="label">{t('import.salesRep', 'Sales Rep')}</label>
              <input
                className="input"
                value={form.salesRep}
                onChange={(e) => setForm({ ...form, salesRep: e.target.value })}
                placeholder={t('import.salesRep', 'Sales Rep') as string}
              />
            </div>
            <div className="form-group">
              <label className="label">{t('import.quoteNumber', 'Quote Number')}</label>
              <input
                className="input"
                value={form.quoteNumber}
                onChange={(e) => setForm({ ...form, quoteNumber: e.target.value })}
                placeholder={t('import.quoteNumber', 'Quote Number') as string}
              />
            </div>
          </div>
          <div className="form-row">
            {!isEdit && (
              <div className="form-group">
                <label className="label">{t('orderForm.orderDate')}</label>
                <input type="date" className="input" required
                  value={form.orderDate} onChange={(e) => setForm({ ...form, orderDate: e.target.value })} />
              </div>
            )}
            <div className="form-group">
              <label className="label">{t('orderForm.dueDate')}</label>
              <input type="date" className="input" required
                value={form.dueDate} onChange={(e) => setForm({ ...form, dueDate: e.target.value })} />
            </div>
          </div>
          <div className="form-group" style={{ marginTop: '-4px', marginBottom: '12px' }}>
            <label style={{ display: 'flex', alignItems: 'center', gap: '8px', cursor: 'pointer', fontSize: '0.85rem', color: 'var(--text-secondary, #64748b)' }}>
              <input
                type="checkbox"
                checked={form.isOriginalDueDate}
                onChange={(e) => setForm({ ...form, isOriginalDueDate: e.target.checked })}
                style={{ width: '15px', height: '15px', accentColor: '#2563eb' }}
              />
              <span>{t('orders.isOriginalDueDate', 'الموعد هو التاريخ الأصلي النهائي للعميل (بدون مهلة يومين إضافية)')}</span>
            </label>
          </div>
          <div className="form-row">
            <div className="form-group">
              <label className="label">{t('orderForm.priority')}</label>
              <select className="select" value={form.priority} onChange={(e) => setForm({ ...form, priority: e.target.value })}>
                {PRIORITIES.map((p) => <option key={p} value={p}>{t(`orders.priorities.${p}`, p)}</option>)}
              </select>
            </div>
            {isEdit && (
              <div className="form-group">
                <label className="label">{t('orders.status')}</label>
                <select className="select" value={form.status} onChange={(e) => setForm({ ...form, status: e.target.value })}>
                  {getStatusOptions(order).map((s) => <option key={s} value={s}>{t(`orders.statuses.${s}`, s.replace(/_/g, ' '))}</option>)}
                </select>
              </div>
            )}
          </div>
          {form.status === 'COMPLETED' && (
            <div className="form-group" style={{ background: '#f8fafc', padding: '12px', borderRadius: '8px', border: '1px solid #e2e8f0', marginBottom: '12px' }}>
              <label className="label" style={{ fontWeight: 600, color: '#334155', marginBottom: '6px' }}>
                ⏱️ {t('orders.delayReason', 'سبب التأخير (في حال كان إنجاز الطلب متأخراً)')}
              </label>
              <div style={{ display: 'flex', gap: '6px', flexWrap: 'wrap', marginBottom: '8px' }}>
                {[
                  ...(delayReasons && delayReasons.length > 0 ? delayReasons : PRESET_DELAY_REASONS),
                  'في الموعد المحدد',
                ].map((reason) => (
                  <button
                    key={reason}
                    type="button"
                    className="btn btn-ghost btn-xs"
                    style={{
                      fontSize: '0.75rem',
                      padding: '3px 8px',
                      background: form.delayReason === reason ? '#2563eb' : '#fff',
                      color: form.delayReason === reason ? '#fff' : '#475569',
                      border: '1px solid #cbd5e1',
                      borderRadius: '4px',
                    }}
                    onClick={() => setForm({ ...form, delayReason: reason })}
                  >
                    {reason}
                  </button>
                ))}
              </div>
              <input
                className="input"
                placeholder={t('orders.customDelayReason', 'اكتب سبب التأخير أو اختر من الأزرار أعلاه...')}
                value={form.delayReason}
                onChange={(e) => setForm({ ...form, delayReason: e.target.value })}
              />
            </div>
          )}
          <div className="form-row">
            <div className="form-group">
              <label className="label">📍 {t('orderForm.city', 'City / Area')}</label>
              <AutocompleteInput
                type="CITY"
                value={form.city}
                onChange={(v) => setForm({ ...form, city: v })}
                placeholder={t('orderForm.selectCity', 'Type or select city...') as string}
                staticOptions={KSA_CITIES}
              />
            </div>
          </div>
          <div className="form-group">
            <label className="label">📍 {t('orderForm.locationUrl', 'Google Maps Link')}</label>
            <input className="input" placeholder="https://maps.google.com/..."
              value={form.locationUrl} onChange={(e) => setForm({ ...form, locationUrl: e.target.value })} />
          </div>
          <div className="form-group">
            <label className="label">{t('orderForm.notes')}</label>
            <textarea className="input" rows={3} placeholder={t('common.optionalNotes', 'Optional notes...')}
              value={form.notes} onChange={(e) => setForm({ ...form, notes: e.target.value })} />
          </div>
          <div className="modal-actions">
            <button type="button" className="btn btn-secondary" onClick={onClose}>{t('common.cancel')}</button>
            <button type="submit" className="btn btn-primary" disabled={saving}>
              {saving ? t('common.saving') : isEdit ? t('orders.updateOrder') : t('orders.createOrder')}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

// -- Order Attachments Modal ---------------------------------

interface Attachment {
  id: string;
  fileName: string;
  filePath: string;
  fileSize: number;
  mimeType: string;
  version?: number;
  versionLabel?: string;
  createdAt: string;
  uploader?: { id: string; name: string };
}

function OrderAttachmentsModal({ order, onClose }: { order: Order; onClose: () => void }) {
  const { t } = useTranslation();
  const [attachments, setAttachments] = useState<Attachment[]>([]);
  const [loading, setLoading] = useState(true);
  const [uploading, setUploading] = useState(false);
  const [uploadProgress, setUploadProgress] = useState<{ done: number; total: number } | null>(null);
  const [downloadingId, setDownloadingId] = useState<string | null>(null);
  const [preview, setPreview] = useState<{ url: string; mime: string } | null>(null);

  const currentOrderVersion = order.version || 1;
  const [versionFilter, setVersionFilter] = useState<'ALL' | number>('ALL');
  const [uploadVersion, setUploadVersion] = useState<number>(currentOrderVersion);

  const loadAttachments = useCallback(async () => {
    try {
      setLoading(true);
      const res = await api.get(`/orders/${order.id}/attachments`);
      setAttachments(res.data);
    } catch (e: any) {
      toast.error('Failed to load attachments');
    } finally {
      setLoading(false);
    }
  }, [order.id]);

  useEffect(() => {
    loadAttachments();
  }, [loadAttachments]);

  const handleUpload = async (files: File | File[] | FileList) => {
    const fileArray: File[] = files instanceof FileList
      ? Array.from(files)
      : Array.isArray(files) ? files : [files];
    if (fileArray.length === 0) return;
    setUploading(true);
    setUploadProgress({ done: 0, total: fileArray.length });
    let failed = 0;
    for (let i = 0; i < fileArray.length; i++) {
      setUploadProgress({ done: i, total: fileArray.length });
      try {
        const formData = new FormData();
        formData.append('file', fileArray[i]);
        formData.append('version', String(uploadVersion));
        await api.post(`/orders/${order.id}/attachments`, formData, {
          headers: { 'Content-Type': 'multipart/form-data' },
        });
      } catch {
        failed++;
      }
    }
    setUploadProgress(null);
    setUploading(false);
    if (failed === 0) {
      toast.success(
        fileArray.length === 1
          ? t('workCenter.attachmentUploaded', 'File uploaded')
          : `${fileArray.length} files uploaded`
      );
    } else {
      toast.error(`${failed} file(s) failed to upload`);
    }
    loadAttachments();
  };

  const handleDelete = async (attachmentId: string) => {
    try {
      await api.delete(`/orders/${order.id}/attachments/${attachmentId}`);
      toast.success(t('workCenter.attachmentDeleted', 'Attachment deleted'));
      loadAttachments();
    } catch (e: any) {
      toast.error(e.response?.data?.message || 'Delete failed');
    }
  };

  const viewAttachment = async (attachmentId: string) => {
    if (downloadingId) return;
    setDownloadingId(attachmentId);
    try {
      const res = await api.get(`/orders/${order.id}/attachments/${attachmentId}/preview`);
      const { dataUrl, mimeType, fileName } = res.data;
      const isPdf = mimeType === 'application/pdf';
      const isImage = mimeType?.startsWith('image/');

      if (isPdf) {
        const base64Str = dataUrl.split(',')[1];
        const byteCharacters = atob(base64Str);
        const byteNumbers = new Array(byteCharacters.length);
        for (let i = 0; i < byteCharacters.length; i++) {
          byteNumbers[i] = byteCharacters.charCodeAt(i);
        }
        const byteArray = new Uint8Array(byteNumbers);
        const blob = new Blob([byteArray], { type: 'application/pdf' });
        const blobUrl = URL.createObjectURL(blob);
        window.open(blobUrl, '_blank');
      } else if (isImage) {
        setPreview({ url: dataUrl, mime: mimeType });
      } else {
        // Excel or other binary documents -> Download file directly to user's device
        const base64Str = dataUrl.includes(',') ? dataUrl.split(',')[1] : dataUrl;
        const byteCharacters = atob(base64Str);
        const byteNumbers = new Array(byteCharacters.length);
        for (let i = 0; i < byteCharacters.length; i++) {
          byteNumbers[i] = byteCharacters.charCodeAt(i);
        }
        const byteArray = new Uint8Array(byteNumbers);
        const blob = new Blob([byteArray], { type: mimeType || 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' });
        const blobUrl = URL.createObjectURL(blob);

        const link = document.createElement('a');
        link.href = blobUrl;
        link.download = fileName || 'attachment.xlsx';
        document.body.appendChild(link);
        link.click();
        document.body.removeChild(link);
        setTimeout(() => URL.revokeObjectURL(blobUrl), 1000);
      }
    } catch {
      toast.error('Failed to load file');
    } finally {
      setDownloadingId(null);
    }
  };

  const availableVersions = Array.from(
    new Set([1, currentOrderVersion, ...attachments.map(a => a.version || 1)])
  ).sort((a, b) => a - b);

  const filteredAttachments = versionFilter === 'ALL'
    ? attachments
    : attachments.filter(a => (a.version || 1) === versionFilter);

  return (
    <div className="modal-overlay" onClick={onClose}>
      <div className="modal-content glass-card" style={{ maxWidth: 620 }} onClick={e => e.stopPropagation()}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '1rem' }}>
          <h3 style={{ margin: 0, display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
            <HiOutlinePaperClip size={20} />
            {t('workCenter.attachments', 'Attachments')}
            <span style={{ fontSize: '0.85rem', color: 'var(--text-muted)', fontWeight: 400 }}>
              - {order.orderNumber}
            </span>
          </h3>
          <button className="btn btn-ghost btn-sm" onClick={onClose}>
            <HiOutlineX size={18} />
          </button>
        </div>

        {/* Upload target version selector */}
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '0.75rem', background: 'rgba(255,255,255,0.03)', padding: '0.5rem 0.75rem', borderRadius: '8px', border: '1px solid var(--border-color)' }}>
          <span style={{ fontSize: '0.8rem', color: 'var(--text-muted)' }}>
            Upload files for version:
          </span>
          <select
            className="select"
            style={{ fontSize: '0.8rem', padding: '0.25rem 0.6rem', borderRadius: '6px' }}
            value={uploadVersion}
            onChange={e => setUploadVersion(Number(e.target.value))}
          >
            {availableVersions.map(v => (
              <option key={v} value={v}>
                v{v}.0 {v === 1 ? '(Original Specs)' : v === currentOrderVersion ? '(Current Active Version)' : `(Amended Version v${v})`}
              </option>
            ))}
          </select>
        </div>

        {/* Upload area */}
        <div style={{ display: 'flex', gap: '0.75rem', marginBottom: '1rem' }}>
          {/* Image upload */}
          <label style={{
            flex: 1, display: 'flex', flexDirection: 'column', alignItems: 'center',
            justifyContent: 'center', gap: '0.4rem', padding: '1rem 0.75rem',
            border: '2px dashed rgba(99, 102, 241, 0.4)', borderRadius: '10px',
            cursor: uploading ? 'wait' : 'pointer', background: 'rgba(99, 102, 241, 0.06)',
            color: 'var(--accent-primary)', fontSize: '0.82rem', fontWeight: 600, textAlign: 'center',
          }}>
            <HiOutlinePhotograph size={24} />
            {uploading && uploadProgress
              ? `${uploadProgress.done + 1}/${uploadProgress.total}...`
              : 'Images'}
            <span style={{ fontSize: '0.72rem', color: 'var(--text-muted)', fontWeight: 400 }}>JPG / PNG / WEBP — multiple</span>
            <input type="file" style={{ display: 'none' }} accept="image/*" multiple disabled={uploading}
              onChange={e => {
                if (e.target.files && e.target.files.length > 0) handleUpload(e.target.files);
                e.target.value = '';
              }}
            />
          </label>

          {/* PDF upload */}
          <label style={{
            flex: 1, display: 'flex', flexDirection: 'column', alignItems: 'center',
            justifyContent: 'center', gap: '0.4rem', padding: '1rem 0.75rem',
            border: '2px dashed rgba(239, 68, 68, 0.35)', borderRadius: '10px',
            cursor: uploading ? 'wait' : 'pointer', background: 'rgba(239, 68, 68, 0.05)',
            color: '#ef4444', fontSize: '0.82rem', fontWeight: 600, textAlign: 'center',
          }}>
            <HiOutlineDocumentText size={24} />
            {uploading && uploadProgress
              ? `${uploadProgress.done + 1}/${uploadProgress.total}...`
              : 'PDF'}
            <span style={{ fontSize: '0.72rem', color: 'var(--text-muted)', fontWeight: 400 }}>PDF Document — multiple</span>
            <input type="file" style={{ display: 'none' }} accept="application/pdf,.pdf" multiple disabled={uploading}
              onChange={e => {
                if (e.target.files && e.target.files.length > 0) handleUpload(e.target.files);
                e.target.value = '';
              }}
            />
          </label>
        </div>

        {/* Version Filter Tabs */}
        <div style={{ display: 'flex', gap: '0.4rem', marginBottom: '0.75rem', flexWrap: 'wrap', borderBottom: '1px solid var(--border-color)', paddingBottom: '0.5rem' }}>
          <button
            className={`btn btn-sm ${versionFilter === 'ALL' ? 'btn-primary' : 'btn-ghost'}`}
            onClick={() => setVersionFilter('ALL')}
            style={{ fontSize: '0.78rem', padding: '0.25rem 0.6rem' }}
          >
            All Versions ({attachments.length})
          </button>
          {availableVersions.map(v => {
            const count = attachments.filter(a => (a.version || 1) === v).length;
            const isSelected = versionFilter === v;
            return (
              <button
                key={v}
                className={`btn btn-sm ${isSelected ? 'btn-primary' : 'btn-ghost'}`}
                onClick={() => setVersionFilter(v)}
                style={{ fontSize: '0.78rem', padding: '0.25rem 0.6rem' }}
              >
                v{v}.0 {v === 1 ? '(Original)' : '(Amended)'} ({count})
              </button>
            );
          })}
        </div>

        {/* Upload progress bar */}
        {uploading && uploadProgress && (
          <div style={{ marginBottom: '0.75rem' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.78rem', color: 'var(--text-muted)', marginBottom: '4px' }}>
              <span>Uploading for v{uploadVersion}.0...</span>
              <span>{uploadProgress.done}/{uploadProgress.total}</span>
            </div>
            <div style={{ height: '4px', background: 'var(--border-color)', borderRadius: '2px', overflow: 'hidden' }}>
              <div style={{
                height: '100%',
                width: `${uploadProgress.total > 0 ? Math.round((uploadProgress.done / uploadProgress.total) * 100) : 0}%`,
                background: 'linear-gradient(90deg, #6366f1, #8b5cf6)',
                borderRadius: '2px',
                transition: 'width 0.3s ease',
              }} />
            </div>
          </div>
        )}

        {/* File list */}
        {loading ? (
          <div style={{ textAlign: 'center', padding: '2rem', color: 'var(--text-muted)' }}>{t('common.loading', 'Loading...')}</div>
        ) : filteredAttachments.length === 0 ? (
          <div style={{ textAlign: 'center', padding: '2rem', color: 'var(--text-muted)', fontSize: '0.9rem' }}>
            {versionFilter === 'ALL' ? t('workCenter.noAttachments', 'No attachments yet') : `No attachments uploaded for version v${versionFilter}.0`}
          </div>
        ) : (
          <div style={{ display: 'flex', flexDirection: 'column', gap: '0.5rem', maxHeight: '350px', overflowY: 'auto' }}>
            {filteredAttachments.map(att => {
              const isImage = att.mimeType?.startsWith('image/');
              const isPdf = att.mimeType === 'application/pdf' || /\.pdf$/i.test(att.fileName || '');
              const isExcel = att.mimeType?.includes('spreadsheet') || att.mimeType?.includes('excel') || /\.(xlsx?|csv)$/i.test(att.fileName || '');
              const sizeKB = Math.round(att.fileSize / 1024);
              const sizeLabel = sizeKB > 1024 ? `${(sizeKB / 1024).toFixed(1)} MB` : `${sizeKB} KB`;
              const attVersion = att.version || 1;

              return (
                <div key={att.id} style={{
                  display: 'flex', alignItems: 'center', gap: '0.75rem', padding: '0.6rem 0.75rem',
                  borderRadius: '8px', border: '1px solid var(--border-color)', background: 'rgba(255,255,255,0.02)',
                }}>
                  {isImage ? (
                    <img src={att.filePath} alt={att.fileName} onClick={() => viewAttachment(att.id)}
                      style={{ width: 44, height: 44, objectFit: 'cover', borderRadius: '6px', flexShrink: 0, cursor: 'pointer' }}
                    />
                  ) : (
                    <div style={{
                      width: 44, height: 44, borderRadius: '6px', flexShrink: 0, display: 'flex',
                      alignItems: 'center', justifyContent: 'center',
                      background: isPdf
                        ? 'rgba(239, 68, 68, 0.15)'
                        : isExcel
                        ? 'rgba(16, 185, 129, 0.15)'
                        : 'rgba(99, 102, 241, 0.15)',
                      color: isPdf ? '#ef4444' : isExcel ? '#10b981' : 'var(--accent-primary)',
                    }}>
                      {isPdf ? (
                        <HiOutlineDocumentText size={22} />
                      ) : isExcel ? (
                        <HiOutlineTable size={22} />
                      ) : (
                        <HiOutlinePhotograph size={22} />
                      )}
                    </div>
                  )}

                  <div style={{ flex: 1, minWidth: 0 }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '0.4rem' }}>
                      <span style={{ fontWeight: 600, fontSize: '0.85rem', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                        {att.fileName}
                      </span>
                      <span className="badge" style={{
                        fontSize: '0.65rem',
                        padding: '1px 5px',
                        fontWeight: 700,
                        background: attVersion > 1 ? 'linear-gradient(135deg, #f59e0b, #d97706)' : 'var(--border-color)',
                        color: '#fff',
                        borderRadius: '4px',
                      }}>
                        v{attVersion}.0
                      </span>
                    </div>
                    <div style={{ fontSize: '0.75rem', color: 'var(--text-muted)' }}>
                      {sizeLabel} - {new Date(att.createdAt).toLocaleDateString()}
                      {att.uploader && ` - ${att.uploader.name}`}
                    </div>
                  </div>

                  <button
                    className="btn btn-ghost btn-sm"
                    onClick={() => viewAttachment(att.id)}
                    style={{ padding: '0.3rem 0.5rem', fontSize: '0.75rem', display: 'flex', alignItems: 'center', gap: '0.3rem' }}
                    disabled={downloadingId === att.id}
                  >
                    {downloadingId === att.id ? (
                      t('common.loading', 'Loading...')
                    ) : isExcel ? (
                      <>
                        <HiOutlineDownload size={15} />
                        {t('common.download', 'Download')}
                      </>
                    ) : (
                      t('workCenter.viewFile', 'View')
                    )}
                  </button>
                  <button className="btn btn-ghost btn-sm" onClick={() => handleDelete(att.id)} style={{ padding: '0.3rem', color: '#ef4444' }} title={t('common.delete', 'Delete')}>
                    <HiOutlineTrash size={16} />
                  </button>
                </div>
              );
            })}
          </div>
        )}

        {/* Preview Lightbox — portal to body so it's not clipped by modal overflow */}
        {preview && ReactDOM.createPortal(
          <div style={{
            position: 'fixed', inset: 0, zIndex: 10000, background: 'rgba(0,0,0,0.92)',
            display: 'flex', alignItems: 'center', justifyContent: 'center', cursor: 'pointer',
          }} onClick={() => setPreview(null)}>
            <button onClick={() => setPreview(null)} style={{
              position: 'absolute', top: '1rem', right: '1rem', background: 'rgba(255,255,255,0.15)',
              border: 'none', borderRadius: '50%', width: 40, height: 40, color: '#fff',
              fontSize: '1.4rem', cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center'
            }}>
              <HiOutlineX size={22} />
            </button>
            {preview.mime?.startsWith('image/') ? (
              <img src={preview.url} alt="Preview" onClick={e => e.stopPropagation()} style={{ maxWidth: '92vw', maxHeight: '92vh', objectFit: 'contain', borderRadius: '8px' }} />
            ) : (
              <iframe src={preview.url} title="Document Preview" onClick={e => e.stopPropagation()} style={{ width: '90vw', height: '90vh', border: 'none', borderRadius: '8px', background: '#fff' }} />
            )}
          </div>,
          document.body,
        )}
      </div>
    </div>
  );
}

interface OrderExportModalProps {
  onClose: () => void;
}

function OrderExportModal({ onClose }: OrderExportModalProps) {
  const { t, i18n } = useTranslation();
  const [range, setRange] = useState<string>('next10days');
  const [startDate, setStartDate] = useState<string>('');
  const [endDate, setEndDate] = useState<string>('');
  const [dateField, setDateField] = useState<'dueDate' | 'orderDate' | 'updatedAt'>('dueDate');
  const [includeItems, setIncludeItems] = useState(false);
  const [exportStatuses, setExportStatuses] = useState(true);
  const [exporting, setExporting] = useState(false);

  const handleExport = async () => {
    setExporting(true);
    try {
      // Retrieve item comments from localStorage
      let itemComments = {};
      try {
        itemComments = JSON.parse(localStorage.getItem('trk_item_comments') || '{}');
      } catch (e) {
        console.error('Failed to parse item comments from localStorage', e);
      }

      // API call to download Excel file
      const response = await api.post(
        '/orders/export/excel',
        {
          range,
          startDate: startDate || undefined,
          endDate: endDate || undefined,
          dateField,
          itemComments,
          includeItems,
          exportStatuses,
        },
        { responseType: 'blob' }
      );

      // Create download link and trigger click
      const blob = new Blob([response.data], {
        type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      });
      const url = window.URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      const dateSuffix = startDate ? `_${startDate}_to_${endDate || 'now'}` : '';
      link.setAttribute('download', `orders_report_${range}${dateSuffix}.xlsx`);
      document.body.appendChild(link);
      link.click();
      link.parentNode?.removeChild(link);

      toast.success(t('orders.exportSuccess', 'Excel report downloaded successfully'));
      onClose();
    } catch (err: any) {
      toast.error(t('orders.exportFailed', 'Failed to export Excel report'));
    } finally {
      setExporting(false);
    }
  };

  const isDateRangeActive = range === 'completed' || range === 'in_progress' || range === 'on_hold' || range === 'on_hold_only';

  return (
    <div className="modal-overlay" onClick={onClose}>
      <div className="modal-content glass-card" style={{ maxWidth: 480 }} onClick={e => e.stopPropagation()}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '1.25rem' }}>
          <h3 style={{ margin: 0 }}>{t('orders.exportExcelTitle', 'Export Orders to Excel')}</h3>
          <button className="btn btn-ghost btn-sm" onClick={onClose}>
            <HiOutlineX size={18} />
          </button>
        </div>

        <div className="form-group" style={{ marginBottom: '1.25rem' }}>
          <label className="label" style={{ marginBottom: '0.75rem' }}>
            {t('orders.selectExportRange', 'Select orders range to export:')}
          </label>
          <div style={{ display: 'flex', flexDirection: 'column', gap: '0.65rem' }}>
            <label style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', cursor: 'pointer' }}>
              <input
                type="radio"
                name="exportRange"
                checked={range === 'next10days'}
                onChange={() => setRange('next10days')}
              />
              <span>{t('orders.rangeNext10Days', 'Next 10 Days (Active & Overdue)')}</span>
            </label>
            <label style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', cursor: 'pointer' }}>
              <input
                type="radio"
                name="exportRange"
                checked={range === 'active'}
                onChange={() => setRange('active')}
              />
              <span>{t('orders.rangeActive', 'All Active Orders (Under Process)')}</span>
            </label>
            <label style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', cursor: 'pointer' }}>
              <input
                type="radio"
                name="exportRange"
                checked={range === 'active_no_hold'}
                onChange={() => setRange('active_no_hold')}
              />
              <span>{t('orders.rangeActiveNoHold', 'Active Orders Only (Exclude On-Hold)')}</span>
            </label>
            <label style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', cursor: 'pointer' }}>
              <input
                type="radio"
                name="exportRange"
                checked={range === 'in_progress'}
                onChange={() => setRange('in_progress')}
              />
              <span>{t('orders.rangeInProgress', 'In-Progress Orders (الطلبات قيد التشغيل) 📅')}</span>
            </label>
            <label style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', cursor: 'pointer' }}>
              <input
                type="radio"
                name="exportRange"
                checked={range === 'completed'}
                onChange={() => setRange('completed')}
              />
              <span>{t('orders.rangeCompleted', 'Completed Orders (الطلبات المكتملة) 📅')}</span>
            </label>
            <label style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', cursor: 'pointer' }}>
              <input
                type="radio"
                name="exportRange"
                checked={range === 'on_hold' || range === 'on_hold_only'}
                onChange={() => setRange('on_hold')}
              />
              <span>{t('orders.rangeOnHoldOnly', 'On-Hold Orders Only (⚠️ الطلبات المتوقفة) 📅')}</span>
            </label>
            <label style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', cursor: 'pointer' }}>
              <input
                type="radio"
                name="exportRange"
                checked={range === 'all'}
                onChange={() => setRange('all')}
              />
              <span>{t('orders.rangeAll', 'All Orders (Including Completed & Cancelled)')}</span>
            </label>
          </div>

          {/* Date range filter section */}
          {isDateRangeActive && (
            <div style={{
              background: 'rgba(99, 102, 241, 0.08)',
              border: '1px solid rgba(99, 102, 241, 0.3)',
              borderRadius: '8px',
              padding: '0.75rem',
              display: 'flex',
              flexDirection: 'column',
              gap: '0.55rem',
              marginTop: '0.75rem',
            }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '4px' }}>
                <span style={{ fontSize: '0.75rem', fontWeight: 700, color: 'var(--accent-primary)' }}>
                  📅 تحديد الفترة الزمنية (Date Range Filter):
                </span>
                <div style={{ display: 'flex', gap: '4px' }}>
                  <button
                    type="button"
                    className="btn btn-ghost btn-xs"
                    style={{ fontSize: '0.68rem', padding: '1px 6px', height: '22px' }}
                    onClick={() => {
                      const now = new Date();
                      const first = new Date(now.getFullYear(), now.getMonth(), 1).toISOString().slice(0, 10);
                      const last = new Date(now.getFullYear(), now.getMonth() + 1, 0).toISOString().slice(0, 10);
                      setStartDate(first);
                      setEndDate(last);
                    }}
                  >
                    هذا الشهر
                  </button>
                  <button
                    type="button"
                    className="btn btn-ghost btn-xs"
                    style={{ fontSize: '0.68rem', padding: '1px 6px', height: '22px' }}
                    onClick={() => {
                      const now = new Date();
                      const past30 = new Date(now);
                      past30.setDate(now.getDate() - 30);
                      setStartDate(past30.toISOString().slice(0, 10));
                      setEndDate(now.toISOString().slice(0, 10));
                    }}
                  >
                    30 يوم
                  </button>
                  <button
                    type="button"
                    className="btn btn-ghost btn-xs"
                    style={{ fontSize: '0.68rem', padding: '1px 6px', height: '22px' }}
                    onClick={() => {
                      setStartDate('');
                      setEndDate('');
                    }}
                  >
                    الكل
                  </button>
                </div>
              </div>

              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0.5rem' }}>
                <div>
                  <label style={{ fontSize: '0.7rem', color: 'var(--text-muted)', display: 'block', marginBottom: '2px' }}>
                    من تاريخ (From):
                  </label>
                  <input
                    type="date"
                    className="input"
                    style={{ width: '100%', padding: '0.2rem 0.4rem', fontSize: '0.78rem', height: '30px' }}
                    value={startDate}
                    onChange={(e) => setStartDate(e.target.value)}
                  />
                </div>
                <div>
                  <label style={{ fontSize: '0.7rem', color: 'var(--text-muted)', display: 'block', marginBottom: '2px' }}>
                    إلى تاريخ (To):
                  </label>
                  <input
                    type="date"
                    className="input"
                    style={{ width: '100%', padding: '0.2rem 0.4rem', fontSize: '0.78rem', height: '30px' }}
                    value={endDate}
                    onChange={(e) => setEndDate(e.target.value)}
                  />
                </div>
              </div>

              <div>
                <label style={{ fontSize: '0.7rem', color: 'var(--text-muted)', display: 'block', marginBottom: '2px' }}>
                  تطبيق الفلترة حسب (Filter Based On):
                </label>
                <select
                  className="select"
                  style={{ width: '100%', padding: '0.2rem 0.4rem', fontSize: '0.75rem', height: '30px' }}
                  value={dateField}
                  onChange={(e) => setDateField(e.target.value as any)}
                >
                  <option value="dueDate">تاريخ التسليم (Due Date) — الافتراضي</option>
                  <option value="orderDate">تاريخ التعاقد (Order Date)</option>
                  <option value="updatedAt">تاريخ التحديث / الإنجاز (Status Update Date)</option>
                </select>
              </div>
            </div>
          )}
        </div>

        <div className="form-group" style={{ marginBottom: '1.5rem', borderTop: '1px solid var(--border-color)', paddingTop: '1rem', display: 'flex', flexDirection: 'column', gap: '0.75rem' }}>
          <label style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', cursor: 'pointer', fontWeight: 500 }}>
            <input
              type="checkbox"
              checked={includeItems}
              onChange={(e) => {
                const checked = e.target.checked;
                setIncludeItems(checked);
                if (!checked) {
                  setExportStatuses(false);
                } else {
                  setExportStatuses(true);
                }
              }}
              style={{ width: '16px', height: '16px', cursor: 'pointer' }}
            />
            <span>{t('orders.exportCollapsibleItems', 'Include collapsible items list (+/-)')}</span>
          </label>
          <label style={{
            display: 'flex',
            alignItems: 'center',
            gap: '0.5rem',
            cursor: includeItems ? 'pointer' : 'not-allowed',
            fontWeight: 500,
            paddingLeft: '1.5rem',
            opacity: includeItems ? 1 : 0.5
          }}>
            <input
              type="checkbox"
              checked={exportStatuses}
              disabled={!includeItems}
              onChange={(e) => setExportStatuses(e.target.checked)}
              style={{ width: '16px', height: '16px', cursor: includeItems ? 'pointer' : 'not-allowed' }}
            />
            <span>{t('orders.exportStatuses', 'Pre-fill item statuses from database')}</span>
          </label>
        </div>

        <div className="modal-actions" style={{ display: 'flex', justifyContent: 'flex-end', gap: '0.5rem' }}>
          <button type="button" className="btn btn-secondary btn-sm" onClick={onClose} disabled={exporting}>
            {t('common.cancel')}
          </button>
          <button type="button" className="btn btn-primary btn-sm" onClick={handleExport} disabled={exporting}>
            {exporting ? t('common.exporting', 'Exporting...') : t('orders.exportBtn', 'Export')}
          </button>
        </div>
      </div>
    </div>
  );
}

function OrderExportDeptModal({ onClose }: OrderExportModalProps) {
  const { t } = useTranslation();
  const [departments, setDepartments] = useState<any[]>([]);
  const [selectedDeptId, setSelectedDeptId] = useState<string>('');
  const [range, setRange] = useState<string>('next10days');
  const [startDate, setStartDate] = useState<string>('');
  const [endDate, setEndDate] = useState<string>('');
  const [dateField, setDateField] = useState<'dueDate' | 'orderDate' | 'updatedAt'>('dueDate');
  const [includeItems, setIncludeItems] = useState(false);
  const [exportStatuses, setExportStatuses] = useState(true);
  const [exporting, setExporting] = useState(false);
  const [loadingDepts, setLoadingDepts] = useState(true);

  useEffect(() => {
    async function fetchDepartments() {
      try {
        const response = await api.get('/departments');
        setDepartments(response.data);
        if (response.data.length > 0) {
          setSelectedDeptId(response.data[0].id);
        }
      } catch (err) {
        toast.error(t('orders.failedToLoadDepts', 'Failed to load departments'));
      } finally {
        setLoadingDepts(false);
      }
    }
    fetchDepartments();
  }, [t]);

  const handleExport = async () => {
    if (!selectedDeptId) {
      toast.error(t('orders.pleaseSelectDept', 'Please select a department'));
      return;
    }
    setExporting(true);
    try {
      let itemComments = {};
      try {
        itemComments = JSON.parse(localStorage.getItem('trk_item_comments') || '{}');
      } catch (e) {
        console.error('Failed to parse item comments from localStorage', e);
      }

      const response = await api.post(
        '/orders/export/excel',
        {
          range,
          departmentId: selectedDeptId,
          startDate: startDate || undefined,
          endDate: endDate || undefined,
          dateField,
          itemComments,
          includeItems,
          exportStatuses,
        },
        { responseType: 'blob' }
      );

      const chosenDept = departments.find(d => d.id === selectedDeptId);
      const deptName = chosenDept ? (chosenDept.nameAr || chosenDept.name) : 'dept';
      const dateSuffix = startDate ? `_${startDate}_to_${endDate || 'now'}` : '';

      const blob = new Blob([response.data], {
        type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      });
      const url = window.URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.setAttribute('download', `orders_report_${deptName}_${range}${dateSuffix}.xlsx`);
      document.body.appendChild(link);
      link.click();
      link.parentNode?.removeChild(link);

      toast.success(t('orders.exportSuccess', 'Excel report downloaded successfully'));
      onClose();
    } catch (err: any) {
      toast.error(t('orders.exportFailed', 'Failed to export Excel report'));
    } finally {
      setExporting(false);
    }
  };

  const isDateRangeActive = range === 'completed' || range === 'in_progress' || range === 'on_hold' || range === 'on_hold_only';

  return (
    <div className="modal-overlay" onClick={onClose}>
      <div className="modal-content glass-card" style={{ maxWidth: 480 }} onClick={e => e.stopPropagation()}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '1.25rem' }}>
          <h3 style={{ margin: 0 }}>{t('orders.exportDeptExcelTitle', 'Export Orders by Department')}</h3>
          <button className="btn btn-ghost btn-sm" onClick={onClose}>
            <HiOutlineX size={18} />
          </button>
        </div>

        <div className="form-group" style={{ marginBottom: '1.25rem' }}>
          <label className="label" style={{ marginBottom: '0.5rem' }}>
            {t('orders.selectDepartment', 'Select Department:')}
          </label>
          {loadingDepts ? (
            <div style={{ padding: '0.5rem 0', color: '#888' }}>{t('common.loading', 'Loading...')}</div>
          ) : (
            <select
              className="select"
              style={{ width: '100%', padding: '0.5rem', borderRadius: '6px' }}
              value={selectedDeptId}
              onChange={(e) => setSelectedDeptId(e.target.value)}
            >
              {departments.map((dept) => (
                <option key={dept.id} value={dept.id}>
                  {dept.nameAr || dept.name}
                </option>
              ))}
            </select>
          )}
        </div>

        <div className="form-group" style={{ marginBottom: '1.25rem' }}>
          <label className="label" style={{ marginBottom: '0.75rem' }}>
            {t('orders.selectExportRange', 'Select orders range to export:')}
          </label>
          <div style={{ display: 'flex', flexDirection: 'column', gap: '0.65rem' }}>
            <label style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', cursor: 'pointer' }}>
              <input
                type="radio"
                name="exportRangeDept"
                checked={range === 'next10days'}
                onChange={() => setRange('next10days')}
              />
              <span>{t('orders.rangeNext10Days', 'Next 10 Days (Active & Overdue)')}</span>
            </label>
            <label style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', cursor: 'pointer' }}>
              <input
                type="radio"
                name="exportRangeDept"
                checked={range === 'active'}
                onChange={() => setRange('active')}
              />
              <span>{t('orders.rangeActive', 'All Active Orders (Under Process)')}</span>
            </label>
            <label style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', cursor: 'pointer' }}>
              <input
                type="radio"
                name="exportRangeDept"
                checked={range === 'active_no_hold'}
                onChange={() => setRange('active_no_hold')}
              />
              <span>{t('orders.rangeActiveNoHold', 'Active Orders Only (Exclude On-Hold)')}</span>
            </label>
            <label style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', cursor: 'pointer' }}>
              <input
                type="radio"
                name="exportRangeDept"
                checked={range === 'in_progress'}
                onChange={() => setRange('in_progress')}
              />
              <span>{t('orders.rangeInProgress', 'In-Progress Orders (الطلبات قيد التشغيل) 📅')}</span>
            </label>
            <label style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', cursor: 'pointer' }}>
              <input
                type="radio"
                name="exportRangeDept"
                checked={range === 'completed'}
                onChange={() => setRange('completed')}
              />
              <span>{t('orders.rangeCompleted', 'Completed Orders (الطلبات المكتملة) 📅')}</span>
            </label>
            <label style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', cursor: 'pointer' }}>
              <input
                type="radio"
                name="exportRangeDept"
                checked={range === 'on_hold' || range === 'on_hold_only'}
                onChange={() => setRange('on_hold')}
              />
              <span>{t('orders.rangeOnHoldOnly', 'On-Hold Orders Only (⚠️ الطلبات المتوقفة) 📅')}</span>
            </label>
            <label style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', cursor: 'pointer' }}>
              <input
                type="radio"
                name="exportRangeDept"
                checked={range === 'all'}
                onChange={() => setRange('all')}
              />
              <span>{t('orders.rangeAll', 'All Orders (Including Completed & Cancelled)')}</span>
            </label>
          </div>

          {/* Date range filter section */}
          {isDateRangeActive && (
            <div style={{
              background: 'rgba(99, 102, 241, 0.08)',
              border: '1px solid rgba(99, 102, 241, 0.3)',
              borderRadius: '8px',
              padding: '0.75rem',
              display: 'flex',
              flexDirection: 'column',
              gap: '0.55rem',
              marginTop: '0.75rem',
            }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '4px' }}>
                <span style={{ fontSize: '0.75rem', fontWeight: 700, color: 'var(--accent-primary)' }}>
                  📅 تحديد الفترة الزمنية (Date Range Filter):
                </span>
                <div style={{ display: 'flex', gap: '4px' }}>
                  <button
                    type="button"
                    className="btn btn-ghost btn-xs"
                    style={{ fontSize: '0.68rem', padding: '1px 6px', height: '22px' }}
                    onClick={() => {
                      const now = new Date();
                      const first = new Date(now.getFullYear(), now.getMonth(), 1).toISOString().slice(0, 10);
                      const last = new Date(now.getFullYear(), now.getMonth() + 1, 0).toISOString().slice(0, 10);
                      setStartDate(first);
                      setEndDate(last);
                    }}
                  >
                    هذا الشهر
                  </button>
                  <button
                    type="button"
                    className="btn btn-ghost btn-xs"
                    style={{ fontSize: '0.68rem', padding: '1px 6px', height: '22px' }}
                    onClick={() => {
                      const now = new Date();
                      const past30 = new Date(now);
                      past30.setDate(now.getDate() - 30);
                      setStartDate(past30.toISOString().slice(0, 10));
                      setEndDate(now.toISOString().slice(0, 10));
                    }}
                  >
                    30 يوم
                  </button>
                  <button
                    type="button"
                    className="btn btn-ghost btn-xs"
                    style={{ fontSize: '0.68rem', padding: '1px 6px', height: '22px' }}
                    onClick={() => {
                      setStartDate('');
                      setEndDate('');
                    }}
                  >
                    الكل
                  </button>
                </div>
              </div>

              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0.5rem' }}>
                <div>
                  <label style={{ fontSize: '0.7rem', color: 'var(--text-muted)', display: 'block', marginBottom: '2px' }}>
                    من تاريخ (From):
                  </label>
                  <input
                    type="date"
                    className="input"
                    style={{ width: '100%', padding: '0.2rem 0.4rem', fontSize: '0.78rem', height: '30px' }}
                    value={startDate}
                    onChange={(e) => setStartDate(e.target.value)}
                  />
                </div>
                <div>
                  <label style={{ fontSize: '0.7rem', color: 'var(--text-muted)', display: 'block', marginBottom: '2px' }}>
                    إلى تاريخ (To):
                  </label>
                  <input
                    type="date"
                    className="input"
                    style={{ width: '100%', padding: '0.2rem 0.4rem', fontSize: '0.78rem', height: '30px' }}
                    value={endDate}
                    onChange={(e) => setEndDate(e.target.value)}
                  />
                </div>
              </div>

              <div>
                <label style={{ fontSize: '0.7rem', color: 'var(--text-muted)', display: 'block', marginBottom: '2px' }}>
                  تطبيق الفلترة حسب (Filter Based On):
                </label>
                <select
                  className="select"
                  style={{ width: '100%', padding: '0.2rem 0.4rem', fontSize: '0.75rem', height: '30px' }}
                  value={dateField}
                  onChange={(e) => setDateField(e.target.value as any)}
                >
                  <option value="dueDate">تاريخ التسليم (Due Date) — الافتراضي</option>
                  <option value="orderDate">تاريخ التعاقد (Order Date)</option>
                  <option value="updatedAt">تاريخ التحديث / الإنجاز (Status Update Date)</option>
                </select>
              </div>
            </div>
          )}
        </div>

        <div className="form-group" style={{ marginBottom: '1.5rem', borderTop: '1px solid var(--border-color)', paddingTop: '1rem', display: 'flex', flexDirection: 'column', gap: '0.75rem' }}>
          <label style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', cursor: 'pointer', fontWeight: 500 }}>
            <input
              type="checkbox"
              checked={includeItems}
              onChange={(e) => {
                const checked = e.target.checked;
                setIncludeItems(checked);
                if (!checked) {
                  setExportStatuses(false);
                } else {
                  setExportStatuses(true);
                }
              }}
              style={{ width: '16px', height: '16px', cursor: 'pointer' }}
            />
            <span>{t('orders.exportCollapsibleItems', 'Include collapsible items list (+/-)')}</span>
          </label>
          <label style={{
            display: 'flex',
            alignItems: 'center',
            gap: '0.5rem',
            cursor: includeItems ? 'pointer' : 'not-allowed',
            fontWeight: 500,
            paddingLeft: '1.5rem',
            opacity: includeItems ? 1 : 0.5
          }}>
            <input
              type="checkbox"
              checked={exportStatuses}
              disabled={!includeItems}
              onChange={(e) => setExportStatuses(e.target.checked)}
              style={{ width: '16px', height: '16px', cursor: includeItems ? 'pointer' : 'not-allowed' }}
            />
            <span>{t('orders.exportStatuses', 'Pre-fill item statuses from database')}</span>
          </label>
        </div>

        <div className="modal-actions" style={{ display: 'flex', justifyContent: 'flex-end', gap: '0.5rem' }}>
          <button type="button" className="btn btn-secondary btn-sm" onClick={onClose} disabled={exporting}>
            {t('common.cancel')}
          </button>
          <button type="button" className="btn btn-primary btn-sm" onClick={handleExport} disabled={exporting || loadingDepts}>
            {exporting ? t('common.exporting', 'Exporting...') : t('orders.exportBtn', 'Export')}
          </button>
        </div>
      </div>
    </div>
  );
}
