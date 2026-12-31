// ============================================================
// Work Center Page - Supervisor view for department-specific items
// ============================================================

import { useState, useEffect, useCallback, useMemo } from 'react';
import ReactDOM from 'react-dom';
import { useTranslation } from 'react-i18next';
import { MACHINE_REQUIRED_STEPS, START_STATUSES, STEP_DEFINITIONS, StepType } from '@pms/shared';
import { Scanner } from '@yudiel/react-qr-scanner';
import { useAuthStore } from '../../store/authStore';
import { usePermissions } from '../../hooks/usePermissions';
import api from '../../api/client';
import toast from 'react-hot-toast';
import {
  HiOutlineCamera,
  HiOutlineCheckCircle,
  HiOutlineClock,
  HiOutlineDesktopComputer,
  HiOutlineLightningBolt,
  HiOutlinePlay,
  HiOutlineRefresh,
  HiOutlineViewGrid,
  HiOutlineX,
  HiOutlineRewind,
  HiOutlinePaperClip,
  HiOutlineTrash,
  HiOutlineUpload,
  HiOutlineDocumentText,
  HiOutlinePhotograph,
  HiOutlineSearch,
  HiOutlineCalendar,
  HiOutlineClipboardList,
} from 'react-icons/hi';
import './WorkCenter.css';

/** Detect if a step is paused due to an order ON_HOLD */
const isPausedStep = (step: { customStatus: string | null }) =>
  step.customStatus?.startsWith('PAUSED_FROM_') ?? false;

/** Get a display-friendly status label, handling PAUSED_FROM_* states */
const getDisplayStatus = (step: { status: string; customStatus: string | null }) => {
  if (isPausedStep(step)) return 'Order On Hold';
  return (step.customStatus || step.status).replace(/_/g, ' ');
};

/** Get display color for status, handling PAUSED_FROM_* states */
const getDisplayColor = (step: { status: string; customStatus: string | null }) => {
  if (isPausedStep(step)) return '#d97706';
  return STATUS_COLORS[step.customStatus || step.status] || '#6b7280';
};

const STATUS_COLORS: Record<string, string> = {
  WAIT_TO_PROCESS: '#f59e0b',
  ACKNOWLEDGED: '#3b82f6',
  IN_PROGRESS: '#6366f1',
  DELAYED: '#ef4444',
  COMPLETED: '#10b981',
  NA: '#6b7280',
  REQUESTED: '#f59e0b',
  PENDING: '#6b7280',
  ISSUED: '#10b981',
  NO_STOCK: '#ef4444',
  START_CUT: '#3b82f6',
  STARTED: '#3b82f6',
  HOLD: '#f59e0b',
  FINISHED: '#10b981',
  PART_QUALITY_ISSUE: '#ef4444',
  QUALITY_APPROVED: '#10b981',
  PACKING: '#6366f1',
  WAITING_FOR_DELIVERY: '#f59e0b',
  DELIVERED: '#10b981',
};

/** Route/material -> border color for the focus shell */
const ROUTE_COLORS: Record<string, string> = {
  WOOD: '#22c55e',
  METAL: '#6366f1',
  UPHOLSTERY: '#f59e0b',
  PAINTING: '#ec4899',
  WAREHOUSE: '#06b6d4',
};

/** Short status labels for mobile */
const SHORT_STATUS: Record<string, string> = {
  NA: 'NA',
  ACKNOWLEDGED: 'ACK',
  WAIT_TO_PROCESS: 'WAIT',
  STARTED: 'START',
  START_CUT: 'CUT',
  IN_PROGRESS: 'PROG',
  HOLD: 'HOLD',
  ON_HOLD: 'HOLD',
  FINISHED: 'DONE',
  QUALITY_APPROVED: 'OK',
  PART_QUALITY_ISSUE: 'ISSUE',
  REWORK_REQUIRED: 'REWORK',
  REJECTED: 'REJ',
  ISSUED: 'ISS',
  DELIVERED: 'DELIV',
  DELAYED: 'DELAY',
  REQUESTED: 'REQ',
  PENDING: 'PEND',
  NO_STOCK: 'N/S',
};

const HOLD_REASON_PRESETS = [
  'machineBreakdown',
  'missingMaterial',
  'waitingDecision',
  'drawingClarification',
  'qualityRecheck',
];

const QUALITY_REASON_PRESETS = [
  'surfaceDefect',
  'wrongDimensions',
  'wrongMaterialColor',
  'damagedProcessing',
  'assemblyIssue',
];

interface WorkCenterStep {
  id: string;
  itemId: string;
  stepType: string;
  status: string;
  customStatus: string | null;
  sequenceOrder: number;
  startTime: string | null;
  endTime: string | null;
  actualDurationMinutes: number | null;
  acknowledgedAt: string | null;
  assignedMachineId: string | null;
  totalQty: number;
  completedQty: number;
  qualityNotes: string | null;
  notes: string | null;
  item: {
    id: string;
    productName: string;
    normalizedName?: string | null;
    color?: string | null;
    material: string;
    quantity: number;
    notes?: string | null;
    managerNotes?: string | null;
    order: {
      id: string;
      orderNumber: string;
      clientName: string;
      priority: string;
      dueDate: string;
      woodPanelSupervisor?: { id: string; name: string } | null;
    };
  };
  workflowStep: {
    id: string;
    name: string;
    nameAr: string;
    nameHi: string;
    department: { id: string; name: string };
    machine: { id: string; name: string; code: string } | null;
  };
  subProcess: { id: string; route: string; status: string } | null;
  operator: { id: string; name: string } | null;
  acknowledgedBy: { id: string; name: string } | null;
  assignedMachine: { id: string; name: string; code: string } | null;
}

interface Department {
  id: string;
  name: string;
  type: string;
}

interface Machine {
  id: string;
  name: string;
  code: string;
  type: string;
  departmentId: string;
}

/** Map step types to their compatible machine types */
const STEP_TO_MACHINE_TYPES: Record<string, string[]> = {
  CUTTING: ['Beam Saw', 'Table Saw'],
  CNC_PROCESSING: ['CNC Router'],
  EDGE_BANDING: ['Edge Bander'],
  DRILLING: ['Boring Machine'],
};

type ExceptionStatus = 'PART_QUALITY_ISSUE' | 'REWORK_REQUIRED' | 'REJECTED';

interface TranslationDialogState {
  arabic: string;
  english: string;
  editableEnglish: string;
  loading: boolean;
  saving: boolean;
}

export default function WorkCenter() {
  const { t, i18n } = useTranslation();
  const { user } = useAuthStore();
  const { hasPermission } = usePermissions();
  const [steps, setSteps] = useState<WorkCenterStep[]>([]);
  const [departments, setDepartments] = useState<Department[]>([]);
  const [machines, setMachines] = useState<Machine[]>([]);
  const [selectedDept, setSelectedDept] = useState<string>('');
  const [loading, setLoading] = useState(true);
  const [qualityModal, setQualityModal] = useState<{ stepId: string; open: boolean; status: ExceptionStatus }>({
    stepId: '',
    open: false,
    status: 'PART_QUALITY_ISSUE',
  });
  const [qualityNotes, setQualityNotes] = useState('');
  const [holdModal, setHoldModal] = useState<{ stepId: string; open: boolean }>({ stepId: '', open: false });
  const [holdNotes, setHoldNotes] = useState('');
  const [selectedStepId, setSelectedStepId] = useState<string>('');
  const [selectedItemId, setSelectedItemId] = useState<string>('');
  const [partialQty, setPartialQty] = useState<number | ''>('');
  const [siblings, setSiblings] = useState<any[]>([]);
  const [focusMode, setFocusMode] = useState(false);
  const [scannerOpen, setScannerOpen] = useState(false);
  const [nameDialog, setNameDialog] = useState<string | null>(null);
  const [translationDialog, setTranslationDialog] = useState<TranslationDialogState | null>(null);
  const [scannerLoading, setScannerLoading] = useState(false);
  const [attachmentModal, setAttachmentModal] = useState(false);
  const [attachments, setAttachments] = useState<any[]>([]);
  const [attachmentsLoading, setAttachmentsLoading] = useState(false);
  const [uploadingFile, setUploadingFile] = useState(false);
  const [uploadProgress, setUploadProgress] = useState<{ done: number; total: number } | null>(null);
  const [downloadingId, setDownloadingId] = useState<string | null>(null);
  const [preview, setPreview] = useState<{ url: string; mime: string } | null>(null);
  const [mobileSideExpanded, setMobileSideExpanded] = useState(false);
  const [pendingMachineByStep, setPendingMachineByStep] = useState<Record<string, string>>({});
  const [ownerFilter, setOwnerFilter] = useState<'all' | 'mine' | 'unassigned'>('all');
  const [orderFilter, setOrderFilter] = useState('');
  const [selectedOrder, setSelectedOrder] = useState('');
  const [dueFilter, setDueFilter] = useState<'all' | '7days'>('all');
  const canManageTranslationCorrections = ['ADMIN', 'PRODUCTION_MANAGER'].includes(user?.role || '');

  const getSupervisorTranslation = (item: WorkCenterStep['item']) => {
    const english = item.normalizedName?.trim();
    const arabic = item.productName?.trim();
    if (!english || !arabic) return null;
    if (english.toLowerCase() === arabic.toLowerCase()) return null;
    return english;
  };

  const getItemColor = (item: WorkCenterStep['item']) => {
    const color = item.color?.trim();
    if (!color || color.toLowerCase() === 'n/a') return null;
    return color;
  };

  const isWoodOwnerApplicable = (step: WorkCenterStep) =>
    (step.subProcess?.route || step.item.material) === 'WOOD';

  const getWoodOwnerName = (step: WorkCenterStep) =>
    isWoodOwnerApplicable(step) ? (step.item.order.woodPanelSupervisor?.name || '') : '';
  const hashText = (value: string) =>
    value.split('').reduce((acc, ch) => ((acc << 5) - acc + ch.charCodeAt(0)) | 0, 0);
  const getOwnerColor = (step: WorkCenterStep) => {
    if (!isWoodOwnerApplicable(step)) return '#64748b';
    const ownerName = step.item.order.woodPanelSupervisor?.name?.trim();
    if (!ownerName) return '#64748b';
    const hash = Math.abs(hashText(ownerName.toLowerCase()));
    const hue = hash % 360;
    return `hsl(${hue} 78% 58%)`;
  };
  const getOwnerBadgeText = (step: WorkCenterStep) => {
    if (!isWoodOwnerApplicable(step)) return '';
    const owner = getWoodOwnerName(step);
    if (!owner) return t('common.unassigned', 'Unassigned');
    const first = owner.split(/\s+/)[0] || owner;
    return first.length > 12 ? `${first.slice(0, 12)}...` : first;
  };
  const matchesOwnerFilter = (step: WorkCenterStep) => {
    if (ownerFilter === 'all') return true;
    if (!isWoodOwnerApplicable(step)) return false;
    const ownerId = step.item.order.woodPanelSupervisor?.id || null;
    if (ownerFilter === 'mine') return Boolean(ownerId && ownerId === user?.id);
    if (ownerFilter === 'unassigned') return !ownerId;
    return true;
  };

  const openTranslationDialogForText = async (arabic: string, englishHint?: string | null, context: 'item_name' | 'item_note' = 'item_note') => {
    const sourceText = arabic.trim();
    if (!sourceText) return;
    const fallbackEnglish = englishHint?.trim() || sourceText;
    setTranslationDialog({
      arabic: sourceText,
      english: fallbackEnglish,
      editableEnglish: fallbackEnglish,
      loading: true,
      saving: false,
    });

    try {
      const { data } = await api.post<{ sourceText: string; englishText: string }>('/import/translate-preview', {
        text: sourceText,
        context,
      });
      const englishText = (data.englishText || fallbackEnglish).trim() || sourceText;
      setTranslationDialog((prev) => {
        if (!prev || prev.arabic !== sourceText) return prev;
        const userEdited = prev.editableEnglish.trim() !== fallbackEnglish.trim();
        return {
          ...prev,
          arabic: data.sourceText || sourceText,
          english: englishText,
          editableEnglish: userEdited ? prev.editableEnglish : englishText,
          loading: false,
        };
      });
    } catch {
      setTranslationDialog((prev) => {
        if (!prev || prev.arabic !== sourceText) return prev;
        return {
          ...prev,
          loading: false,
        };
      });
      toast.error('Failed to load English translation');
    }
  };

  const saveTranslationCorrection = async () => {
    if (!translationDialog || !canManageTranslationCorrections || translationDialog.saving) return;
    const corrected = translationDialog.editableEnglish.trim();
    if (!corrected) {
      toast.error('English meaning is required');
      return;
    }

    setTranslationDialog((prev) => (prev ? { ...prev, saving: true } : prev));
    try {
      const { data } = await api.post<{ sourceText: string; englishText: string }>('/import/translation-correction', {
        sourceText: translationDialog.arabic,
        englishText: corrected,
      });
      const englishText = (data.englishText || corrected).trim() || corrected;
      setTranslationDialog((prev) => {
        if (!prev) return prev;
        return {
          ...prev,
          english: englishText,
          editableEnglish: englishText,
          saving: false,
        };
      });
      toast.success('Translation correction saved for future imports');
      loadSteps();
    } catch (e: any) {
      setTranslationDialog((prev) => (prev ? { ...prev, saving: false } : prev));
      toast.error(e.response?.data?.message || 'Failed to save translation correction');
    }
  };

  // Mobile detection - auto-enters focus mode on small screens
  const [isMobile, setIsMobile] = useState(() => window.innerWidth < 768);
  useEffect(() => {
    const onResize = () => {
      const mobile = window.innerWidth < 768;
      setIsMobile(mobile);
      if (mobile && !focusMode) setFocusMode(true);
    };
    window.addEventListener('resize', onResize);
    // Auto-enter focus on initial mobile load
    if (isMobile && !focusMode) setFocusMode(true);
    return () => window.removeEventListener('resize', onResize);
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    api.get('/departments').then(r => {
      setDepartments(r.data);
      // Auto-select user's department
      if (user?.departmentId) {
        setSelectedDept(user.departmentId);
      } else if (r.data.length > 0) {
        setSelectedDept(r.data[0].id);
      }
    }).catch(() => {});
  }, [user]);

  // Load machines
  useEffect(() => {
    api.get('/machines').then(r => setMachines(r.data?.data || r.data || [])).catch(() => {});
  }, []);

  // Load work center items
  const loadSteps = useCallback(() => {
    if (!selectedDept) return;
    setLoading(true);
    api.get(`/workflows/work-center/${selectedDept}`)
      .then(r => setSteps(r.data))
      .catch(() => toast.error(t('workCenter.messages.loadFailed')))
      .finally(() => setLoading(false));
  }, [selectedDept]);

  useEffect(() => {
    loadSteps();
    const interval = setInterval(loadSteps, 15000);
    return () => clearInterval(interval);
  }, [loadSteps]);

  // Scanner Form
  const [barcodeStr, setBarcodeStr] = useState('');

  const focusScannedTask = useCallback((payload: any) => {
    const activeSteps = payload?.activeSteps || [];
    const deptStep = activeSteps.find((s: any) => s.workflowStep?.departmentId === selectedDept);

    if (!deptStep) {
      const depts = activeSteps.map((s: any) => s.workflowStep?.department?.name).filter(Boolean).join(', ');
      toast.error(t('workCenter.messages.itemBelongsTo', { depts: depts || 'other departments' }));
      return false;
    }

    setSelectedStepId(deptStep.id);
    setFocusMode(true);
    toast.success(t('workCenter.messages.openedInFocus', { product: payload.item.productName }));
    return true;
  }, [selectedDept]);

  const handleScan = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!barcodeStr.trim()) return;
    try {
      const res = await api.get(`/workflows/scan/${encodeURIComponent(barcodeStr.trim())}`);
      focusScannedTask(res.data);
      setBarcodeStr('');
    } catch (err: any) {
      toast.error(err.response?.data?.message || t('workCenter.messages.barcodeNotFound'));
      setBarcodeStr('');
    }
  };

  const handleCameraScan = async (text: string) => {
    if (!text || scannerLoading) return;

    setScannerLoading(true);
    try {
      const res = await api.get(`/workflows/scan/${encodeURIComponent(text.trim())}`);
      const focused = focusScannedTask(res.data);
      if (focused) {
        setScannerOpen(false);
      }
    } catch (err: any) {
      toast.error(err.response?.data?.message || t('workCenter.messages.barcodeNotFound'));
    } finally {
      setTimeout(() => setScannerLoading(false), 800);
    }
  };

  // Actions
  const acknowledgeStep = async (stepId: string) => {
    try {
      await api.post(`/workflows/steps/${stepId}/acknowledge`);
      toast.success(t('workCenter.acknowledged'));
      loadSteps();
    } catch (e: any) {
      toast.error(e.response?.data?.message || t('workCenter.messages.actionFailed'));
    }
  };

  const updateStatus = async (
    stepId: string,
    customStatus: string,
    machineId?: string,
    notes?: string,
    qualityNoteText?: string,
    completedQty?: number,
  ) => {
    try {
      const body: any = { customStatus, machineId, notes, qualityNotes: qualityNoteText };
      if (completedQty != null) body.completedQty = completedQty;

      await api.post(`/workflows/steps/${stepId}/status`, body);
      toast.success(`Status -> ${customStatus.replace(/_/g, ' ')}`);
      loadSteps();
      return true;
    } catch (e: any) {
      toast.error(e.response?.data?.message || t('workCenter.messages.actionFailed'));
      return false;
    }
  };

  const submitHoldStatus = async () => {
    if (!holdNotes.trim()) {
      toast.error(t('workCenter.messages.reasonRequired'));
      return;
    }
    const success = await updateStatus(holdModal.stepId, 'HOLD', undefined, holdNotes);
    if (!success) return;
    setHoldModal({ stepId: '', open: false });
    setHoldNotes('');
  };

  // Attachments
  const loadAttachments = async (itemId: string) => {
    setAttachmentsLoading(true);
    try {
      const res = await api.get(`/items/${itemId}/attachments`);
      setAttachments(res.data);
    } catch {
      setAttachments([]);
    } finally {
      setAttachmentsLoading(false);
    }
  };

  const handleUploadAttachment = async (files: File | File[] | FileList) => {
    if (!selectedStep) return;
    const fileArray: File[] = files instanceof FileList
      ? Array.from(files)
      : Array.isArray(files) ? files : [files];
    if (fileArray.length === 0) return;

    setUploadingFile(true);
    setUploadProgress({ done: 0, total: fileArray.length });
    let failed = 0;
    for (let i = 0; i < fileArray.length; i++) {
      setUploadProgress({ done: i, total: fileArray.length });
      try {
        const formData = new FormData();
        formData.append('file', fileArray[i]);
        await api.post(`/items/${selectedStep.itemId}/attachments`, formData, {
          headers: { 'Content-Type': 'multipart/form-data' },
        });
      } catch {
        failed++;
      }
    }
    setUploadProgress(null);
    setUploadingFile(false);
    if (failed === 0) {
      toast.success(
        fileArray.length === 1
          ? t('workCenter.attachmentUploaded', 'File uploaded')
          : t('workCenter.attachmentsUploaded', '{{count}} files uploaded', { count: fileArray.length })
      );
    } else {
      toast.error(`${failed} file(s) failed to upload`);
    }
    loadAttachments(selectedStep.itemId);
  };

  const handleDeleteAttachment = async (attachmentId: string) => {
    if (!selectedStep) return;
    try {
      await api.delete(`/items/${selectedStep.itemId}/attachments/${attachmentId}`);
      toast.success(t('workCenter.attachmentDeleted', 'Attachment deleted'));
      loadAttachments(selectedStep.itemId);
    } catch (e: any) {
      toast.error(e.response?.data?.message || 'Delete failed');
    }
  };

  /** Load file content as base64 via API (100% IDM-proof - it's a JSON response) */
  const viewAttachment = async (itemId: string, attachmentId: string) => {
    if (downloadingId) return;
    setDownloadingId(attachmentId);
    try {
      const res = await api.get(`/items/${itemId}/attachments/${attachmentId}/preview`);
      const { dataUrl, mimeType } = res.data;
      if (mimeType === 'application/pdf') {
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
      } else {
        setPreview({ url: dataUrl, mime: mimeType });
      }
    } catch {
      toast.error('Failed to load preview');
    } finally {
      setDownloadingId(null);
    }
  };

  const submitQualityIssue = async () => {
    if (!qualityNotes.trim()) {
      toast.error(t('workCenter.qualityNotesRequired'));
      return;
    }
    try {
      const success = await updateStatus(
        qualityModal.stepId,
        qualityModal.status,
        undefined,
        qualityModal.status === 'REJECTED' ? qualityNotes : undefined,
        qualityNotes,
      );
      if (!success) return;
      toast.success(
        qualityModal.status === 'PART_QUALITY_ISSUE'
          ? t('workCenter.qualityIssueSubmitted')
          : t('workCenter.messages.submitted', { status: t(`workCenter.messages.${qualityModal.status.toLowerCase()}`, qualityModal.status.replace(/_/g, ' ')) })
      );
      setQualityModal({ stepId: '', open: false, status: 'PART_QUALITY_ISSUE' });
      setQualityNotes('');
    } catch (e: any) {
      toast.error(e.response?.data?.message || t('workCenter.messages.actionFailed'));
    }
  };

  const getStepName = (step: WorkCenterStep) => {
    const ws = step.workflowStep;
    if (i18n.language === 'ar' && ws.nameAr) return ws.nameAr;
    if (i18n.language === 'hi' && ws.nameHi) return ws.nameHi;
    return t(`workflows.stepNames.${ws.name}`, ws.name);
  };

  const priorityClass = (p: string) => {
    switch (p) {
      case 'URGENT': return 'priority-urgent';
      case 'HIGH': return 'priority-high';
      case 'MEDIUM': return 'priority-medium';
      default: return 'priority-low';
    }
  };

  const formatDuration = (mins: number | null) => {
    if (!mins) return '-';
    const h = Math.floor(mins / 60);
    const m = mins % 60;
    const hStr = t('common.hoursShort', 'h');
    const mStr = t('common.minutesShort', 'm');
    return h > 0 ? `${h}${hStr} ${m}${mStr}` : `${m}${mStr}`;
  };

  const formatTime = (time: string | null) => {
    if (!time) return '-';
    return new Date(time).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
  };

  const deptMachines = machines.filter(m => m.departmentId === selectedDept);

  /** Get machines filtered by selected step type. Falls back to all dept machines. */
  const getStepMachines = (step: WorkCenterStep | null): Machine[] => {
    if (!step) return deptMachines;
    const allowedTypes = STEP_TO_MACHINE_TYPES[step.stepType];
    if (!allowedTypes) return deptMachines;
    return deptMachines.filter(m => allowedTypes.includes(m.type));
  };

  // Helper: check if a step's order is due within the next 7 days
  const isDueWithin7Days = (step: WorkCenterStep) => {
    const due = step.item.order.dueDate;
    if (!due) return false;
    const dueMs = new Date(due).getTime();
    const now = Date.now();
    const in7Days = now + 7 * 24 * 60 * 60 * 1000;
    return dueMs <= in7Days;
  };

  // Combined filter: owner + selected order + due date
  const matchesAllFilters = (step: WorkCenterStep) => {
    if (!matchesOwnerFilter(step)) return false;
    if (selectedOrder && step.item.order.orderNumber !== selectedOrder) return false;
    if (dueFilter === '7days' && !isDueWithin7Days(step)) return false;
    return true;
  };

  const waitingSteps = steps.filter(s => s.status === 'WAIT_TO_PROCESS' && matchesAllFilters(s));
  const activeSteps = steps.filter(s => ['ACKNOWLEDGED', 'IN_PROGRESS', 'DELAYED'].includes(s.status) && matchesAllFilters(s));

  // Unique order numbers for the order select dropdown (from ALL steps, before filtering)
  const uniqueOrders = useMemo(() => {
    const seen = new Map<string, string>();
    for (const s of steps) {
      const num = s.item.order.orderNumber;
      if (!seen.has(num)) seen.set(num, s.item.order.clientName || '');
    }
    return Array.from(seen.entries())
      .sort(([a], [b]) => a.localeCompare(b, undefined, { numeric: true }))
      .map(([orderNumber, clientName]) => ({ orderNumber, clientName }));
  }, [steps]);

  // Order-number text filter (applied on top of other filters, used in queue list view)
  const orderFilterNorm = orderFilter.trim().toLowerCase();
  const filteredWaitingSteps = orderFilterNorm
    ? waitingSteps.filter(s => s.item.order.orderNumber.toLowerCase().includes(orderFilterNorm))
    : waitingSteps;
  const filteredActiveSteps = orderFilterNorm
    ? activeSteps.filter(s => s.item.order.orderNumber.toLowerCase().includes(orderFilterNorm))
    : activeSteps;
  
  const PRIORITY_WEIGHT: Record<string, number> = { URGENT: 4, HIGH: 3, MEDIUM: 2, LOW: 1 };
  const getDueTimestamp = (value?: string | null) => {
    if (!value) return Number.POSITIVE_INFINITY;
    const ts = new Date(value).getTime();
    return Number.isFinite(ts) ? ts : Number.POSITIVE_INFINITY;
  };

  const queueSteps = [...waitingSteps, ...activeSteps].sort((a, b) => {
    const aOrder = a.item?.order;
    const bOrder = b.item?.order;

    const dueDiff = getDueTimestamp(aOrder?.dueDate) - getDueTimestamp(bOrder?.dueDate);
    if (dueDiff !== 0) return dueDiff;

    const priorityDiff = (PRIORITY_WEIGHT[bOrder?.priority || 'LOW'] || 0) - (PRIORITY_WEIGHT[aOrder?.priority || 'LOW'] || 0);
    if (priorityDiff !== 0) return priorityDiff;

    // Keep queue deterministic when due date and priority are equal.
    const orderNoA = String(aOrder?.orderNumber || '');
    const orderNoB = String(bOrder?.orderNumber || '');
    return orderNoA.localeCompare(orderNoB, undefined, { numeric: true, sensitivity: 'base' });
  });
  
  const selectedStep = queueSteps.find(step => step.id === selectedStepId) || null;

  useEffect(() => {
    setPendingMachineByStep(prev => {
      const next: Record<string, string> = {};
      for (const step of steps) {
        if (!step.assignedMachineId && prev[step.id]) {
          next[step.id] = prev[step.id];
        }
      }
      return next;
    });
  }, [steps]);

  useEffect(() => {
    if (selectedStep) {
      setSelectedItemId(selectedStep.itemId);
      const qty = selectedStep.item.quantity;
      if (qty > 1) {
         setPartialQty(qty);
      } else {
         setPartialQty('');
      }
      // Auto-load attachments for badge indicator
      loadAttachments(selectedStep.itemId);
    }
  }, [selectedStep]);

  // Load siblings (batches in the same family)
  useEffect(() => {
    if (selectedStep?.itemId) {
      api.get(`/workflows/item/${selectedStep.itemId}/siblings`)
        .then(r => setSiblings(r.data))
        .catch(() => setSiblings([]));
    } else {
      setSiblings([]);
    }
  }, [selectedStep?.itemId]);

  // Auto-selection behavior
  useEffect(() => {
    // If we have a selected step and it's still in the queue, keep it - do nothing
    if (selectedStepId && selectedStep) return;

    // Step was completed/moved out of queue - try to stick with the same ITEM
    if (selectedStepId && !selectedStep && selectedItemId) {
      const nextStepForSameItem = queueSteps.find(s => s.itemId === selectedItemId);
      if (nextStepForSameItem) {
        setSelectedStepId(nextStepForSameItem.id);
        return;
      }
    }

    // No step selected at all (initial load, department change, or item fully done)
    if (activeSteps.length > 0) {
      setSelectedStepId(activeSteps[0].id);
    } else if (queueSteps.length > 0) {
      setSelectedStepId(queueSteps[0].id);
    }
  }, [queueSteps, activeSteps, selectedStepId, selectedStep, selectedItemId]);

  const selectStep = (stepId: string) => {
    setSelectedStepId(stepId);
    setFocusMode(true);
  };

  const getValidStatuses = (step: WorkCenterStep) => {
    // If step is not yet acknowledged, ONLY show Acknowledge button
    if (step.status === 'WAIT_TO_PROCESS') {
      return ['ACKNOWLEDGED'];
    }

    // After acknowledgment, show standard flow but hide Acknowledge
    const stepConfig = STEP_DEFINITIONS[step.stepType as StepType];
    return (stepConfig?.statuses || []).filter(s => s !== 'ACKNOWLEDGED');
  };

  const getStartStatus = (step: WorkCenterStep) => {
    return step.stepType === 'CUTTING' ? 'START_CUT' : 'STARTED';
  };

  const stepRequiresMachine = (step: WorkCenterStep) =>
    (MACHINE_REQUIRED_STEPS as readonly string[]).includes(step.stepType) && getStepMachines(step).length > 0;

  const getMachineForStart = (step: WorkCenterStep) =>
    step.assignedMachineId || pendingMachineByStep[step.id] || '';

  const hasMachineReadyForStart = (step: WorkCenterStep) => Boolean(getMachineForStart(step));

  const needsMachineAssignment = (step: WorkCenterStep) =>
    (MACHINE_REQUIRED_STEPS as readonly string[]).includes(step.stepType)
    && !step.assignedMachineId
    && getStepMachines(step).length > 0
    && ['ACKNOWLEDGED', 'WAIT_TO_PROCESS'].includes(step.status);

  const getRecommendedAction = (step: WorkCenterStep) => {
    if (step.status === 'WAIT_TO_PROCESS') {
      return {
        label: t('workCenter.recommendations.acknowledgeTask'),
        icon: <HiOutlineCheckCircle size={18} />,
        onClick: () => acknowledgeStep(step.id),
      };
    }

    // Specialized steps (Warehouse, Materials, Accessories) do not have a Start/Finish flow.
    // They are updated directly via the Quick Status buttons after acknowledgment.
    if (step.stepType === 'RAW_MATERIAL_ISSUE' || step.stepType === 'ACCESSORIES_ISSUE') {
      return null;
    }
    
    // ... remainder of standard logic
    if (needsMachineAssignment(step) && !hasMachineReadyForStart(step)) {
      return {
        label: t('workCenter.recommendations.assignMachineToStart'),
        icon: <HiOutlineDesktopComputer size={18} />,
        onClick: () => undefined,
        disabled: true,
      };
    }

    const startStatus = getStartStatus(step);
    if (step.status === 'ACKNOWLEDGED') {
      const machineForStart = getMachineForStart(step);
      return {
        label: t('workCenter.recommendations.startStep', { step: getStepName(step) }),
        icon: <HiOutlinePlay size={18} />,
        onClick: () => updateStatus(step.id, startStatus, machineForStart || undefined),
      };
    }

    if (step.status === 'IN_PROGRESS') {
      return {
        label: t('workCenter.finishStep'),
        icon: <HiOutlineCheckCircle size={18} />,
        onClick: () => updateStatus(step.id, 'FINISHED', undefined, undefined, undefined, typeof partialQty === 'number' ? partialQty : undefined),
      };
    }

    if (step.status === 'DELAYED') {
      // Paused steps due to order ON_HOLD - show disabled guidance
      if (isPausedStep(step)) {
        return {
          label: t('workCenter.recommendations.orderOnHold', 'Order is On Hold - actions disabled'),
          icon: <HiOutlineClock size={18} />,
          onClick: () => {},
          disabled: true,
        };
      }
      return {
        label: t('workCenter.recommendations.resumeWork'),
        icon: <HiOutlineLightningBolt size={18} />,
        onClick: () => updateStatus(step.id, 'IN_PROGRESS'),
      };
    }

    return null;
  };

  const openHoldModal = (stepId: string, preset = '') => {
    setHoldNotes(preset);
    setHoldModal({ stepId, open: true });
  };

  const openQualityModal = (stepId: string, status: ExceptionStatus = 'PART_QUALITY_ISSUE', preset = '') => {
    setQualityNotes(preset);
    setQualityModal({ stepId, open: true, status });
  };

  const selectedStepNote = selectedStep?.qualityNotes || selectedStep?.notes || '';
  const selectedItemInstruction = selectedStep?.item?.managerNotes || '';
  const selectedItemSalesNotes = selectedStep?.item?.notes || '';

  return (
    <div className="work-center animate-fade-in">
      {/* Header - compact on mobile focus mode */}
      <div className="page-header" style={isMobile && focusMode ? { marginBottom: '0.25rem' } : undefined}>
        {! (isMobile && focusMode) && (
          <div>
            <h1>{t('workCenter.title')}</h1>
            <p className="text-muted">{t('workCenter.subtitle')}</p>
          </div>
        )}
        <div className="wc-header-actions" style={isMobile && focusMode ? { width: '100%' } : undefined}>
          {['ADMIN', 'PRODUCTION_MANAGER'].includes(user?.role || '') ? (
            <select
              className="wc-dept-select"
              value={selectedDept}
              onChange={e => setSelectedDept(e.target.value)}
              style={isMobile && focusMode ? { width: '100%', padding: '0.65rem' } : undefined}
            >
              {departments.map(d => (
                <option key={d.id} value={d.id}>
                  {t(`departments.${d.name}`, { defaultValue: d.name })}
                </option>
              ))}
            </select>
          ) : (
            <h2 className="m-0 text-primary" style={{ fontSize: '1.25rem', fontWeight: 600 }}>
              {departments.find(d => d.id === selectedDept) ? t(`departments.${departments.find(d => d.id === selectedDept)?.name}`, { defaultValue: departments.find(d => d.id === selectedDept)?.name }) : t('nav.workCenter')}
            </h2>
          )}
          {! (isMobile && focusMode) && (
            <>
              <button
                className={`btn btn-sm ${focusMode ? 'btn-primary' : 'btn-secondary'}`}
                onClick={() => setFocusMode(current => !current)}
                style={isMobile ? { display: 'none' } : undefined}
              >
                <HiOutlineLightningBolt size={16} /> {focusMode ? t('workCenter.exitFocus') : t('workCenter.operatorFocus')}
              </button>
              <button className="btn btn-secondary btn-sm" onClick={() => setScannerOpen(true)}>
                <HiOutlineCamera size={16} /> {t('workCenter.scanToFocus')}
              </button>
              <button className="btn btn-ghost btn-sm" onClick={loadSteps}>
                <HiOutlineRefresh size={16} /> {t('common.refresh')}
              </button>
            </>
          )}
          <div
            style={{
              display: 'flex',
              gap: '0.35rem',
              marginLeft: isMobile ? 0 : '0.5rem',
              width: isMobile && focusMode ? '100%' : 'auto',
            }}
          >
            <button
              className={`btn btn-sm ${ownerFilter === 'all' ? 'btn-primary' : 'btn-ghost'}`}
              onClick={() => setOwnerFilter('all')}
              title={t('workCenter.ownerFilterAll', 'Show all items')}
            >
              {t('workCenter.ownerFilterAllShort', 'All')}
            </button>
            <button
              className={`btn btn-sm ${ownerFilter === 'mine' ? 'btn-primary' : 'btn-ghost'}`}
              onClick={() => setOwnerFilter('mine')}
              title={t('workCenter.ownerFilterMine', 'Show my assigned items')}
            >
              {t('workCenter.ownerFilterMineShort', 'Mine')}
            </button>
            <button
              className={`btn btn-sm ${ownerFilter === 'unassigned' ? 'btn-primary' : 'btn-ghost'}`}
              onClick={() => setOwnerFilter('unassigned')}
              title={t('workCenter.ownerFilterUnassigned', 'Show unassigned items')}
            >
              {t('workCenter.ownerFilterUnassignedShort', 'Unassigned')}
            </button>
          </div>

          {/* Order select + Due date filter row */}
          <div
            style={{
              display: 'flex',
              gap: '0.35rem',
              alignItems: 'center',
              width: isMobile && focusMode ? '100%' : 'auto',
              flexWrap: 'wrap',
            }}
          >
            {/* Order select dropdown */}
            <div style={{ position: 'relative', flex: isMobile && focusMode ? 1 : 'none', minWidth: 0 }}>
              <HiOutlineClipboardList
                size={14}
                style={{
                  position: 'absolute', left: 8, top: '50%', transform: 'translateY(-50%)',
                  color: selectedOrder ? 'var(--accent-primary)' : 'var(--text-muted)', pointerEvents: 'none',
                }}
              />
              <select
                value={selectedOrder}
                onChange={e => setSelectedOrder(e.target.value)}
                style={{
                  width: '100%',
                  minWidth: isMobile ? 0 : 155,
                  padding: '0.4rem 0.5rem 0.4rem 1.7rem',
                  fontSize: '0.8rem',
                  fontFamily: 'inherit',
                  fontWeight: selectedOrder ? 600 : 400,
                  color: selectedOrder ? 'var(--accent-primary)' : 'var(--text-secondary)',
                  background: selectedOrder ? 'rgba(99,102,241,0.12)' : 'var(--bg-input)',
                  border: `1px solid ${selectedOrder ? 'rgba(99,102,241,0.4)' : 'var(--border-color)'}`,
                  borderRadius: '8px',
                  cursor: 'pointer',
                  appearance: 'auto' as any,
                }}
              >
                <option value="">{t('workCenter.allOrders', 'All Orders')} ({uniqueOrders.length})</option>
                {uniqueOrders.map(o => (
                  <option key={o.orderNumber} value={o.orderNumber}>
                    {o.orderNumber}{o.clientName ? ` — ${o.clientName}` : ''}
                  </option>
                ))}
              </select>
            </div>

            {/* 7-day due filter */}
            <button
              className={`btn btn-sm ${dueFilter === '7days' ? 'btn-primary' : 'btn-ghost'}`}
              onClick={() => setDueFilter(f => f === '7days' ? 'all' : '7days')}
              title={t('workCenter.dueFilter7Days', 'Show only orders due within 7 days')}
              style={{ whiteSpace: 'nowrap', flexShrink: 0 }}
            >
              <HiOutlineCalendar size={14} />
              {t('workCenter.dueFilter7DaysShort', '7 Days')}
            </button>

            {/* Active filter count */}
            {(selectedOrder || dueFilter !== 'all') && (
              <span style={{
                fontSize: '0.75rem', color: 'var(--accent-primary)', fontWeight: 600,
                whiteSpace: 'nowrap',
              }}>
                {waitingSteps.length + activeSteps.length} item(s)
              </span>
            )}
          </div>
        </div>
      </div>

      {selectedStep && (
        <section className="glass-card wc-focus-shell" style={{ borderColor: ROUTE_COLORS[selectedStep.subProcess?.route || selectedStep.item.material] || 'rgba(99,102,241,0.25)' }}>
          <div className="wc-focus-header" style={{ alignItems: 'center' }}>
            <div style={{ flex: 1, minWidth: 0 }}>
              <div
                style={{
                  display: 'flex',
                  alignItems: isMobile ? 'stretch' : 'center',
                  gap: '0.75rem',
                  flexDirection: isMobile ? 'column' : 'row',
                }}
              >
                <div style={{ display: 'flex', alignItems: 'center', gap: '0.35rem', minWidth: 0 }}>
                  <h2
                    style={{
                      margin: '0.15rem 0 0.25rem',
                      wordBreak: 'normal',
                      overflowWrap: 'normal',
                      textAlign: isMobile ? 'start' : 'start',
                    }}
                  >
                    {selectedStep.item.productName}
                  </h2>
                  {getSupervisorTranslation(selectedStep.item) && (
                    <button
                      type="button"
                      className="wc-translation-trigger"
                      onClick={() => void openTranslationDialogForText(
                        selectedStep.item.productName,
                        getSupervisorTranslation(selectedStep.item),
                        'item_name',
                      )}
                      aria-label="Show English translation"
                      title="Show English translation"
                    >
                      ?
                    </button>
                  )}
                </div>
                <div
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    gap: '0.75rem',
                    marginLeft: 'auto',
                    whiteSpace: isMobile ? 'normal' : 'nowrap',
                    flexWrap: isMobile ? 'wrap' : 'nowrap',
                    justifyContent: 'flex-end',
                    flexShrink: 0,
                  }}
                >
                  {selectedStep.item.order.dueDate && (
                    <>
                      <div style={{ fontSize: '1.25rem', textTransform: 'uppercase', color: 'var(--text-muted)', fontWeight: 700 }}>
                        <span>{t('orders.dueDate', 'Due Date')}:</span>
                      </div>
                      <div style={{ fontSize: '1.65rem', fontWeight: 800, color: 'var(--text-primary)', lineHeight: 1, whiteSpace: 'nowrap' }}>
                        {new Date(selectedStep.item.order.dueDate).toLocaleDateString(i18n.language === 'ar' ? 'ar-EG' : i18n.language, { month: 'short', day: 'numeric', year: 'numeric' })}
                      </div>
                    </>
                  )}
                  <span className={`wc-priority ${priorityClass(selectedStep.item.order.priority)}`} style={{ fontSize: '0.8rem', padding: '4px 12px', flexShrink: 0 }}>
                    {t(`orders.priorities.${selectedStep.item.order.priority}`, selectedStep.item.order.priority) as string}
                  </span>
                  <div
                    className="wc-status-badge wc-status-badge-lg"
                    style={{
                      background: getDisplayColor(selectedStep),
                      fontSize: isMobile ? '0.75rem' : undefined,
                      padding: isMobile ? '4px 10px' : undefined,
                      minHeight: isMobile ? 'auto' : undefined,
                      whiteSpace: 'nowrap',
                    }}
                  >
                    {isPausedStep(selectedStep) ? 'Order On Hold' : t(`workCenter.messages.${(selectedStep.customStatus || selectedStep.status).toLowerCase()}`, (selectedStep.customStatus || selectedStep.status).replace(/_/g, ' ')) as string}
                  </div>
                </div>
              </div>
              <p
                className="text-muted"
                style={{
                  margin: 0,
                  display: 'flex',
                  flexWrap: isMobile ? 'wrap' : 'nowrap',
                  alignItems: 'center',
                  gap: isMobile ? '0.35rem' : '1rem',
                  whiteSpace: isMobile ? 'normal' : 'nowrap',
                }}
              >
                <span>{selectedStep.item.order.orderNumber}</span>
                <span>-</span>
                <span>{selectedStep.item.order.clientName}</span>
                {getWoodOwnerName(selectedStep) && (
                  <>
                    <span>-</span>
                    <span>{t('workCenter.woodOwner', 'Owner')}: {getWoodOwnerName(selectedStep)}</span>
                  </>
                )}
                {getItemColor(selectedStep.item) && (
                  <>
                    <span>-</span>
                    <span>{t('itemForm.colorFinish', 'Color/Finish')}: {getItemColor(selectedStep.item)}</span>
                  </>
                )}
                <span>-</span>
                <span>{t('itemForm.quantity')}: {selectedStep.item.quantity}</span>
              </p>
            </div>

          </div>

          <div className="wc-focus-grid">
            <div className="wc-focus-main">
              {(selectedStep.customStatus === 'AMENDED_CANCELLED' || (selectedStep.item?.notes || '').includes('[AMENDED')) && (
                <div style={{
                  background: 'rgba(239, 68, 68, 0.15)',
                  border: '2px solid #ef4444',
                  borderRadius: '10px',
                  padding: '12px 16px',
                  marginBottom: '1rem',
                  color: '#ef4444',
                  fontWeight: 700,
                  fontSize: '0.9rem',
                  display: 'flex',
                  alignItems: 'center',
                  gap: '10px'
                }}>
                  <span style={{ fontSize: '1.4rem' }}>🚫</span>
                  <div>
                    <div>REPLACED BY ORDER AMENDMENT (V2)</div>
                    <div style={{ fontSize: '0.75rem', fontWeight: 500, opacity: 0.9 }}>
                      Do not process this item. An updated replacement item has been issued for production.
                    </div>
                  </div>
                </div>
              )}
              <div className="wc-focus-stats">
                <div className="wc-focus-stat">
                  <span className="wc-focus-stat-label">{t('workCenter.stepName', 'Step')}</span>
                  <span>{getStepName(selectedStep)}</span>
                </div>
                <div className="wc-focus-stat">
                  <span className="wc-focus-stat-label">{t('workCenter.time')}</span>
                  <span>{formatTime(selectedStep.startTime)} / {formatDuration(selectedStep.actualDurationMinutes)}</span>
                </div>
              </div>

              {!isMobile && (
              <div className="wc-focus-guidance">
                <div className="wc-focus-guidance-title">{t('workCenter.recommendedNextAction')}</div>
                <div className="wc-focus-guidance-copy">
                  {selectedStep.status === 'WAIT_TO_PROCESS' && t('workCenter.recommendations.receiveFirst')}
                  {selectedStep.status === 'ACKNOWLEDGED' && !needsMachineAssignment(selectedStep) && t('workCenter.recommendations.readyToStart')}
                  {selectedStep.status === 'ACKNOWLEDGED' && needsMachineAssignment(selectedStep) && t('workCenter.recommendations.chooseMachine')}
                  {selectedStep.status === 'IN_PROGRESS' && t('workCenter.recommendations.useQuickStatus')}
                  {selectedStep.status === 'DELAYED' && isPausedStep(selectedStep) && t('workCenter.recommendations.orderOnHoldDesc', 'This step is paused because the order was put On Hold. It will resume automatically when the hold is lifted.')}
                  {selectedStep.status === 'DELAYED' && !isPausedStep(selectedStep) && t('workCenter.recommendations.resolveHold')}
                </div>
              </div>
              )}

              {selectedStepNote && (
                <div className="wc-focus-alert">
                  <div className="wc-focus-alert-title wc-note-title-row">
                    <span>{selectedStep.status === 'DELAYED' ? t('workCenter.currentBlocker') : t('workCenter.operatorNote')}</span>
                    <button
                      type="button"
                      className="wc-translation-trigger"
                      onClick={() => void openTranslationDialogForText(selectedStepNote, null, 'item_note')}
                      aria-label="Show English translation"
                      title="Show English translation"
                    >
                      ?
                    </button>
                  </div>
                  <div className="wc-focus-alert-copy">{selectedStepNote}</div>
                </div>
              )}

              {(selectedItemInstruction || selectedItemSalesNotes) && (
                <div className="wc-focus-panel">
                  <div className="wc-focus-panel-title">{t('workCenter.itemContext')}</div>
                  <div className="wc-context-stack">
                    {selectedItemInstruction && (
                      <div className="wc-context-card wc-context-card-manager">
                        <div className="wc-context-title wc-note-title-row">
                          <span>{t('workCenter.managerInstructions')}</span>
                          <button
                            type="button"
                            className="wc-translation-trigger"
                            onClick={() => void openTranslationDialogForText(selectedItemInstruction, null, 'item_note')}
                            aria-label="Show English translation"
                            title="Show English translation"
                          >
                            ?
                          </button>
                        </div>
                        <div className="wc-context-copy">{selectedItemInstruction}</div>
                      </div>
                    )}
                    {selectedItemSalesNotes && (
                      <div className="wc-context-card">
                        <div className="wc-context-title wc-note-title-row">
                          <span>{t('workCenter.originalNotes')}</span>
                          <button
                            type="button"
                            className="wc-translation-trigger"
                            onClick={() => void openTranslationDialogForText(selectedItemSalesNotes, null, 'item_note')}
                            aria-label="Show English translation"
                            title="Show English translation"
                          >
                            ?
                          </button>
                        </div>
                        <div className="wc-context-copy">{selectedItemSalesNotes}</div>
                      </div>
                    )}
                  </div>
                </div>
              )}

              <div className="wc-focus-primary-actions">
                {/* Individual status buttons below handled in wc-status-buttons bar */}


                {/* Partial Qty + Finish (IN_PROGRESS only) */}
                {selectedStep.status === 'IN_PROGRESS' && (
                  <div style={{ display: 'flex', flexDirection: 'column', gap: '0.5rem', width: '100%', padding: '1rem', border: '1px solid var(--border-color)', borderRadius: '8px', background: 'rgba(255,255,255,0.02)' }}>
                    {(Number(selectedStep.item.quantity) > 1 || Number(selectedStep.totalQty) > 1) && (
                      <div className="wc-machine-select" style={{ margin: 0, padding: 0, background: 'transparent', boxShadow: 'none' }}>
                        <label style={{ fontSize: '0.9rem', fontWeight: 600, color: 'var(--accent-primary)', marginBottom: '0.5rem', display: 'block' }}>
                          {t('workCenter.completedQuantity', 'Completed Qty to Handoff')} 
                          <span style={{ marginLeft: '0.5rem', opacity: 0.7, fontWeight: 400 }}>
                            ({selectedStep.completedQty || 0} / {selectedStep.item.quantity})
                          </span>
                        </label>
                        <input 
                          type="number" 
                          className="default-input"
                          style={{ 
                            padding: '0.75rem', 
                            fontSize: '1.1rem',
                            background: 'var(--surface-color, #1a1a1a)', 
                            border: '2px solid var(--accent-primary)', 
                            borderRadius: '6px', 
                            width: '100%',
                            color: '#fff'
                          }}
                          min={1}
                          max={(selectedStep.totalQty || selectedStep.item.quantity) - (selectedStep.completedQty || 0)}
                          value={partialQty}
                          onChange={e => setPartialQty(e.target.value ? Number(e.target.value) : '')}
                        />
                      </div>
                    )}
                    <button
                      className="btn btn-secondary btn-lg wc-big-action"
                      style={{ width: '100%', margin: 0 }}
                      onClick={() => updateStatus(selectedStep.id, 'FINISHED', undefined, undefined, undefined, typeof partialQty === 'number' ? partialQty : undefined)}
                    >
                      <HiOutlineCheckCircle size={18} />
                      {t('workCenter.finishStep')}
                    </button>
                  </div>
                )}

                {/* Revert Start (IN_PROGRESS only) */}
                {selectedStep.status === 'IN_PROGRESS' && (
                  <button
                    className="btn btn-ghost btn-lg wc-big-action"
                    style={{ color: '#f59e0b', borderColor: '#f59e0b' }}
                    onClick={() => updateStatus(selectedStep.id, 'REVERT_TO_ACKNOWLEDGED')}
                  >
                    <HiOutlineRewind size={18} />
                    {t('workCenter.revertStart', 'Revert Start')}
                  </button>
                )}

                {/* Scan - Hold - Attachments one row */}
                <div style={{ display: 'flex', gap: '0.4rem', width: '100%', overflow: 'hidden' }}>
                  <button
                    className="btn btn-secondary btn-sm"
                    style={{ minHeight: 44, padding: '0.4rem 0.6rem', flexShrink: 0 }}
                    onClick={() => setScannerOpen(true)}
                    title={t('workCenter.scanAnotherTask')}
                  >
                    <HiOutlineCamera size={20} />
                  </button>

                  {!isPausedStep(selectedStep) && (
                    <button
                      className="btn btn-ghost btn-sm"
                      style={{ flex: 1, minWidth: 0, minHeight: 44, fontSize: '0.75rem', color: '#f59e0b', borderColor: 'rgba(245,158,11,0.4)' }}
                      onClick={() => openHoldModal(selectedStep.id)}
                    >
                      <HiOutlineClock size={16} />
                      {t('workCenter.putOnHold')}
                    </button>
                  )}

                  <button
                    className="btn btn-ghost btn-sm"
                    style={{ flex: 1, minWidth: 0, minHeight: 44, fontSize: '0.75rem', position: 'relative' }}
                    onClick={() => {
                      setAttachmentModal(true);
                      loadAttachments(selectedStep.itemId);
                    }}
                  >
                    <HiOutlinePaperClip size={16} />
                    {isMobile ? t('workCenter.attach', 'Attach') : t('workCenter.attachments', 'Attachments')}
                    {attachments.length === 0 && !attachmentsLoading && (
                      <span style={{
                        position: 'absolute', top: 2, right: 2,
                        width: 7, height: 7, borderRadius: '50%',
                        background: '#ef4444',
                        boxShadow: '0 0 0 2px var(--surface-color)'
                      }} />
                    )}
                  </button>
                </div>
              </div>
            </div>

            <div className="wc-focus-side">
              {/* Machine assignment - always visible */}
              {needsMachineAssignment(selectedStep) && getStepMachines(selectedStep).length > 0 && (
                <div className="wc-machine-select wc-focus-panel">
                  <label>{t('workCenter.assignMachine')}</label>
                  <select
                    className="wc-select"
                    value={pendingMachineByStep[selectedStep.id] || ''}
                    onChange={e => {
                      setPendingMachineByStep(prev => ({ ...prev, [selectedStep.id]: e.target.value }));
                    }}
                  >
                    <option value="" disabled>{t('workCenter.selectMachine')}</option>
                    {getStepMachines(selectedStep).map(m => (
                      <option key={m.id} value={m.id}>{m.name} ({m.code})</option>
                    ))}
                  </select>
                </div>
              )}

              <div className="wc-focus-panel" style={isMobile ? { padding: '0.75rem', width: '100%', overflow: 'hidden' } : undefined}>
                <div className="wc-focus-panel-title">{getStepName(selectedStep)}</div>
                <div 
                  className="wc-status-buttons wc-status-buttons-lg" 
                  style={isMobile ? { 
                    flexWrap: 'nowrap', 
                    width: '100%',
                    gap: '0.2rem',
                    justifyContent: 'space-between'
                  } : undefined}
                >
                  {getValidStatuses(selectedStep).map(st => {
                    const isStartStatus = START_STATUSES.includes(st);
                    const machineForStart = getMachineForStart(selectedStep);
                    let isDisabled = st === selectedStep.customStatus || (isStartStatus && stepRequiresMachine(selectedStep) && !machineForStart);
                    
                    // Prevent bypassing Acknowledge in Focus Mode
                    if (isStartStatus && selectedStep.status === 'WAIT_TO_PROCESS') {
                      isDisabled = true;
                    }

                    return (
                      <button
                        key={st}
                        className={`btn ${st === selectedStep.customStatus ? 'btn-primary' : 'btn-ghost'}`}
                        onClick={() => {
                          if (st === 'ACKNOWLEDGED') {
                            acknowledgeStep(selectedStep.id);
                          } else if ((selectedStep.stepType === 'FIRST_QC' || selectedStep.stepType === 'QUALITY_CONTROL')
                            && ['PART_QUALITY_ISSUE', 'REWORK_REQUIRED', 'REJECTED'].includes(st)) {
                            openQualityModal(selectedStep.id, st as ExceptionStatus);
                          } else if (st === 'HOLD' || st === 'ON_HOLD') {
                            openHoldModal(selectedStep.id);
                          } else if (st === 'FINISHED' || st === 'ISSUED' || st === 'QUALITY_APPROVED' || st === 'DELIVERED') {
                            updateStatus(selectedStep.id, st, undefined, undefined, undefined, typeof partialQty === 'number' ? partialQty : undefined);
                          } else {
                            updateStatus(selectedStep.id, st, isStartStatus ? (machineForStart || undefined) : undefined);
                          }
                        }}
                        disabled={isDisabled}
                        style={{
                          borderColor: STATUS_COLORS[st],
                          color: st === selectedStep.customStatus ? '#fff' : STATUS_COLORS[st],
                          backgroundColor: st === selectedStep.customStatus ? STATUS_COLORS[st] : 'transparent',
                          opacity: isDisabled && st !== selectedStep.customStatus ? 0.3 : 1,
                          whiteSpace: 'nowrap',
                          flexShrink: 1,
                          flexGrow: 1,
                          padding: isMobile ? '0.3rem 0.1rem' : undefined,
                          fontSize: isMobile ? '0.66rem' : undefined,
                          minWidth: 0,
                        }}
                      >
                        {isMobile
                          ? (t(`workCenter.shortStatus.${st}`, SHORT_STATUS[st] || st.replace(/_/g, ' ')))
                          : (t(`workCenter.messages.${st.toLowerCase()}`, st.replace(/_/g, ' ')) as string)}
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Mobile: collapsible toggle for batches & shortcuts */}
              {isMobile && (
                <button
                  className="btn btn-ghost btn-sm"
                  onClick={() => setMobileSideExpanded(prev => !prev)}
                  style={{
                    width: '100%', justifyContent: 'center',
                    padding: '0.5rem', fontSize: '0.8rem',
                    border: '1px dashed var(--border-color)',
                    borderRadius: '8px', marginBottom: '0.4rem',
                  }}
                >
                  {mobileSideExpanded ? '- ' + t('common.lessOptions', 'Hide Details') : '+ ' + t('workCenter.batchesAndShortcutsToggle', 'Batches - Shortcuts')}
                </button>
              )}

              <div style={isMobile && !mobileSideExpanded ? { display: 'none' } : undefined}>
              {/* Parallel Batches */}
              <div className="wc-focus-panel" style={{ border: '1px solid var(--accent-primary-hover)', background: 'rgba(99, 102, 241, 0.05)' }}>
                <div className="wc-focus-panel-title" style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', color: 'var(--accent-primary-hover)' }}>
                  <HiOutlineViewGrid size={18} />
                  {t('workCenter.parallelBatches', 'Parallel Batches')}
                </div>
                <div className="wc-context-stack" style={{ marginTop: '0.75rem' }}>
                  {siblings.length <= 1 ? (
                    <div style={{ fontSize: '0.85rem', color: 'var(--text-muted)', fontStyle: 'italic' }}>
                      {t('workCenter.noOtherActiveBatches', 'No other active batches in family')}
                    </div>
                  ) : (
                    siblings.map(sib => {
                      const activeStep = sib.workflowSteps?.[0] || sib.subProcesses?.[0]?.steps?.[0];
                      if (!activeStep && sib.id === selectedStep?.itemId) return null;
                      
                      return (
                        <div 
                          key={sib.id} 
                          className={`wc-context-card ${sib.id === selectedStep?.itemId ? 'wc-context-card-manager' : ''}`}
                          style={{ 
                            cursor: (activeStep && (activeStep.workflowStep.departmentId === selectedDept || hasPermission('WORKCENTER_DEPT_SWITCH'))) ? 'pointer' : 'default',
                            opacity: activeStep ? 1 : 0.6
                          }}
                          onClick={() => {
                            if (activeStep && (activeStep.workflowStep.departmentId === selectedDept || hasPermission('WORKCENTER_DEPT_SWITCH'))) {
                              setSelectedStepId(activeStep.id);
                            }
                          }}
                        >
                          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start' }}>
                            <div style={{ fontWeight: 600, fontSize: '0.9rem' }}>
                              {sib.productName}
                              {sib.id === selectedStep?.itemId && <span style={{ marginLeft: '0.5rem', fontSize: '0.7rem', background: 'var(--accent-primary)', padding: '2px 6px', borderRadius: '4px', verticalAlign: 'middle' }}>{t('common.current', 'Current')}</span>}
                            </div>
                            <div style={{ fontSize: '0.85rem', fontWeight: 700 }}>{sib.quantity} pcs</div>
                          </div>
                          
                          {activeStep ? (
                            <div style={{ marginTop: '0.5rem', fontSize: '0.8rem' }}>
                              <div style={{ color: 'var(--accent-primary)' }}>
                                {activeStep.workflowStep.department?.name || 'Unknown Dept'}
                              </div>
                              <div style={{ display: 'flex', justifyContent: 'space-between', marginTop: '0.2rem' }}>
                                <span style={{ color: 'var(--text-muted)' }}>{activeStep.workflowStep.name}</span>
                                <span className="wc-status-badge" style={{ fontSize: '0.65rem', padding: '1px 6px', background: STATUS_COLORS[activeStep.customStatus || activeStep.status] }}>
                                  {activeStep.customStatus || activeStep.status}
                                </span>
                              </div>
                            </div>
                          ) : (
                            <div style={{ marginTop: '0.3rem', fontSize: '0.75rem', color: 'var(--text-muted)' }}>
                              {t('workCenter.noActiveStep', 'No active step')}
                            </div>
                          )}
                        </div>
                      );
                    })
                  )}
                </div>
              </div>

              {/* Exception Shortcuts */}
              <div className="wc-focus-panel">
                <div className="wc-focus-panel-title">{t('workCenter.exceptionShortcuts')}</div>
                <div className="wc-shortcut-group">
                  {HOLD_REASON_PRESETS.map(reasonKey => (
                    <button
                      key={reasonKey}
                      className="btn btn-ghost btn-sm wc-shortcut-chip"
                      onClick={() => openHoldModal(selectedStep.id, t(`workCenter.presets.${reasonKey}`))}
                    >
                      {t('workCenter.hold')}: {t(`workCenter.presets.${reasonKey}`)}
                    </button>
                  ))}
                  {(selectedStep.stepType === 'FIRST_QC' || selectedStep.stepType === 'QUALITY_CONTROL') && QUALITY_REASON_PRESETS.map(reasonKey => (
                    <button
                      key={reasonKey}
                      className="btn btn-ghost btn-sm wc-shortcut-chip wc-shortcut-chip-danger"
                      onClick={() => openQualityModal(selectedStep.id, 'PART_QUALITY_ISSUE', t(`workCenter.presets.${reasonKey}`))}
                    >
                      {t('workCenter.issue')}: {t(`workCenter.presets.${reasonKey}`)}
                    </button>
                  ))}
                  {(selectedStep.stepType === 'FIRST_QC' || selectedStep.stepType === 'QUALITY_CONTROL') && (
                    <button
                      className="btn btn-ghost btn-sm wc-shortcut-chip wc-shortcut-chip-danger"
                      onClick={() => openQualityModal(selectedStep.id, 'REWORK_REQUIRED', t('workCenter.presets.reworkRequiredDesc'))}
                    >
                      {t('workCenter.sendToRework')}
                    </button>
                  )}
                  {(selectedStep.stepType === 'FIRST_QC' || selectedStep.stepType === 'QUALITY_CONTROL' || selectedStep.stepType === 'FINAL_QA_PACKING' || selectedStep.stepType === 'PACKAGING') && (
                    <button
                      className="btn btn-ghost btn-sm wc-shortcut-chip wc-shortcut-chip-danger"
                      onClick={() => openQualityModal(selectedStep.id, 'REJECTED', t('workCenter.presets.rejectedSupervisor'))}
                    >
                      {t('workCenter.rejectItem')}
                    </button>
                  )}
                </div>
              </div>
              </div>{/* end collapsible wrapper */}
            </div>
          </div>

          <div className="wc-focus-queue">
            <div className="wc-focus-panel-title">{t('workCenter.readyQueue')}</div>
            <div className="wc-focus-chips">
              {queueSteps.map(step => (
                <button
                  key={step.id}
                  className={`wc-focus-chip wc-focus-chip-${step.item.order.priority?.toLowerCase()} ${selectedStepId === step.id ? 'wc-focus-chip-active' : ''}`}
                  style={{ borderTop: `2px solid ${getOwnerColor(step)}` }}
                  onClick={() => setSelectedStepId(step.id)}
                >
                  <div className="wc-focus-chip-top">
                    <span className="wc-focus-chip-name">{step.item.productName}</span>
                    {isWoodOwnerApplicable(step) && (
                      <span
                        className="wc-owner-pill"
                        style={{
                          borderColor: `${getOwnerColor(step)}66`,
                          background: `${getOwnerColor(step)}22`,
                          color: getOwnerColor(step),
                        }}
                        title={`${t('workCenter.woodOwner', 'Owner')}: ${getWoodOwnerName(step) || t('common.unassigned', 'Unassigned')}`}
                      >
                        {getOwnerBadgeText(step)}
                      </span>
                    )}
                  </div>
                  <small>
                    {step.item.order.orderNumber} - {isPausedStep(step)
                      ? (isMobile ? 'HOLD' : 'On Hold')
                      : (isMobile
                          ? (SHORT_STATUS[step.customStatus || step.status] || (step.customStatus || step.status).replace(/_/g, ' '))
                          : (t(`workCenter.messages.${(step.customStatus || step.status).toLowerCase()}`, (step.customStatus || step.status).replace(/_/g, ' ')) as string)
                        )}
                    {getItemColor(step.item) && ` - ${getItemColor(step.item)}`}
                    {getWoodOwnerName(step) && ` - ${getWoodOwnerName(step)}`}
                  </small>
                </button>
              ))}
            </div>
          </div>
        </section>
      )}

      {/* Barcode Scanner Bar - hidden on mobile focus mode */}
      <div className="glass-card mb-4" style={{ 
        padding: '0.75rem 1rem', 
        display: (isMobile && focusMode) ? 'none' : 'flex', 
        alignItems: 'center' 
      }}>
        <form onSubmit={handleScan} style={{ display: 'flex', flex: 1, gap: '0.5rem' }}>
          <input
            type="text"
            className="default-input"
            style={{ flex: 1, padding: '0.5rem' }}
            placeholder={t('workCenter.scanPlaceholder')}
            value={barcodeStr}
            onChange={e => setBarcodeStr(e.target.value)}
            autoFocus
          />
          <button
            type="button"
            className="btn btn-secondary wc-scan-camera-btn"
            onClick={() => setScannerOpen(true)}
          >
            <HiOutlineCamera size={18} />
            {t('workCenter.camera')}
          </button>
          <button type="submit" className="btn btn-primary" style={{ padding: '0.5rem 1.5rem' }}>
            {t('workCenter.openTask')}
          </button>
        </form>
      </div>

      {scannerOpen && (
        <div className="modal-overlay" onClick={() => setScannerOpen(false)}>
          <div className="modal-content wc-scanner-modal" onClick={e => e.stopPropagation()}>
            <div className="wc-scanner-header">
              <div>
                <h3>{t('workCenter.scanToFocus')}</h3>
                <p className="text-muted">{t('workCenter.scanModalText')}</p>
              </div>
              <button className="btn btn-ghost" onClick={() => setScannerOpen(false)}>
                <HiOutlineX size={18} />
              </button>
            </div>

            <div className="wc-scanner-body">
              {scannerLoading ? (
                <div className="wc-scanner-loading">{t('workCenter.resolvingScan')}</div>
              ) : (
                <Scanner
                  onScan={(result) => handleCameraScan(result[0]?.rawValue || '')}
                  onError={(error) => console.log('Scanner error:', error)}
                  formats={['qr_code', 'code_128', 'code_39']}
                />
              )}
            </div>
          </div>
        </div>
      )}

      {loading ? (
        <div className="glass-card p-6 text-center text-muted">{t('common.loading')}</div>
      ) : steps.length === 0 ? (
        <div className="glass-card p-6 text-center">
          <p className="text-muted">{t('workCenter.noItems')}</p>
        </div>
      ) : (selectedStep && focusMode) ? (
        // Render Focus Mode content
        null // Actual focus mode logic is inside the {selectedStep && ...} block above
      ) : (
        <>
          {/* Order number filter bar */}
          <div style={{
            display: 'flex', alignItems: 'center', gap: '0.5rem',
            marginBottom: '1rem', padding: '0.6rem 1rem',
            background: 'rgba(99, 102, 241, 0.06)',
            border: '1px solid rgba(99, 102, 241, 0.2)',
            borderRadius: '12px',
          }}>
            <HiOutlineSearch size={16} style={{ color: 'var(--text-muted)', flexShrink: 0 }} />
            <input
              type="text"
              placeholder="Filter by order number..."
              value={orderFilter}
              onChange={e => setOrderFilter(e.target.value)}
              style={{
                flex: 1, background: 'none', border: 'none', outline: 'none',
                color: 'var(--text-primary)', fontSize: '0.9rem', fontFamily: 'inherit',
              }}
            />
            {orderFilter && (
              <button
                className="btn btn-ghost btn-sm"
                style={{ padding: '0.15rem 0.4rem', fontSize: '0.78rem' }}
                onClick={() => setOrderFilter('')}
                title="Clear filter"
              >
                <HiOutlineX size={14} /> Clear
              </button>
            )}
            {orderFilterNorm && (
              <span style={{ fontSize: '0.78rem', color: 'var(--text-muted)', whiteSpace: 'nowrap' }}>
                {filteredWaitingSteps.length + filteredActiveSteps.length} item(s)
              </span>
            )}
          </div>

          {/* Awaiting Acknowledgment */}
          {filteredWaitingSteps.length > 0 && (
            <section className="wc-section">
              <h2 className="wc-section-title">
                <span className="wc-badge wc-badge-warning">{filteredWaitingSteps.length}</span>
                {t('workCenter.awaitingAck')}
              </h2>
              <div className="wc-grid">
                {filteredWaitingSteps.map(step => (
                  <div
                    key={step.id}
                    className={`wc-card wc-card-waiting ${selectedStepId === step.id ? 'wc-card-selected' : ''}`}
                    style={{ borderTop: `2px solid ${getOwnerColor(step)}` }}
                    onClick={() => selectStep(step.id)}
                  >
                    <div className="wc-card-header">
                      <span className="wc-order-num" style={{ flex: 1 }}>{step.item.order.orderNumber}</span>
                      {step.item.order.dueDate && (
                        <span style={{ fontSize: '0.82rem', color: 'var(--text-muted)', fontWeight: 600 }}>
                          {new Date(step.item.order.dueDate).toLocaleDateString(undefined, { month: 'short', day: 'numeric' })}
                        </span>
                      )}
                      <div style={{ flex: 1, display: 'flex', justifyContent: 'flex-end' }}>
                        <div style={{ display: 'flex', alignItems: 'center', gap: '0.4rem' }}>
                          {isWoodOwnerApplicable(step) && (
                            <span
                              className="wc-owner-pill"
                              style={{
                                borderColor: `${getOwnerColor(step)}66`,
                                background: `${getOwnerColor(step)}22`,
                                color: getOwnerColor(step),
                              }}
                              title={`${t('workCenter.woodOwner', 'Owner')}: ${getWoodOwnerName(step) || t('common.unassigned', 'Unassigned')}`}
                            >
                              {getOwnerBadgeText(step)}
                            </span>
                          )}
                          <span className={`wc-priority ${priorityClass(step.item.order.priority)}`}>
                            {step.item.order.priority}
                          </span>
                        </div>
                      </div>
                    </div>
                    <div className="wc-card-body">
                      <div className="wc-product-title-row">
                        <h3 className="wc-product-name">{step.item.productName}</h3>
                        {getSupervisorTranslation(step.item) && (
                          <button
                            type="button"
                            className="wc-translation-trigger"
                            onClick={(e) => {
                              e.stopPropagation();
                              void openTranslationDialogForText(
                                step.item.productName,
                                getSupervisorTranslation(step.item),
                                'item_name',
                              );
                            }}
                            aria-label="Show English translation"
                            title="Show English translation"
                          >
                            ?
                          </button>
                        )}
                      </div>
                      <p className="wc-step-name">{getStepName(step)}</p>
                      <p className="wc-step-meta">
                        {step.item.order.clientName}
                        {getWoodOwnerName(step) && ` - ${t('workCenter.woodOwner', 'Owner')}: ${getWoodOwnerName(step)}`}
                        {getItemColor(step.item) && ` - ${t('itemForm.colorFinish', 'Color')}: ${getItemColor(step.item)}`}
                        {' - '}{t('itemForm.quantity')}: {step.item.quantity}
                        {step.subProcess && <span className="wc-route-tag">{step.subProcess.route}</span>}
                      </p>
                      {(step.item.managerNotes || step.item.notes) && (
                        <div className="wc-card-notes">
                          {step.item.managerNotes && <span className="wc-note-pill wc-note-pill-manager">{t('workCenter.managerInstructions')}</span>}
                          {step.item.notes && <span className="wc-note-pill">{t('workCenter.originalNotes')}</span>}
                        </div>
                      )}
                    </div>
                    <div className="wc-card-actions">
                      <button className="btn btn-primary btn-sm" onClick={() => acknowledgeStep(step.id)}>
                        <HiOutlineCheckCircle size={16} /> {t('workCenter.acknowledge')}
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </section>
          )}

          {/* Active Work */}
          {filteredActiveSteps.length > 0 && (
            <section className="wc-section">
              <h2 className="wc-section-title">
                <span className="wc-badge wc-badge-active">{filteredActiveSteps.length}</span>
                {t('workCenter.activeWork')}
              </h2>
              <div className="wc-grid">
                {filteredActiveSteps.map(step => {
                  const stepConfig = STEP_DEFINITIONS[step.stepType as StepType];
                  const validStatuses = stepConfig?.statuses || [];
                  const isQC = step.stepType === 'FIRST_QC' || step.stepType === 'QUALITY_CONTROL';
                  const needsMachine = stepRequiresMachine(step) && !step.assignedMachineId && ['ACKNOWLEDGED', 'WAIT_TO_PROCESS'].includes(step.status);

                  return (
                    <div
                      key={step.id}
                      className={`wc-card wc-card-active ${selectedStepId === step.id ? 'wc-card-selected' : ''}`}
                      style={{ borderTop: `2px solid ${getOwnerColor(step)}` }}
                      onClick={() => selectStep(step.id)}
                    >
                      <div className="wc-card-header">
                        <span className="wc-order-num" style={{ flex: 1 }}>{step.item.order.orderNumber}</span>
                        {step.item.order.dueDate && (
                          <span style={{ fontSize: '0.82rem', color: 'var(--text-muted)', fontWeight: 600 }}>
                            {new Date(step.item.order.dueDate).toLocaleDateString(undefined, { month: 'short', day: 'numeric' })}
                          </span>
                        )}
                        <div style={{ flex: 1, display: 'flex', justifyContent: 'flex-end' }}>
                          <div style={{ display: 'flex', alignItems: 'center', gap: '0.4rem' }}>
                            {isWoodOwnerApplicable(step) && (
                              <span
                                className="wc-owner-pill"
                                style={{
                                  borderColor: `${getOwnerColor(step)}66`,
                                  background: `${getOwnerColor(step)}22`,
                                  color: getOwnerColor(step),
                                }}
                                title={`${t('workCenter.woodOwner', 'Owner')}: ${getWoodOwnerName(step) || t('common.unassigned', 'Unassigned')}`}
                              >
                                {getOwnerBadgeText(step)}
                              </span>
                            )}
                            <div className="wc-status-badge" style={{ background: getDisplayColor(step) }}>
                              {getDisplayStatus(step)}
                            </div>
                          </div>
                        </div>
                      </div>
                      <div className="wc-card-body">
                        <div className="wc-product-title-row">
                          <h3 className="wc-product-name">{step.item.productName}</h3>
                          {getSupervisorTranslation(step.item) && (
                            <button
                              type="button"
                              className="wc-translation-trigger"
                              onClick={(e) => {
                                e.stopPropagation();
                                void openTranslationDialogForText(
                                  step.item.productName,
                                  getSupervisorTranslation(step.item),
                                  'item_name',
                                );
                              }}
                              aria-label="Show English translation"
                              title="Show English translation"
                            >
                              ?
                            </button>
                          )}
                        </div>
                        <p className="wc-step-name">{getStepName(step)} - {t(`workflows.stepTypes.${step.stepType}`, stepConfig?.label)}</p>
                        <p className="wc-step-meta">
                          {step.item.order.clientName}
                          {getWoodOwnerName(step) && ` - ${t('workCenter.woodOwner', 'Owner')}: ${getWoodOwnerName(step)}`}
                          {getItemColor(step.item) && ` - ${t('itemForm.colorFinish', 'Color')}: ${getItemColor(step.item)}`}
                          {' - '}Qty: {step.item.quantity}
                          {step.subProcess && <span className="wc-route-tag">{step.subProcess.route}</span>}
                        </p>
                        {(step.item.managerNotes || step.item.notes) && (
                          <div className="wc-card-notes">
                            {step.item.managerNotes && <span className="wc-note-pill wc-note-pill-manager">{t('workCenter.managerInstructions')}</span>}
                            {step.item.notes && <span className="wc-note-pill">{t('workCenter.originalNotes')}</span>}
                          </div>
                        )}

                        {/* Time tracking */}
                        <div className="wc-time-row">
                          <span><HiOutlineClock size={13} style={{ verticalAlign: 'text-bottom' }} /> {t('workCenter.start')}: {formatTime(step.startTime)}</span>
                          {step.endTime && <span>{t('workCenter.end')}: {formatTime(step.endTime)}</span>}
                          {step.actualDurationMinutes != null && <span>{t('workCenter.duration')}: {formatDuration(step.actualDurationMinutes)}</span>}
                        </div>

                        {/* Machine assignment for required steps */}
                        {needsMachine && getStepMachines(step).length > 0 && (
                          <div className="wc-machine-select">
                            <label>{t('workCenter.assignMachine')}</label>
                            <select
                              className="wc-select"
                              value={pendingMachineByStep[step.id] || ''}
                              onChange={e => {
                                setPendingMachineByStep(prev => ({ ...prev, [step.id]: e.target.value }));
                              }}
                            >
                              <option value="" disabled>{t('workCenter.selectMachine')}</option>
                              {getStepMachines(step).map(m => (
                                <option key={m.id} value={m.id}>{m.name} ({m.code})</option>
                              ))}
                            </select>
                          </div>
                        )}

                        {step.assignedMachine && (
                          <p className="wc-machine-info">ðŸ”§ {step.assignedMachine.name} ({step.assignedMachine.code})</p>
                        )}
                      </div>

                      <div className="wc-card-actions">
                        {/* Status transitions */}
                        <div className="wc-status-buttons">
                          {step.status === 'WAIT_TO_PROCESS' && (
                            <button
                              className="btn btn-sm btn-ghost"
                              onClick={(e) => {
                                e.stopPropagation();
                                acknowledgeStep(step.id);
                              }}
                              style={{ borderColor: STATUS_COLORS['ACKNOWLEDGED'], color: STATUS_COLORS['ACKNOWLEDGED'] }}
                            >
                              {t('workCenter.recommendations.acknowledgeTask', 'Acknowledge')}
                            </button>
                          )}
                          {validStatuses.map(st => {
                            const isStartStatus = START_STATUSES.includes(st);
                            const machineForStart = getMachineForStart(step);
                            
                            // Prevent bypassing Acknowledge in quick actions
                            let isDisabled = st === step.customStatus || (isStartStatus && stepRequiresMachine(step) && !machineForStart);
                            if (isStartStatus && step.status === 'WAIT_TO_PROCESS') {
                              isDisabled = true;
                            }

                            return (
                              <button
                                key={st}
                                className={`btn btn-sm ${st === step.customStatus ? 'btn-primary' : 'btn-ghost'}`}
                                onClick={(e) => {
                                  e.stopPropagation();
                                  if ((isQC && ['PART_QUALITY_ISSUE', 'REWORK_REQUIRED', 'REJECTED'].includes(st))
                                    || ((step.stepType === 'FINAL_QA_PACKING' || step.stepType === 'PACKAGING') && st === 'REJECTED')) {
                                    openQualityModal(step.id, st as ExceptionStatus);
                                  } else if (st === 'HOLD' || st === 'ON_HOLD') {
                                    openHoldModal(step.id);
                                  } else {
                                    updateStatus(step.id, st, isStartStatus ? (machineForStart || undefined) : undefined);
                                  }
                                }}
                                disabled={isDisabled}
                                title={isStartStatus && stepRequiresMachine(step) && !machineForStart ? "Please select a machine above to start" : (isStartStatus && step.status === 'WAIT_TO_PROCESS' ? 'Acknowledge task first' : '')}
                                style={{
                                  borderColor: STATUS_COLORS[st],
                                  color: st === step.customStatus ? '#fff' : STATUS_COLORS[st],
                                  backgroundColor: st === step.customStatus ? STATUS_COLORS[st] : 'transparent',
                                  opacity: isDisabled && st !== step.customStatus ? 0.3 : 1
                                }}
                              >
                                {st.replace(/_/g, ' ')}
                              </button>
                            );
                          })}
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            </section>
          )}
        </>
      )}

      {/* Quality Issue Modal */}
      {qualityModal.open && (
        <div className="modal-overlay" onClick={() => setQualityModal({ stepId: '', open: false, status: 'PART_QUALITY_ISSUE' })}>
          <div className="modal-content glass-card" onClick={e => e.stopPropagation()}>
            <h3>
              {qualityModal.status === 'PART_QUALITY_ISSUE' && t('workCenter.qualityIssueTitle')}
              {qualityModal.status === 'REWORK_REQUIRED' && t('workCenter.sendToRework')}
              {qualityModal.status === 'REJECTED' && t('workCenter.rejectItem')}
            </h3>
            <div className="wc-modal-presets">
              {QUALITY_REASON_PRESETS.map(reason => (
                <button
                  key={reason}
                  className="btn btn-ghost btn-sm wc-shortcut-chip wc-shortcut-chip-danger"
                  onClick={() => setQualityNotes(current => current ? `${current}\n${reason}` : reason)}
                >
                  {reason}
                </button>
              ))}
            </div>
            <textarea
              className="wc-textarea"
              rows={4}
              placeholder={
                qualityModal.status === 'PART_QUALITY_ISSUE'
                  ? t('workCenter.qualityNotesPlaceholder')
                  : qualityModal.status === 'REWORK_REQUIRED'
                    ? t('workCenter.reworkExplanation')
                    : t('workCenter.rejectExplanation')
              }
              value={qualityNotes}
              onChange={e => setQualityNotes(e.target.value)}
            />
            <div className="modal-actions">
              <button className="btn btn-ghost" onClick={() => setQualityModal({ stepId: '', open: false, status: 'PART_QUALITY_ISSUE' })}>
                {t('common.cancel')}
              </button>
              <button className="btn btn-danger" onClick={submitQualityIssue}>
                {qualityModal.status === 'PART_QUALITY_ISSUE' ? t('common.submit') : qualityModal.status.replace(/_/g, ' ')}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Hold Reason Modal */}
      {holdModal.open && (
        <div className="modal-overlay" onClick={() => setHoldModal({ stepId: '', open: false })}>
          <div className="modal-content glass-card" onClick={e => e.stopPropagation()}>
            <h3>{t('workCenter.putStepOnHold')}</h3>
            <p className="text-sm text-muted mb-4">{t('workCenter.holdReasonRequired')}</p>
            <div className="wc-modal-presets">
              {HOLD_REASON_PRESETS.map(reason => (
                <button
                  key={reason}
                  className="btn btn-ghost btn-sm wc-shortcut-chip"
                  onClick={() => setHoldNotes(current => current ? `${current}\n${reason}` : reason)}
                >
                  {reason}
                </button>
              ))}
            </div>
            <textarea
              className="wc-textarea"
              rows={4}
              placeholder={t('workCenter.holdExplanation')}
              value={holdNotes}
              onChange={e => setHoldNotes(e.target.value)}
            />
            <div className="modal-actions mt-4 flex justify-end gap-2">
              <button className="btn btn-ghost" onClick={() => setHoldModal({ stepId: '', open: false })}>
                {t('common.cancel')}
              </button>
              <button className="btn btn-warning" onClick={submitHoldStatus} disabled={!holdNotes.trim()}>
                {t('workCenter.putOnHold')}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Attachments Modal */}
      {attachmentModal && selectedStep && (
        <div className="modal-overlay" onClick={() => setAttachmentModal(false)}>
          <div className="modal-content glass-card" style={{ maxWidth: 560 }} onClick={e => e.stopPropagation()}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '1rem' }}>
              <h3 style={{ margin: 0, display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                <HiOutlinePaperClip size={20} />
                {t('workCenter.attachments', 'Attachments')}
                <span style={{ fontSize: '0.85rem', color: 'var(--text-muted)', fontWeight: 400 }}>
                  - {selectedStep.item.productName}
                </span>
              </h3>
              <button className="btn btn-ghost btn-sm" onClick={() => setAttachmentModal(false)}>
                <HiOutlineX size={18} />
              </button>
            </div>

            {/* Upload area: separate Image and PDF buttons */}
            <div style={{ display: 'flex', gap: '0.75rem', marginBottom: '1rem' }}>
              {/* Image upload */}
              <label
                style={{
                  flex: 1, display: 'flex', flexDirection: 'column', alignItems: 'center',
                  justifyContent: 'center', gap: '0.4rem',
                  padding: '1rem 0.75rem',
                  border: '2px dashed rgba(99, 102, 241, 0.4)', borderRadius: '10px',
                  cursor: uploadingFile ? 'wait' : 'pointer',
                  background: 'rgba(99, 102, 241, 0.06)', transition: 'all 0.2s',
                  color: 'var(--accent-primary)', fontSize: '0.82rem', fontWeight: 600, textAlign: 'center',
                }}
              >
                <HiOutlinePhotograph size={24} />
                {uploadingFile && uploadProgress
                  ? `${uploadProgress.done + 1}/${uploadProgress.total}...`
                  : 'Images'}
                <span style={{ fontSize: '0.72rem', color: 'var(--text-muted)', fontWeight: 400 }}>JPG / PNG / WEBP — multiple</span>
                <input
                  type="file"
                  style={{ display: 'none' }}
                  accept="image/*"
                  multiple
                  onChange={e => {
                    if (e.target.files && e.target.files.length > 0) handleUploadAttachment(e.target.files);
                    e.target.value = '';
                  }}
                  disabled={uploadingFile}
                />
              </label>

              {/* PDF upload */}
              <label
                style={{
                  flex: 1, display: 'flex', flexDirection: 'column', alignItems: 'center',
                  justifyContent: 'center', gap: '0.4rem',
                  padding: '1rem 0.75rem',
                  border: '2px dashed rgba(239, 68, 68, 0.35)', borderRadius: '10px',
                  cursor: uploadingFile ? 'wait' : 'pointer',
                  background: 'rgba(239, 68, 68, 0.05)', transition: 'all 0.2s',
                  color: '#ef4444', fontSize: '0.82rem', fontWeight: 600, textAlign: 'center',
                }}
              >
                <HiOutlineDocumentText size={24} />
                {uploadingFile && uploadProgress
                  ? `${uploadProgress.done + 1}/${uploadProgress.total}...`
                  : 'PDF'}
                <span style={{ fontSize: '0.72rem', color: 'var(--text-muted)', fontWeight: 400 }}>PDF Document — multiple</span>
                <input
                  type="file"
                  style={{ display: 'none' }}
                  accept="application/pdf,.pdf"
                  multiple
                  onChange={e => {
                    if (e.target.files && e.target.files.length > 0) handleUploadAttachment(e.target.files);
                    e.target.value = '';
                  }}
                  disabled={uploadingFile}
                />
              </label>
            </div>

            {/* Upload progress bar */}
            {uploadingFile && uploadProgress && (
              <div style={{ marginBottom: '0.75rem' }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.78rem', color: 'var(--text-muted)', marginBottom: '4px' }}>
                  <span>Uploading...</span>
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
            {attachmentsLoading ? (
              <div style={{ textAlign: 'center', padding: '2rem', color: 'var(--text-muted)' }}>
                {t('common.loading', 'Loading...')}
              </div>
            ) : attachments.length === 0 ? (
              <div style={{ textAlign: 'center', padding: '2rem', color: 'var(--text-muted)', fontSize: '0.9rem' }}>
                {t('workCenter.noAttachments', 'No attachments yet')}
              </div>
            ) : (
              <div style={{ display: 'flex', flexDirection: 'column', gap: '0.5rem', maxHeight: '350px', overflowY: 'auto' }}>
                {attachments.map(att => {
                  const isImage = att.mimeType?.startsWith('image/');
                  const isPdf = att.mimeType === 'application/pdf';
                  const sizeKB = Math.round(att.fileSize / 1024);
                  const sizeLabel = sizeKB > 1024 ? `${(sizeKB / 1024).toFixed(1)} MB` : `${sizeKB} KB`;

                  return (
                    <div
                      key={att.id}
                      style={{
                        display: 'flex', alignItems: 'center', gap: '0.75rem',
                        padding: '0.6rem 0.75rem', borderRadius: '8px',
                        border: '1px solid var(--border-color)', background: 'rgba(255,255,255,0.02)',
                      }}
                    >
                      {/* Thumbnail / icon */}
                      {isImage ? (
                        <img
                          src={att.filePath}
                          alt={att.fileName}
                          onClick={() => viewAttachment(selectedStep!.itemId, att.id)}
                          style={{ width: 44, height: 44, objectFit: 'cover', borderRadius: '6px', flexShrink: 0, cursor: 'pointer' }}
                        />
                      ) : (
                        <div style={{
                          width: 44, height: 44, borderRadius: '6px', flexShrink: 0,
                          display: 'flex', alignItems: 'center', justifyContent: 'center',
                          background: isPdf ? 'rgba(239, 68, 68, 0.15)' : 'rgba(99, 102, 241, 0.15)',
                          color: isPdf ? '#ef4444' : 'var(--accent-primary)',
                        }}>
                          {isPdf ? <HiOutlineDocumentText size={22} /> : <HiOutlinePhotograph size={22} />}
                        </div>
                      )}

                      {/* File info */}
                      <div style={{ flex: 1, minWidth: 0 }}>
                        <div style={{ fontWeight: 600, fontSize: '0.85rem', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                          {att.fileName}
                        </div>
                        <div style={{ fontSize: '0.75rem', color: 'var(--text-muted)' }}>
                          {sizeLabel} - {new Date(att.createdAt).toLocaleDateString()}
                          {att.uploader && ` - ${att.uploader.name}`}
                        </div>
                      </div>

                      <button
                        className="btn btn-ghost btn-sm"
                        style={{ padding: '0.3rem 0.5rem', fontSize: '0.75rem' }}
                        onClick={() => viewAttachment(selectedStep!.itemId, att.id)}
                        disabled={downloadingId === att.id}
                      >
                        {downloadingId === att.id ? t('common.loading', 'Loading...') : t('workCenter.viewFile', 'View')}
                      </button>
                      <button
                        className="btn btn-ghost btn-sm"
                        style={{ padding: '0.3rem', color: '#ef4444' }}
                        onClick={() => handleDeleteAttachment(att.id)}
                        title={t('common.delete', 'Delete')}
                      >
                        <HiOutlineTrash size={16} />
                      </button>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      )}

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
          >
            <HiOutlineX size={22} />
          </button>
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
      {/* Full Product Name Dialog */}
      {nameDialog && (
        <div className="modal-overlay" onClick={() => setNameDialog(null)}>
          <div className="modal-content" onClick={e => e.stopPropagation()} style={{ maxWidth: 400, textAlign: 'center' }}>
            <h3 style={{ margin: '0 0 1rem', fontSize: '1.3rem', lineHeight: 1.4 }}>{nameDialog}</h3>
            <button className="btn btn-primary" onClick={() => setNameDialog(null)} style={{ minHeight: 44, width: '100%' }}>
              {t('common.close', 'Close')}
            </button>
          </div>
        </div>
      )}
      {translationDialog && (
        <div className="modal-overlay" onClick={() => setTranslationDialog(null)}>
          <div className="modal-content wc-translation-modal" onClick={e => e.stopPropagation()}>
            <div className="wc-translation-label">Arabic Item</div>
            <div className="wc-translation-arabic">{translationDialog.arabic}</div>
            <div className="wc-translation-label">English Meaning</div>
            {canManageTranslationCorrections ? (
              <textarea
                className="wc-textarea wc-translation-input"
                rows={3}
                value={translationDialog.editableEnglish}
                onChange={(e) => setTranslationDialog((prev) => (prev ? { ...prev, editableEnglish: e.target.value } : prev))}
                disabled={translationDialog.saving}
              />
            ) : (
              <div className="wc-translation-english">{translationDialog.english}</div>
            )}
            {translationDialog.loading && (
              <div className="wc-translation-loading">Refreshing translation suggestion...</div>
            )}
            <div className="wc-translation-actions">
              {canManageTranslationCorrections && (
                <button
                  className="btn btn-primary"
                  onClick={saveTranslationCorrection}
                  disabled={
                    translationDialog.saving
                    || !translationDialog.editableEnglish.trim()
                    || translationDialog.editableEnglish.trim() === translationDialog.english.trim()
                  }
                  style={{ minHeight: 44, flex: 1 }}
                >
                  {translationDialog.saving ? 'Saving...' : 'Save correction'}
                </button>
              )}
              <button className="btn btn-ghost" onClick={() => setTranslationDialog(null)} style={{ minHeight: 44, flex: 1 }}>
                {t('common.close', 'Close')}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
