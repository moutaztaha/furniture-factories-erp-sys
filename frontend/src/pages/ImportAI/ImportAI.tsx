import { useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import toast from 'react-hot-toast';
import {
  HiOutlineCheckCircle,
  HiOutlineCloudUpload,
  HiOutlineDocumentText,
  HiOutlineRefresh,
  HiOutlineSparkles,
  HiOutlineTrash,
  HiOutlineCube,
  HiOutlineSearch,
  HiOutlineLink,
  HiOutlineX,
  HiOutlinePlus,
  HiOutlineTranslate,
} from 'react-icons/hi';
import api from '../../api/client';
import './ImportAI.css';

type SourceType = 'item_list' | 'notes';
type LibraryStatus = 'reused' | 'created';
type ExcelTemplate = 'AUTO' | 'STANDARD' | 'UNIFIED_B4' | 'TAHAKOM';
type TranslationMode = 'lm_studio' | 'pre_translated';

interface ImportMeta {
  orderNumber?: string;
  clientName?: string;
  salesRep?: string;
  quoteNumber?: string;
  workOrderDate?: string;
  deliveryDate?: string;
  companyName?: string;
}

interface ReviewItem {
  item_code?: string;
  raw_text: string;
  normalized_name: string;
  product_type: string;
  category: string;
  color?: string;
  notes?: string;
  notes_normalized?: string;
  quantity: number;
  length?: number;
  width?: number;
  height?: number;
  thickness?: number;
  source: string;
  source_type: SourceType;
  library_status?: LibraryStatus;
  sort_order?: number;
  sort_label?: string;
  images?: Array<{ filename: string; url: string }>;
}

interface ParseResponse {
  sessionId: string;
  fileType: 'PDF' | 'EXCEL';
  status: string;
  meta: ImportMeta;
  final_items: ReviewItem[];
  warnings: string[];
  ai: {
    reachable: boolean;
    endpoint: string;
    understandingModel: string;
    structuringModel: string;
  };
  summary: {
    extractedItems: number;
    ignoredNotes: number;
    reusedLibraryItems: number;
    createdLibraryItems: number;
  };
  rawTextPreview?: string;
  extracted_images?: Array<{ filename: string; url: string }>;
}

interface LibraryEntry {
  id: string;
  itemCode: string;
  normalizedName: string;
  normalizedNameAr?: string;
  productType: string;
  category: string;
  _count: { items: number; variants: number };
  variants: Array<{ id: string; color: string; usageCount: number }>;
}

/* ------------------------------------------------------------------ */
/*  Library Code Picker – searchable dropdown to link existing items   */
/* ------------------------------------------------------------------ */
function LibraryCodePicker({
  currentCode,
  libraryStatus,
  library,
  onSelect,
  onClear,
}: {
  currentCode?: string;
  libraryStatus?: LibraryStatus;
  library: LibraryEntry[];
  onSelect: (entry: LibraryEntry) => void;
  onClear: () => void;
}) {
  const [open, setOpen] = useState(false);
  const [search, setSearch] = useState('');
  const wrapperRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  // Close on outside click
  useEffect(() => {
    if (!open) return;
    const handler = (e: MouseEvent) => {
      if (wrapperRef.current && !wrapperRef.current.contains(e.target as Node)) {
        setOpen(false);
        setSearch('');
      }
    };
    document.addEventListener('mousedown', handler);
    return () => document.removeEventListener('mousedown', handler);
  }, [open]);

  // Auto-focus search input when opened
  useEffect(() => {
    if (open) inputRef.current?.focus();
  }, [open]);

  const filtered = useMemo(() => {
    const q = search.toLowerCase().trim();
    if (!q) return library.slice(0, 20);
    return library.filter(
      (entry) =>
        entry.itemCode.toLowerCase().includes(q) ||
        entry.normalizedName.toLowerCase().includes(q) ||
        (entry.normalizedNameAr || '').includes(q) ||
        entry.productType.toLowerCase().includes(q) ||
        entry.category.toLowerCase().includes(q) ||
        entry.variants.some((v) => v.color.toLowerCase().includes(q)),
    ).slice(0, 20);
  }, [library, search]);

  const isLinked = libraryStatus === 'reused';

  return (
    <div className="lib-picker" ref={wrapperRef}>
      <button
        type="button"
        className={`lib-picker-trigger ${isLinked ? 'is-linked' : 'is-new'}`}
        onClick={() => { setOpen(!open); setSearch(''); }}
        title={isLinked ? `Linked to ${currentCode}` : 'Click to link to existing library item'}
      >
        {isLinked ? <HiOutlineLink size={13} /> : <HiOutlineSearch size={13} />}
        <span>{currentCode || '—'}</span>
      </button>

      {open && (
        <div className="lib-picker-dropdown">
          <div className="lib-picker-search">
            <HiOutlineSearch size={14} />
            <input
              ref={inputRef}
              type="text"
              className="lib-picker-search-input"
              placeholder="Search library by name, code, color…"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
            {isLinked && (
              <button
                className="lib-picker-unlink"
                title="Unlink — create new library entry"
                onClick={(e) => { e.stopPropagation(); onClear(); setOpen(false); setSearch(''); }}
              >
                <HiOutlineX size={14} />
              </button>
            )}
          </div>

          <div className="lib-picker-list">
            {filtered.length === 0 && (
              <div className="lib-picker-empty">No matching library items</div>
            )}
            {filtered.map((entry) => (
              <button
                key={entry.id}
                type="button"
                className={`lib-picker-option ${entry.itemCode === currentCode ? 'is-active' : ''}`}
                onClick={() => { onSelect(entry); setOpen(false); setSearch(''); }}
              >
                <div className="lib-picker-option-main">
                  <span className="lib-picker-code">{entry.itemCode}</span>
                  <span className="lib-picker-name">{entry.normalizedName}</span>
                  {entry.normalizedNameAr && (
                    <span className="lib-picker-name-ar">{entry.normalizedNameAr}</span>
                  )}
                </div>
                <div className="lib-picker-option-meta">
                  <span>{entry.category}</span>
                  <span>·</span>
                  <span>{entry._count.items} uses</span>
                  {entry.variants.length > 0 && (
                    <>
                      <span>·</span>
                      <span>{entry.variants.map((v) => v.color).join(', ')}</span>
                    </>
                  )}
                </div>
              </button>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}

export default function ImportAIPage() {
  const navigate = useNavigate();
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [dragging, setDragging] = useState(false);
  const [busy, setBusy] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const [batchBusy, setBatchBusy] = useState(false);
  const [parsed, setParsed] = useState<ParseResponse | null>(null);
  const [items, setItems] = useState<ReviewItem[]>([]);
  const [imagePool, setImagePool] = useState<Array<{ filename: string; url: string }>>([]);
  const [assigningImageTo, setAssigningImageTo] = useState<number | null>(null);
  const [openNormalizedNotes, setOpenNormalizedNotes] = useState<Set<number>>(new Set());
  const [meta, setMeta] = useState<ImportMeta>({});
  const [library, setLibrary] = useState<LibraryEntry[]>([]);
  const [fileName, setFileName] = useState('');
  const [selectedTemplate, setSelectedTemplate] = useState<ExcelTemplate>(() => {
    return (localStorage.getItem('pms:import:template') as ExcelTemplate) || 'AUTO';
  });
  const [translationMode, setTranslationMode] = useState<TranslationMode>(() => {
    return (localStorage.getItem('pms:import:translationMode') as TranslationMode) || 'lm_studio';
  });
  const [aiModels, setAiModels] = useState<Array<{ id: string; provider: string; name: string }>>([]);
  const [selectedModel, setSelectedModel] = useState(() => {
    return localStorage.getItem('pms:import:model') || '';
  });
  const [selectedProvider, setSelectedProvider] = useState<'lm_studio' | 'ollama'>(() => {
    return (localStorage.getItem('pms:import:provider') as 'lm_studio' | 'ollama') || 'lm_studio';
  });
  const [modelsLoading, setModelsLoading] = useState(false);
  const lastDialogOpenRef = useRef(0);
  const [addingItem, setAddingItem] = useState(false);
  const [aiLogs, setAiLogs] = useState<Array<{ id: string; model: string; purpose: string; status: string; durationMs?: number; errorMessage?: string; promptPreview?: string; responsePreview?: string; createdAt: string }>>([]);
  const [showLogs, setShowLogs] = useState(false);
  const [draft, setDraft] = useState<ReviewItem>({
    raw_text: '',
    normalized_name: '',
    product_type: '',
    category: 'Wood Panel',
    color: '',
    notes: '',
    quantity: 1,
    source: 'wood',
    source_type: 'item_list',
    library_status: 'created',
  });

  const [searchParams] = useSearchParams();

  useEffect(() => {
    void loadLibrary();
    void loadAiModels();
  }, []);

  // Listen for live AI log events via WebSocket
  useEffect(() => {
    const handler = (e: Event) => {
      const detail = (e as CustomEvent).detail;
      if (detail) {
        setAiLogs(prev => [detail, ...prev].slice(0, 100));
      }
    };
    window.addEventListener('pms:ai-log', handler);
    return () => {
      window.removeEventListener('pms:ai-log', handler);
    };
  }, []);

  async function loadAiModels() {
    setModelsLoading(true);
    try {
      const { data } = await api.get('/import/ai-models');
      setAiModels(data || []);
      // Only auto-select if no saved model
      if (!selectedModel && data?.length > 0) {
        const providerModels = data.filter((m: any) => m.provider === selectedProvider);
        if (providerModels.length > 0) {
          setSelectedModel(providerModels[0].id);
          localStorage.setItem('pms:import:model', providerModels[0].id);
        }
      }
    } catch {
      // Non-fatal
    } finally {
      setModelsLoading(false);
    }
  }

  // Auto-trigger file picker when navigating from Orders page with ?template=X
  const autoTriggeredRef = useRef(false);
  useEffect(() => {
    if (autoTriggeredRef.current) return;
    const tpl = searchParams.get('template');
    if (tpl && ['STANDARD', 'UNIFIED_B4', 'TAHAKOM', 'AUTO'].includes(tpl) && !parsed && !busy) {
      autoTriggeredRef.current = true;
      setSelectedTemplate(tpl as ExcelTemplate);
      setTimeout(() => {
        triggerFileInput();
      }, 200);
    }
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const stats = useMemo(() => {
    if (!parsed) {
      return { total: 0, notes: 0, reused: 0, created: 0 };
    }

    return {
      total: items.length,
      notes: items.filter((item) => item.source_type === 'notes').length,
      reused: items.filter((item) => item.library_status === 'reused').length,
      created: items.filter((item) => item.library_status === 'created').length,
    };
  }, [items, parsed]);

  async function loadLibrary() {
    try {
      const { data } = await api.get<LibraryEntry[]>('/import/library');
      setLibrary(data);
    } catch {
      // Keep page usable even if the overview fails.
    }
  }

  async function handleFile(file: File, template: ExcelTemplate = 'AUTO') {
    setBusy(true);
    setFileName(file.name);
    setParsed(null);

    try {
      const formData = new FormData();
      formData.append('file', file);
      formData.append('excelTemplate', template);
      if (translationMode === 'pre_translated') {
        formData.append('skipTranslation', 'true');
      }
      if (selectedProvider) {
        formData.append('aiProvider', selectedProvider);
      }
      if (selectedModel) {
        formData.append('aiModel', selectedModel);
      }
      const { data } = await api.post<ParseResponse>('/import/parse', formData, {
        headers: { 'Content-Type': 'multipart/form-data' },
      });

      setParsed(data);
      setMeta(data.meta || {});
      const sortedItems = (data.final_items || []).sort((a, b) => (a.sort_order ?? 999) - (b.sort_order ?? 999));
      setItems(sortedItems);
      setImagePool(data.extracted_images || []);
      toast.success(`AI parsed ${sortedItems.length} items from ${file.name}`);
      void loadLibrary();
    } catch (error: any) {
      toast.error(error.response?.data?.message || 'Import parsing failed');
    } finally {
      setBusy(false);
    }
  }

  async function handleBatchFiles(files: File[], template: ExcelTemplate = 'AUTO') {
    setBatchBusy(true);
    setParsed(null);
    setFileName(files.map((file) => file.name).join(', '));

    try {
      const formData = new FormData();
      for (const file of files) {
        formData.append('files', file);
      }
      formData.append('excelTemplate', template);
      if (translationMode === 'pre_translated') {
        formData.append('skipTranslation', 'true');
      }

      const { data } = await api.post('/import/batch', formData, {
        headers: { 'Content-Type': 'multipart/form-data' },
      });

      const importedCount = data.importedCount || 0;
      const failedCount = data.failedCount || 0;

      if (importedCount > 0 && failedCount === 0) {
        toast.success(`Imported ${importedCount} orders successfully`);
      } else if (importedCount > 0 && failedCount > 0) {
        toast.success(`Imported ${importedCount} orders, ${failedCount} failed`);
      } else {
        toast.error('Batch import failed');
      }

      navigate('/orders');
    } catch (error: any) {
      toast.error(error.response?.data?.message || 'Batch import failed');
    } finally {
      setBatchBusy(false);
    }
  }

  function handleSelectedFiles(fileList: FileList | File[], template: ExcelTemplate = selectedTemplate) {
    const files = Array.from(fileList);
    if (files.length === 0) return;
    if (files.length === 1) {
      void handleFile(files[0], template);
      return;
    }
    void handleBatchFiles(files, template);
  }

  function triggerTemplateUpload(template: ExcelTemplate) {
    setSelectedTemplate(template);
    localStorage.setItem('pms:import:template', template);
    triggerFileInput();
  }

  function triggerFileInput() {
    // The only function that opens the file dialog. Uses a timestamp guard.
    const now = Date.now();
    if (now - lastDialogOpenRef.current < 2000) return; // Block re-opens within 2s
    if (busy || batchBusy) return;
    lastDialogOpenRef.current = now;
    if (fileInputRef.current) {
      fileInputRef.current.value = '';
      fileInputRef.current.click();
    }
  }

  async function handleConfirm() {
    if (!parsed || items.length === 0) return;
    setConfirming(true);

    try {
      const confirmMeta = sanitizeMetaForConfirm(meta);
      const { data } = await api.post('/import/confirm', {
        sessionId: parsed.sessionId,
        meta: confirmMeta,
        final_items: items,
      });

      toast.success(`Order ${data.orderNumber} imported with ${data.itemsCreated} items`);
      navigate(`/orders/${data.orderId}`);
    } catch (error: any) {
      toast.error(error.response?.data?.message || 'Failed to confirm import');
    } finally {
      setConfirming(false);
    }
  }

  function updateMeta<K extends keyof ImportMeta>(key: K, value: ImportMeta[K]) {
    setMeta((current) => ({ ...current, [key]: value }));
  }

  function updateItem(index: number, key: keyof ReviewItem, value: string | number) {
    setItems((current) => current.map((item, itemIndex) => (
      itemIndex === index ? { ...item, [key]: value } : item
    )));
  }

  function linkToLibrary(index: number, entry: LibraryEntry) {
    setItems((current) => current.map((item, itemIndex) => {
      if (itemIndex !== index) return item;
      return {
        ...item,
        item_code: entry.itemCode,
        normalized_name: entry.normalizedName,
        product_type: entry.productType,
        category: entry.category,
        library_status: 'reused' as LibraryStatus,
      };
    }));
  }

  function unlinkFromLibrary(index: number) {
    setItems((current) => current.map((item, itemIndex) => {
      if (itemIndex !== index) return item;
      return {
        ...item,
        item_code: undefined,
        library_status: 'created' as LibraryStatus,
      };
    }));
  }

  function removeItem(index: number) {
    setItems((current) => current.filter((_, itemIndex) => itemIndex !== index));
  }

  function openAddItem() {
    setDraft({
      raw_text: '',
      normalized_name: '',
      product_type: '',
      category: 'Wood Panel',
      color: '',
      notes: '',
      quantity: 1,
      source: 'wood',
      source_type: 'item_list',
      library_status: 'created',
    });
    setAddingItem(true);
  }

  function commitDraft() {
    const name = (draft.raw_text || draft.normalized_name || '').trim();
    if (!name) {
      toast.error('Item name (Raw Text) is required');
      return;
    }
    setItems((current) => [
      ...current,
      {
        ...draft,
        raw_text: draft.raw_text.trim() || draft.normalized_name.trim(),
        normalized_name: draft.normalized_name.trim() || draft.raw_text.trim(),
        product_type: draft.product_type.trim() || draft.normalized_name.trim() || draft.raw_text.trim(),
        quantity: Math.max(1, draft.quantity),
      },
    ]);
    setAddingItem(false);
    toast.success('Item added to the list');
  }

  function updateDraft<K extends keyof ReviewItem>(key: K, value: ReviewItem[K]) {
    setDraft((current) => ({ ...current, [key]: value }));
  }

  async function toggleNormalizedNote(index: number) {
    const item = items[index];
    const note = (item?.notes || '').trim();
    if (!item || !note) return;

    if (openNormalizedNotes.has(index)) {
      setOpenNormalizedNotes((current) => {
        const next = new Set(current);
        next.delete(index);
        return next;
      });
      return;
    }

    setOpenNormalizedNotes((current) => new Set(current).add(index));
  }

  function sanitizeMetaForConfirm(input: ImportMeta) {
    const cleaned: ImportMeta = {};
    const textKeys: Array<keyof ImportMeta> = ['orderNumber', 'clientName', 'salesRep', 'quoteNumber', 'companyName'];
    const dateKeys: Array<keyof ImportMeta> = ['workOrderDate', 'deliveryDate'];

    for (const key of textKeys) {
      const value = (input[key] || '').trim();
      if (value) cleaned[key] = value;
    }

    for (const key of dateKeys) {
      const value = (input[key] || '').trim();
      if (!value) continue;
      if (/^\d{4}-\d{2}-\d{2}$/.test(value)) {
        cleaned[key] = value;
      }
    }

    return cleaned;
  }

  return (
    <div className="import-ai-page animate-fade-in">
      <div className="page-header">
        <div>
          <h1>AI Import Standardization</h1>
          <p className="text-muted">
            Upload PDF or Excel production orders. The system extracts, normalizes, deduplicates, and links items to the factory library automatically.
          </p>
        </div>
        <button className="btn btn-secondary" onClick={() => triggerTemplateUpload('AUTO')}>
          <HiOutlineRefresh size={18} />
          New Upload
        </button>
      </div>

      <input
        ref={fileInputRef}
        type="file"
        className="import-ai-hidden-input"
        accept=".pdf,.xlsx,.xls"
        multiple
        onClick={(e) => e.stopPropagation()}
        onChange={(event) => {
          if (event.target.files?.length) {
            handleSelectedFiles(event.target.files);
          }
        }}
      />

      {!parsed && (
        <div
          className={`import-ai-upload glass-card ${dragging ? 'is-dragging' : ''}`}
          onDragOver={(event) => {
            event.preventDefault();
            setDragging(true);
          }}
          onDragLeave={() => setDragging(false)}
          onDrop={(event) => {
            event.preventDefault();
            setDragging(false);
            if (event.dataTransfer.files?.length) {
              handleSelectedFiles(event.dataTransfer.files, selectedTemplate);
            }
          }}
        >
          <div className="import-ai-upload-icon">
            {busy || batchBusy ? <HiOutlineSparkles size={34} /> : <HiOutlineCloudUpload size={34} />}
          </div>
          <h2>{busy || batchBusy ? `Processing ${fileName}` : 'Drop PDF / Excel order file(s) here'}</h2>
          <p className="text-muted">
            Upload one file for reviewed import, or upload multiple files to import multiple orders in one batch.
          </p>
          <p className="text-muted" style={{ fontSize: '0.8rem' }}>
            Selected template: <strong>{selectedTemplate === 'STANDARD' ? 'Standard Excel' : selectedTemplate === 'UNIFIED_B4' ? 'Unified B4 Excel' : selectedTemplate === 'TAHAKOM' ? 'Tahakom Excel' : 'Auto Detect'}</strong>
          </p>
          <div className="import-ai-upload-actions">
            <button
              className={`btn ${selectedTemplate === 'STANDARD' ? 'btn-primary' : 'btn-secondary'}`}
              type="button"
              onClick={(e) => { e.stopPropagation(); triggerTemplateUpload('STANDARD'); }}
            >
              <HiOutlineDocumentText size={18} />
              Standard Excel
            </button>
            <button
              className={`btn ${selectedTemplate === 'UNIFIED_B4' ? 'btn-primary' : 'btn-secondary'}`}
              type="button"
              onClick={(e) => { e.stopPropagation(); triggerTemplateUpload('UNIFIED_B4'); }}
            >
              <HiOutlineDocumentText size={18} />
              Unified B4 Excel
            </button>
            <button
              className={`btn ${selectedTemplate === 'TAHAKOM' ? 'btn-primary' : 'btn-secondary'}`}
              type="button"
              onClick={(e) => { e.stopPropagation(); triggerTemplateUpload('TAHAKOM'); }}
            >
              <HiOutlineDocumentText size={18} />
              Tahakom Excel
            </button>
            <button
              className="btn btn-ghost"
              type="button"
              onClick={(e) => { e.stopPropagation(); triggerTemplateUpload('AUTO'); }}
            >
              <HiOutlineCloudUpload size={18} />
              Auto Detect
            </button>
          </div>

          {/* Translation Mode Toggle */}
          <div className="import-ai-translation-toggle" onClick={(e) => e.stopPropagation()}>
            <span className="toggle-label">Translation:</span>
            <div className="toggle-switch-group">
              <button
                className={`toggle-option ${translationMode === 'lm_studio' ? 'active' : ''}`}
                type="button"
                onClick={() => { setTranslationMode('lm_studio'); localStorage.setItem('pms:import:translationMode', 'lm_studio'); }}
                title="Use LM Studio AI + Dictionary for translation"
              >
                <HiOutlineSparkles size={14} />
                LM Studio
              </button>
              <button
                className={`toggle-option ${translationMode === 'pre_translated' ? 'active' : ''}`}
                type="button"
                onClick={() => { setTranslationMode('pre_translated'); localStorage.setItem('pms:import:translationMode', 'pre_translated'); }}
                title="Upload a pre-translated file (from PowerShell Translate script)"
              >
                <HiOutlineTranslate size={14} />
                Pre-Translated
              </button>
            </div>
          </div>

          {/* AI Model Selector */}
          {translationMode === 'lm_studio' && (
            <div className="import-ai-translation-toggle" onClick={(e) => e.stopPropagation()} style={{ marginTop: '8px' }}>
              <span className="toggle-label">Provider:</span>
              <div className="toggle-switch-group">
                <button
                  className={`toggle-option ${selectedProvider === 'lm_studio' ? 'active' : ''}`}
                  type="button"
                  onClick={() => { setSelectedProvider('lm_studio'); setSelectedModel(''); localStorage.setItem('pms:import:provider', 'lm_studio'); localStorage.removeItem('pms:import:model'); }}
                >
                  🖥️ LM Studio
                </button>
                <button
                  className={`toggle-option ${selectedProvider === 'ollama' ? 'active' : ''}`}
                  type="button"
                  onClick={() => { setSelectedProvider('ollama'); setSelectedModel(''); localStorage.setItem('pms:import:provider', 'ollama'); localStorage.removeItem('pms:import:model'); }}
                >
                  🦙 Ollama
                </button>
              </div>
              <select
                className="select"
                value={selectedModel}
                onChange={(e) => { setSelectedModel(e.target.value); localStorage.setItem('pms:import:model', e.target.value); }}
                style={{ fontSize: '0.78rem', minWidth: '200px', padding: '4px 8px' }}
                disabled={modelsLoading}
              >
                {modelsLoading && <option value="">Loading...</option>}
                {!modelsLoading && aiModels.filter(m => m.provider === selectedProvider).length === 0 && (
                  <option value="">No {selectedProvider === 'ollama' ? 'Ollama' : 'LM Studio'} models found</option>
                )}
                {aiModels.filter(m => m.provider === selectedProvider).map(m => (
                  <option key={m.id} value={m.id}>{m.name}</option>
                ))}
              </select>
              <button
                type="button"
                className="btn btn-ghost btn-sm"
                onClick={() => loadAiModels()}
                title="Refresh model list"
                style={{ padding: '4px 8px' }}
              >
                <HiOutlineRefresh size={14} />
              </button>
            </div>
          )}
        </div>
      )}

      {parsed && (
        <>
          <section className="import-ai-grid">
            <article className="glass-card import-ai-card">
              <div className="import-ai-card-head">
                <h2>AI Pipeline</h2>
                <span className={`badge ${parsed.ai.reachable ? 'badge-success' : 'badge-warning'}`}>
                  {parsed.ai.reachable ? `${(parsed.ai as any).provider === 'ollama' ? '🦙 Ollama' : '🖥️ LM Studio'} Connected` : 'Fallback Mode'}
                </span>
              </div>
              <div className="import-ai-pill-row">
                <span className="import-ai-pill"><strong>Endpoint</strong>{parsed.ai.endpoint}</span>
                <span className="import-ai-pill"><strong>Understanding</strong>{parsed.ai.understandingModel}</span>
                <span className="import-ai-pill"><strong>Structuring</strong>{parsed.ai.structuringModel}</span>
              </div>
              <div className="import-ai-stats">
                <div>
                  <span>Total Items</span>
                  <strong>{stats.total}</strong>
                </div>
                <div>
                  <span>Ignored Notes</span>
                  <strong>{parsed.summary.ignoredNotes}</strong>
                </div>
                <div>
                  <span>Library Reused</span>
                  <strong>{stats.reused}</strong>
                </div>
                <div>
                  <span>Library Created</span>
                  <strong>{stats.created}</strong>
                </div>
              </div>
              {parsed.warnings.length > 0 && (
                <div className="import-ai-warning-list">
                  {parsed.warnings.map((warning) => (
                    <p key={warning}>{warning}</p>
                  ))}
                </div>
              )}
              {/* Live AI Logs Toggle */}
              <button
                type="button"
                className="btn btn-ghost btn-sm"
                onClick={() => setShowLogs(!showLogs)}
                style={{ marginTop: '8px', fontSize: '0.75rem' }}
              >
                {showLogs ? '▼ Hide AI Logs' : '▶ Show Live AI Logs'} ({aiLogs.length})
              </button>
              {showLogs && (
                <div style={{ marginTop: '8px', maxHeight: '300px', overflow: 'auto', fontSize: '0.72rem', borderRadius: '6px', background: 'rgba(0,0,0,0.3)', padding: '8px' }}>
                  {aiLogs.length === 0 && (
                    <div style={{ color: 'var(--text-muted)', padding: '12px', textAlign: 'center' }}>
                      Waiting for AI requests... Logs appear here in real-time when you import a file.
                    </div>
                  )}
                  {aiLogs.map((log) => (
                    <div key={log.id} style={{
                      padding: '6px 8px', marginBottom: '4px', borderRadius: '4px',
                      background: log.status === 'SUCCESS' ? 'rgba(16,185,129,0.08)' : log.status === 'FAILED' ? 'rgba(255,107,107,0.08)' : 'rgba(99,102,241,0.08)',
                      borderLeft: `3px solid ${log.status === 'SUCCESS' ? '#10b981' : log.status === 'FAILED' ? '#ff6b6b' : '#6366f1'}`,
                    }}>
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '2px' }}>
                        <span style={{ fontWeight: 700 }}>
                          {log.status === 'SUCCESS' ? '✓' : log.status === 'FAILED' ? '✗' : '⏳'} {log.purpose}
                        </span>
                        <span style={{ color: 'var(--text-muted)' }}>
                          {log.durationMs ? `${(log.durationMs / 1000).toFixed(1)}s` : '...'} · {new Date(log.createdAt).toLocaleTimeString()}
                        </span>
                      </div>
                      <div style={{ color: 'var(--text-muted)' }}>
                        Model: <strong>{log.model}</strong>
                      </div>
                      {log.errorMessage && (
                        <div style={{ color: '#ff6b6b', marginTop: '2px' }}>Error: {log.errorMessage}</div>
                      )}
                      {log.responsePreview && (
                        <details style={{ marginTop: '4px' }}>
                          <summary style={{ cursor: 'pointer', color: 'var(--text-muted)' }}>Response preview</summary>
                          <pre style={{ whiteSpace: 'pre-wrap', wordBreak: 'break-all', fontSize: '0.68rem', marginTop: '4px', padding: '4px', background: 'rgba(0,0,0,0.2)', borderRadius: '3px', maxHeight: '120px', overflow: 'auto' }}>
                            {log.responsePreview}
                          </pre>
                        </details>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </article>

            <article className="glass-card import-ai-card">
              <div className="import-ai-card-head">
                <h2>Order Metadata</h2>
                <span className="badge badge-info">{parsed.fileType}</span>
              </div>
              <div className="import-ai-form-grid">
                <label>
                  <span className="label">Order Number</span>
                  <input className="input" value={meta.orderNumber || ''} onChange={(e) => updateMeta('orderNumber', e.target.value)} />
                </label>
                <label>
                  <span className="label">Client</span>
                  <input className="input" value={meta.clientName || ''} onChange={(e) => updateMeta('clientName', e.target.value)} />
                </label>
                <label>
                  <span className="label">Sales Rep</span>
                  <input className="input" value={meta.salesRep || ''} onChange={(e) => updateMeta('salesRep', e.target.value)} />
                </label>
                <label>
                  <span className="label">Quote Number</span>
                  <input className="input" value={meta.quoteNumber || ''} onChange={(e) => updateMeta('quoteNumber', e.target.value)} />
                </label>
                <label>
                  <span className="label">Work Order Date</span>
                  <input className="input" type="date" value={meta.workOrderDate || ''} onChange={(e) => updateMeta('workOrderDate', e.target.value)} />
                </label>
                <label>
                  <span className="label">Delivery Date</span>
                  <input className="input" type="date" value={meta.deliveryDate || ''} onChange={(e) => updateMeta('deliveryDate', e.target.value)} />
                </label>
              </div>
            </article>
          </section>

          <section className="glass-card import-ai-card">
            <div className="import-ai-card-head">
              <h2>Review Standardized Items</h2>
              <div style={{ display: 'flex', gap: 10 }}>
                <button
                  className="btn btn-secondary"
                  disabled={addingItem}
                  onClick={openAddItem}
                  title="Manually add a missing item"
                >
                  <HiOutlinePlus size={18} />
                  Add Item
                </button>
                <button className="btn btn-primary" disabled={confirming || items.length === 0} onClick={() => void handleConfirm()}>
                  <HiOutlineCheckCircle size={18} />
                  {confirming ? 'Importing...' : `Approve ${items.length} Items`}
                </button>
              </div>
            </div>

            {/* ── Image Pool ── */}
            {imagePool.length > 0 && (
              <div style={{
                background: 'rgba(255,255,255,0.04)',
                border: '1px solid rgba(255,255,255,0.1)',
                borderRadius: 8,
                padding: '12px 16px',
                marginBottom: 16,
              }}>
                <div style={{ fontSize: 13, fontWeight: 600, marginBottom: 8, opacity: 0.8 }}>
                  📎 Extracted Images ({imagePool.length}) — Click an image, then click an item's IMG cell to assign
                </div>
                <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                  {imagePool.map((img, idx) => (
                    <div
                      key={img.filename}
                      style={{
                        position: 'relative',
                        border: assigningImageTo !== null ? '2px solid #3b82f6' : '1px solid rgba(255,255,255,0.15)',
                        borderRadius: 6,
                        padding: 2,
                        cursor: 'pointer',
                        transition: 'all 0.15s',
                        opacity: assigningImageTo !== null ? 0.6 : 1,
                      }}
                      onClick={() => {
                        // Select this image for assignment — next, user clicks on an item row IMG cell
                        setAssigningImageTo(idx);
                        toast('Now click an item\'s IMG cell to assign this image', { icon: '📌' });
                      }}
                    >
                      <img
                        src={img.url}
                        alt={img.filename}
                        style={{ width: 56, height: 56, objectFit: 'cover', borderRadius: 4, display: 'block' }}
                      />
                    </div>
                  ))}
                </div>
                {assigningImageTo !== null && (
                  <div style={{ marginTop: 8, fontSize: 12, color: '#3b82f6' }}>
                    ✨ Image selected — click any item's IMG cell to assign it
                    <button
                      style={{ marginLeft: 8, background: 'none', border: 'none', color: '#ef4444', cursor: 'pointer', fontSize: 12 }}
                      onClick={() => setAssigningImageTo(null)}
                    >
                      Cancel
                    </button>
                  </div>
                )}
              </div>
            )}

            <div className="table-container">
              <table className="import-ai-table">
                <thead>
                  <tr>
                    <th style={{ width: 40 }}>#</th>
                    <th style={{ width: 56 }}>IMG</th>
                    <th>Code</th>
                    <th>Raw Text</th>
                    <th>Normalized</th>
                    <th>Color</th>
                    <th>Notes</th>
                    <th>Qty</th>
                    <th>Size</th>
                    <th>Source</th>
                    <th>Origin</th>
                    <th>Library</th>
                    <th />
                  </tr>
                </thead>
                <tbody>
                  {items.map((item, index) => (
                    <tr key={`${item.item_code}-${index}`}>
                      <td style={{ textAlign: 'center', fontWeight: 600, opacity: 0.7 }}>{item.sort_label || item.sort_order || index + 1}</td>
                      <td
                        style={{
                          textAlign: 'center',
                          cursor: assigningImageTo !== null ? 'pointer' : 'default',
                          background: assigningImageTo !== null && !(item.images && item.images.length > 0) ? 'rgba(59,130,246,0.1)' : undefined,
                        }}
                        onClick={() => {
                          if (assigningImageTo !== null) {
                            // Assign the selected pool image to this item
                            const img = imagePool[assigningImageTo];
                            const updated = [...items];
                            updated[index] = { ...updated[index], images: [img] };
                            setItems(updated);
                            // Keep image in pool (same image can be used on multiple items)
                            setAssigningImageTo(null);
                            toast.success(`Image assigned to item #${item.sort_label || item.sort_order || index + 1}`);
                          }
                        }}
                      >
                        {item.images && item.images.length > 0 ? (
                          <div style={{ position: 'relative', display: 'inline-block' }}>
                            <img
                              src={item.images[0].url}
                              alt="item"
                              style={{ width: 40, height: 40, objectFit: 'cover', borderRadius: 4, cursor: 'pointer', border: '1px solid rgba(255,255,255,0.15)' }}
                              onClick={(e) => { e.stopPropagation(); window.open(item.images![0].url, '_blank'); }}
                            />
                            <button
                              type="button"
                              title="Return image to pool"
                              style={{ position: 'absolute', top: -6, right: -6, background: '#ef4444', color: '#fff', border: 'none', borderRadius: '50%', width: 16, height: 16, fontSize: 10, cursor: 'pointer', lineHeight: '16px', padding: 0 }}
                              onClick={(e) => {
                                e.stopPropagation();
                                // Just detach image from item
                                const updated = [...items];
                                updated[index] = { ...updated[index], images: undefined };
                                setItems(updated);
                              }}
                            >
                              ✕
                            </button>
                          </div>
                        ) : (
                          <span style={{ opacity: 0.3, fontSize: 11 }}>{assigningImageTo !== null ? '📌' : '—'}</span>
                        )}
                      </td>
                      <td>
                        <LibraryCodePicker
                          currentCode={item.item_code}
                          libraryStatus={item.library_status}
                          library={library}
                          onSelect={(entry) => linkToLibrary(index, entry)}
                          onClear={() => unlinkFromLibrary(index)}
                        />
                      </td>
                      <td>
                        <textarea
                          className="input import-ai-textarea"
                          value={item.raw_text}
                          onChange={(e) => updateItem(index, 'raw_text', e.target.value)}
                        />
                      </td>
                      <td><input className="input" value={item.normalized_name} onChange={(e) => updateItem(index, 'normalized_name', e.target.value)} /></td>
                      <td><input className="input" value={item.color || ''} onChange={(e) => updateItem(index, 'color', e.target.value)} /></td>
                      <td>
                        <div style={{ display: 'grid', gap: 6 }}>
                          <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                            <textarea
                              className="input import-ai-textarea"
                              value={item.notes || ''}
                              onChange={(e) => updateItem(index, 'notes', e.target.value)}
                              placeholder="Row note from Excel"
                            />
                            <button
                              type="button"
                              className="btn btn-ghost btn-sm"
                              title="Show normalized English note"
                              disabled={!(item.notes || '').trim()}
                              onClick={() => void toggleNormalizedNote(index)}
                            >
                              ?
                            </button>
                          </div>
                          {openNormalizedNotes.has(index) && (
                            <div className="badge badge-info" style={{ display: 'block', textAlign: 'left', whiteSpace: 'normal', marginTop: 4 }}>
                              {item.notes_normalized || item.notes}
                            </div>
                          )}
                        </div>
                      </td>
                      <td><input className="input import-ai-number-input" type="number" min={1} value={item.quantity} onChange={(e) => updateItem(index, 'quantity', Number(e.target.value) || 1)} /></td>
                      <td>
                        <div className="import-ai-size-grid">
                          <input className="input import-ai-size-input" type="number" placeholder="L" value={item.length ?? ''} onChange={(e) => updateItem(index, 'length', Number(e.target.value) || 0)} />
                          <input className="input import-ai-size-input" type="number" placeholder="W" value={item.width ?? ''} onChange={(e) => updateItem(index, 'width', Number(e.target.value) || 0)} />
                          <input className="input import-ai-size-input" type="number" placeholder="H" value={item.height ?? ''} onChange={(e) => updateItem(index, 'height', Number(e.target.value) || 0)} />
                          <input className="input import-ai-size-input" type="number" placeholder="T" value={item.thickness ?? ''} onChange={(e) => updateItem(index, 'thickness', Number(e.target.value) || 0)} />
                        </div>
                      </td>
                      <td>
                        <select className="input" value={item.source} onChange={(e) => updateItem(index, 'source', e.target.value)} style={{ minWidth: 90 }}>
                          <option value="wood">Wood</option>
                          <option value="metal">Metal</option>
                          <option value="painting">Painting</option>
                          <option value="upholstery">Upholstery</option>
                          <option value="accessories">Accessories</option>
                          <option value="mixed">Mixed</option>
                          <option value="warehouse">Warehouse</option>
                          <option value="purchasing">Purchasing</option>
                        </select>
                      </td>
                      <td><span className={`badge ${item.source_type === 'notes' ? 'badge-warning' : 'badge-info'}`}>{item.source_type}</span></td>
                      <td><span className={`badge ${item.library_status === 'reused' ? 'badge-success' : 'badge-warning'}`}>{item.library_status === 'reused' ? '✓ linked' : '+ new'}</span></td>
                      <td>
                        <button className="btn btn-ghost btn-sm" onClick={() => removeItem(index)}>
                          <HiOutlineTrash size={16} />
                        </button>
                      </td>
                    </tr>
                  ))}

                  {/* ── Manual add-item row ── */}
                  {addingItem && (
                    <tr className="import-ai-add-row">
                      <td>
                        <span className="badge badge-warning" style={{ whiteSpace: 'nowrap' }}>+ new</span>
                      </td>
                      <td>
                        <textarea
                          className="input import-ai-textarea"
                          placeholder="Arabic name (raw text)"
                          value={draft.raw_text}
                          onChange={(e) => updateDraft('raw_text', e.target.value)}
                          autoFocus
                          dir="rtl"
                        />
                      </td>
                      <td>
                        <input
                          className="input"
                          placeholder="English normalized name"
                          value={draft.normalized_name}
                          onChange={(e) => updateDraft('normalized_name', e.target.value)}
                        />
                      </td>
                      <td>
                        <input
                          className="input"
                          placeholder="Color"
                          value={draft.color || ''}
                          onChange={(e) => updateDraft('color', e.target.value)}
                        />
                      </td>
                      <td>
                        <textarea
                          className="input import-ai-textarea"
                          placeholder="Notes"
                          value={draft.notes || ''}
                          onChange={(e) => updateDraft('notes', e.target.value)}
                        />
                      </td>
                      <td>
                        <input
                          className="input import-ai-number-input"
                          type="number"
                          min={1}
                          value={draft.quantity}
                          onChange={(e) => updateDraft('quantity', Number(e.target.value) || 1)}
                        />
                      </td>
                      <td>
                        <div className="import-ai-size-grid">
                          <input className="input import-ai-size-input" type="number" placeholder="L" value={draft.length ?? ''} onChange={(e) => updateDraft('length', Number(e.target.value) || 0)} />
                          <input className="input import-ai-size-input" type="number" placeholder="W" value={draft.width ?? ''} onChange={(e) => updateDraft('width', Number(e.target.value) || 0)} />
                          <input className="input import-ai-size-input" type="number" placeholder="H" value={draft.height ?? ''} onChange={(e) => updateDraft('height', Number(e.target.value) || 0)} />
                          <input className="input import-ai-size-input" type="number" placeholder="T" value={draft.thickness ?? ''} onChange={(e) => updateDraft('thickness', Number(e.target.value) || 0)} />
                        </div>
                      </td>
                      <td>
                        <select
                          className="input"
                          value={draft.source}
                          onChange={(e) => updateDraft('source', e.target.value)}
                        >
                          <option value="wood">Wood</option>
                          <option value="metal">Metal</option>
                          <option value="painting">Painting</option>
                          <option value="upholstery">Upholstery</option>
                          <option value="accessories">Accessories</option>
                          <option value="mixed">Mixed</option>
                          <option value="warehouse">Warehouse</option>
                          <option value="purchasing">Purchasing</option>
                        </select>
                      </td>
                      <td>
                        <span className="badge badge-info">item_list</span>
                      </td>
                      <td />
                      <td>
                        <div style={{ display: 'flex', gap: 6 }}>
                          <button
                            className="btn btn-success btn-sm"
                            title="Confirm and add item"
                            onClick={commitDraft}
                          >
                            <HiOutlineCheckCircle size={16} />
                          </button>
                          <button
                            className="btn btn-ghost btn-sm"
                            title="Cancel"
                            onClick={() => setAddingItem(false)}
                          >
                            <HiOutlineX size={16} />
                          </button>
                        </div>
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </section>

          <section className="import-ai-grid import-ai-grid-bottom">
            <article className="glass-card import-ai-card">
              <div className="import-ai-card-head">
                <h2>Raw Extraction Preview</h2>
                <span className="badge badge-default">{parsed.fileType}</span>
              </div>
              <pre className="import-ai-preview">{parsed.rawTextPreview || 'No preview available'}</pre>
            </article>

            <article className="glass-card import-ai-card">
              <div className="import-ai-card-head">
                <h2>Item Library Snapshot</h2>
                <span className="badge badge-info">{library.length} entries</span>
              </div>
              <div className="import-ai-library-list">
                {library.slice(0, 12).map((entry) => (
                  <div key={entry.id} className="import-ai-library-row">
                    <div>
                      <div className="import-ai-library-title">
                        <HiOutlineCube size={16} />
                        <strong>{entry.normalizedName}</strong>
                      </div>
                      <p>{entry.itemCode} • {entry.productType} • {entry.category}</p>
                    </div>
                    <div className="import-ai-library-meta">
                      <span>{entry._count.items} items</span>
                      <span>{entry._count.variants} variants</span>
                      <span>{entry.variants.map((variant) => variant.color).join(', ') || 'No color variants yet'}</span>
                    </div>
                  </div>
                ))}
              </div>
            </article>
          </section>
        </>
      )}
    </div>
  );
}
