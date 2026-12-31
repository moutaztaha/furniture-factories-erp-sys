// ============================================================
// Import Page - Upload, preview, edit, compress, and confirm
// ============================================================

import { useState, useRef, useCallback } from 'react';
import { useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import api from '../../api/client';
import toast from 'react-hot-toast';
import {
  HiOutlineUpload,
  HiOutlineDocumentText,
  HiOutlineCheck,
  HiOutlineX,
  HiOutlineExclamation,
  HiOutlineRefresh,
} from 'react-icons/hi';
import './Import.css';

interface ParsedMeta {
  orderNumber: string;
  clientName: string;
  clientNameAr: string;
  salesRep: string;
  quoteNumber: string;
  workOrderDate: string;
  deliveryDate: string;
  companyName: string;
  companyNameAr: string;
}

interface ParsedItem {
  rowIndex: number;
  itemNumber: number;
  description: string;
  department: string;
  departmentAr: string;
  quantity: number;
  length: number | null;
  width: number | null;
  height: number | null;
  thickness: number | null;
  color: string;
  notes: string;
}

interface EditableItem extends ParsedItem {
  /** Original item before edits, for reset */
  _original: ParsedItem;
  /** IDs of rows that were merged into this item */
  _mergedFrom?: number[];
  /** Whether this row was absorbed into another item */
  _absorbed?: boolean;
}

interface ParseResult {
  meta: ParsedMeta;
  items: ParsedItem[];
  warnings: string[];
}

// Department options for the dropdown
const DEPT_OPTIONS = [
  { value: 'WOOD',        labelAr: 'الاخشاب',   labelEn: 'Wood' },
  { value: 'PAINTING',    labelAr: 'الدهانات',   labelEn: 'Painting' },
  { value: 'WAREHOUSE',   labelAr: 'المستودع',   labelEn: 'Warehouse' },
  { value: 'METAL',       labelAr: 'الحدادة',    labelEn: 'Metal' },
  { value: 'UPHOLSTERY',  labelAr: 'التنجيد',    labelEn: 'Upholstery' },
  { value: 'QC',          labelAr: 'الجودة',     labelEn: 'QC' },
  { value: 'PACKAGING',   labelAr: 'التعبئة',    labelEn: 'Packaging' },
];

// Sections that are typically sub-instructions (not standalone items)
const SUB_INSTRUCTION_DEPTS = ['PAINTING', 'WAREHOUSE'];

export default function ImportPage() {
  const { t, i18n } = useTranslation();
  const navigate = useNavigate();
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [dragging, setDragging] = useState(false);
  const [parsing, setParsing] = useState(false);
  const [importing, setImporting] = useState(false);
  const [parsed, setParsed] = useState<ParseResult | null>(null);
  const [fileName, setFileName] = useState('');
  const [selectedItems, setSelectedItems] = useState<Set<number>>(new Set());
  const [editableItems, setEditableItems] = useState<EditableItem[]>([]);
  const [compressed, setCompressed] = useState(false);

  // -- File Upload -----------------------------------------

  const uploadFile = async (file: File) => {
    if (!file) return;
    setFileName(file.name);
    setParsing(true);
    setParsed(null);
    setCompressed(false);

    try {
      const formData = new FormData();
      formData.append('file', file);
      const { data } = await api.post<ParseResult>('/import/parse', formData, {
        headers: { 'Content-Type': 'multipart/form-data' },
      });
      setParsed(data);
      const editable: EditableItem[] = data.items.map(item => ({
        ...item,
        _original: { ...item },
      }));
      setEditableItems(editable);
      setSelectedItems(new Set(data.items.map((_, i) => i)));
      toast.success(t('import.parsedItems', { count: data.items.length, name: file.name }));
    } catch (err: any) {
      toast.error(err.response?.data?.message || t('import.importFailed'));
    } finally {
      setParsing(false);
    }
  };

  const handleDrop = useCallback((e: React.DragEvent) => {
    e.preventDefault();
    setDragging(false);
    const file = e.dataTransfer.files[0];
    if (file) uploadFile(file);
  }, []);

  const handleDragOver = useCallback((e: React.DragEvent) => {
    e.preventDefault();
    setDragging(true);
  }, []);

  const handleDragLeave = useCallback(() => setDragging(false), []);

  // -- Editable Item Helpers --------------------------------

  const updateItem = (idx: number, field: keyof ParsedItem, value: any) => {
    setEditableItems(prev => {
      const next = [...prev];
      (next[idx] as any)[field] = value;
      return next;
    });
  };

  const updateNumericField = (idx: number, field: keyof ParsedItem, raw: string) => {
    const num = raw === '' ? null : Number(raw);
    updateItem(idx, field, isNaN(num as number) ? null : num);
  };

  const resetItem = (idx: number) => {
    setEditableItems(prev => {
      const next = [...prev];
      const orig = next[idx]._original;
      next[idx] = { ...orig, _original: { ...orig } };
      return next;
    });
  };

  const changeDepartment = (idx: number, deptValue: string) => {
    const opt = DEPT_OPTIONS.find(d => d.value === deptValue);
    if (!opt) return;
    setEditableItems(prev => {
      const next = [...prev];
      next[idx].department = opt.value;
      next[idx].departmentAr = opt.labelAr;
      return next;
    });
  };

  // -- Smart Compression ------------------------------------

  const compressLines = () => {
    setEditableItems(prev => {
      const items = prev.map(item => ({
        ...item,
        _absorbed: false,
        _mergedFrom: item._mergedFrom || [],
      }));

      // Find main items (typically from WOOD, METAL, UPHOLSTERY sections)
      const mainItems = items.filter(
        item => !SUB_INSTRUCTION_DEPTS.includes(item.department) && !item._absorbed
      );

      // Find sub-instruction items (PAINTING, WAREHOUSE)
      const subItems = items.filter(
        item => SUB_INSTRUCTION_DEPTS.includes(item.department) && !item._absorbed
      );

      for (const sub of subItems) {
        // Try to find the best-matching parent item
        const parent = findParentItem(sub, mainItems);
        if (parent) {
          // Merge sub-instruction notes into parent's notes
          const deptLabel = sub.departmentAr || sub.department;
          const mergeNote = `[${deptLabel}]: ${sub.description}${sub.notes ? ' - ' + sub.notes : ''}${sub.color ? ' (' + sub.color + ')' : ''}`;
          parent.notes = parent.notes
            ? parent.notes + '\n' + mergeNote
            : mergeNote;

          // Mark sub as absorbed
          sub._absorbed = true;
          parent._mergedFrom = [...(parent._mergedFrom || []), sub.rowIndex];
        }
      }

      return items;
    });

    // Update selection to exclude absorbed items
    setEditableItems(current => {
      const newSelected = new Set<number>();
      current.forEach((item, idx) => {
        if (!item._absorbed && selectedItems.has(idx)) {
          newSelected.add(idx);
        }
      });
      setSelectedItems(newSelected);
      return current;
    });

    setCompressed(true);
    toast.success(t('import.compressed', 'Lines compressed! Sub-instructions merged into parent items.'));
  };

  const expandLines = () => {
    // Reset all items back to original parsed state
    if (!parsed) return;
    const editable: EditableItem[] = parsed.items.map(item => ({
      ...item,
      _original: { ...item },
    }));
    setEditableItems(editable);
    setSelectedItems(new Set(parsed.items.map((_, i) => i)));
    setCompressed(false);
    toast.success(t('import.expanded', 'Lines expanded back to original.'));
  };

  // -- Parent Matching Logic --------------------------------

  function findParentItem(sub: EditableItem, mainItems: EditableItem[]): EditableItem | null {
    const subDesc = sub.description.trim();
    const subNotes = sub.notes.trim();

    // Strategy 1: Check if sub description is a subset of a main item's description
    for (const main of mainItems) {
      if (main._absorbed) continue;
      const mainDesc = main.description.trim();

      // Direct description match (sub mentions something that main also mentions)
      if (descriptionOverlaps(subDesc, mainDesc)) {
        return main;
      }
    }

    // Strategy 2: Check notes for references to main items
    for (const main of mainItems) {
      if (main._absorbed) continue;
      const mainDesc = main.description.trim();

      // Notes mention the main item's description keywords
      if (subNotes && descriptionOverlaps(subNotes, mainDesc)) {
        return main;
      }
    }

    // Strategy 3: If sub has no quantity or dimensions (just descriptive), 
    // find the closest main item above it in row order
    if (sub.quantity <= 1 && !sub.length && !sub.width && !sub.height) {
      const candidates = mainItems
        .filter(m => !m._absorbed && m.rowIndex < sub.rowIndex)
        .sort((a, b) => b.rowIndex - a.rowIndex);
      if (candidates.length > 0) return candidates[0];
    }

    // Strategy 4: For painting lines that say "دهان نفس درجة" (paint same shade),
    // they usually refer to the item mentioned in their own notes
    if (sub.department === 'PAINTING' && (subNotes.includes('دهان نفس') || subNotes.includes('نفس درجة'))) {
      // Just find the nearest main item above
      const candidates = mainItems
        .filter(m => !m._absorbed && m.rowIndex < sub.rowIndex)
        .sort((a, b) => b.rowIndex - a.rowIndex);
      if (candidates.length > 0) return candidates[0];
    }

    return null;
  }

  function descriptionOverlaps(a: string, b: string): boolean {
    // Extract meaningful words (3+ chars) and check for overlap
    const wordsA = extractKeywords(a);
    const wordsB = extractKeywords(b);

    let overlap = 0;
    for (const w of wordsA) {
      if (wordsB.some(wb => wb.includes(w) || w.includes(wb))) overlap++;
    }

    // At least 1 meaningful keyword must match
    return overlap >= 1;
  }

  function extractKeywords(text: string): string[] {
    // Remove common Arabic articles and prepositions
    const stopWords = ['من', 'في', 'على', 'مع', 'الى', 'عن', 'هذا', 'هذه', 'التي', 'الذي', 'نفس', 'درجة', 'دهان', 'قسم'];
    return text
      .split(/[\s,،.؛;]+/)
      .map(w => w.trim())
      .filter(w => w.length >= 3 && !stopWords.includes(w));
  }

  // -- Confirm Import --------------------------------------

  const handleConfirmImport = async () => {
    if (!parsed) return;

    // Build the final items from editable state (only selected, non-absorbed)
    const finalItems = editableItems
      .filter((item, idx) => selectedItems.has(idx) && !item._absorbed)
      .map(item => ({
        rowIndex: item.rowIndex,
        itemNumber: item.itemNumber,
        description: item.description,
        department: item.department,
        departmentAr: item.departmentAr,
        quantity: item.quantity,
        length: item.length,
        width: item.width,
        height: item.height,
        thickness: item.thickness,
        color: item.color,
        notes: item.notes,
      }));

    const selectedParsed = {
      ...parsed,
      items: finalItems,
    };

    setImporting(true);
    try {
      const { data } = await api.post('/import/confirm', { parsed: selectedParsed });
      toast.success(t('import.importSuccess', { orderNumber: data.orderNumber, count: data.itemsCreated }));
      setParsed(null);
      setEditableItems([]);
      setFileName('');
      navigate(`/orders/${data.orderId}`);
    } catch (err: any) {
      toast.error(err.response?.data?.message || t('import.importFailed'));
    } finally {
      setImporting(false);
    }
  };

  const toggleItem = (idx: number) => {
    const next = new Set(selectedItems);
    if (next.has(idx)) next.delete(idx);
    else next.add(idx);
    setSelectedItems(next);
  };

  const toggleAll = () => {
    if (!parsed) return;
    const visibleIndices = editableItems
      .map((item, idx) => (!item._absorbed ? idx : -1))
      .filter(idx => idx >= 0);

    if (selectedItems.size === visibleIndices.length) {
      setSelectedItems(new Set());
    } else {
      setSelectedItems(new Set(visibleIndices));
    }
  };

  const visibleItems = editableItems.filter(item => !item._absorbed);
  const visibleCount = visibleItems.length;
  const selectedCount = editableItems.filter((item, idx) => !item._absorbed && selectedItems.has(idx)).length;

  return (
    <div className="import-page animate-fade-in">
      <div className="page-header">
        <h1>{t('import.title')}</h1>
      </div>

      {/* -- Upload Zone ---------------------------------- */}
      {!parsed && (
        <div
          className={`upload-zone glass-card ${dragging ? 'upload-dragging' : ''}`}
          onDrop={handleDrop}
          onDragOver={handleDragOver}
          onDragLeave={handleDragLeave}
          onClick={() => fileInputRef.current?.click()}
        >
          <input
            ref={fileInputRef}
            type="file"
            accept=".xlsx,.xls,.pdf"
            className="hidden-input"
            onChange={(e) => e.target.files?.[0] && uploadFile(e.target.files[0])}
          />
          {parsing ? (
            <div className="upload-inner">
              <div className="upload-spinner" />
              <h3>{t('import.parsing', { name: fileName })}</h3>
              <p className="text-muted">{t('import.extracting')}</p>
            </div>
          ) : (
            <div className="upload-inner">
              <HiOutlineUpload size={48} className="upload-icon" />
              <h3>{t('import.dropHere')}</h3>
              <p className="text-muted">{t('import.dropSupport')}</p>
              <button className="btn btn-primary mt-3" onClick={(e) => { e.stopPropagation(); fileInputRef.current?.click(); }}>
                <HiOutlineDocumentText size={16} /> {t('import.browseFiles')}
              </button>
            </div>
          )}
        </div>
      )}

      {/* -- Parse Result Preview -------------------------- */}
      {parsed && (
        <>
          {/* Warnings */}
          {parsed.warnings.length > 0 && (
            <div className="import-warnings glass-card">
              <HiOutlineExclamation size={18} style={{ color: 'var(--warning)' }} />
              <div>
                {parsed.warnings.map((w, i) => (
                  <p key={i} className="text-sm" style={{ color: 'var(--warning)' }}>{w}</p>
                ))}
              </div>
            </div>
          )}

          {/* Order Metadata */}
          <div className="import-meta glass-card">
            <h2>{t('import.orderDetails')}</h2>
            <div className="meta-grid">
              <div className="meta-item">
                <span className="meta-label">{t('import.orderNo')}</span>
                <span className="meta-value">{parsed.meta.orderNumber}</span>
              </div>
              <div className="meta-item">
                <span className="meta-label">{t('import.client')}</span>
                <span className="meta-value">{parsed.meta.clientNameAr || parsed.meta.clientName}</span>
              </div>
              <div className="meta-item">
                <span className="meta-label">{t('import.salesRep')}</span>
                <span className="meta-value">{parsed.meta.salesRep}</span>
              </div>
              <div className="meta-item">
                <span className="meta-label">{t('import.quoteNo')}</span>
                <span className="meta-value">{parsed.meta.quoteNumber}</span>
              </div>
              <div className="meta-item">
                <span className="meta-label">{t('import.workOrderDate')}</span>
                <span className="meta-value">{parsed.meta.workOrderDate || '-'}</span>
              </div>
              <div className="meta-item">
                <span className="meta-label">{t('import.deliveryDate')}</span>
                <span className="meta-value">{parsed.meta.deliveryDate || '-'}</span>
              </div>
            </div>
          </div>

          {/* Items Preview Table */}
          <div className="import-items glass-card">
            <div className="import-items-header">
              <h2>{t('import.selected', { selected: selectedCount, total: visibleCount })}</h2>
              <div className="import-item-actions">
                {!compressed ? (
                  <button className="btn btn-secondary btn-sm" onClick={compressLines} title="Merge painting/warehouse sub-instructions into parent items">
                    ⚡ {t('import.compressLines', 'Compress Lines')}
                  </button>
                ) : (
                  <button className="btn btn-ghost btn-sm" onClick={expandLines} title="Expand back to original lines">
                    <HiOutlineRefresh size={16} /> {t('import.expandLines', 'Expand Lines')}
                  </button>
                )}
                <button className="btn btn-ghost btn-sm" onClick={toggleAll}>
                  {selectedItems.size === visibleCount ? t('import.deselectAll') : t('import.selectAll')}
                </button>
                <button className="btn btn-secondary btn-sm" onClick={() => { setParsed(null); setEditableItems([]); setFileName(''); setCompressed(false); }}>
                  <HiOutlineX size={16} /> {t('import.cancel')}
                </button>
                <button
                  className="btn btn-primary"
                  onClick={handleConfirmImport}
                  disabled={importing || selectedCount === 0}
                >
                  {importing ? t('import.importing') : t('import.importItems', { count: selectedCount })}
                  {!importing && <HiOutlineCheck size={16} />}
                </button>
              </div>
            </div>

            <div className="table-container">
              <table>
                <thead>
                  <tr>
                    <th style={{ width: 40 }}>✓</th>
                    <th style={{ width: 40 }}>#</th>
                    <th style={{ minWidth: 180 }}>{t('import.description')}</th>
                    <th style={{ minWidth: 110 }}>{t('import.dept')}</th>
                    <th style={{ width: 70 }}>{t('import.qty')}</th>
                    <th style={{ width: 70 }}>L</th>
                    <th style={{ width: 70 }}>W</th>
                    <th style={{ width: 70 }}>H</th>
                    <th style={{ width: 70 }}>THK</th>
                    <th style={{ minWidth: 100 }}>{t('import.color')}</th>
                    <th style={{ minWidth: 200 }}>{t('import.notes')}</th>
                    <th style={{ width: 40 }}></th>
                  </tr>
                </thead>
                <tbody>
                  {editableItems.map((item, idx) => {
                    if (item._absorbed) return null;
                    const isSelected = selectedItems.has(idx);
                    const hasMerges = item._mergedFrom && item._mergedFrom.length > 0;
                    return (
                      <tr
                        key={idx}
                        className={`${isSelected ? '' : 'row-deselected'} ${hasMerges ? 'row-merged' : ''}`}
                      >
                        <td>
                          <input
                            type="checkbox"
                            checked={isSelected}
                            onChange={() => toggleItem(idx)}
                            style={{ accentColor: 'var(--accent-primary)' }}
                          />
                        </td>
                        <td className="text-muted">{item.itemNumber}</td>
                        <td>
                          <input
                            className="import-edit-input import-edit-desc"
                            type="text"
                            dir="auto"
                            value={item.description}
                            onChange={e => updateItem(idx, 'description', e.target.value)}
                            onClick={e => e.stopPropagation()}
                          />
                        </td>
                        <td>
                          <select
                            className="import-edit-select"
                            value={item.department}
                            onChange={e => changeDepartment(idx, e.target.value)}
                            onClick={e => e.stopPropagation()}
                          >
                            {DEPT_OPTIONS.map(opt => (
                              <option key={opt.value} value={opt.value}>
                                {i18n.language === 'ar' ? opt.labelAr : opt.labelEn}
                              </option>
                            ))}
                          </select>
                        </td>
                        <td>
                          <input
                            className="import-edit-input import-edit-num"
                            type="number"
                            min="1"
                            value={item.quantity}
                            onChange={e => updateItem(idx, 'quantity', Number(e.target.value) || 1)}
                            onClick={e => e.stopPropagation()}
                          />
                        </td>
                        <td>
                          <input
                            className="import-edit-input import-edit-num"
                            type="number"
                            value={item.length ?? ''}
                            onChange={e => updateNumericField(idx, 'length', e.target.value)}
                            onClick={e => e.stopPropagation()}
                            placeholder="-"
                          />
                        </td>
                        <td>
                          <input
                            className="import-edit-input import-edit-num"
                            type="number"
                            value={item.width ?? ''}
                            onChange={e => updateNumericField(idx, 'width', e.target.value)}
                            onClick={e => e.stopPropagation()}
                            placeholder="-"
                          />
                        </td>
                        <td>
                          <input
                            className="import-edit-input import-edit-num"
                            type="number"
                            value={item.height ?? ''}
                            onChange={e => updateNumericField(idx, 'height', e.target.value)}
                            onClick={e => e.stopPropagation()}
                            placeholder="-"
                          />
                        </td>
                        <td>
                          <input
                            className="import-edit-input import-edit-num"
                            type="number"
                            value={item.thickness ?? ''}
                            onChange={e => updateNumericField(idx, 'thickness', e.target.value)}
                            onClick={e => e.stopPropagation()}
                            placeholder="-"
                          />
                        </td>
                        <td>
                          <input
                            className="import-edit-input"
                            type="text"
                            dir="auto"
                            value={item.color}
                            onChange={e => updateItem(idx, 'color', e.target.value)}
                            onClick={e => e.stopPropagation()}
                            placeholder="-"
                          />
                        </td>
                        <td>
                          <textarea
                            className="import-edit-textarea"
                            dir="auto"
                            value={item.notes}
                            onChange={e => updateItem(idx, 'notes', e.target.value)}
                            onClick={e => e.stopPropagation()}
                            rows={item.notes.split('\n').length > 1 ? Math.min(item.notes.split('\n').length, 4) : 1}
                            placeholder="-"
                          />
                          {hasMerges && (
                            <div className="merged-badge">
                              ⚡ {t('import.mergedCount', { count: item._mergedFrom!.length, defaultValue: `+${item._mergedFrom!.length} merged` })}
                            </div>
                          )}
                        </td>
                        <td>
                          <button
                            className="btn btn-ghost btn-xs import-reset-btn"
                            onClick={(e) => { e.stopPropagation(); resetItem(idx); }}
                            title={t('import.resetRow', 'Reset to original')}
                          >
                            <HiOutlineRefresh size={14} />
                          </button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        </>
      )}
    </div>
  );
}
