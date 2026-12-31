import { useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import toast from 'react-hot-toast';
import { polyboardImportApi } from '../../api/polyboardImport';
import { productConfigApi } from '../../api/productConfig';
import { planningApi } from '../../api/planning';
import './ProductConfig.css';

type TargetMode = 'BOM_TEMPLATE' | 'PCO' | 'PRODUCTION_ORDER' | 'ADD_SAMPLE';

interface MatchedRow {
  cabinet: string;
  cuttingListNumber: string;
  reference: string;
  quantity: number;
  height: number;
  width: number;
  thickness: number;
  materialWithThickness: string;
  grainDirection: string;
  edgeBandSides: string;
  edgeBandThickness: number | null;
  matchStatus: 'EXACT' | 'ALIAS' | 'FUZZY' | 'UNMATCHED';
  matchConfidence: number;
  materialId: string | null;
  edgeBandMaterialId: string | null;
  normalizedGrain: string;
  toolingFileFirstFace: string;
  toolingFileSecondFace: string;
  oversizingHeight: number;
  oversizingWidth: number;
}

interface Cabinet {
  cabinet: string;
  cuttingListNumber: string;
  partCount: number;
  parts: MatchedRow[];
  detectedDims: { W: number; H: number; D: number; T: number };
  sourceSignature?: string;
  matchedTemplateId?: string;
  matchedTemplateName?: string;
}

interface Preview {
  importId: string;
  projectName: string | null;
  rowCount: number;
  matchedCount: number;
  unmatchedCount: number;
  cabinets: Cabinet[];
  unmatchedMaterials: Array<{ label: string; rowCount: number }>;
}

const MATCH_BADGES: Record<MatchedRow['matchStatus'], { label: string; color: string; bg: string }> = {
  EXACT:     { label: '✓ Exact',    color: '#10b981', bg: 'rgba(16,185,129,0.12)' },
  ALIAS:     { label: '✓ Alias',    color: '#10b981', bg: 'rgba(16,185,129,0.12)' },
  FUZZY:     { label: '~ Fuzzy',    color: '#f59e0b', bg: 'rgba(245,158,11,0.12)' },
  UNMATCHED: { label: '✕ Unmatched', color: '#ef4444', bg: 'rgba(239,68,68,0.12)' },
};

export default function PolyBoardImportPage() {
  const navigate = useNavigate();
  const [file, setFile] = useState<File | null>(null);
  const [dxfZip, setDxfZip] = useState<File | null>(null);
  const [uploading, setUploading] = useState(false);
  const [preview, setPreview] = useState<Preview | null>(null);
  const [materials, setMaterials] = useState<any[]>([]);
  const [models, setModels] = useState<any[]>([]);
  const [history, setHistory] = useState<any[]>([]);

  // Alias map user edits on the fly
  const [aliasMap, setAliasMap] = useState<Record<string, string>>({});

  // Target configuration
  const [target, setTarget] = useState<TargetMode>('BOM_TEMPLATE');

  // BOM_TEMPLATE options
  const [cabinetIndex, setCabinetIndex] = useState(0);
  const [templateName, setTemplateName] = useState('');
  const [modelChoice, setModelChoice] = useState<'existing' | 'new'>('existing');
  const [existingModelId, setExistingModelId] = useState('');
  const [newModelCode, setNewModelCode] = useState('');
  const [newModelName, setNewModelName] = useState('');

  // PCO & Production Order options
  const [clientName, setClientName] = useState('');
  const [dueDate, setDueDate] = useState(() => {
    const d = new Date();
    d.setDate(d.getDate() + 14);
    return d.toISOString().slice(0, 10);
  });
  const [salesRep, setSalesRep] = useState('');
  const [notes, setNotes] = useState('');
  const [pcoModelId, setPcoModelId] = useState('');

  const [committing, setCommitting] = useState(false);

  useEffect(() => {
    (async () => {
      try {
        const [{ data: mats }, { data: mods }, { data: hist }] = await Promise.all([
          planningApi.listMaterials({ pageSize: 2000 }),
          productConfigApi.listModels(),
          polyboardImportApi.list(),
        ]);
        setMaterials(mats?.data || mats || []);
        setModels(mods || []);
        setHistory(hist || []);
      } catch {
        /* non-blocking */
      }
    })();
  }, []);

  const handleUpload = async () => {
    if (!file) return toast.error('Pick a CSV or PDF first');
    setUploading(true);
    try {
      const { data } = await polyboardImportApi.upload(file, dxfZip);
      setPreview(data);
      // Pre-suggest template name from first cabinet
      if (data.cabinets?.[0]) setTemplateName(`${data.cabinets[0].cabinet} (from PolyBoard)`);
      toast.success(`Parsed ${data.rowCount} rows across ${data.cabinets.length} cabinet(s)`);
      // Refresh recent list
      try {
        const { data: hist } = await polyboardImportApi.list();
        setHistory(hist || []);
      } catch {/* ignore */}
    } catch (err: any) {
      toast.error(err.response?.data?.message || 'Upload failed');
    } finally {
      setUploading(false);
    }
  };

  const selectedCabinet = preview?.cabinets[cabinetIndex];

  const unmatchedLabels = useMemo(() => preview?.unmatchedMaterials || [], [preview]);

  const allAliasesResolved = useMemo(
    () => unmatchedLabels.every((u) => !!aliasMap[u.label]),
    [unmatchedLabels, aliasMap],
  );

  const canCommit = useMemo(() => {
    if (!preview) return false;
    if (committing) return false;
    if (target === 'BOM_TEMPLATE') {
      if (modelChoice === 'existing' && !existingModelId) return false;
      if (modelChoice === 'new' && (!newModelCode.trim() || !newModelName.trim())) return false;
      return true;
    }
    if (target === 'ADD_SAMPLE') {
      return !!selectedCabinet?.matchedTemplateId;
    }
    if (target === 'PCO') return !!(clientName.trim() && dueDate && pcoModelId);
    return !!(clientName.trim() && dueDate);
  }, [preview, committing, target, modelChoice, existingModelId, newModelCode, newModelName, clientName, dueDate, pcoModelId, selectedCabinet]);

  const handleCommit = async () => {
    if (!preview) return;
    setCommitting(true);
    try {
      const payload: any = { target, aliasesToSave: aliasMap };
      if (target === 'BOM_TEMPLATE') {
        payload.cabinetIndex = cabinetIndex;
        payload.templateName = templateName.trim() || undefined;
        if (modelChoice === 'existing') payload.existingModelId = existingModelId;
        else { payload.modelCode = newModelCode.trim(); payload.modelName = newModelName.trim(); }
      } else if (target === 'ADD_SAMPLE') {
        payload.cabinetIndex = cabinetIndex;
        payload.bomTemplateId = selectedCabinet?.matchedTemplateId;
      } else {
        payload.clientName = clientName.trim();
        payload.dueDate = dueDate;
        payload.salesRep = salesRep.trim() || undefined;
        payload.notes = notes.trim() || undefined;
        if (target === 'PCO') payload.modelId = pcoModelId;
      }
      const { data } = await polyboardImportApi.commit(preview.importId, payload);
      toast.success('Import committed');
      if (target === 'BOM_TEMPLATE' || target === 'ADD_SAMPLE') navigate('/product-config/bom-templates');
      else if (target === 'PCO') navigate('/precalculated-orders');
      else navigate(`/orders/${data?.committedId || ''}`);
    } catch (err: any) {
      toast.error(err.response?.data?.message || 'Commit failed');
    } finally {
      setCommitting(false);
    }
  };

  return (
    <div className="pc-page">
      <div className="pc-header">
        <div>
          <h1>📥 Import from PolyBoard</h1>
          <p className="text-muted">Upload a PolyBoard cutting list (CSV) and turn it into a parametric BOM template, a PCO draft, or a production order.</p>
        </div>
      </div>

      {/* ─── Upload ─── */}
      {!preview && (
        <div className="pc-card" style={{ padding: '20px' }}>
          <h3 style={{ marginTop: 0 }}>1. Upload CSV or PDF</h3>
          <p className="text-muted" style={{ fontSize:'0.82rem' }}>
            Export from PolyBoard using your saved <code>PMS-Export</code> profile or upload a cutting list PDF.
            The file is parsed, materials are auto-matched, and you preview before committing.
          </p>
          <div style={{ display:'flex', gap:'12px', alignItems:'center', marginTop:'16px', flexWrap:'wrap' }}>
            <div>
              <label style={{ display:'block', fontSize:'0.7rem', color:'var(--text-secondary, #c1c8d4)', marginBottom:'3px' }}>CSV or PDF (required)</label>
              <input
                type="file"
                accept=".csv,.txt,.dat,.pdf"
                onChange={(e) => setFile(e.target.files?.[0] || null)}
              />
            </div>
            <div>
              <label style={{ display:'block', fontSize:'0.7rem', color:'var(--text-secondary, #c1c8d4)', marginBottom:'3px' }}>DXF zip (optional)</label>
              <input
                type="file"
                accept=".zip"
                onChange={(e) => setDxfZip(e.target.files?.[0] || null)}
              />
            </div>
            <button className="btn btn-primary" onClick={handleUpload} disabled={!file || uploading}>
              {uploading ? '⏳ Parsing...' : '⬆ Upload & Preview'}
            </button>
          </div>

          {history.length > 0 && (
            <div style={{ marginTop:'28px' }}>
              <h4 style={{ marginBottom:'8px' }}>Recent imports</h4>
              <div className="pc-table-wrap">
                <table className="pc-table" style={{ fontSize:'0.82rem' }}>
                  <thead><tr><th>Date</th><th>Project</th><th>Rows</th><th>Matched</th><th>Cabinets</th><th>Status</th><th>Committed</th></tr></thead>
                  <tbody>
                    {history.slice(0, 10).map((h: any) => (
                      <tr key={h.id}>
                        <td>{new Date(h.createdAt).toLocaleString()}</td>
                        <td>{h.projectName || '—'}</td>
                        <td>{h.rowCount}</td>
                        <td>{h.matchedCount} / {h.rowCount}</td>
                        <td>{h.cabinetCount}</td>
                        <td>{h.status}</td>
                        <td>{h.committedAs || '—'}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </div>
      )}

      {/* ─── Preview ─── */}
      {preview && (
        <>
          {/* Stats */}
          <div style={{ display:'grid', gridTemplateColumns:'repeat(auto-fit, minmax(160px, 1fr))', gap:'10px', marginTop:'12px' }}>
            <StatCard label="Rows" value={preview.rowCount} />
            <StatCard label="Cabinets" value={preview.cabinets.length} />
            <StatCard label="Matched Materials" value={`${preview.matchedCount} / ${preview.rowCount}`} color={preview.matchedCount === preview.rowCount ? '#10b981' : '#f59e0b'} />
            <StatCard label="Unmatched" value={preview.unmatchedCount} color={preview.unmatchedCount ? '#ef4444' : '#10b981'} />
            <StatCard label="Project" value={preview.projectName || '—'} />
          </div>

          {/* Alias resolver */}
          {unmatchedLabels.length > 0 && (
            <div className="pc-card" style={{ padding:'14px', marginTop:'12px', borderLeft:'3px solid #ef4444' }}>
              <h3 style={{ marginTop:0, color:'#ef4444' }}>2. Map unmatched materials</h3>
              <p className="text-muted" style={{ fontSize:'0.8rem' }}>
                These PolyBoard material labels don't match any material in your catalog. Pick a replacement —
                mappings are remembered for future imports.
              </p>
              <div className="pc-table-wrap">
                <table className="pc-table" style={{ fontSize:'0.82rem' }}>
                  <thead><tr><th>PolyBoard label</th><th>Rows</th><th>Map to material</th></tr></thead>
                  <tbody>
                    {unmatchedLabels.map((u) => (
                      <tr key={u.label}>
                        <td style={{ fontFamily:'monospace', fontWeight:600 }}>{u.label}</td>
                        <td>{u.rowCount}</td>
                        <td>
                          <select
                            className="select"
                            value={aliasMap[u.label] || ''}
                            onChange={(e) => setAliasMap({ ...aliasMap, [u.label]: e.target.value })}
                            style={{ minWidth:'320px' }}
                          >
                            <option value="">— Pick material —</option>
                            {materials.map((m: any) => (
                              <option key={m.id} value={m.id}>
                                {m.code} · {m.name}{m.thickness ? ` (${m.thickness}mm)` : ''}
                              </option>
                            ))}
                          </select>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              {!allAliasesResolved && (
                <div style={{ fontSize:'0.76rem', color:'#f59e0b', marginTop:'8px' }}>
                  ⚠ Unmapped labels will be skipped during commit (parts without a material won't reach cutting).
                </div>
              )}
            </div>
          )}

          {/* Cabinets preview */}
          <div className="pc-card" style={{ padding:'14px', marginTop:'12px' }}>
            <h3 style={{ marginTop:0 }}>3. Review cabinets</h3>
            <div style={{ display:'flex', gap:'6px', flexWrap:'wrap', marginBottom:'10px' }}>
              {preview.cabinets.map((c, i) => (
                <button
                  key={i}
                  type="button"
                  onClick={() => setCabinetIndex(i)}
                  className={`btn btn-sm ${cabinetIndex === i ? 'btn-primary' : 'btn-outline'}`}
                >
                  {c.cabinet} <span className="text-muted">({c.partCount})</span>
                  {c.matchedTemplateId && (
                    <span style={{ marginLeft:'6px', padding:'1px 6px', borderRadius:'4px', background:'rgba(16,185,129,0.18)', color:'#10b981', fontSize:'0.6rem', fontWeight:700 }}>
                      ↻ matches
                    </span>
                  )}
                </button>
              ))}
            </div>

            {selectedCabinet && (
              <>
                <div style={{ fontSize:'0.78rem', color:'var(--text-muted)', marginBottom:'8px' }}>
                  Detected overall size:&nbsp;
                  <strong>{selectedCabinet.detectedDims.W} × {selectedCabinet.detectedDims.H} × {selectedCabinet.detectedDims.D} mm</strong>
                  &nbsp;(thickness hint {selectedCabinet.detectedDims.T} mm)
                </div>
                <div className="pc-table-wrap" style={{ maxHeight:'360px', overflow:'auto' }}>
                  <table className="pc-table" style={{ fontSize:'0.78rem' }}>
                    <thead>
                      <tr>
                        <th>Reference</th>
                        <th>Qty</th>
                        <th>H (mm)</th>
                        <th>W (mm)</th>
                        <th>T</th>
                        <th>Material</th>
                        <th>Match</th>
                        <th>Grain</th>
                        <th>Edge sides</th>
                      </tr>
                    </thead>
                    <tbody>
                      {selectedCabinet.parts.map((p, i) => {
                        const badge = MATCH_BADGES[p.matchStatus];
                        return (
                          <tr key={i}>
                            <td style={{ fontWeight:600 }}>{p.reference}</td>
                            <td className="font-mono">{p.quantity}</td>
                            <td className="font-mono">{p.height}</td>
                            <td className="font-mono">{p.width}</td>
                            <td className="font-mono">{p.thickness}</td>
                            <td style={{ fontFamily:'monospace', fontSize:'0.74rem' }}>{p.materialWithThickness}</td>
                            <td>
                              <span style={{ padding:'2px 8px', borderRadius:'999px', fontSize:'0.65rem', fontWeight:700, background: badge.bg, color: badge.color }}>
                                {badge.label}{p.matchStatus === 'FUZZY' ? ` ${Math.round(p.matchConfidence * 100)}%` : ''}
                              </span>
                            </td>
                            <td>{p.normalizedGrain}</td>
                            <td>{p.edgeBandSides || '—'}{p.edgeBandThickness ? ` ${p.edgeBandThickness}mm` : ''}</td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </>
            )}
          </div>

          {/* Target selection */}
          <div className="pc-card" style={{ padding:'14px', marginTop:'12px' }}>
            <h3 style={{ marginTop:0 }}>4. Commit as</h3>
            <div style={{ display:'flex', gap:'8px', flexWrap:'wrap', marginBottom:'14px' }}>
              <TargetPill active={target === 'BOM_TEMPLATE'} onClick={() => setTarget('BOM_TEMPLATE')} icon="🏭" label="BOM Template (parametric)" desc="Reusable at any size via PCO" />
              {selectedCabinet?.matchedTemplateId && (
                <TargetPill
                  active={target === 'ADD_SAMPLE'}
                  onClick={() => setTarget('ADD_SAMPLE')}
                  icon="📏"
                  label={`Add as sample → ${selectedCabinet.matchedTemplateName}`}
                  desc="Verify formulas with this size"
                />
              )}
              <TargetPill active={target === 'PCO'} onClick={() => setTarget('PCO')} icon="💰" label="Pre-Calculated Order" desc="Priced quote draft" />
              <TargetPill active={target === 'PRODUCTION_ORDER'} onClick={() => setTarget('PRODUCTION_ORDER')} icon="📋" label="Production Order" desc="Confirmed order, ready to cut" />
            </div>

            {target === 'BOM_TEMPLATE' && (
              <>
                <Row>
                  <Field label="Cabinet">
                    <select className="select" value={cabinetIndex} onChange={(e) => setCabinetIndex(Number(e.target.value))}>
                      {preview.cabinets.map((c, i) => <option key={i} value={i}>{c.cabinet} ({c.partCount} parts)</option>)}
                    </select>
                  </Field>
                  <Field label="Template name">
                    <input className="input" value={templateName} onChange={(e) => setTemplateName(e.target.value)} placeholder="e.g. Base 1-Door 800×720" />
                  </Field>
                </Row>
                <Row>
                  <Field label="Model">
                    <div style={{ display:'flex', gap:'2px', background:'rgba(255,255,255,0.04)', padding:'2px', borderRadius:'6px' }}>
                      <button type="button" onClick={() => setModelChoice('existing')}
                        style={{ flex:1, padding:'4px 10px', border:'none', borderRadius:'4px', cursor:'pointer', fontSize:'0.74rem', fontWeight:700,
                          background: modelChoice === 'existing' ? '#6366f1' : 'transparent',
                          color: modelChoice === 'existing' ? '#fff' : 'var(--text-muted)' }}>
                        Existing
                      </button>
                      <button type="button" onClick={() => setModelChoice('new')}
                        style={{ flex:1, padding:'4px 10px', border:'none', borderRadius:'4px', cursor:'pointer', fontSize:'0.74rem', fontWeight:700,
                          background: modelChoice === 'new' ? '#6366f1' : 'transparent',
                          color: modelChoice === 'new' ? '#fff' : 'var(--text-muted)' }}>
                        + New
                      </button>
                    </div>
                  </Field>
                  {modelChoice === 'existing' ? (
                    <Field label="Select existing model">
                      <select className="select" value={existingModelId} onChange={(e) => setExistingModelId(e.target.value)}>
                        <option value="">— Pick a model —</option>
                        {models.map((m) => <option key={m.id} value={m.id}>{m.code} · {m.name}</option>)}
                      </select>
                    </Field>
                  ) : (
                    <>
                      <Field label="New model code">
                        <input className="input" value={newModelCode} onChange={(e) => setNewModelCode(e.target.value)} placeholder="e.g. BASE-1D" />
                      </Field>
                      <Field label="New model name">
                        <input className="input" value={newModelName} onChange={(e) => setNewModelName(e.target.value)} placeholder="e.g. Base 1 Door" />
                      </Field>
                    </>
                  )}
                </Row>
              </>
            )}

            {target === 'PCO' && (
              <>
                <Row>
                  <Field label="Client name"><input className="input" value={clientName} onChange={(e) => setClientName(e.target.value)} /></Field>
                  <Field label="Sales rep"><input className="input" value={salesRep} onChange={(e) => setSalesRep(e.target.value)} /></Field>
                </Row>
                <Row>
                  <Field label="Due date"><input className="input" type="date" value={dueDate} onChange={(e) => setDueDate(e.target.value)} /></Field>
                  <Field label="Model for each cabinet">
                    <select className="select" value={pcoModelId} onChange={(e) => setPcoModelId(e.target.value)}>
                      <option value="">— Pick a model —</option>
                      {models.map((m) => <option key={m.id} value={m.id}>{m.code} · {m.name}</option>)}
                    </select>
                  </Field>
                </Row>
                <Row>
                  <Field label="Notes"><textarea className="input" rows={2} value={notes} onChange={(e) => setNotes(e.target.value)} /></Field>
                </Row>
              </>
            )}

            {target === 'PRODUCTION_ORDER' && (
              <>
                <Row>
                  <Field label="Client name"><input className="input" value={clientName} onChange={(e) => setClientName(e.target.value)} /></Field>
                  <Field label="Due date"><input className="input" type="date" value={dueDate} onChange={(e) => setDueDate(e.target.value)} /></Field>
                </Row>
                <Row>
                  <Field label="Notes"><textarea className="input" rows={2} value={notes} onChange={(e) => setNotes(e.target.value)} /></Field>
                </Row>
              </>
            )}

            <div style={{ display:'flex', justifyContent:'flex-end', gap:'8px', marginTop:'12px' }}>
              <button type="button" className="btn btn-outline" onClick={() => { setPreview(null); setFile(null); setAliasMap({}); }}>Start over</button>
              <button type="button" className="btn btn-primary" onClick={handleCommit} disabled={!canCommit}>
                {committing ? '⏳ Committing...' : `✓ Commit as ${target.replace('_', ' ').toLowerCase()}`}
              </button>
            </div>
          </div>
        </>
      )}
    </div>
  );
}

// ─── Small inline helpers ──────────────────────────────────

function StatCard({ label, value, color }: { label: string; value: string | number; color?: string }) {
  return (
    <div className="pc-card" style={{ padding:'10px 12px', textAlign:'center' }}>
      <div className="text-muted text-sm">{label}</div>
      <div style={{ fontSize:'1.2rem', fontWeight:700, color: color || undefined }}>{value}</div>
    </div>
  );
}

function Row({ children }: { children: React.ReactNode }) {
  return <div style={{ display:'flex', gap:'8px', flexWrap:'wrap', marginBottom:'10px' }}>{children}</div>;
}

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div style={{ flex:1, minWidth:'180px' }}>
      <label style={{ display:'block', fontSize:'0.72rem', fontWeight:600, color:'var(--text-secondary, #c1c8d4)', marginBottom:'3px' }}>{label}</label>
      {children}
    </div>
  );
}

function TargetPill({
  active, icon, label, desc, onClick,
}: { active: boolean; icon: string; label: string; desc: string; onClick: () => void }) {
  return (
    <button
      type="button"
      onClick={onClick}
      style={{
        flex:1,
        minWidth:'200px',
        padding:'10px 12px',
        borderRadius:'8px',
        border: active ? '2px solid #6366f1' : '1px solid var(--border-color)',
        background: active ? 'rgba(99,102,241,0.08)' : 'transparent',
        cursor:'pointer',
        textAlign:'left',
      }}
    >
      <div style={{ fontWeight:700, fontSize:'0.85rem' }}>{icon} {label}</div>
      <div className="text-muted" style={{ fontSize:'0.7rem', marginTop:'2px' }}>{desc}</div>
    </button>
  );
}
