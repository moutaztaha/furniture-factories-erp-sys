import React, { useEffect, useMemo, useState, useCallback } from 'react';
import { useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import toast from 'react-hot-toast';
import { planningApi } from '../../api/planning';
import { productConfigApi } from '../../api/productConfig';
import { ConfirmModal } from '../../components/ConfirmModal';
import { SkeletonTable } from '../../components/Skeleton';
import '../../components/Skeleton.css';
import './ProductConfig.css';

/* stable helpers outside component */
const FL = ({ label, children, w, inputId }: { label: string; children: React.ReactNode; w?: string; inputId?: string }) => (
  <div style={{ flex: w ? undefined : 1, width: w, minWidth: w || '120px' }}>
    <label htmlFor={inputId} style={{ display:'block', fontSize:'0.72rem', fontWeight:600, marginBottom:'3px', color:'var(--text-muted)' }}>{label}</label>
    {inputId ? React.cloneElement(children as React.ReactElement, { id: inputId }) : children}
  </div>
);

function FormulaCell({ label, value, onChange, presets, onExplain, w }: {
  label: string; value: string; onChange: (v: string) => void; presets: any[]; onExplain?: (desc: string) => void; w?: string;
}) {
  const selected = presets.find((p: any) => p.formula === value);
  return (
    <FL label={label} w={w}>
      <div style={{ display:'flex', gap:'4px', alignItems:'center' }}>
        {presets.length > 0 && (
          <select
            className="select"
            value={selected?.id || ''}
            onChange={e => { const p = presets.find((x:any) => x.id === e.target.value); if (p) onChange(p.formula); }}
            style={{ minWidth:'180px', fontSize:'0.78rem' }}
          >
            <option value="">── Choose formula ──</option>
            {presets.map((p: any) => <option key={p.id} value={p.id}>{p.name} → {p.formula}</option>)}
          </select>
        )}
        <input className="input" value={value} onChange={e => onChange(e.target.value)} style={{ flex:1, minWidth: w ? '40px' : '130px', fontSize:'0.82rem', textAlign: w ? 'center' : 'left' }} />
        {selected?.description && onExplain && (
          <button type="button" onClick={() => onExplain(selected.description)} title="Explain this formula" style={{ width:24, height:24, borderRadius:'50%', border:'1px solid rgba(99,102,241,0.4)', background:'rgba(99,102,241,0.12)', color:'#818cf8', fontSize:'0.78rem', fontWeight:800, cursor:'pointer', flexShrink:0, display:'grid', placeItems:'center', padding:0 }}>?</button>
        )}
      </div>
    </FL>
  );
}

const WOOD_CATS = ['PANEL','SHELF','DOOR','DRAWER_FRONT','DRAWER_BOX','BACK','RAIL','FILLER','KICK'];
const METAL_CATS = ['METAL_FRAME','METAL_LEG','METAL_BASE','METAL_BRACKET','METAL_OTHER'];
const GRAINS = ['NONE','LENGTH','WIDTH'];
const PLACEMENTS = ['','INSIDE_BOX','OUTSIDE_BOX','OVERLAY','INSET','HALF_OVERLAY'];
const EB_SIDES = ['','L','W','LW','ALL','L1','L1W','W1','L2','W2'];
const EB_THICK = [0.4, 1, 2];
const CAT_ORDER = ['CARCASS','BACK','SHELF','PARTITION','FRONT','DRAWER_BOX','DRAWER_BOTTOM'];
const SOURCING = [
  { value:'FABRICATE_ONLY', label:'🏭 Fabricate Only', desc:'Always fabricate from raw material + paint' },
  { value:'STOCK_ONLY', label:'📦 Stock Only (Imported)', desc:'Must come from warehouse. Block if no stock' },
  { value:'STOCK_OR_FABRICATE', label:'📦🏭 Stock First, Fabricate if Needed', desc:'Use stock if available, otherwise fabricate' },
];

const emptyPart = (model?: any) => ({
  partName:'', materialId:'', widthFormula:'W', heightFormula:'H',
  quantityFormula:'1', thickness:'18', edgeBand:'', notes:'',
  partCategory:'PANEL', grainDirection:'NONE', depthFormula:'',
  edgeBandMaterialId:'', edgeBandThickness:'', edgeBandSides:'',
  constructionMethodId: model?.defaultConstructionMethodId || '', gapTop:'0', gapBottom:'0', gapLeft:'0', gapRight:'0', gapBetween:'0',
  placement:'', displayOrder:'0', conditionKey:'', conditionValue:'',
  sheetRuleMaxWidth:'', sheetRuleGroupBelow:'', sheetRuleGroupAbove:'',
  partType:'WOOD', sourcingStrategy:'FABRICATE_ONLY', defaultColor:'', fabricationNotes:'',
  materialCatFilter:'', edgeCatFilter:'',
  laborMinutesPerUnit:'', laborEdgeBandMinutesPerMeter:'', laborAssemblyMinutesPerUnit:''
});
const emptyAcc = () => ({ materialId:'', quantityFormula:'1', notes:'', conditionKey:'', conditionValue:'', materialCatFilter:'' });

export default function BomTemplatesPage() {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const [models, setModels] = useState<any[]>([]);
  const [templates, setTemplates] = useState<any[]>([]);
  const [materials, setMaterials] = useState<any[]>([]);
  const [categories, setCategories] = useState<any[]>([]);
  const [cMethods, setCMethods] = useState<any[]>([]);
  const [selectedModelId, setSelectedModelId] = useState('');
  const [selectedTemplateId, setSelectedTemplateId] = useState('');
  const [templateName, setTemplateName] = useState('');
  const [part, setPart] = useState<any>(emptyPart());
  const [editingPartId, setEditingPartId] = useState<string|null>(null);
  const [acc, setAcc] = useState<any>(emptyAcc());
  const [editingAccId, setEditingAccId] = useState<string|null>(null);
  const [tab, setTab] = useState<'parts'|'accessories'>('parts');
  const [explainText, setExplainText] = useState('');

  // ── Excel BOM template import ──────────────────────
  const [importFile, setImportFile] = useState<File | null>(null);
  const [importTemplateName, setImportTemplateName] = useState('');
  const [importing, setImporting] = useState(false);

  // ── Phase: collapse "Reference Size" (Box 1) and "Formula Variables" (Box 2)
  //    into a single source of truth. The inline formula tester in the parts
  //    list and the "Preview Full BOM" button both read from `refDims` below.
  //    There is no separate test-only state any more.

  // ── Enhancement 8: Preview Full BOM panel ──────────
  const [previewOpen, setPreviewOpen] = useState(false);
  const [previewW, setPreviewW] = useState('800');
  const [previewH, setPreviewH] = useState('720');
  const [previewD, setPreviewD] = useState('560');
  const [previewRows, setPreviewRows] = useState<any[]>([]);
  const [previewLoading, setPreviewLoading] = useState(false);

  // ── Enhancement 14: Drag-and-drop part reordering ──
  const [dragIdx, setDragIdx] = useState<number | null>(null);
  const [dragOverIdx, setDragOverIdx] = useState<number | null>(null);

  // ── Enhancement 15: Confirm modal ─────────────────
  const [confirmModal, setConfirmModal] = useState<{ open: boolean; message: string; onConfirm: () => void }>({
    open: false, message: '', onConfirm: () => {},
  });

  // ─── Parametric inference state (reference dims + observed-numbers entry) ───
  const [refDims, setRefDims] = useState({ W:'800', H:'720', D:'560', T:'18', BACK_T:'3', KICK:'80' });
  const [inputMode, setInputMode] = useState<'formula'|'observed'>('formula');
  const [observed, setObserved] = useState({ w:'', h:'', qty:'1' });
  const [inferring, setInferring] = useState(false);
  const [sampleOpen, setSampleOpen] = useState(false);
  const [sampleDims, setSampleDims] = useState({ W:'', H:'', D:'', T:'18' });
  const [sampleObs, setSampleObs] = useState<Record<string, { observedWidth:string; observedHeight:string }>>({});

  const evalFormula = (formula: string, scope: Record<string, number>) => {
    if (!formula || formula === 'N/A' || formula === '-') return null;
    try {
      // Map common words to their formula variables
      let f = formula
        .replace(/\bDepth\b/gi, 'D')
        .replace(/\bWidth\b/gi, 'W')
        .replace(/\bHeight\b/gi, 'H')
        .replace(/\bThickness\b/gi, 'T');

      const keys = Object.keys(scope);
      const values = Object.values(scope);
      // eslint-disable-next-line no-new-func
      const fn = new Function(...keys, `return ${f};`);
      const res = fn(...values);
      return typeof res === 'number' && !isNaN(res) ? res : null;
    } catch {
      return null;
    }
  };

  const calcEbLength = (sides: string, w: number, h: number, qty: number) => {
    if (!sides || w == null || h == null) return null;
    // L usually means the long side, W means the short side
    const l = Math.max(w, h);
    const s = Math.min(w, h);
    let mm = 0;
    if (sides === 'ALL' || sides === 'LW') mm = 2 * l + 2 * s;
    else if (sides === 'L2' || sides === 'L') mm = 2 * l;
    else if (sides === 'W2' || sides === 'W') mm = 2 * s;
    else if (sides === 'L1') mm = l;
    else if (sides === 'W1') mm = s;
    else if (sides === 'L1W' || sides === 'L1W1') mm = l + s;
    else if (sides === 'L2W1') mm = 2 * l + s;
    else if (sides === 'L1W2') mm = l + 2 * s;
    return ((mm * qty) / 1000).toFixed(2);
  };

  const load = async () => {
    const [{ data: md }, { data: td }, { data: matD }, { data: cmD }, { data: catD }] = await Promise.all([
      productConfigApi.listModels(),
      planningApi.listBomTemplates(selectedModelId || undefined),
      planningApi.listMaterials({ pageSize: 2000 }),
      planningApi.listConstructionMethods(),
      planningApi.listCategories()
    ]);
    
    const categoriesMap = new Map((catD || []).map((c: any) => [c.id, c.name.toUpperCase()]));
    const rawMats = matD?.data || matD || [];
    const enrichedMats = rawMats.map((m: any) => ({ ...m, _categoryName: categoriesMap.get(m.category) || '' }));

    setModels(md); setTemplates(td);
    setMaterials(enrichedMats);
    setCategories(catD || []);
    setCMethods(cmD || []);
    if (!selectedModelId && md[0]) setSelectedModelId(md[0].id);
    return td;
  };

  const getPresets = useCallback((dim: string) => {
    const method = cMethods.find((m: any) => m.id === part.constructionMethodId);
    if (!method) return [];
    return (method.formulas || []).filter((f: any) => f.dimension === dim && (!f.partCategory || f.partCategory === part.partCategory));
  }, [cMethods, part.constructionMethodId, part.partCategory]);

  const groupedMethods = useMemo(() => {
    const g: Record<string, any[]> = {};
    for (const m of cMethods) { const c = m.category || 'OTHER'; if (!g[c]) g[c] = []; g[c].push(m); }
    return CAT_ORDER.filter(c => g[c]?.length).map(c => ({ cat: c, items: g[c] }));
  }, [cMethods]);

  useEffect(() => { load(); }, [selectedModelId]);

  const filtered = templates.filter(t => !selectedModelId || t.modelId === selectedModelId);
  const active = filtered.find(t => t.id === selectedTemplateId) || filtered[0];
  useEffect(() => { if (active) setSelectedTemplateId(active.id); }, [active?.id]);

  // When the active template/model changes, pre-fill new parts from the model default.
  useEffect(() => {
    if (!editingPartId) {
      setPart(emptyPart(active?.model));
    }
  }, [active?.id, editingPartId]);

  // Hydrate reference dims from the active template, or keep the user defaults
  useEffect(() => {
    if (active?.referenceDims) {
      const d = active.referenceDims as Record<string, number>;
      setRefDims({
        W: String(d.W ?? 800),
        H: String(d.H ?? 720),
        D: String(d.D ?? 560),
        T: String(d.T ?? 18),
        BACK_T: String(d.BACK_T ?? 3),
        KICK: String(d.KICK ?? 80),
      });
    }
  }, [active?.id]);

  const saveReferenceDims = async () => {
    if (!active) return;
    const dims = {
      W: Number(refDims.W), H: Number(refDims.H), D: Number(refDims.D),
      T: Number(refDims.T), BACK_T: Number(refDims.BACK_T), KICK: Number(refDims.KICK),
    };
    try {
      await planningApi.setTemplateReferenceDims(active.id, dims);
      toast.success('Reference size saved');
      load();
    } catch (err: any) {
      toast.error(err.response?.data?.message || 'Failed to save reference size');
    }
  };

  const runInferenceForForm = async () => {
    if (!active) return toast.error('Select a template first');
    const wNum = Number(observed.w), hNum = Number(observed.h);
    if (!wNum || !hNum) return toast.error('Enter observed width and height');
    setInferring(true);
    try {
      const dims = {
        W: Number(refDims.W), H: Number(refDims.H), D: Number(refDims.D),
        T: Number(refDims.T), BACK_T: Number(refDims.BACK_T), KICK: Number(refDims.KICK),
      };
      const { data } = await planningApi.inferTemplateRows(active.id, {
        dims,
        rows: [{
          partName: part.partName || 'New Part',
          partCategory: part.partCategory,
          grainDirection: part.grainDirection,
          constructionMethodId: part.constructionMethodId || undefined,
          observedWidth: wNum,
          observedHeight: hNum,
          observedQty: Number(observed.qty) || 1,
          thickness: Number(part.thickness) || undefined,
        }],
      });
      const suggestion = data[0];
      setPart({
        ...part,
        widthFormula: suggestion.widthFormula.formula,
        heightFormula: suggestion.heightFormula.formula,
        quantityFormula: suggestion.quantityFormula.formula,
      });
      setInputMode('formula');
      toast.success(
        `Inferred: W=${suggestion.widthFormula.formula} (${Math.round(suggestion.widthFormula.confidence * 100)}%), H=${suggestion.heightFormula.formula} (${Math.round(suggestion.heightFormula.confidence * 100)}%)`,
      );
    } catch (err: any) {
      toast.error(err.response?.data?.message || 'Inference failed');
    } finally {
      setInferring(false);
    }
  };

  const openSampleDialog = () => {
    if (!active) return toast.error('Select a template first');
    setSampleDims({ W:'', H:'', D:'', T: refDims.T });
    // Seed observations table with current parts (user fills in the dims at the new size)
    const seed: Record<string, { observedWidth: string; observedHeight: string }> = {};
    (active.parts || []).forEach((p: any) => { seed[p.id] = { observedWidth:'', observedHeight:'' }; });
    setSampleObs(seed);
    setSampleOpen(true);
  };

  const submitSample = async () => {
    if (!active) return;
    const dims = {
      W: Number(sampleDims.W), H: Number(sampleDims.H), D: Number(sampleDims.D),
      T: Number(sampleDims.T) || Number(refDims.T),
    };
    if (!dims.W || !dims.H || !dims.D) return toast.error('Fill W, H and D for the new sample');
    const partObservations: Record<string, any> = {};
    for (const [partId, v] of Object.entries(sampleObs)) {
      const ow = Number(v.observedWidth), oh = Number(v.observedHeight);
      if (ow > 0 && oh > 0) partObservations[partId] = { observedWidth: ow, observedHeight: oh };
    }
    try {
      await planningApi.addTemplateSample(active.id, { dims, partObservations, source: 'MANUAL' });
      toast.success('Sample added — template upgraded');
      setSampleOpen(false);
      load();
    } catch (err: any) {
      toast.error(err.response?.data?.message || 'Failed to add sample');
    }
  };


  const panelMats = materials.filter(m => {
    const c = (m._categoryName || m.category || '').toUpperCase();
    return ['SHEET','BOARD','PANEL','WOOD','MDF','PLYWOOD','PARTICLE_BOARD','MELAMINE'].includes(c);
  });
  const metalMats = materials.filter(m => {
    const c = (m._categoryName || m.category || '').toUpperCase();
    return ['METAL','STEEL','ALUMINUM','IRON'].includes(c) || m.materialType === 'METAL';
  });
  const edgeMats = materials.filter(m => {
    const c = (m._categoryName || m.category || '').toUpperCase();
    const n = (m.name || '').toUpperCase();
    return ['EDGE_BAND','EDGEBAND','EDGE BANDING','EDGE BAND','PVC','ABS','VENEER','TAPE'].includes(c) || c.includes('EDGE') || n.includes('EDGE');
  });
  const accMats = materials.filter(m => {
    const c = (m._categoryName || m.category || '').toUpperCase();
    return ['HARDWARE','ACCESSORY','FITTING','HINGE','SLIDE','HANDLE','SCREW','CONNECTOR'].includes(c) || m.materialType === 'CONSUMABLE_TOOL';
  });
  const matList = part.materialCatFilter ? materials.filter(m => m.category === part.materialCatFilter) : (part.partType === 'METAL' ? (metalMats.length > 0 ? metalMats : materials) : (panelMats.length > 0 ? panelMats : materials));
  const edgeList = part.edgeCatFilter ? materials.filter(m => m.category === part.edgeCatFilter) : (edgeMats.length > 0 ? edgeMats : materials);
  const accList = acc.materialCatFilter ? materials.filter(m => m.category === acc.materialCatFilter) : (accMats.length > 0 ? accMats : materials);
  const PART_CATS = part.partType === 'METAL' ? METAL_CATS : WOOD_CATS;

  const createTemplate = async (e: React.FormEvent) => {
    e.preventDefault();
    await planningApi.createBomTemplate({ modelId: selectedModelId, name: templateName });
    setTemplateName(''); toast.success('Created'); load();
  };
  const deleteTemplate = async (id: string) => {
    setConfirmModal({
      open: true,
      message: t('pc.deleteTemplateConfirm', 'Delete this template? This cannot be undone.'),
      onConfirm: async () => {
        setConfirmModal(prev => ({ ...prev, open: false }));
        await planningApi.deleteBomTemplate(id);
        setSelectedTemplateId('');
        toast.success('Deleted');
        load();
      },
    });
  };

  const renameTemplate = async (id: string) => {
    const current = templates.find(t => t.id === id);
    const newName = prompt('Rename template:', current?.name || '');
    if (!newName || newName === current?.name) return;
    try {
      await planningApi.updateBomTemplate(id, { name: newName });
      toast.success('Renamed'); load();
    } catch (err: any) { toast.error(err.response?.data?.message || 'Rename failed'); }
  };

  const duplicateTemplate = async (id: string) => {
    try {
      await planningApi.duplicateBomTemplate(id);
      toast.success('Template duplicated'); load();
    } catch (err: any) { toast.error(err.response?.data?.message || 'Duplicate failed'); }
  };

  const importTemplateFromExcel = async () => {
    if (!importFile) return toast.error('Pick an Excel file first');
    if (!selectedModelId) return toast.error('Select a model first');
    setImporting(true);
    try {
      await planningApi.importTemplateExcel(importFile, selectedModelId, importTemplateName || undefined);
      toast.success('Template imported from Excel');
      setImportFile(null);
      setImportTemplateName('');
      load();
    } catch (err: any) {
      toast.error(err.response?.data?.message || 'Import failed');
    } finally {
      setImporting(false);
    }
  };

  const savePart = async (e: React.FormEvent) => {
    e.preventDefault(); if (!active) return;
    const payload = {
      ...part, bomTemplateId: active.id,
      thickness: Number(part.thickness || 0),
      edgeBandThickness: part.edgeBandThickness ? Number(part.edgeBandThickness) : undefined,
      gapTop: Number(part.gapTop||0), gapBottom: Number(part.gapBottom||0),
      gapLeft: Number(part.gapLeft||0), gapRight: Number(part.gapRight||0),
      gapBetween: Number(part.gapBetween||0), displayOrder: Number(part.displayOrder||0),
      edgeBandMaterialId: part.edgeBandMaterialId || undefined,
      materialId: part.materialId || undefined,
      conditions: part.conditionKey ? [{ conditionJson: { [part.conditionKey]: part.conditionValue === 'true' ? true : part.conditionValue === 'false' ? false : part.conditionValue }, action: 'INCLUDE' }] : [],
      sheetRuleMaxWidth: part.sheetRuleMaxWidth ? Number(part.sheetRuleMaxWidth) : undefined,
      sheetRuleGroupBelow: part.sheetRuleGroupBelow || undefined,
      sheetRuleGroupAbove: part.sheetRuleGroupAbove || undefined,
      partType: part.partType || 'WOOD',
      sourcingStrategy: part.sourcingStrategy || 'FABRICATE_ONLY',
      defaultColor: part.defaultColor || undefined,
      fabricationNotes: part.fabricationNotes || undefined,
      laborMinutesPerUnit: part.laborMinutesPerUnit !== '' ? Number(part.laborMinutesPerUnit) : undefined,
      laborEdgeBandMinutesPerMeter: part.laborEdgeBandMinutesPerMeter !== '' ? Number(part.laborEdgeBandMinutesPerMeter) : undefined,
      laborAssemblyMinutesPerUnit: part.laborAssemblyMinutesPerUnit !== '' ? Number(part.laborAssemblyMinutesPerUnit) : undefined,
    };
    
    try {
      const { conditionKey, conditionValue, materialCatFilter, edgeCatFilter, ...cleanPayload } = payload;
      
      if (editingPartId) { 
        const { bomTemplateId, ...upd } = cleanPayload; 
        const { data: savedPart } = await planningApi.updateBomPart(editingPartId, upd); 
        if (savedPart?.bomTemplateId && savedPart.bomTemplateId !== active.id) {
          setSelectedTemplateId(savedPart.bomTemplateId);
        }
      } else { 
        const { data: savedPart } = await planningApi.addBomPart(cleanPayload); 
        if (savedPart?.bomTemplateId && savedPart.bomTemplateId !== active.id) {
          setSelectedTemplateId(savedPart.bomTemplateId);
        }
      }
      setPart(emptyPart(active?.model)); setEditingPartId(null); toast.success('Saved'); load();
    } catch (err: any) {
      toast.error(err.response?.data?.message?.[0] || err.response?.data?.message || 'Failed to save part');
      console.error(err.response?.data);
    }
  };

  const editPart = (row: any) => {
    setEditingPartId(row.id);
    const cond = row.conditions?.[0]?.conditionJson || {}; const ck = Object.keys(cond)[0] || '';
    setPart({ partName: row.partName, materialId: row.materialId||'', widthFormula: row.widthFormula, heightFormula: row.heightFormula, quantityFormula: row.quantityFormula, thickness: String(row.thickness||'18'), edgeBand: row.edgeBand||'', notes: row.notes||'', partCategory: row.partCategory||'PANEL', grainDirection: row.grainDirection||'NONE', depthFormula: row.depthFormula||'', edgeBandMaterialId: row.edgeBandMaterialId||'', edgeBandThickness: row.edgeBandThickness ? String(row.edgeBandThickness) : '', edgeBandSides: row.edgeBandSides||'', constructionMethodId: row.constructionMethodId||'', gapTop: String(row.gapTop||0), gapBottom: String(row.gapBottom||0), gapLeft: String(row.gapLeft||0), gapRight: String(row.gapRight||0), gapBetween: String(row.gapBetween||0), placement: row.placement||'', displayOrder: String(row.displayOrder||0), conditionKey: ck, conditionValue: String(cond[ck] ?? ''), sheetRuleMaxWidth: row.sheetRuleMaxWidth ? String(row.sheetRuleMaxWidth) : '', sheetRuleGroupBelow: row.sheetRuleGroupBelow||'', sheetRuleGroupAbove: row.sheetRuleGroupAbove||'', partType: row.partType||'WOOD', sourcingStrategy: row.sourcingStrategy||'FABRICATE_ONLY', defaultColor: row.defaultColor||'', fabricationNotes: row.fabricationNotes||'', laborMinutesPerUnit: row.laborMinutesPerUnit != null ? String(row.laborMinutesPerUnit) : '', laborEdgeBandMinutesPerMeter: row.laborEdgeBandMinutesPerMeter != null ? String(row.laborEdgeBandMinutesPerMeter) : '', laborAssemblyMinutesPerUnit: row.laborAssemblyMinutesPerUnit != null ? String(row.laborAssemblyMinutesPerUnit) : '' });
    setTab('parts');
  };
  const deletePart = async (id: string) => {
    setConfirmModal({
      open: true,
      message: t('pc.deletePartConfirm', 'Delete this part?'),
      onConfirm: async () => {
        setConfirmModal(prev => ({ ...prev, open: false }));
        const { data } = await planningApi.deleteBomPart(id);
        if (data?.bomTemplateId) setSelectedTemplateId(data.bomTemplateId);
        toast.success('Deleted');
        load();
      },
    });
  };
  const duplicatePart = async (row: any) => {
    if (!active) return;
    const payload = {
      bomTemplateId: active.id,
      partName: `${row.partName} (copy)`,
      materialId: row.materialId || undefined,
      widthFormula: row.widthFormula,
      heightFormula: row.heightFormula,
      quantityFormula: row.quantityFormula,
      depthFormula: row.depthFormula || undefined,
      thickness: Number(row.thickness || 0),
      partCategory: row.partCategory || 'PANEL',
      grainDirection: row.grainDirection || 'NONE',
      edgeBandMaterialId: row.edgeBandMaterialId || undefined,
      edgeBandThickness: row.edgeBandThickness ? Number(row.edgeBandThickness) : undefined,
      edgeBandSides: row.edgeBandSides || undefined,
      constructionMethodId: row.constructionMethodId || undefined,
      gapTop: Number(row.gapTop || 0),
      gapBottom: Number(row.gapBottom || 0),
      gapLeft: Number(row.gapLeft || 0),
      gapRight: Number(row.gapRight || 0),
      gapBetween: Number(row.gapBetween || 0),
      placement: row.placement || undefined,
      displayOrder: Number(row.displayOrder || 0) + 1,
      conditions: row.conditions || [],
      sheetRuleMaxWidth: row.sheetRuleMaxWidth ? Number(row.sheetRuleMaxWidth) : undefined,
      sheetRuleGroupBelow: row.sheetRuleGroupBelow || undefined,
      sheetRuleGroupAbove: row.sheetRuleGroupAbove || undefined,
      partType: row.partType || 'WOOD',
      sourcingStrategy: row.sourcingStrategy || 'FABRICATE_ONLY',
      defaultColor: row.defaultColor || undefined,
      fabricationNotes: row.fabricationNotes || undefined,
      laborMinutesPerUnit: row.laborMinutesPerUnit != null ? Number(row.laborMinutesPerUnit) : undefined,
      laborEdgeBandMinutesPerMeter: row.laborEdgeBandMinutesPerMeter != null ? Number(row.laborEdgeBandMinutesPerMeter) : undefined,
      laborAssemblyMinutesPerUnit: row.laborAssemblyMinutesPerUnit != null ? Number(row.laborAssemblyMinutesPerUnit) : undefined,
    };
    try {
      await planningApi.addBomPart(payload);
      toast.success('Part duplicated');
      load();
    } catch (err: any) {
      toast.error(err.response?.data?.message || 'Duplicate failed');
    }
  };
  const saveAcc = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!active) return;
    const { materialCatFilter, ...payload } = acc;
    if (editingAccId) {
      const { data } = await planningApi.updateBomAccessory(editingAccId, payload);
      if (data?.bomTemplateId && data.bomTemplateId !== active.id) setSelectedTemplateId(data.bomTemplateId);
      setEditingAccId(null);
      toast.success('Updated');
    } else {
      const { data } = await planningApi.addBomAccessory({ ...payload, bomTemplateId: active.id });
      if (data?.bomTemplateId && data.bomTemplateId !== active.id) setSelectedTemplateId(data.bomTemplateId);
      toast.success('Added');
    }
    setAcc(emptyAcc());
    load();
  };
  const editAcc = (a: any) => {
    setAcc({
      materialId: a.materialId || '',
      quantityFormula: a.quantityFormula || '1',
      notes: a.notes || '',
      conditionKey: a.conditionKey || '',
      conditionValue: a.conditionValue || '',
      materialCatFilter: a.material?.category || '',
    });
    setEditingAccId(a.id);
  };
  const deleteAcc = async (id: string) => {
    setConfirmModal({
      open: true,
      message: t('pc.deleteAccessoryConfirm', 'Delete this accessory?'),
      onConfirm: async () => {
        setConfirmModal(prev => ({ ...prev, open: false }));
        const { data } = await planningApi.deleteBomAccessory(id);
        if (data?.bomTemplateId) setSelectedTemplateId(data.bomTemplateId);
        toast.success('Deleted');
        load();
      },
    });
  };

  // ── Phase 2 (parametric-bom-cost): "Test with reference dims" ──
  const [validateLoading, setValidateLoading] = useState(false);
  const [validateResult, setValidateResult] = useState<
    | { ok: boolean; errors: Array<{ partId?: string; partName: string; field: string; formula: string; message: string }> }
    | null
  >(null);
  const runValidate = async () => {
    if (!active) return;
    setValidateLoading(true);
    try {
      const { data } = await planningApi.validateBomTemplate(active.id);
      setValidateResult(data);
      if (data.ok) {
        toast.success(t('pc.validateOk', 'All formulas resolve at reference dims'));
      } else {
        toast.error(`${data.errors.length} ${t('pc.validateErrors', 'formula error(s)')}`);
      }
    } catch (err: any) {
      toast.error(err.response?.data?.message || 'Validation failed');
    } finally {
      setValidateLoading(false);
    }
  };

  // ── Enhancement 8: Generate preview BOM ────────────
  const generatePreview = async () => {
    if (!active) return;
    setPreviewLoading(true);
    try {
      const { data } = await planningApi.previewBomTemplate(active.id, {
        W: Number(previewW),
        H: Number(previewH),
        D: Number(previewD),
      });
      setPreviewRows(data);
    } catch (err: any) {
      toast.error(err.response?.data?.message || 'Preview generation failed');
    } finally {
      setPreviewLoading(false);
    }
  };

  // ── Enhancement 14: Drag-and-drop handlers ─────────
  const handleDragStart = (idx: number) => {
    setDragIdx(idx);
  };
  const handleDragOver = (e: React.DragEvent, idx: number) => {
    e.preventDefault();
    setDragOverIdx(idx);
  };
  const handleDrop = async (idx: number) => {
    if (dragIdx === null || dragIdx === idx || !active) {
      setDragIdx(null);
      setDragOverIdx(null);
      return;
    }
    const parts = [...(active.parts || [])];
    const [moved] = parts.splice(dragIdx, 1);
    parts.splice(idx, 0, moved);
    // Update displayOrder for all parts
    const updates = parts.map((p: any, i: number) => ({ id: p.id, displayOrder: i }));
    setDragIdx(null);
    setDragOverIdx(null);
    try {
      await Promise.all(updates.map(u => planningApi.updateBomPart(u.id, { displayOrder: u.displayOrder })));
      toast.success(t('pc.reordered', 'Parts reordered'));
      load();
    } catch {
      toast.error('Reorder failed');
    }
  };

  const catColors: Record<string,string> = { DOOR:'#4f8cff', DRAWER_FRONT:'#cc5de8', SHELF:'#51cf66', BACK:'#868e96', PANEL:'#ff922b', KICK:'#20c997', RAIL:'#fab005', FILLER:'#748ffc', DRAWER_BOX:'#f06595', METAL_FRAME:'#3bc9db', METAL_LEG:'#38d9a9', METAL_BASE:'#4dabf7', METAL_BRACKET:'#748ffc', METAL_OTHER:'#868e96' };
  const badge = (c: string) => <span style={{ background:(catColors[c]||'#868e96')+'22', color:catColors[c]||'#868e96', padding:'2px 6px', borderRadius:'4px', fontSize:'0.68rem', fontWeight:700 }}>{c}</span>;
  const grainIcon = (g: string) => g === 'LENGTH' ? '🌾→' : g === 'WIDTH' ? '🌾↓' : '';
  const isWood = part.partType !== 'METAL';
  const isMetal = part.partType === 'METAL';

  const sty = { row: { display:'flex', gap:'8px', flexWrap:'wrap' as const, marginBottom:'10px' } };

  return (
    <div className="pc-page">
      {/* ─── Header bar ─── */}
      <div className="pc-header" style={{ marginBottom:'12px' }}>
        <div><h1>🏭 BOM Templates</h1><p className="text-muted">Configure parts, accessories & manufacturing rules per product model</p></div>
        <div style={{ display:'flex', gap:'8px', alignItems:'center' }}>
          <select className="select" value={selectedModelId} onChange={e => setSelectedModelId(e.target.value)} style={{ minWidth:200 }}>
            <option value="">All Models</option>
            {models.map(m => <option key={m.id} value={m.id}>{m.code} - {m.name}</option>)}
          </select>
          <select className="select" value={selectedTemplateId} onChange={e => setSelectedTemplateId(e.target.value)} style={{ minWidth:180 }}>
            {filtered.map(t => <option key={t.id} value={t.id}>{t.name} ({t.parts?.length||0} parts)</option>)}
          </select>
          <form onSubmit={createTemplate} style={{ display:'flex', gap:'4px' }}>
            <input className="input" value={templateName} onChange={e => setTemplateName(e.target.value)} placeholder="New template" style={{ width:'130px' }} />
            <button className="btn btn-primary btn-sm" type="submit" disabled={!selectedModelId}>+</button>
          </form>
          <button
            type="button"
            className="btn btn-outline btn-sm"
            onClick={() => navigate('/product-config/import-polyboard')}
            title="Import cabinet from PolyBoard CSV"
          >
            📥 Import from PolyBoard
          </button>
          <label className="btn btn-outline btn-sm" style={{ display:'flex', alignItems:'center', gap:'4px', cursor:'pointer' }}>
            📄 Import Excel
            <input
              type="file"
              accept=".xlsx,.xls"
              style={{ display:'none' }}
              onChange={(e) => {
                const f = e.target.files?.[0] || null;
                if (f) setImportFile(f);
                e.target.value = '';
              }}
            />
          </label>
          {active && <button className="btn btn-ghost btn-sm" onClick={() => renameTemplate(active.id)} title="Rename template">✏️</button>}
          {active && <button className="btn btn-ghost btn-sm" onClick={() => duplicateTemplate(active.id)} title="Duplicate template">📋</button>}
          {active && <button className="btn btn-ghost btn-sm" onClick={() => { setPreviewOpen(true); setPreviewW(refDims.W); setPreviewH(refDims.H); setPreviewD(refDims.D); }} title="Preview Full BOM at custom dimensions">👁️ Preview</button>}
          {active && <button className="btn btn-ghost btn-sm" onClick={runValidate} disabled={validateLoading} title="Validate all formulas at reference dims">✅ Validate</button>}
          {active && <button className="btn btn-ghost btn-sm" onClick={() => deleteTemplate(active.id)} title="Delete template">🗑️</button>}
        </div>
      </div>

      {importFile && (
        <div className="pc-card" style={{ marginBottom:'12px', padding:'12px' }}>
          <div style={{ display:'flex', gap:'10px', alignItems:'center', flexWrap:'wrap' }}>
            <span style={{ fontSize:'0.85rem' }}>📄 {importFile.name}</span>
            <input
              className="input"
              placeholder="Template name (optional)"
              value={importTemplateName}
              onChange={(e) => setImportTemplateName(e.target.value)}
              style={{ width:'220px', fontSize:'0.82rem' }}
            />
            <button
              className="btn btn-primary btn-sm"
              onClick={importTemplateFromExcel}
              disabled={importing || !selectedModelId}
            >
              {importing ? '⏳ Importing...' : 'Import Excel'}
            </button>
            <button
              className="btn btn-outline btn-sm"
              onClick={() => { setImportFile(null); setImportTemplateName(''); }}
              disabled={importing}
            >
              Cancel
            </button>
            <span className="text-muted" style={{ fontSize:'0.72rem' }}>
              Expected columns: partName, widthFormula, heightFormula, quantityFormula, materialCode, thickness, grainDirection, partCategory, edgeBandSides, edgeBandThickness, edgeBandMaterialCode
            </span>
          </div>
        </div>
      )}

      {!active ? <div className="pc-card text-muted" style={{ padding:'40px', textAlign:'center' }}>Select a model and create a template to begin</div> : (<>
        {/* ─── Reference Size & Parametric Samples ─── */}
        <div className="pc-card" style={{ padding:'10px 12px', marginBottom:'10px', borderLeft: `3px solid ${active.parameterizationStatus === 'VERIFIED' ? '#10b981' : active.parameterizationStatus === 'INFERRED' ? '#f59e0b' : '#6b7280'}` }}>
          <div style={{ display:'flex', alignItems:'center', gap:'8px', flexWrap:'wrap' }}>
            <div style={{ fontSize:'0.78rem', fontWeight:700 }}>📐 Reference Size</div>
            <span style={{
              fontSize:'0.62rem', padding:'2px 8px', borderRadius:'999px', fontWeight:700,
              background: active.parameterizationStatus === 'VERIFIED' ? 'rgba(16,185,129,0.12)' : active.parameterizationStatus === 'INFERRED' ? 'rgba(245,158,11,0.12)' : 'rgba(107,114,128,0.18)',
              color: active.parameterizationStatus === 'VERIFIED' ? '#10b981' : active.parameterizationStatus === 'INFERRED' ? '#f59e0b' : '#9ca3af',
            }}>
              {active.parameterizationStatus || 'DRAFT'}
            </span>
            <span style={{ fontSize:'0.68rem', color:'var(--text-muted)' }}>
              {active.samples?.length ? `${active.samples.length} sample${active.samples.length>1?'s':''}` : 'no samples yet'}
              {active.sourceSystem ? ` • source: ${active.sourceSystem}` : ''}
            </span>
            <div style={{ flex:1 }} />
            <button type="button" className="btn btn-outline btn-sm" onClick={openSampleDialog}>+ Add Sample</button>
          </div>
          <div style={{ display:'flex', gap:'8px', flexWrap:'wrap', marginTop:'8px', alignItems:'flex-end' }}>
            {([['W','Width'],['H','Height'],['D','Depth'],['T','Thickness'],['BACK_T','Back T'],['KICK','Kick']] as const).map(([k,label]) => (
              <div key={k} style={{ minWidth:'78px' }}>
                <label style={{ display:'block', fontSize:'0.65rem', fontWeight:600, color:'var(--text-muted)', marginBottom:'2px' }}>{k} — {label}</label>
                <input
                  className="input"
                  type="number"
                  value={(refDims as any)[k]}
                  onChange={e => setRefDims({ ...refDims, [k]: e.target.value })}
                  style={{ fontSize:'0.82rem', height:'32px', padding:'4px 6px' }}
                />
              </div>
            ))}
            <button type="button" className="btn btn-primary btn-sm" onClick={saveReferenceDims}>Save</button>
            <div style={{ fontSize:'0.64rem', color:'var(--text-muted)' }}>
              These are the dimensions at which this template was captured. Formulas produce these numbers when W/H/D/T are substituted.
            </div>
          </div>

          {/* Inline validation result (Milestone 3) */}
          {validateResult && (
            <div
              style={{
                marginTop: '12px',
                padding: '10px 12px',
                borderRadius: '8px',
                background: validateResult.ok ? 'rgba(16,185,129,0.10)' : 'rgba(239,68,68,0.08)',
                border: `1px solid ${validateResult.ok ? 'rgba(16,185,129,0.25)' : 'rgba(239,68,68,0.25)'}`,
                fontSize: '0.8rem',
              }}
            >
              {validateResult.ok ? (
                <div style={{ color: '#10b981', fontWeight: 600 }}>
                  ✅ All formulas resolve cleanly at reference dims (W:{refDims.W}, H:{refDims.H}, D:{refDims.D}, T:{refDims.T}).
                </div>
              ) : (
                <div>
                  <div style={{ color: '#ef4444', fontWeight: 700, marginBottom: '6px' }}>
                    ❌ {validateResult.errors.length} formula error(s)
                  </div>
                  {validateResult.errors.map((e, i) => (
                    <div key={i} style={{ fontSize: '0.74rem', lineHeight: 1.5, color: 'var(--text-muted)' }}>
                      <strong>{e.partName}</strong> — {e.field}: <code>{e.formula}</code>
                      <div style={{ color: '#ef4444' }}>{e.message}</div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>

        {/* Tab bar */}
        <div style={{ display:'flex', gap:'6px', marginBottom:'12px' }}>
          <button className={`btn btn-sm ${tab==='parts'?'btn-primary':'btn-outline'}`} onClick={() => setTab('parts')}>🪵 Parts ({(active.parts||[]).length})</button>
          <button className={`btn btn-sm ${tab==='accessories'?'btn-primary':'btn-outline'}`} onClick={() => setTab('accessories')}>🔩 Accessories ({(active.accessories||[]).length})</button>
        </div>

        {/* ═══ PARTS ═══ */}
        {tab === 'parts' && (<>
          {/* Parts table */}
          <div className="pc-card" style={{ marginBottom:'14px', padding:'12px' }}>
            <div className="pc-table-wrap">
              <table className="pc-table" style={{ fontSize:'0.78rem' }}>
                <thead><tr><th style={{ width: '30px' }}>⋮</th><th>Cat</th><th>Part Name</th><th>W Formula</th><th>H Formula</th><th>Qty</th><th>Area</th><th>T</th><th>Grain</th><th>Edge</th><th>Material</th><th>Gaps</th><th></th></tr></thead>
                <tbody>
                  {(active.parts||[]).map((row: any, rowIdx: number) => {
                    const hasGaps = (row.gapTop||0)+(row.gapBottom||0)+(row.gapLeft||0)+(row.gapRight||0) > 0;
                    
                    const scope = { W: Number(refDims.W) || 0, H: Number(refDims.H) || 0, D: Number(refDims.D) || 0, T: Number(row.thickness || 0) };
                    const evalW = evalFormula(row.widthFormula, scope);
                    const evalH = evalFormula(row.heightFormula, scope);
                    const evalQty = evalFormula(row.quantityFormula, scope) || 1;
                    const areaM2 = (evalW !== null && evalH !== null) ? ((evalW * evalH * evalQty) / 1000000).toFixed(3) : '-';

                    return (
                      <tr
                        key={row.id}
                        onClick={() => editPart(row)}
                        style={{ cursor:'pointer', opacity: dragIdx === rowIdx ? 0.4 : 1, background: dragOverIdx === rowIdx ? 'rgba(99,102,241,0.1)' : undefined }}
                        draggable
                        onDragStart={() => handleDragStart(rowIdx)}
                        onDragOver={(e) => handleDragOver(e, rowIdx)}
                        onDragEnd={() => { setDragIdx(null); setDragOverIdx(null); }}
                        onDrop={() => handleDrop(rowIdx)}
                      >
                        <td style={{ cursor: 'grab', textAlign: 'center', color: 'var(--text-muted)' }} onClick={e => e.stopPropagation()}>⋮⋮</td>
                        <td>{badge(row.partCategory||'PANEL')}</td>
                        <td><div style={{ fontWeight:600 }}>{row.partType === 'METAL' ? '⚙️ ' : ''}{row.partName}</div>
                          {row.constructionMethod?.name && <div style={{ fontSize:'0.62rem', color:'#cc5de8' }}>⚙️ {row.constructionMethod.name}</div>}
                          {row.partType === 'METAL' && row.sourcingStrategy && <div style={{ fontSize:'0.6rem', color:'#3bc9db' }}>{row.sourcingStrategy === 'STOCK_ONLY' ? '📦 Stock Only' : row.sourcingStrategy === 'STOCK_OR_FABRICATE' ? '📦🏭 Stock/Fab' : '🏭 Fabricate'}</div>}
                        </td>
                        <td>
                          <code style={{ fontSize:'0.7rem', display:'block' }}>{row.widthFormula}</code>
                          {evalW !== null && <div style={{ fontSize:'0.68rem', color:'#818cf8', fontWeight:700, marginTop:'2px' }}>{evalW} mm</div>}
                        </td>
                        <td>
                          <code style={{ fontSize:'0.7rem', display:'block' }}>{row.heightFormula}</code>
                          {evalH !== null && <div style={{ fontSize:'0.68rem', color:'#818cf8', fontWeight:700, marginTop:'2px' }}>{evalH} mm</div>}
                        </td>
                        <td>
                          <code style={{ fontSize:'0.7rem', display:'block' }}>{row.quantityFormula}</code>
                          {evalQty !== null && <div style={{ fontSize:'0.68rem', color:'#818cf8', fontWeight:700, marginTop:'2px' }}>×{evalQty}</div>}
                        </td>
                        <td style={{ fontSize:'0.68rem', fontWeight:600 }}>{areaM2 !== '-' ? `${areaM2} m²` : '-'}</td>
                        <td>{row.thickness||'-'}</td>
                        <td>{row.partType === 'METAL' ? (row.defaultColor ? <span style={{ fontSize:'0.65rem', color:'#3bc9db' }}>🎨 {row.defaultColor}</span> : '') : grainIcon(row.grainDirection)}</td>
                        <td>{row.partType === 'METAL' ? (row.fabricationNotes ? <span style={{ fontSize:'0.62rem', color:'#868e96' }} title={row.fabricationNotes}>📝</span> : '-') : (row.edgeBandSides ? (
                          <div>
                            <span style={{ fontSize:'0.68rem', background:'rgba(79,140,255,0.15)', padding:'1px 4px', borderRadius:'3px', display:'inline-block' }}>{row.edgeBandSides} {row.edgeBandThickness}mm</span>
                            {evalW !== null && evalH !== null && calcEbLength(row.edgeBandSides, evalW, evalH, evalQty) !== null && <div style={{ fontSize:'0.65rem', color:'#818cf8', fontWeight:700, marginTop:'3px' }}>{calcEbLength(row.edgeBandSides, evalW, evalH, evalQty)} m</div>}
                          </div>
                        ) : '-')}</td>
                        <td style={{ fontSize:'0.68rem' }}>{row.material?.name||'-'}</td>
                        <td>{hasGaps ? '📐' : ''} {row.placement ? <span style={{ fontSize:'0.58rem' }}>{row.placement}</span> : ''}</td>
                        <td>
                          <button className="btn btn-ghost btn-sm" onClick={e => { e.stopPropagation(); duplicatePart(row); }} title="Duplicate part">📋</button>
                          <button className="btn btn-ghost btn-sm" onClick={e => { e.stopPropagation(); deletePart(row.id); }}>🗑️</button>
                        </td>
                      </tr>
                    );
                  })}
                  {!(active.parts?.length) && <tr><td colSpan={13} className="text-muted">No parts yet. Add one below.</td></tr>}
                </tbody>
              </table>
            </div>
          </div>

          {/* ─── Full-width Add/Edit Part form ─── */}
          <div className="pc-card" style={{ padding:'16px' }}>
            <form onSubmit={savePart}>
              <div style={{ display:'flex', justifyContent:'space-between', alignItems:'center', marginBottom:'14px' }}>
                <div style={{ fontWeight:700, fontSize:'1rem' }}>{editingPartId ? '✏️ Edit Part' : '➕ Add Part'}</div>
                <div style={{ display:'flex', gap:'6px' }}>
                  {editingPartId && <button type="button" className="btn btn-outline btn-sm" onClick={() => { setPart(emptyPart(active?.model)); setEditingPartId(null); }}>Cancel</button>}
                  <button className="btn btn-primary btn-sm" type="submit">{editingPartId ? 'Update Part' : 'Add Part'}</button>
                </div>
              </div>

              {/* Explain banner */}
              {explainText && (
                <div style={{ marginBottom:'10px', padding:'8px 12px', borderRadius:'8px', background:'rgba(16,185,129,0.1)', border:'1px solid rgba(16,185,129,0.25)', fontSize:'0.8rem', color:'#6ee7b7', display:'flex', justifyContent:'space-between', alignItems:'center' }}>
                  <span>💡 {explainText}</span>
                  <button type="button" onClick={() => setExplainText('')} style={{ background:'none', border:'none', color:'#6ee7b7', cursor:'pointer', fontSize:'1rem' }}>✕</button>
                </div>
              )}

              {/* Row 1: Part Type + Identity */}
              <div style={sty.row}>
                <FL label="Part Type" w="120px">
                  <div style={{ display:'flex', gap:'2px' }}>
                    <button type="button" onClick={() => setPart({...part, partType:'WOOD', partCategory:'PANEL', sourcingStrategy:'FABRICATE_ONLY'})}
                      style={{ flex:1, padding:'6px 8px', borderRadius:'6px 0 0 6px', border: isWood ? '2px solid #ff922b' : '1px solid rgba(255,255,255,0.12)', background: isWood ? 'rgba(255,146,43,0.15)' : 'transparent', color: isWood ? '#ff922b' : '#888', fontWeight:700, fontSize:'0.78rem', cursor:'pointer' }}>🪵 Wood</button>
                    <button type="button" onClick={() => setPart({...part, partType:'METAL', partCategory:'METAL_FRAME', grainDirection:'NONE', edgeBandMaterialId:'', edgeBandThickness:'', edgeBandSides:'', sheetRuleMaxWidth:'', sheetRuleGroupBelow:'', sheetRuleGroupAbove:''})}
                      style={{ flex:1, padding:'6px 8px', borderRadius:'0 6px 6px 0', border: isMetal ? '2px solid #3bc9db' : '1px solid rgba(255,255,255,0.12)', background: isMetal ? 'rgba(59,201,219,0.15)' : 'transparent', color: isMetal ? '#3bc9db' : '#888', fontWeight:700, fontSize:'0.78rem', cursor:'pointer' }}>⚙️ Metal</button>
                  </div>
                </FL>
                <FL label="Part Name" inputId="part-name"><input className="input" value={part.partName} onChange={e => setPart({...part, partName: e.target.value})} required /></FL>
                <FL label="Category" inputId="part-category"><select id="part-category" className="select" value={part.partCategory} onChange={e => setPart({...part, partCategory: e.target.value})}>{PART_CATS.map(c => <option key={c} value={c}>{c}</option>)}</select></FL>
                <FL label="Construction Method" inputId="part-construction-method">
                  <select className="select" value={part.constructionMethodId} onChange={e => setPart({...part, constructionMethodId: e.target.value})}>
                    <option value="">-- None (manual formulas) --</option>
                    {groupedMethods.map(g => (<optgroup key={g.cat} label={g.cat.replace('_',' ')}>{g.items.map((m:any) => <option key={m.id} value={m.id}>{m.name} ({m.formulas?.length||0})</option>)}</optgroup>))}
                  </select>
                </FL>
                <FL label="#" w="55px"><input className="input" type="number" value={part.displayOrder} onChange={e => setPart({...part, displayOrder: e.target.value})} /></FL>
              </div>

              {/* Metal: Sourcing Strategy + Color + Fab Notes */}
              {isMetal && (
                <div style={{ ...sty.row, padding:'10px 12px', borderRadius:'8px', background:'rgba(59,201,219,0.06)', border:'1px solid rgba(59,201,219,0.2)' }}>
                  <div style={{ fontSize:'0.72rem', fontWeight:700, color:'#3bc9db', width:'100%', marginBottom:'4px' }}>⚙️ Metal Part Details — Sourcing strategy, finish color, and fabrication instructions</div>
                  <FL label="Sourcing Strategy">
                    <select className="select" value={part.sourcingStrategy} onChange={e => setPart({...part, sourcingStrategy: e.target.value})} style={{ background:'rgba(59,201,219,0.08)' }}>
                      {SOURCING.map(s => <option key={s.value} value={s.value}>{s.label}</option>)}
                    </select>
                  </FL>
                  <FL label="Default Color / Finish">
                    <input className="input" value={part.defaultColor} onChange={e => setPart({...part, defaultColor: e.target.value})} placeholder="e.g. RAL 9005 Black" style={{ background:'rgba(59,201,219,0.08)' }} />
                  </FL>
                  <FL label="Fabrication Notes">
                    <input className="input" value={part.fabricationNotes} onChange={e => setPart({...part, fabricationNotes: e.target.value})} placeholder="e.g. Weld frame, powder coat" style={{ background:'rgba(59,201,219,0.08)' }} />
                  </FL>
                  <div style={{ width:'100%', fontSize:'0.72rem', color:'#3bc9db', marginTop:'2px' }}>
                    {part.sourcingStrategy === 'STOCK_ONLY' && '📦 This part is imported — orders will be blocked if not in stock'}
                    {part.sourcingStrategy === 'STOCK_OR_FABRICATE' && '📦🏭 System will check warehouse stock first. If unavailable, a fabrication task will be created automatically'}
                    {part.sourcingStrategy === 'FABRICATE_ONLY' && '🏭 This part will always be fabricated from raw material and painted'}
                  </div>
                </div>
              )}

              {/* Row 2: Reminder of which reference dims will evaluate this part's formulas.
                   The values are owned by the "Reference Size" panel above; this row is
                   read-only on purpose so we never ask the estimator the same question twice. */}
              <div style={{ ...sty.row, padding:'8px 12px', borderRadius:'8px', background:'rgba(99,102,241,0.06)', border:'1px solid rgba(99,102,241,0.15)', alignItems:'center' }}>
                <div style={{ fontSize:'0.72rem', fontWeight:700, color:'#818cf8', flex:1 }}>
                  📏 Formulas will be tested at the template's reference size:
                  <span style={{ marginLeft:'8px', fontFamily:'monospace', fontWeight:600 }}>
                    W={refDims.W} · H={refDims.H} · D={refDims.D} · T={refDims.T}
                  </span>
                  {refDims.BACK_T && <span style={{ marginLeft:'6px', fontFamily:'monospace', color:'var(--text-muted)' }}>BACK_T={refDims.BACK_T}</span>}
                  {refDims.KICK && <span style={{ marginLeft:'6px', fontFamily:'monospace', color:'var(--text-muted)' }}>KICK={refDims.KICK}</span>}
                </div>
                <div style={{ fontSize:'0.65rem', color:'var(--text-muted)' }}>
                  Change these from the <strong>Reference Size</strong> panel at the top of the page.
                </div>
                <FL label="T — Part Thickness"><input className="input" type="number" value={part.thickness} onChange={e => setPart({...part, thickness: e.target.value})} style={{ background:'rgba(99,102,241,0.08)' }} /></FL>
              </div>

              {/* Row 3: Formulas OR Observed numbers (toggle) */}
              <div style={{ display:'flex', gap:'6px', alignItems:'center', marginBottom:'6px' }}>
                <div style={{ fontSize:'0.72rem', fontWeight:700, color:'var(--text-muted)' }}>Dimension entry:</div>
                <div style={{ display:'flex', gap:'2px', background:'rgba(255,255,255,0.04)', borderRadius:'6px', padding:'2px' }}>
                  <button type="button" onClick={() => setInputMode('formula')}
                    style={{ padding:'4px 10px', borderRadius:'4px', border:'none', cursor:'pointer', fontSize:'0.72rem', fontWeight:700,
                      background: inputMode==='formula' ? '#6366f1' : 'transparent', color: inputMode==='formula' ? '#fff' : 'var(--text-muted)' }}>
                    ƒ Formula
                  </button>
                  <button type="button" onClick={() => setInputMode('observed')}
                    style={{ padding:'4px 10px', borderRadius:'4px', border:'none', cursor:'pointer', fontSize:'0.72rem', fontWeight:700,
                      background: inputMode==='observed' ? '#10b981' : 'transparent', color: inputMode==='observed' ? '#fff' : 'var(--text-muted)' }}>
                    🔢 Observed numbers
                  </button>
                </div>
                {editingPartId && part?.formulaOrigin && (
                  <span style={{ fontSize:'0.62rem', padding:'2px 8px', borderRadius:'999px', background:'rgba(99,102,241,0.1)', color:'#a5b4fc' }}>
                    {part.formulaOrigin}{part.formulaConfidence ? ` · ${Math.round(part.formulaConfidence*100)}%` : ''}
                  </span>
                )}
              </div>

              {inputMode === 'formula' && (
                <div style={sty.row}>
                  <FormulaCell label="Width Formula" value={part.widthFormula} onChange={v => setPart({...part, widthFormula: v})} presets={getPresets('WIDTH')} onExplain={setExplainText} />
                  <FormulaCell label="Height Formula" value={part.heightFormula} onChange={v => setPart({...part, heightFormula: v})} presets={getPresets('HEIGHT')} onExplain={setExplainText} />
                  <FormulaCell label="Qty Formula" value={part.quantityFormula} onChange={v => setPart({...part, quantityFormula: v})} presets={getPresets('QTY')} onExplain={setExplainText} w="100px" />
                  <FormulaCell label="Depth Formula" value={part.depthFormula} onChange={v => setPart({...part, depthFormula: v})} presets={getPresets('DEPTH')} onExplain={setExplainText} />
                </div>
              )}

              {inputMode === 'observed' && (
                <div style={{ ...sty.row, padding:'10px 12px', borderRadius:'8px', background:'rgba(16,185,129,0.06)', border:'1px solid rgba(16,185,129,0.2)', alignItems:'flex-end' }}>
                  <div style={{ width:'100%', fontSize:'0.72rem', fontWeight:700, color:'#10b981', marginBottom:'2px' }}>
                    🔢 Enter the actual part dimensions at the reference size ({refDims.W}×{refDims.H}×{refDims.D} mm). The system will infer a formula.
                  </div>
                  <FL label="Observed W (mm)"><input className="input" type="number" value={observed.w} onChange={e => setObserved({...observed, w: e.target.value})} placeholder={`e.g. ${Number(refDims.W) - 2 * Number(refDims.T)}`} /></FL>
                  <FL label="Observed H (mm)"><input className="input" type="number" value={observed.h} onChange={e => setObserved({...observed, h: e.target.value})} placeholder={`e.g. ${refDims.H}`} /></FL>
                  <FL label="Qty" w="80px"><input className="input" type="number" value={observed.qty} onChange={e => setObserved({...observed, qty: e.target.value})} /></FL>
                  <button type="button" className="btn btn-primary btn-sm" onClick={runInferenceForForm} disabled={inferring} style={{ height:'32px' }}>
                    {inferring ? '⏳ Inferring...' : '✨ Infer formula'}
                  </button>
                  <div style={{ width:'100%', fontSize:'0.62rem', color:'var(--text-muted)' }}>
                    Tip: to make the template resize perfectly, add a second sample at a different cabinet size using the "+ Add Sample" button above.
                  </div>
                </div>
              )}

              {/* Row 4: Material (+ Grain & Placement for wood only) */}
              <div style={sty.row}>
                <FL label="Category Filter (Mat)"><select className="select" value={part.materialCatFilter||''} onChange={e => setPart({...part, materialCatFilter: e.target.value, materialId: ''})}><option value="">-- All --</option>{categories.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}</select></FL>
                <FL label="Material"><select className="select" value={part.materialId} onChange={e => { const v = e.target.value; const m = matList.find(x => x.id === v); setPart({...part, materialId: v, thickness: (m && m.thickness) ? String(m.thickness) : part.thickness}); }}><option value="">-- None --</option>{matList.map(m => <option key={m.id} value={m.id}>{m.code} - {m.name} {m.thickness ? `(${m.thickness}mm)` : ''}</option>)}</select></FL>
                {isWood && <FL label="Grain"><select className="select" value={part.grainDirection} onChange={e => setPart({...part, grainDirection: e.target.value})}>{GRAINS.map(g => <option key={g} value={g}>{g} {g==='LENGTH'?'→':g==='WIDTH'?'↓':''}</option>)}</select></FL>}
                {isWood && <FL label="Placement"><select className="select" value={part.placement} onChange={e => setPart({...part, placement: e.target.value})}>{PLACEMENTS.map(p => <option key={p} value={p}>{p||'None'}</option>)}</select></FL>}
              </div>

              {/* Row 5: Edge Band — wood only */}
              {isWood && (
                <div style={sty.row}>
                  <FL label="Category Filter (EB)"><select className="select" value={part.edgeCatFilter||''} onChange={e => setPart({...part, edgeCatFilter: e.target.value, edgeBandMaterialId: ''})}><option value="">-- All --</option>{categories.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}</select></FL>
                  <FL label="Edge Band Material"><select className="select" value={part.edgeBandMaterialId} onChange={e => { const v = e.target.value; const m = edgeList.find(x => x.id === v); setPart({...part, edgeBandMaterialId: v, edgeBandThickness: (m && m.thickness) ? String(m.thickness) : part.edgeBandThickness}); }}><option value="">None</option>{edgeList.map(m => <option key={m.id} value={m.id}>{m.code} - {m.name}</option>)}</select></FL>
                  <FL label="EB Thickness"><select className="select" value={part.edgeBandThickness} onChange={e => setPart({...part, edgeBandThickness: e.target.value})}><option value="">-</option>{EB_THICK.map(t => <option key={t} value={t}>{t}mm</option>)}</select></FL>
                  <FL label="EB Sides"><select className="select" value={part.edgeBandSides} onChange={e => setPart({...part, edgeBandSides: e.target.value})}>{EB_SIDES.map(s => <option key={s} value={s}>{s||'None'}</option>)}</select></FL>
                </div>
              )}

              {/* Row 6: Gaps */}
              <div style={sty.row}>
                <FL label="Gap Top"><input className="input" type="number" value={part.gapTop} onChange={e => setPart({...part, gapTop: e.target.value})} /></FL>
                <FL label="Gap Bottom"><input className="input" type="number" value={part.gapBottom} onChange={e => setPart({...part, gapBottom: e.target.value})} /></FL>
                <FL label="Gap Left"><input className="input" type="number" value={part.gapLeft} onChange={e => setPart({...part, gapLeft: e.target.value})} /></FL>
                <FL label="Gap Right"><input className="input" type="number" value={part.gapRight} onChange={e => setPart({...part, gapRight: e.target.value})} /></FL>
                <FL label="Gap Between"><input className="input" type="number" value={part.gapBetween} onChange={e => setPart({...part, gapBetween: e.target.value})} /></FL>
              </div>

              {/* Row 6b: Labor minutes — feeds the PCO Labor bucket */}
              <div style={{ ...sty.row, padding: '8px 12px', borderRadius: '8px', background: 'rgba(139,92,246,0.05)', border: '1px solid rgba(139,92,246,0.2)' }}>
                <div style={{ fontSize: '0.72rem', fontWeight: 700, color: '#8b5cf6', width: '100%', marginBottom: '2px' }}>
                  🔧 Labor Minutes (used to price the Labor bucket)
                </div>
                <FL label="Cutting/drilling min per unit">
                  <input className="input" type="number" step="0.1" min="0" value={part.laborMinutesPerUnit} onChange={e => setPart({ ...part, laborMinutesPerUnit: e.target.value })} />
                </FL>
                <FL label="Edge-band min per m">
                  <input className="input" type="number" step="0.1" min="0" value={part.laborEdgeBandMinutesPerMeter} onChange={e => setPart({ ...part, laborEdgeBandMinutesPerMeter: e.target.value })} />
                </FL>
                <FL label="Assembly min per unit">
                  <input className="input" type="number" step="0.1" min="0" value={part.laborAssemblyMinutesPerUnit} onChange={e => setPart({ ...part, laborAssemblyMinutesPerUnit: e.target.value })} />
                </FL>
              </div>

              {/* Row 7: Conditions */}
              <div style={sty.row}>
                <FL label="Condition Key"><input className="input" value={part.conditionKey} onChange={e => setPart({...part, conditionKey: e.target.value})} placeholder="e.g. hasDrawers" /></FL>
                <FL label="Expected Value"><input className="input" value={part.conditionValue} onChange={e => setPart({...part, conditionValue: e.target.value})} placeholder="true" /></FL>
                <FL label="Notes"><input className="input" value={part.notes} onChange={e => setPart({...part, notes: e.target.value})} placeholder="optional" /></FL>
              </div>

              {/* Row 8: Sheet Size Selection Rule — wood only */}
              {isWood && (
                <div style={{ ...sty.row, padding:'10px 12px', borderRadius:'8px', background:'rgba(250,176,5,0.06)', border:'1px solid rgba(250,176,5,0.2)' }}>
                  <div style={{ fontSize:'0.72rem', fontWeight:700, color:'#fab005', width:'100%', marginBottom:'4px' }}>📐 Sheet Size Rule — Define which sheet groups this part can use based on its calculated width</div>
                  <FL label="Max Width for Group Below (cm)">
                    <input className="input" type="number" step="0.1" value={part.sheetRuleMaxWidth} onChange={e => setPart({...part, sheetRuleMaxWidth: e.target.value})} placeholder="e.g. 280" style={{ background:'rgba(250,176,5,0.08)' }} />
                  </FL>
                  <FL label="Group if width ≤ max">
                    <select className="select" value={part.sheetRuleGroupBelow} onChange={e => setPart({...part, sheetRuleGroupBelow: e.target.value})} style={{ background:'rgba(250,176,5,0.08)' }}>
                      <option value="">-- Any --</option>
                      <option value="A">A (Preferred / Smaller)</option>
                      <option value="B">B</option>
                      <option value="C">C</option>
                      <option value="A,B">A or B</option>
                    </select>
                  </FL>
                  <FL label="Group if width > max">
                    <select className="select" value={part.sheetRuleGroupAbove} onChange={e => setPart({...part, sheetRuleGroupAbove: e.target.value})} style={{ background:'rgba(250,176,5,0.08)' }}>
                      <option value="">-- Any --</option>
                      <option value="B">B (Larger)</option>
                      <option value="C">C</option>
                      <option value="A">A</option>
                    </select>
                  </FL>
                  {part.sheetRuleMaxWidth && (
                    <div style={{ width:'100%', fontSize:'0.72rem', color:'#fab005', marginTop:'2px' }}>
                      📋 Rule: Width ≤ {part.sheetRuleMaxWidth}cm → use <strong>{part.sheetRuleGroupBelow || 'Any'}</strong> sheets | Width &gt; {part.sheetRuleMaxWidth}cm → use <strong>{part.sheetRuleGroupAbove || 'Any'}</strong> sheets
                    </div>
                  )}
                </div>
              )}
            </form>
          </div>
        </>)}

        {/* ═══ ACCESSORIES ═══ */}
        {tab === 'accessories' && (<>
          <div className="pc-card" style={{ marginBottom:'14px', padding:'12px' }}>
            <div className="pc-table-wrap">
              <table className="pc-table" style={{ fontSize:'0.82rem' }}>
                <thead><tr><th>Material (Hardware)</th><th>Qty Formula</th><th>Condition</th><th>Notes</th><th></th></tr></thead>
                <tbody>
                  {(active.accessories||[]).map((a: any) => (
                    <tr key={a.id}>
                      <td style={{ fontWeight:600 }}>{a.material?.name||'?'} <span className="text-muted text-sm">({a.material?.code})</span></td>
                      <td><code>{a.quantityFormula}</code></td>
                      <td>{a.conditionKey ? `${a.conditionKey}=${a.conditionValue}` : '—'}</td>
                      <td className="text-muted">{a.notes || '—'}</td>
                      <td>
                        <button className="btn btn-ghost btn-sm" onClick={() => editAcc(a)} title="Edit">✏️</button>
                        <button className="btn btn-ghost btn-sm" onClick={() => deleteAcc(a.id)} title="Delete">🗑️</button>
                      </td>
                    </tr>
                  ))}
                  {!(active.accessories?.length) && <tr><td colSpan={5} className="text-muted">No accessories. Add hinges, slides, handles below.</td></tr>}
                </tbody>
              </table>
            </div>
          </div>
          <div className="pc-card" style={{ padding:'16px' }}>
            <form onSubmit={saveAcc}>
              <div style={{ fontWeight:700, marginBottom:'10px' }}>{editingAccId ? '✏️ Edit Accessory' : '➕ Add Accessory'}</div>
              <div style={sty.row}>
                <FL label="Category Filter"><select className="select" value={acc.materialCatFilter||''} onChange={e => setAcc({...acc, materialCatFilter: e.target.value, materialId: ''})}><option value="">-- All --</option>{categories.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}</select></FL>
                <FL label="Hardware Material"><select className="select" value={acc.materialId} onChange={e => setAcc({...acc, materialId: e.target.value})} required><option value="">-- Select --</option>{accList.map(m => <option key={m.id} value={m.id}>{m.code} - {m.name}</option>)}</select></FL>
                <FL label="Qty Formula" w="120px"><input className="input" value={acc.quantityFormula} onChange={e => setAcc({...acc, quantityFormula: e.target.value})} placeholder="doors * 2" /></FL>
                <FL label="Condition Key" w="120px"><input className="input" value={acc.conditionKey} onChange={e => setAcc({...acc, conditionKey: e.target.value})} /></FL>
                <FL label="Cond Value" w="80px"><input className="input" value={acc.conditionValue} onChange={e => setAcc({...acc, conditionValue: e.target.value})} /></FL>
                <FL label="Notes"><input className="input" value={acc.notes} onChange={e => setAcc({...acc, notes: e.target.value})} /></FL>
              </div>
              <div style={{ display:'flex', gap:'8px' }}>
                <button className="btn btn-primary btn-sm" type="submit">{editingAccId ? 'Update Accessory' : 'Add Accessory'}</button>
                {editingAccId && <button type="button" className="btn btn-outline btn-sm" onClick={() => { setAcc(emptyAcc()); setEditingAccId(null); }}>Cancel</button>}
              </div>
            </form>
          </div>
        </>)}
      </>)}

      {/* ═══ Add Sample Dialog ═══ */}
      {sampleOpen && active && (
        <div
          onMouseDown={(e) => { if (e.target === e.currentTarget) setSampleOpen(false); }}
          style={{
            position:'fixed', inset:0, background:'rgba(0,0,0,0.5)', zIndex:1000,
            display:'flex', alignItems:'center', justifyContent:'center', padding:'20px',
          }}
        >
          <div className="pc-card" style={{ maxWidth:'760px', width:'100%', maxHeight:'88vh', overflow:'auto', padding:'16px' }}>
            <div style={{ display:'flex', justifyContent:'space-between', alignItems:'center', marginBottom:'10px' }}>
              <h3 style={{ margin:0 }}>📏 Add Size Sample</h3>
              <button type="button" className="btn btn-ghost btn-sm" onClick={() => setSampleOpen(false)}>✕</button>
            </div>
            <p className="text-muted" style={{ fontSize:'0.78rem', marginBottom:'12px' }}>
              Provide the cabinet dimensions for this sample and the observed part dimensions at that size.
              Adding a 2nd sample promotes inferred formulas to <strong>VERIFIED</strong>.
            </p>

            <div style={sty.row}>
              <FL label="W (mm)"><input className="input" type="number" value={sampleDims.W} onChange={e => setSampleDims({...sampleDims, W: e.target.value})} /></FL>
              <FL label="H (mm)"><input className="input" type="number" value={sampleDims.H} onChange={e => setSampleDims({...sampleDims, H: e.target.value})} /></FL>
              <FL label="D (mm)"><input className="input" type="number" value={sampleDims.D} onChange={e => setSampleDims({...sampleDims, D: e.target.value})} /></FL>
              <FL label="T (mm)"><input className="input" type="number" value={sampleDims.T} onChange={e => setSampleDims({...sampleDims, T: e.target.value})} /></FL>
            </div>

            <div className="pc-table-wrap" style={{ marginTop:'8px' }}>
              <table className="pc-table" style={{ fontSize:'0.8rem' }}>
                <thead><tr><th>Part</th><th>Observed W</th><th>Observed H</th></tr></thead>
                <tbody>
                  {(active.parts || []).map((p: any) => (
                    <tr key={p.id}>
                      <td style={{ fontWeight:600 }}>{p.partName}</td>
                      <td>
                        <input
                          className="input"
                          type="number"
                          value={sampleObs[p.id]?.observedWidth || ''}
                          onChange={e => setSampleObs({ ...sampleObs, [p.id]: { ...(sampleObs[p.id] || { observedWidth:'', observedHeight:'' }), observedWidth: e.target.value } })}
                          placeholder="mm"
                          style={{ width:'110px' }}
                        />
                      </td>
                      <td>
                        <input
                          className="input"
                          type="number"
                          value={sampleObs[p.id]?.observedHeight || ''}
                          onChange={e => setSampleObs({ ...sampleObs, [p.id]: { ...(sampleObs[p.id] || { observedWidth:'', observedHeight:'' }), observedHeight: e.target.value } })}
                          placeholder="mm"
                          style={{ width:'110px' }}
                        />
                      </td>
                    </tr>
                  ))}
                  {!(active.parts?.length) && <tr><td colSpan={3} className="text-muted">No parts defined on this template yet.</td></tr>}
                </tbody>
              </table>
            </div>

            <div style={{ display:'flex', gap:'8px', justifyContent:'flex-end', marginTop:'14px' }}>
              <button type="button" className="btn btn-outline" onClick={() => setSampleOpen(false)}>Cancel</button>
              <button type="button" className="btn btn-primary" onClick={submitSample}>Add Sample</button>
            </div>
          </div>
        </div>
      )}

      {/* ═══ Enhancement 8: Preview Full BOM Panel ═══ */}
      {previewOpen && active && (
        <div
          onMouseDown={(e) => { if (e.target === e.currentTarget) setPreviewOpen(false); }}
          style={{
            position:'fixed', inset:0, background:'rgba(0,0,0,0.5)', zIndex:1000,
            display:'flex', alignItems:'center', justifyContent:'center', padding:'20px',
          }}
        >
          <div className="pc-card" style={{ maxWidth:'900px', width:'100%', maxHeight:'88vh', overflow:'auto', padding:'20px' }}>
            <div style={{ display:'flex', justifyContent:'space-between', alignItems:'center', marginBottom:'14px' }}>
              <h3 style={{ margin:0 }}>👁️ {t('pc.previewFullBom', 'Preview Full BOM')}</h3>
              <button type="button" className="btn btn-ghost btn-sm" onClick={() => setPreviewOpen(false)}>✕</button>
            </div>
            <p className="text-muted" style={{ fontSize:'0.78rem', marginBottom:'12px' }}>
              {t('pc.previewDesc', 'Test the BOM template at custom dimensions. Enter W×H×D and click Generate to see all computed parts.')}
            </p>

            <div style={{ display:'flex', gap:'10px', alignItems:'flex-end', marginBottom:'16px', flexWrap:'wrap' }}>
              <div>
                <label style={{ display:'block', fontSize:'0.72rem', fontWeight:600, color:'var(--text-muted)', marginBottom:'2px' }}>W (mm)</label>
                <input className="input" type="number" value={previewW} onChange={e => setPreviewW(e.target.value)} style={{ width:'100px' }} />
              </div>
              <div>
                <label style={{ display:'block', fontSize:'0.72rem', fontWeight:600, color:'var(--text-muted)', marginBottom:'2px' }}>H (mm)</label>
                <input className="input" type="number" value={previewH} onChange={e => setPreviewH(e.target.value)} style={{ width:'100px' }} />
              </div>
              <div>
                <label style={{ display:'block', fontSize:'0.72rem', fontWeight:600, color:'var(--text-muted)', marginBottom:'2px' }}>D (mm)</label>
                <input className="input" type="number" value={previewD} onChange={e => setPreviewD(e.target.value)} style={{ width:'100px' }} />
              </div>
              <button className="btn btn-primary" onClick={generatePreview} disabled={previewLoading}>
                {previewLoading ? '⏳ ' + t('common.loading') : '🔄 ' + t('pc.generate', 'Generate')}
              </button>
              <button
                className="btn btn-outline"
                onClick={runValidate}
                disabled={validateLoading || !active}
                title={t('pc.validateTitle', `Run every formula on this template at the reference dims (W:${refDims.W}, H:${refDims.H}, D:${refDims.D}, T:${refDims.T}) and report any that fail.`)}
              >
                {validateLoading ? '⏳ ' + t('common.loading') : '✅ ' + t('pc.validate', 'Validate Formulas')}
              </button>
            </div>

            {validateResult && (
              <div
                style={{
                  marginBottom: '12px',
                  padding: '10px 12px',
                  borderRadius: '8px',
                  background: validateResult.ok ? 'rgba(16,185,129,0.10)' : 'rgba(239,68,68,0.08)',
                  border: `1px solid ${validateResult.ok ? 'rgba(16,185,129,0.25)' : 'rgba(239,68,68,0.25)'}`,
                  fontSize: '0.8rem',
                }}
              >
                {validateResult.ok ? (
                  <div style={{ color: '#10b981', fontWeight: 600 }}>
                    ✅ {t('pc.validateOkBanner', `All formulas resolve cleanly at reference dims (W:${refDims.W}, H:${refDims.H}, D:${refDims.D}, T:${refDims.T}).`)}
                  </div>
                ) : (
                  <div>
                    <div style={{ color: '#ef4444', fontWeight: 700, marginBottom: '6px' }}>
                      ❌ {validateResult.errors.length} {t('pc.validateErrors', 'formula error(s)')}
                    </div>
                    {validateResult.errors.map((e, i) => (
                      <div key={i} style={{ fontSize: '0.74rem', lineHeight: 1.5, color: 'var(--text-muted)' }}>
                        <strong>{e.partName}</strong> — {e.field}: <code>{e.formula}</code>
                        <div style={{ color: '#ef4444' }}>{e.message}</div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}

            {previewLoading && <SkeletonTable rows={5} cols={6} />}

            {!previewLoading && previewRows.length > 0 && (
              <>
                <div style={{ marginBottom:'10px', fontSize:'0.78rem', color:'var(--text-muted)' }}>
                  {previewRows.length} {t('cutting.parts', 'parts')} • {t('pc.totalArea', 'Total area')}: {previewRows.reduce((s, r) => s + Number(r.area || 0), 0).toFixed(3)} m²
                </div>
                <div className="pc-table-wrap">
                  <table className="pc-table" style={{ fontSize:'0.8rem' }}>
                    <thead>
                      <tr>
                        <th>{t('pc.partName', 'Part Name')}</th>
                        <th>{t('pc.category', 'Category')}</th>
                        <th>{t('pc.widthFormula', 'Width')}</th>
                        <th>{t('pc.heightFormula', 'Height')}</th>
                        <th>{t('pc.quantityFormula', 'Qty')}</th>
                        <th>{t('pc.thickness', 'T')}</th>
                        <th>{t('pc.material', 'Material')}</th>
                        <th>{t('cutting.edgeBandSides', 'Edge Band')}</th>
                        <th>{t('cutting.grain', 'Grain')}</th>
                        <th>{t('pc.area', 'Area (m²)')}</th>
                      </tr>
                    </thead>
                    <tbody>
                      {previewRows.map((row, i) => (
                        <tr key={i}>
                          <td style={{ fontWeight:600 }}>{row.partName}</td>
                          <td><span style={{ fontSize:'0.68rem', padding:'2px 6px', borderRadius:'4px', background:'rgba(99,102,241,0.1)', color:'#818cf8' }}>{row.partCategory}</span></td>
                          <td className="font-mono">{row.width} mm</td>
                          <td className="font-mono">{row.height} mm</td>
                          <td className="font-mono">×{row.quantity}</td>
                          <td className="font-mono">{row.thickness}</td>
                          <td>{typeof row.material === 'object' && row.material !== null ? (row.material.name || row.material.code || '—') : (row.material || '—')}</td>
                          <td>{typeof row.edgeBand === 'object' && row.edgeBand !== null ? (row.edgeBand.name || '—') : (row.edgeBand || (row.edgeBandSides ? `${row.edgeBandSides} ${row.edgeBandThickness || ''}mm` : '—'))}</td>
                          <td>{row.grainDirection !== 'NONE' ? (row.grainDirection === 'LENGTH' ? '↔ L' : '↕ W') : '—'}</td>
                          <td className="font-mono">{row.area}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </>
            )}

            {!previewLoading && previewRows.length === 0 && (
              <div className="text-muted" style={{ textAlign:'center', padding:'24px' }}>
                {t('pc.previewEmpty', 'Click "Generate" to compute the BOM at the specified dimensions.')}
              </div>
            )}
          </div>
        </div>
      )}

      {/* Enhancement 15: Styled confirm modal */}
      <ConfirmModal
        open={confirmModal.open}
        message={confirmModal.message}
        variant="danger"
        onConfirm={confirmModal.onConfirm}
        onCancel={() => setConfirmModal(prev => ({ ...prev, open: false }))}
      />
    </div>
  );
}
