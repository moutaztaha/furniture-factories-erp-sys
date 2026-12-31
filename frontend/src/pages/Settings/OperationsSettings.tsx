import { useEffect, useState } from 'react';
import toast from 'react-hot-toast';
import api from '../../api/client';
import { useRuntimeSettingsStore, DEFAULT_DELAY_REASONS } from '../../store/runtimeSettingsStore';
import { useAuthStore } from '../../store/authStore';
import './OperationsSettings.css';

interface SettingsPayload {
  operations: {
    acknowledgements: {
      firstStepRequired: boolean;
      woodRouteRequiresEveryStep: boolean;
      nonWoodIntermediateAutoAcknowledge: boolean;
    };
    excelMapping?: {
      orderNumber: string;
      clientName: string;
      salesRep: string;
      quoteNumber: string;
      workOrderDate: string;
      deliveryDate: string;
      qtyColumn: string;
    };
    sheetWastePolicy?: 'CHARGE_FULL_SHEET' | 'POOL_BY_COLOR_WITHIN_ORDER';
    edgeBandTrimCmPerSide?: number;
    excelStatusDropdowns?: {
      woodPanels?: string[];
      carpentry?: string[];
      upholstery?: string[];
      metal?: string[];
    };
    delayReasons?: string[];
  };
  notifications: {
    pushEnabled: boolean;
    chatEnabled: boolean;
    alertBroadcastEnabled: boolean;
  };
  regional: {
    currency: string;
  };
}

interface ClientLibraryEntry {
  id: string;
  value: string;
}

interface PaginatedResponse<T> {
  data: T[];
  meta: { total: number; page: number; limit: number; totalPages: number };
}

interface ItemLibraryEntry {
  id: string;
  itemCode: string;
  normalizedName: string;
  normalizedNameAr?: string | null;
  productType: string;
  category: string;
  _count?: { items: number; variants: number };
}

interface Department {
  id: string;
  name: string;
  nameAr: string;
  type: string;
  description?: string | null;
  _count?: { users: number; workflowSteps: number };
}

const DEPARTMENT_TYPES = [
  'WOOD_PANELS',
  'CARPENTRY',
  'UPHOLSTERY',
  'METAL_FABRICATION',
  'METAL_PAINTING',
  'WOOD_PAINTING',
  'WAREHOUSE',
  'FINISHED_PRODUCT',
  'PURCHASING',
] as const;

const DEPT_TYPE_LABEL: Record<string, string> = {
  WOOD_PANELS: 'Wood Panels',
  CARPENTRY: 'Carpentry',
  UPHOLSTERY: 'Upholstery',
  METAL_FABRICATION: 'Metal Fabrication',
  METAL_PAINTING: 'Metal Painting',
  WOOD_PAINTING: 'Wood Painting',
  WAREHOUSE: 'Warehouse',
  FINISHED_PRODUCT: 'Finished Product',
  PURCHASING: 'Purchasing',
};

const DEPT_TYPE_COLOR: Record<string, string> = {
  WOOD_PANELS: '#55a630',
  CARPENTRY: '#55a630',
  UPHOLSTERY: '#f4845f',
  METAL_FABRICATION: '#4895ef',
  METAL_PAINTING: '#e040fb',
  WOOD_PAINTING: '#e040fb',
  WAREHOUSE: '#eab308',
  FINISHED_PRODUCT: '#10b981',
  PURCHASING: '#db2777',
};

const DEFAULT_SETTINGS: SettingsPayload = {
  operations: {
    acknowledgements: {
      firstStepRequired: true,
      woodRouteRequiresEveryStep: true,
      nonWoodIntermediateAutoAcknowledge: true,
    },
    delayReasons: DEFAULT_DELAY_REASONS,
  },
  notifications: {
    pushEnabled: true,
    chatEnabled: true,
    alertBroadcastEnabled: true,
  },
  regional: {
    currency: 'SAR',
  },
};

function SettingToggle({
  title,
  description,
  checked,
  onChange,
}: {
  title: string;
  description: string;
  checked: boolean;
  onChange: (next: boolean) => void;
}) {
  return (
    <label className="ops-setting-row">
      <div className="ops-setting-copy">
        <div className="ops-setting-title">{title}</div>
        <div className="ops-setting-description">{description}</div>
      </div>
      <span className={`ops-switch ${checked ? 'ops-switch-on' : ''}`}>
        <input
          type="checkbox"
          checked={checked}
          onChange={(e) => onChange(e.target.checked)}
        />
        <span className="ops-switch-track">
          <span className="ops-switch-thumb" />
        </span>
      </span>
    </label>
  );
}

export default function OperationsSettingsPage() {
  const { user } = useAuthStore();
  const isAdmin = user?.role === 'ADMIN';
  const [settings, setSettings] = useState<SettingsPayload>(DEFAULT_SETTINGS);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [clientQuery, setClientQuery] = useState('');
  const [clientLibrary, setClientLibrary] = useState<ClientLibraryEntry[]>([]);
  const [clientMeta, setClientMeta] = useState({ total: 0, page: 1, limit: 10, totalPages: 1 });
  const [clientDraft, setClientDraft] = useState('');
  const [editingClientId, setEditingClientId] = useState<string | null>(null);
  const [editingClientValue, setEditingClientValue] = useState('');
  const [itemQuery, setItemQuery] = useState('');
  const [itemLibrary, setItemLibrary] = useState<ItemLibraryEntry[]>([]);
  const [itemMeta, setItemMeta] = useState({ total: 0, page: 1, limit: 10, totalPages: 1 });
  const [itemDraft, setItemDraft] = useState({
    itemCode: '',
    normalizedName: '',
    normalizedNameAr: '',
    productType: '',
    category: '',
  });
  const [editingItemId, setEditingItemId] = useState<string | null>(null);
  const [editingItemDraft, setEditingItemDraft] = useState({
    itemCode: '',
    normalizedName: '',
    normalizedNameAr: '',
    productType: '',
    category: '',
  });
  const [resetModalOpen, setResetModalOpen] = useState(false);
  const [resetConfirmText, setResetConfirmText] = useState('');
  const [resettingImportData, setResettingImportData] = useState(false);
  const [newDelayReason, setNewDelayReason] = useState('');
  const refreshRuntimeSettings = useRuntimeSettingsStore((state) => state.fetchSettings);

  // ── Departments state ──────────────────────────────────────────────────────
  const [departments, setDepartments] = useState<Department[]>([]);
  const [deptDraft, setDeptDraft] = useState({ name: '', nameAr: '', type: 'CARPENTRY', description: '' });
  const [editingDeptId, setEditingDeptId] = useState<string | null>(null);
  const [editingDeptDraft, setEditingDeptDraft] = useState({ name: '', nameAr: '', type: 'CARPENTRY', description: '' });
  const [savingDept, setSavingDept] = useState(false);
  const [deletingDeptId, setDeletingDeptId] = useState<string | null>(null);

  useEffect(() => {
    api.get('/settings/operations')
      .then((response) => {
        setSettings(response.data);
      })
      .catch(() => {
        toast.error('Failed to load operations settings');
      })
      .finally(() => {
        setLoading(false);
      });
    loadDepartments();
  }, []);

  useEffect(() => {
    loadClientLibrary(clientMeta.page);
  }, [clientQuery, clientMeta.page]);

  useEffect(() => {
    loadItemLibrary(itemMeta.page);
  }, [itemQuery, itemMeta.page]);

  useEffect(() => {
    setClientMeta((current) => ({ ...current, page: 1 }));
  }, [clientQuery]);

  useEffect(() => {
    setItemMeta((current) => ({ ...current, page: 1 }));
  }, [itemQuery]);

  const updateAck = (field: keyof SettingsPayload['operations']['acknowledgements'], value: boolean) => {
    setSettings((current) => ({
      ...current,
      operations: {
        ...current.operations,
        acknowledgements: {
          ...current.operations.acknowledgements,
          [field]: value,
        },
      },
    }));
  };

  const updateNotifications = (field: keyof SettingsPayload['notifications'], value: boolean) => {
    setSettings((current) => ({
      ...current,
      notifications: {
        ...current.notifications,
        [field]: value,
      },
    }));
  };

  const updateRegional = (field: keyof SettingsPayload['regional'], value: string) => {
    setSettings((current) => ({
      ...current,
      regional: {
        ...current.regional,
        [field]: value,
      },
    }));
  };

  // ── Department CRUD ──────────────────────────────────────────────────────
  const loadDepartments = async () => {
    try {
      const res = await api.get('/departments');
      setDepartments(res.data || []);
    } catch {
      toast.error('Failed to load departments');
    }
  };

  const saveDepartment = async () => {
    if (!deptDraft.name.trim()) { toast.error('Department name is required'); return; }
    setSavingDept(true);
    try {
      await api.post('/departments', {
        name: deptDraft.name.trim(),
        nameAr: deptDraft.nameAr.trim(),
        type: deptDraft.type,
        description: deptDraft.description.trim() || null,
      });
      toast.success('Department created');
      setDeptDraft({ name: '', nameAr: '', type: 'CARPENTRY', description: '' });
      await loadDepartments();
    } catch (e: any) {
      toast.error(e.response?.data?.message || 'Failed to create department');
    } finally {
      setSavingDept(false);
    }
  };

  const saveEditDepartment = async (id: string) => {
    if (!editingDeptDraft.name.trim()) { toast.error('Department name is required'); return; }
    setSavingDept(true);
    try {
      await api.put(`/departments/${id}`, {
        name: editingDeptDraft.name.trim(),
        nameAr: editingDeptDraft.nameAr.trim(),
        type: editingDeptDraft.type,
        description: editingDeptDraft.description.trim() || null,
      });
      toast.success('Department updated');
      setEditingDeptId(null);
      await loadDepartments();
    } catch (e: any) {
      toast.error(e.response?.data?.message || 'Failed to update department');
    } finally {
      setSavingDept(false);
    }
  };

  const deleteDepartment = async (id: string, name: string) => {
    if (!confirm(`Delete department "${name}"? This cannot be undone.`)) return;
    setDeletingDeptId(id);
    try {
      await api.delete(`/departments/${id}`);
      toast.success('Department deleted');
      if (editingDeptId === id) setEditingDeptId(null);
      await loadDepartments();
    } catch (e: any) {
      toast.error(e.response?.data?.message || 'Failed to delete department');
    } finally {
      setDeletingDeptId(null);
    }
  };

  const handleSave = async () => {
    setSaving(true);
    try {
      const response = await api.put('/settings/operations', settings);
      setSettings(response.data);
      await refreshRuntimeSettings();
      toast.success('Operations settings updated');
    } catch (error: any) {
      toast.error(error.response?.data?.message || 'Failed to save settings');
    } finally {
      setSaving(false);
    }
  };

  const handleAddDelayReason = () => {
    const trimmed = newDelayReason.trim();
    if (!trimmed) return;
    const currentList = settings.operations.delayReasons || [...DEFAULT_DELAY_REASONS];
    if (currentList.includes(trimmed)) {
      toast.error('هذا السبب موجود بالفعل في القائمة');
      return;
    }
    setSettings((prev) => ({
      ...prev,
      operations: {
        ...prev.operations,
        delayReasons: [...currentList, trimmed],
      },
    }));
    setNewDelayReason('');
    toast.success('تمت إضافة السبب، اضغط "Save Settings" لحفظ التغييرات');
  };

  const handleRemoveDelayReason = (indexToRemove: number) => {
    const currentList = settings.operations.delayReasons || [...DEFAULT_DELAY_REASONS];
    const updated = currentList.filter((_, idx) => idx !== indexToRemove);
    setSettings((prev) => ({
      ...prev,
      operations: {
        ...prev.operations,
        delayReasons: updated,
      },
    }));
  };

  const loadClientLibrary = async (page = 1) => {
    try {
      const response = await api.get<PaginatedResponse<ClientLibraryEntry>>('/settings/client-library', {
        params: { q: clientQuery || undefined, page, limit: clientMeta.limit },
      });
      setClientLibrary(response.data.data || []);
      setClientMeta(response.data.meta);
    } catch {
      toast.error('Failed to load client library');
    }
  };

  const loadItemLibrary = async (page = 1) => {
    try {
      const response = await api.get<PaginatedResponse<ItemLibraryEntry>>('/settings/item-library', {
        params: { q: itemQuery || undefined, page, limit: itemMeta.limit },
      });
      setItemLibrary(response.data.data || []);
      setItemMeta(response.data.meta);
    } catch {
      toast.error('Failed to load item library');
    }
  };

  const saveClientLibraryEntry = async () => {
    const value = clientDraft.trim();
    if (!value) return;
    try {
      await api.post('/settings/client-library', { value });
      toast.success('Client name added');
      setClientDraft('');
      await loadClientLibrary(clientMeta.page);
    } catch (error: any) {
      toast.error(error.response?.data?.message || 'Failed to save client name');
    }
  };

  const saveClientInline = async (id: string) => {
    const value = editingClientValue.trim();
    if (!value) return;
    try {
      await api.put(`/settings/client-library/${id}`, { value });
      toast.success('Client name updated');
      setEditingClientId(null);
      setEditingClientValue('');
      await loadClientLibrary(clientMeta.page);
    } catch (error: any) {
      toast.error(error.response?.data?.message || 'Failed to save client name');
    }
  };

  const deleteClientLibraryEntry = async (id: string) => {
    if (!confirm('Delete this client name?')) return;
    try {
      await api.delete(`/settings/client-library/${id}`);
      toast.success('Client name deleted');
      if (editingClientId === id) {
        setEditingClientId(null);
        setEditingClientValue('');
      }
      await loadClientLibrary(clientMeta.page);
    } catch (error: any) {
      toast.error(error.response?.data?.message || 'Failed to delete client name');
    }
  };

  const saveItemLibraryEntry = async () => {
    if (!itemDraft.itemCode.trim() || !itemDraft.normalizedName.trim() || !itemDraft.productType.trim() || !itemDraft.category.trim()) {
      toast.error('All item library fields are required');
      return;
    }

    try {
      await api.post('/settings/item-library', itemDraft);
      toast.success('Item library entry added');
      setItemDraft({ itemCode: '', normalizedName: '', normalizedNameAr: '', productType: '', category: '' });
      await loadItemLibrary(itemMeta.page);
    } catch (error: any) {
      toast.error(error.response?.data?.message || 'Failed to save item library entry');
    }
  };

  const saveItemInline = async (id: string) => {
    if (!editingItemDraft.itemCode.trim() || !editingItemDraft.normalizedName.trim() || !editingItemDraft.productType.trim() || !editingItemDraft.category.trim()) {
      toast.error('All item library fields are required');
      return;
    }

    try {
      await api.put(`/settings/item-library/${id}`, editingItemDraft);
      toast.success('Item library entry updated');
      setEditingItemId(null);
      setEditingItemDraft({ itemCode: '', normalizedName: '', normalizedNameAr: '', productType: '', category: '' });
      await loadItemLibrary(itemMeta.page);
    } catch (error: any) {
      toast.error(error.response?.data?.message || 'Failed to save item library entry');
    }
  };

  const deleteItemLibraryEntry = async (id: string) => {
    if (!confirm('Delete this item library entry?')) return;
    try {
      await api.delete(`/settings/item-library/${id}`);
      toast.success('Item library entry deleted');
      if (editingItemId === id) {
        setEditingItemId(null);
        setEditingItemDraft({ itemCode: '', normalizedName: '', normalizedNameAr: '', productType: '', category: '' });
      }
      await loadItemLibrary(itemMeta.page);
    } catch (error: any) {
      toast.error(error.response?.data?.message || 'Failed to delete item library entry');
    }
  };

  const runResetImportData = async () => {
    if (resetConfirmText.trim().toUpperCase() !== 'RESET_IMPORT_DATA') return;
    setResettingImportData(true);
    try {
      const { data } = await api.post('/settings/reset-import-data', { confirmText: resetConfirmText.trim() });
      toast.success(`Import data cleared. ${data.items} items, ${data.itemLibraryEntries} item codes, ${data.clientNames} client names deleted.`);
      setResetModalOpen(false);
      setResetConfirmText('');
      setItemDraft({ itemCode: '', normalizedName: '', normalizedNameAr: '', productType: '', category: '' });
      setClientDraft('');
      setEditingClientId(null);
      setEditingClientValue('');
      setEditingItemId(null);
      setEditingItemDraft({ itemCode: '', normalizedName: '', normalizedNameAr: '', productType: '', category: '' });
      await Promise.all([loadClientLibrary(1), loadItemLibrary(1)]);
      setClientMeta((current) => ({ ...current, page: 1 }));
      setItemMeta((current) => ({ ...current, page: 1 }));
    } catch (error: any) {
      toast.error(error.response?.data?.message || 'Failed to reset import data');
    } finally {
      setResettingImportData(false);
    }
  };

  const normalizedClientDraft = clientDraft.trim().toLowerCase();
  const clientDuplicate = clientLibrary.some((entry) =>
    entry.value.trim().toLowerCase() === normalizedClientDraft && entry.id !== editingClientId,
  );
  const clientValidation = !clientDraft.trim()
    ? { tone: 'muted', label: 'Required' }
    : clientDuplicate
      ? { tone: 'danger', label: 'Duplicate' }
      : { tone: 'success', label: 'Ready' };

  const normalizedEditingClient = editingClientValue.trim().toLowerCase();
  const editingClientDuplicate = clientLibrary.some((entry) =>
    entry.value.trim().toLowerCase() === normalizedEditingClient && entry.id !== editingClientId,
  );
  const editingClientValidation = !editingClientValue.trim()
    ? { tone: 'muted', label: 'Required' }
    : editingClientDuplicate
      ? { tone: 'danger', label: 'Duplicate' }
      : { tone: 'success', label: 'Ready' };

  const normalizedItemCode = itemDraft.itemCode.trim().toLowerCase();
  const normalizedItemName = itemDraft.normalizedName.trim().toLowerCase();
  const itemCodeDuplicate = itemLibrary.some((entry) =>
    entry.itemCode.trim().toLowerCase() === normalizedItemCode && entry.id !== editingItemId,
  );
  const itemNameDuplicate = itemLibrary.some((entry) =>
    entry.normalizedName.trim().toLowerCase() === normalizedItemName && entry.id !== editingItemId,
  );
  const itemMissingFields = !itemDraft.itemCode.trim() || !itemDraft.normalizedName.trim() || !itemDraft.productType.trim() || !itemDraft.category.trim();
  const itemValidation = itemMissingFields
    ? { tone: 'muted', label: 'Required fields missing' }
    : itemCodeDuplicate
      ? { tone: 'danger', label: 'Duplicate code' }
      : itemNameDuplicate
        ? { tone: 'warning', label: 'Name already exists' }
        : { tone: 'success', label: 'Ready' };

  const inlineItemCodeDuplicate = itemLibrary.some((entry) =>
    entry.itemCode.trim().toLowerCase() === editingItemDraft.itemCode.trim().toLowerCase() && entry.id !== editingItemId,
  );
  const inlineItemNameDuplicate = itemLibrary.some((entry) =>
    entry.normalizedName.trim().toLowerCase() === editingItemDraft.normalizedName.trim().toLowerCase() && entry.id !== editingItemId,
  );
  const inlineItemMissingFields = !editingItemDraft.itemCode.trim() || !editingItemDraft.normalizedName.trim() || !editingItemDraft.productType.trim() || !editingItemDraft.category.trim();
  const inlineItemValidation = inlineItemMissingFields
    ? { tone: 'muted', label: 'Required fields missing' }
    : inlineItemCodeDuplicate
      ? { tone: 'danger', label: 'Duplicate code' }
      : inlineItemNameDuplicate
        ? { tone: 'warning', label: 'Name already exists' }
        : { tone: 'success', label: 'Ready' };

  if (loading) {
    return <div className="text-center text-muted mt-4 animate-pulse">Loading operations settings...</div>;
  }

  return (
    <div className="ops-page animate-fade-in">
      <div className="page-header">
        <div>
          <h1>Operations Settings</h1>
          <p className="text-muted">Control acknowledgment behavior and tenant-wide notification policy without changing code.</p>
        </div>
      </div>

      <div className="ops-grid">
        <section className="glass-card ops-card">
          <div className="ops-card-header">
            <h2>Acknowledgment Policy</h2>
            <p className="text-muted">These rules affect how new work becomes ready across routes and departments.</p>
          </div>

          <div className="ops-setting-list">
            <SettingToggle
              title="Require acknowledgment on the first visible step"
              description="When enabled, the first step in every route appears as WAIT_TO_PROCESS and must be received before status updates begin."
              checked={settings.operations.acknowledgements.firstStepRequired}
              onChange={(next) => updateAck('firstStepRequired', next)}
            />
            <SettingToggle
              title="Require acknowledgment for every wood handoff"
              description="Keeps wood route transitions explicit between machines or sections instead of auto-readying the next step."
              checked={settings.operations.acknowledgements.woodRouteRequiresEveryStep}
              onChange={(next) => updateAck('woodRouteRequiresEveryStep', next)}
            />
            <SettingToggle
              title="Auto-acknowledge intermediate non-wood steps"
              description="Makes later metal, upholstery, and other non-wood steps immediately ready so operators can go straight to STARTED, HOLD, or FINISHED."
              checked={settings.operations.acknowledgements.nonWoodIntermediateAutoAcknowledge}
              onChange={(next) => updateAck('nonWoodIntermediateAutoAcknowledge', next)}
            />
          </div>
        </section>

        {/* ── Excel Import Cell Mapping ─────────────────────────────────── */}
        <section className="glass-card ops-card">
          <div className="ops-card-header">
            <h2>📊 Excel Import Cell Mapping</h2>
            <p className="text-muted">Define which Excel cells contain order metadata. Use cell references like "O5", "G5", "L" (column only for item QTY).</p>
          </div>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))', gap: '12px', padding: '16px' }}>
            {([
              ['orderNumber', 'Order Number', 'e.g. O5'],
              ['clientName', 'Client Name', 'e.g. G5'],
              ['salesRep', 'Sales Rep', 'e.g. K5'],
              ['quoteNumber', 'Quote Number', 'e.g. F7'],
              ['workOrderDate', 'Work Order Date', 'e.g. O7'],
              ['deliveryDate', 'Delivery Date', 'e.g. C7'],
              ['qtyColumn', 'QTY Column', 'e.g. L'],
            ] as const).map(([key, label, placeholder]) => (
              <div key={key}>
                <label style={{ display: 'block', fontSize: '0.75rem', fontWeight: 600, marginBottom: '4px', color: 'var(--text-muted)' }}>{label}</label>
                <input
                  className="input"
                  value={settings.operations.excelMapping?.[key] || ''}
                  onChange={(e) => {
                    const val = e.target.value.toUpperCase();
                    setSettings(prev => ({
                      ...prev,
                      operations: {
                        ...prev.operations,
                        excelMapping: {
                          orderNumber: prev.operations.excelMapping?.orderNumber || '',
                          clientName: prev.operations.excelMapping?.clientName || '',
                          salesRep: prev.operations.excelMapping?.salesRep || '',
                          quoteNumber: prev.operations.excelMapping?.quoteNumber || '',
                          workOrderDate: prev.operations.excelMapping?.workOrderDate || '',
                          deliveryDate: prev.operations.excelMapping?.deliveryDate || '',
                          qtyColumn: prev.operations.excelMapping?.qtyColumn || '',
                          [key]: val,
                        },
                      },
                    }));
                  }}
                  placeholder={placeholder}
                  style={{ fontSize: '0.85rem', fontFamily: 'monospace', textTransform: 'uppercase' }}
                />
              </div>
            ))}
          </div>
          <div style={{ padding: '0 16px 16px', fontSize: '0.72rem', color: 'var(--text-muted)' }}>
            💡 Leave empty to use auto-detection (label scanning). Cell references are like Excel: A=col 1, B=col 2, ... O=col 15. Row numbers are 1-based.
          </div>
        </section>

        {/* ── Sheet Costing Policy (parametric-bom-cost spec §6) ─────────── */}
        <section className="glass-card ops-card">
          <div className="ops-card-header">
            <h2>📐 Sheet Costing Policy</h2>
            <p className="text-muted">
              Controls how PCO line costs round up sheets when a quote uses the same color/material across multiple cabinets.
            </p>
          </div>
          <div style={{ padding: '16px', display: 'grid', gridTemplateColumns: '1fr', gap: '14px' }}>
            <div>
              <label style={{ display: 'block', fontSize: '0.78rem', fontWeight: 600, marginBottom: '6px' }}>
                Default sheet pooling policy
              </label>
              <select
                className="input"
                value={settings.operations.sheetWastePolicy ?? 'CHARGE_FULL_SHEET'}
                onChange={(e) =>
                  setSettings((prev) => ({
                    ...prev,
                    operations: {
                      ...prev.operations,
                      sheetWastePolicy: e.target.value as 'CHARGE_FULL_SHEET' | 'POOL_BY_COLOR_WITHIN_ORDER',
                    },
                  }))
                }
                style={{ maxWidth: '420px' }}
              >
                <option value="CHARGE_FULL_SHEET">
                  Charge full sheet per BOM line (legacy)
                </option>
                <option value="POOL_BY_COLOR_WITHIN_ORDER">
                  Pool by color within the order (recommended)
                </option>
              </select>
              <div style={{ fontSize: '0.72rem', color: 'var(--text-muted)', marginTop: '6px' }}>
                {settings.operations.sheetWastePolicy === 'POOL_BY_COLOR_WITHIN_ORDER'
                  ? 'Lines using the same materialId share a sheet pool across the quote. Half-sheet leftovers are split proportionally — fairer pricing.'
                  : 'Each BOM row rounds up its own sheets. Simple but can over-quote when the same color is reused across cabinets.'}
              </div>
            </div>
            <div>
              <label style={{ display: 'block', fontSize: '0.78rem', fontWeight: 600, marginBottom: '6px' }}>
                Edge-band trim allowance (cm per edged side)
              </label>
              <input
                className="input"
                type="number"
                min={0}
                step={0.5}
                value={
                  settings.operations.edgeBandTrimCmPerSide ?? 6
                }
                onChange={(e) =>
                  setSettings((prev) => ({
                    ...prev,
                    operations: {
                      ...prev.operations,
                      edgeBandTrimCmPerSide: Number(e.target.value) || 0,
                    },
                  }))
                }
                style={{ maxWidth: '160px' }}
              />
              <div style={{ fontSize: '0.72rem', color: 'var(--text-muted)', marginTop: '6px' }}>
                Default 6 cm — 3 cm at the start and 3 cm at the end of each side run through the edge-banding machine.
              </div>
            </div>
          </div>
        </section>

        {/* ── Excel Dropdown Options ────────────────────────────────────── */}
        <section className="glass-card ops-card">
          <div className="ops-card-header">
            <h2>📥 Excel Status Dropdowns</h2>
            <p className="text-muted">
              Configure comma-separated status options for each department column. Values will appear as validation dropdowns in the exported spreadsheet.
            </p>
          </div>
          <div style={{ padding: '16px', display: 'flex', flexDirection: 'column', gap: '14px' }}>
            {([
              ['woodPanels', 'Wood Panels (المسطحات)'],
              ['carpentry', 'Carpentry (النجارة)'],
              ['upholstery', 'Upholstery (التنجيد)'],
              ['metal', 'Metal (معادن)'],
            ] as const).map(([key, label]) => (
              <div key={key}>
                <label style={{ display: 'block', fontSize: '0.78rem', fontWeight: 600, marginBottom: '6px' }}>
                  {label}
                </label>
                <input
                  className="input"
                  value={settings.operations.excelStatusDropdowns?.[key]?.join(', ') || ''}
                  onChange={(e) => {
                    const value = e.target.value;
                    const arr = value.split(',').map(s => s.trim()).filter(Boolean);
                    setSettings(prev => ({
                      ...prev,
                      operations: {
                        ...prev.operations,
                        excelStatusDropdowns: {
                          ...prev.operations.excelStatusDropdowns,
                          [key]: arr
                        }
                      }
                    }));
                  }}
                  placeholder="e.g. لم يبدأ, تحت التشغيل, مكتمل, توقف"
                  style={{ fontSize: '0.85rem' }}
                />
              </div>
            ))}
          </div>
        </section>

        {/* ── Delay Reasons Settings ────────────────────────────────────── */}
        <section className="glass-card ops-card ops-card-wide">
          <div className="ops-card-header" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', flexWrap: 'wrap', gap: '12px' }}>
            <div>
              <h2>⏱️ أسباب التأخير (Reasons of Delay)</h2>
              <p className="text-muted">
                إدارة قائمة أسباب التأخير التي تظهر في القوائم المنسدلة عند إكمال الطلبات المتأخرة إدارياً أو تعديل حالة الطلب في شاشة الطلبات.
              </p>
            </div>
            <button
              type="button"
              className="btn btn-secondary btn-sm"
              onClick={() => {
                setSettings(prev => ({
                  ...prev,
                  operations: {
                    ...prev.operations,
                    delayReasons: [...DEFAULT_DELAY_REASONS],
                  }
                }));
                toast.success('تمت استعادة القائمة الافتراضية لأسباب التأخير');
              }}
              title="استعادة أسباب التأخير الافتراضية"
            >
              🔄 استعادة الافتراضي
            </button>
          </div>

          <div style={{ padding: '16px', display: 'flex', flexDirection: 'column', gap: '16px' }}>
            {/* Add new reason form */}
            <div style={{ display: 'flex', gap: '8px', alignItems: 'center' }}>
              <input
                className="input"
                value={newDelayReason}
                onChange={(e) => setNewDelayReason(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    handleAddDelayReason();
                  }
                }}
                placeholder="أدخل سبب تأخير جديد (مثال: تأخر استلام إكسسوارات من المورد)..."
                style={{ flex: 1, fontSize: '0.9rem' }}
              />
              <button
                type="button"
                className="btn btn-primary"
                onClick={handleAddDelayReason}
                disabled={!newDelayReason.trim()}
              >
                + إضافة سبب
              </button>
            </div>

            {/* List of current delay reasons */}
            <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
              {(settings.operations.delayReasons || DEFAULT_DELAY_REASONS).map((reason, idx) => (
                <div
                  key={idx}
                  style={{
                    display: 'flex',
                    justifyContent: 'space-between',
                    alignItems: 'center',
                    padding: '10px 14px',
                    background: 'rgba(255, 255, 255, 0.65)',
                    borderRadius: '8px',
                    border: '1px solid #e2e8f0',
                  }}
                >
                  <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
                    <span style={{
                      width: '24px', height: '24px', borderRadius: '50%',
                      background: '#e0e7ff', color: '#4338ca', display: 'flex',
                      alignItems: 'center', justifyContent: 'center', fontSize: '0.78rem', fontWeight: 700
                    }}>
                      {idx + 1}
                    </span>
                    <span style={{ fontSize: '0.92rem', color: '#1e293b', fontWeight: 500 }}>{reason}</span>
                  </div>
                  <button
                    type="button"
                    className="btn btn-ghost btn-xs text-danger"
                    title="حذف هذا السبب"
                    onClick={() => handleRemoveDelayReason(idx)}
                    style={{ fontSize: '0.85rem', padding: '4px 8px' }}
                  >
                    🗑️ حذف
                  </button>
                </div>
              ))}
              {(settings.operations.delayReasons || DEFAULT_DELAY_REASONS).length === 0 && (
                <div className="text-muted text-center" style={{ padding: '16px', fontSize: '0.88rem' }}>
                  لا توجد أسباب مضافة حالياً. سيتم استخدام القائمة الافتراضية للنظام.
                </div>
              )}
            </div>
          </div>
        </section>

        <section className="glass-card ops-card">
          <div className="ops-card-header">
            <h2>Notification Policy</h2>
            <p className="text-muted">Use these toggles when you want quieter operations or to disable specific delivery channels temporarily.</p>
          </div>

          <div className="ops-setting-list">
            <SettingToggle
              title="Enable push notifications"
              description="Allows the backend to deliver web push notifications to subscribed users in this tenant."
              checked={settings.notifications.pushEnabled}
              onChange={(next) => updateNotifications('pushEnabled', next)}
            />
            <SettingToggle
              title="Enable chat notifications"
              description="Marks chat as an active notification channel for this tenant. This is a policy flag for future messaging controls."
              checked={settings.notifications.chatEnabled}
              onChange={(next) => updateNotifications('chatEnabled', next)}
            />
            <SettingToggle
              title="Enable alert broadcasts"
              description="Keeps real-time operational alerts flowing to connected users. This is stored now and ready for broader alert routing rules."
              checked={settings.notifications.alertBroadcastEnabled}
              onChange={(next) => updateNotifications('alertBroadcastEnabled', next)}
            />
          </div>
        </section>

        <section className="glass-card ops-card">
          <div className="ops-card-header">
            <h2>Regional Settings</h2>
            <p className="text-muted">Localization settings for currency and regional preferences.</p>
          </div>

          <div className="ops-setting-list">
            <div className="ops-setting-row" style={{ alignItems: 'center' }}>
              <div className="ops-setting-copy">
                <div className="ops-setting-title">Default Currency</div>
                <div className="ops-setting-description">Select the primary currency for material costs and financials.</div>
              </div>
              <select 
                className="select" 
                style={{ width: '120px' }}
                value={settings.regional.currency} 
                onChange={(e) => updateRegional('currency', e.target.value)}
              >
                <option value="SAR">SAR (Rial)</option>
                <option value="EGP">EGP (Pound)</option>
                <option value="USD">USD (Dollar)</option>
                <option value="EUR">EUR (Euro)</option>
                <option value="AED">AED (Dirham)</option>
                <option value="KWD">KWD (Dinar)</option>
                <option value="QAR">QAR (Rial)</option>
              </select>
            </div>
          </div>
        </section>

        <section className="glass-card ops-card ops-card-wide">
          <div className="ops-card-header">
            <h2>Client Name Library</h2>
            <p className="text-muted">Manage customer names used by manual order autocomplete.</p>
          </div>

          <div className="ops-library-toolbar">
            <input
              className="input"
              placeholder="Search client names..."
              value={clientQuery}
              onChange={(e) => setClientQuery(e.target.value)}
            />
          </div>

          <div className="ops-library-form">
            <input
              className="input"
              placeholder="Client name"
              value={clientDraft}
              onChange={(e) => setClientDraft(e.target.value)}
            />
            <span className={`ops-validation-badge ops-validation-${clientValidation.tone}`}>{clientValidation.label}</span>
            <button className="btn btn-primary" onClick={saveClientLibraryEntry}>
              Add
            </button>
          </div>

          <div className="ops-library-list">
            {clientLibrary.map((entry) => (
              <div key={entry.id} className="ops-library-row">
                <div className="ops-library-main">
                  {editingClientId === entry.id ? (
                    <div className="ops-inline-edit">
                      <input
                        className="input"
                        value={editingClientValue}
                        onChange={(e) => setEditingClientValue(e.target.value)}
                      />
                      <span className={`ops-validation-badge ops-validation-${editingClientValidation.tone}`}>{editingClientValidation.label}</span>
                    </div>
                  ) : (
                    <strong>{entry.value}</strong>
                  )}
                </div>
                <div className="ops-library-actions">
                  {editingClientId === entry.id ? (
                    <>
                      <button className="btn btn-primary btn-sm" onClick={() => saveClientInline(entry.id)}>Save</button>
                      <button className="btn btn-secondary btn-sm" onClick={() => { setEditingClientId(null); setEditingClientValue(''); }}>Cancel</button>
                    </>
                  ) : (
                    <button className="btn btn-ghost btn-sm" onClick={() => { setEditingClientId(entry.id); setEditingClientValue(entry.value); }}>
                      Edit
                    </button>
                  )}
                  <button className="btn btn-ghost btn-sm" onClick={() => deleteClientLibraryEntry(entry.id)}>
                    Delete
                  </button>
                </div>
              </div>
            ))}
            {clientLibrary.length === 0 && <div className="text-muted">No client names found.</div>}
          </div>
          <div className="ops-pagination">
            <button
              className="btn btn-ghost btn-sm"
              disabled={clientMeta.page <= 1}
              onClick={() => setClientMeta((current) => ({ ...current, page: current.page - 1 }))}
            >
              Prev
            </button>
            <span className="text-muted text-sm">
              Page {clientMeta.page} of {clientMeta.totalPages} ({clientMeta.total} entries)
            </span>
            <button
              className="btn btn-ghost btn-sm"
              disabled={clientMeta.page >= clientMeta.totalPages}
              onClick={() => setClientMeta((current) => ({ ...current, page: current.page + 1 }))}
            >
              Next
            </button>
          </div>
        </section>

        <section className="glass-card ops-card ops-card-wide">
          <div className="ops-card-header">
            <h2>Imported Item Library</h2>
            <p className="text-muted">Add, edit, or delete imported item names and codes used by the import library.</p>
          </div>

          <div className="ops-library-toolbar">
            <input
              className="input"
              placeholder="Search by code, item name, type, or category..."
              value={itemQuery}
              onChange={(e) => setItemQuery(e.target.value)}
            />
          </div>

          <div className="ops-item-form-grid">
            <input className="input" placeholder="Item code" value={itemDraft.itemCode} onChange={(e) => setItemDraft({ ...itemDraft, itemCode: e.target.value })} />
            <input className="input" placeholder="English name" value={itemDraft.normalizedName} onChange={(e) => setItemDraft({ ...itemDraft, normalizedName: e.target.value })} />
            <input className="input" placeholder="Arabic name" value={itemDraft.normalizedNameAr} onChange={(e) => setItemDraft({ ...itemDraft, normalizedNameAr: e.target.value })} />
            <input className="input" placeholder="Product type" value={itemDraft.productType} onChange={(e) => setItemDraft({ ...itemDraft, productType: e.target.value })} />
            <input className="input" placeholder="Category" value={itemDraft.category} onChange={(e) => setItemDraft({ ...itemDraft, category: e.target.value })} />
          </div>
          <div className="ops-library-form">
            <span className={`ops-validation-badge ops-validation-${itemValidation.tone}`}>{itemValidation.label}</span>
            <button className="btn btn-primary" onClick={saveItemLibraryEntry}>
              Add Entry
            </button>
          </div>

          <div className="ops-library-list">
            {itemLibrary.map((entry) => (
              <div key={entry.id} className="ops-library-row">
                <div className="ops-library-main">
                  {editingItemId === entry.id ? (
                    <div className="ops-inline-item-grid">
                      <input className="input" value={editingItemDraft.itemCode} onChange={(e) => setEditingItemDraft({ ...editingItemDraft, itemCode: e.target.value })} />
                      <input className="input" value={editingItemDraft.normalizedName} onChange={(e) => setEditingItemDraft({ ...editingItemDraft, normalizedName: e.target.value })} />
                      <input className="input" value={editingItemDraft.normalizedNameAr} onChange={(e) => setEditingItemDraft({ ...editingItemDraft, normalizedNameAr: e.target.value })} />
                      <input className="input" value={editingItemDraft.productType} onChange={(e) => setEditingItemDraft({ ...editingItemDraft, productType: e.target.value })} />
                      <input className="input" value={editingItemDraft.category} onChange={(e) => setEditingItemDraft({ ...editingItemDraft, category: e.target.value })} />
                      <span className={`ops-validation-badge ops-validation-${inlineItemValidation.tone}`}>{inlineItemValidation.label}</span>
                    </div>
                  ) : (
                    <>
                      <div><strong>{entry.itemCode}</strong> - {entry.normalizedName}</div>
                      {entry.normalizedNameAr && (
                        <div className="ops-arabic-row">{entry.normalizedNameAr}</div>
                      )}
                      <div className="text-muted text-sm">
                        {entry.productType} • {entry.category}
                        {entry._count ? ` • ${entry._count.items} linked items • ${entry._count.variants} variants` : ''}
                      </div>
                    </>
                  )}
                </div>
                <div className="ops-library-actions">
                  {editingItemId === entry.id ? (
                    <>
                      <button className="btn btn-primary btn-sm" onClick={() => saveItemInline(entry.id)}>Save</button>
                      <button className="btn btn-secondary btn-sm" onClick={() => { setEditingItemId(null); setEditingItemDraft({ itemCode: '', normalizedName: '', normalizedNameAr: '', productType: '', category: '' }); }}>Cancel</button>
                    </>
                  ) : (
                    <button
                      className="btn btn-ghost btn-sm"
                      onClick={() => {
                        setEditingItemId(entry.id);
                        setEditingItemDraft({
                          itemCode: entry.itemCode,
                          normalizedName: entry.normalizedName,
                          normalizedNameAr: entry.normalizedNameAr || '',
                          productType: entry.productType,
                          category: entry.category,
                        });
                      }}
                    >
                      Edit
                    </button>
                  )}
                  <button className="btn btn-ghost btn-sm" onClick={() => deleteItemLibraryEntry(entry.id)}>
                    Delete
                  </button>
                </div>
              </div>
            ))}
            {itemLibrary.length === 0 && <div className="text-muted">No item library entries found.</div>}
          </div>
          <div className="ops-pagination">
            <button
              className="btn btn-ghost btn-sm"
              disabled={itemMeta.page <= 1}
              onClick={() => setItemMeta((current) => ({ ...current, page: current.page - 1 }))}
            >
              Prev
            </button>
            <span className="text-muted text-sm">
              Page {itemMeta.page} of {itemMeta.totalPages} ({itemMeta.total} entries)
            </span>
            <button
              className="btn btn-ghost btn-sm"
              disabled={itemMeta.page >= itemMeta.totalPages}
              onClick={() => setItemMeta((current) => ({ ...current, page: current.page + 1 }))}
            >
              Next
            </button>
          </div>
        </section>

        {/* ── Departments Management ─────────────────────────────── */}
        <section className="glass-card ops-card ops-card-wide">
          <div className="ops-card-header">
            <h2>Departments</h2>
            <p className="text-muted">Add, edit, or remove production departments. These are used to assign users and workflow steps.</p>
          </div>

          {/* Add new department form */}
          <div className="ops-item-form-grid" style={{ gridTemplateColumns: '1fr 1fr 1fr 1fr', marginBottom: '0.5rem' }}>
            <input
              className="input"
              placeholder="Department name (English) *"
              value={deptDraft.name}
              onChange={(e) => setDeptDraft({ ...deptDraft, name: e.target.value })}
            />
            <input
              className="input"
              placeholder="اسم القسم (Arabic)"
              dir="rtl"
              value={deptDraft.nameAr}
              onChange={(e) => setDeptDraft({ ...deptDraft, nameAr: e.target.value })}
            />
            <select
              className="select"
              value={deptDraft.type}
              onChange={(e) => setDeptDraft({ ...deptDraft, type: e.target.value })}
            >
              {DEPARTMENT_TYPES.map((t) => (
                <option key={t} value={t}>{DEPT_TYPE_LABEL[t]}</option>
              ))}
            </select>
            <input
              className="input"
              placeholder="Description (optional)"
              value={deptDraft.description}
              onChange={(e) => setDeptDraft({ ...deptDraft, description: e.target.value })}
            />
          </div>
          <div className="ops-library-form" style={{ marginBottom: '1rem' }}>
            <button
              className="btn btn-primary"
              onClick={saveDepartment}
              disabled={savingDept || !deptDraft.name.trim()}
            >
              {savingDept ? 'Saving...' : 'Add Department'}
            </button>
          </div>

          {/* Department list */}
          <div className="ops-library-list">
            {departments.length === 0 && (
              <div className="text-muted">No departments found.</div>
            )}
            {departments.map((dept) => (
              <div key={dept.id} className="ops-library-row">
                <div className="ops-library-main">
                  {editingDeptId === dept.id ? (
                    <div className="ops-item-form-grid" style={{ gridTemplateColumns: '1fr 1fr 1fr 1fr' }}>
                      <input
                        className="input"
                        value={editingDeptDraft.name}
                        onChange={(e) => setEditingDeptDraft({ ...editingDeptDraft, name: e.target.value })}
                        placeholder="Name *"
                      />
                      <input
                        className="input"
                        value={editingDeptDraft.nameAr}
                        onChange={(e) => setEditingDeptDraft({ ...editingDeptDraft, nameAr: e.target.value })}
                        placeholder="Arabic name"
                        dir="rtl"
                      />
                      <select
                        className="select"
                        value={editingDeptDraft.type}
                        onChange={(e) => setEditingDeptDraft({ ...editingDeptDraft, type: e.target.value })}
                      >
                        {DEPARTMENT_TYPES.map((t) => (
                          <option key={t} value={t}>{DEPT_TYPE_LABEL[t]}</option>
                        ))}
                      </select>
                      <input
                        className="input"
                        value={editingDeptDraft.description}
                        onChange={(e) => setEditingDeptDraft({ ...editingDeptDraft, description: e.target.value })}
                        placeholder="Description"
                      />
                    </div>
                  ) : (
                    <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem', flexWrap: 'wrap' }}>
                      <strong>{dept.name}</strong>
                      {dept.nameAr && (
                        <span className="text-muted" dir="rtl" style={{ fontSize: '0.85rem' }}>{dept.nameAr}</span>
                      )}
                      <span style={{
                        display: 'inline-block',
                        padding: '1px 8px',
                        borderRadius: '999px',
                        fontSize: '0.7rem',
                        fontWeight: 700,
                        background: `${DEPT_TYPE_COLOR[dept.type] || '#6b7280'}22`,
                        color: DEPT_TYPE_COLOR[dept.type] || '#6b7280',
                        border: `1px solid ${DEPT_TYPE_COLOR[dept.type] || '#6b7280'}55`,
                      }}>
                        {DEPT_TYPE_LABEL[dept.type] || dept.type}
                      </span>
                      {dept.description && (
                        <span className="text-muted" style={{ fontSize: '0.8rem' }}>{dept.description}</span>
                      )}
                      <span className="text-muted text-sm">
                        {dept._count?.users ?? 0} users · {dept._count?.workflowSteps ?? 0} workflow steps
                      </span>
                    </div>
                  )}
                </div>
                <div className="ops-library-actions">
                  {editingDeptId === dept.id ? (
                    <>
                      <button
                        className="btn btn-primary btn-sm"
                        onClick={() => saveEditDepartment(dept.id)}
                        disabled={savingDept}
                      >
                        Save
                      </button>
                      <button
                        className="btn btn-secondary btn-sm"
                        onClick={() => setEditingDeptId(null)}
                      >
                        Cancel
                      </button>
                    </>
                  ) : (
                    <button
                      className="btn btn-ghost btn-sm"
                      onClick={() => {
                        setEditingDeptId(dept.id);
                        setEditingDeptDraft({
                          name: dept.name,
                          nameAr: dept.nameAr || '',
                          type: dept.type,
                          description: dept.description || '',
                        });
                      }}
                    >
                      Edit
                    </button>
                  )}
                  <button
                    className="btn btn-ghost btn-sm"
                    onClick={() => deleteDepartment(dept.id, dept.name)}
                    disabled={deletingDeptId === dept.id}
                    style={{ color: '#ef4444' }}
                  >
                    {deletingDeptId === dept.id ? 'Deleting...' : 'Delete'}
                  </button>
                </div>
              </div>
            ))}
          </div>
        </section>

        {isAdmin && (
          <section className="glass-card ops-card ops-card-wide ops-danger-card">
            <div className="ops-card-header">
              <h2>Danger Zone</h2>
              <p className="text-muted">
                Permanently clear tenant import data: all items, imported item codes/library, and client-name suggestions.
                Item code numbering will restart from <strong>ITM-000000</strong> on next import.
              </p>
            </div>
            <button className="btn btn-danger" onClick={() => setResetModalOpen(true)}>
              Reset Import Data
            </button>
          </section>
        )}
      </div>

      <div className="ops-actions">
        <button className="btn btn-primary" onClick={handleSave} disabled={saving}>
          {saving ? 'Saving...' : 'Save Settings'}
        </button>
      </div>

      {resetModalOpen && (
        <div className="modal-overlay" onClick={() => { if (!resettingImportData) setResetModalOpen(false); }}>
          <div className="modal-content glass-card" onClick={(e) => e.stopPropagation()}>
            <h3 style={{ marginTop: 0 }}>Reset Import Data</h3>
            <p className="text-muted">
              This will permanently delete for this tenant:
            </p>
            <ul className="ops-danger-list">
              <li>All items and their workflow tracking data</li>
              <li>All imported item library entries and item codes</li>
              <li>All saved client-name library entries</li>
            </ul>
            <p className="text-muted">
              Type <strong>RESET_IMPORT_DATA</strong> to confirm:
            </p>
            <input
              className="input"
              value={resetConfirmText}
              onChange={(e) => setResetConfirmText(e.target.value)}
              placeholder="RESET_IMPORT_DATA"
              disabled={resettingImportData}
              autoFocus
            />
            <div className="modal-actions">
              <button
                className="btn btn-ghost"
                onClick={() => setResetModalOpen(false)}
                disabled={resettingImportData}
              >
                Cancel
              </button>
              <button
                className="btn btn-danger"
                onClick={runResetImportData}
                disabled={resettingImportData || resetConfirmText.trim().toUpperCase() !== 'RESET_IMPORT_DATA'}
              >
                {resettingImportData ? 'Resetting...' : 'Confirm Reset'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
