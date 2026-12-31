import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import toast from 'react-hot-toast';
import { planningApi } from '../../api/planning';
import './ProductConfig.css';

const DIMS = ['WIDTH','HEIGHT','QTY','DEPTH'];
const CATS = ['','PANEL','SHELF','DOOR','DRAWER_FRONT','DRAWER_BOX','BACK','RAIL','FILLER','KICK'];
const METHOD_CATEGORIES = [
  { key: 'CARCASS', label: '🏗️ Carcass', color: '#6366f1' },
  { key: 'BACK', label: '🔲 Back', color: '#3b82f6' },
  { key: 'SHELF', label: '📚 Shelf', color: '#10b981' },
  { key: 'PARTITION', label: '🔀 Partition', color: '#f59e0b' },
  { key: 'FRONT', label: '🚪 Front / Door', color: '#ef4444' },
  { key: 'DRAWER_BOX', label: '🗄️ Drawer Box', color: '#8b5cf6' },
  { key: 'DRAWER_BOTTOM', label: '⬇️ Drawer Bottom', color: '#ec4899' },
];

export default function ConstructionMethodsPage() {
  const { t } = useTranslation();
  const [methods, setMethods] = useState<any[]>([]);
  const [selId, setSelId] = useState('');
  const [form, setForm] = useState({ name:'', code:'', category:'CARCASS', description:'' });
  const [editingMethodId, setEditingMethodId] = useState<string|null>(null);
  const [fp, setFp] = useState({ dimension:'WIDTH', name:'', formula:'', partCategory:'', description:'', displayOrder:'0' });
  const [editFpId, setEditFpId] = useState<string|null>(null);
  const [catFilter, setCatFilter] = useState('');
  const [methodSearch, setMethodSearch] = useState('');
  const [expandedFormulas, setExpandedFormulas] = useState<Set<string>>(new Set());

  // Formula Tester state
  const [testVars, setTestVars] = useState({ W: '800', H: '720', D: '560', T: '18' });
  const [testFormula, setTestFormula] = useState('');

  const load = async () => {
    const { data } = await planningApi.listConstructionMethods();
    setMethods(data);
  };
  useEffect(() => { load().catch(() => toast.error(t('construction.loadError'))); }, []);

  const sel = methods.find(m => m.id === selId);
  const filtered = methods.filter(m => {
    const matchesCat = !catFilter || m.category === catFilter;
    const matchesSearch = !methodSearch ||
      m.name?.toLowerCase().includes(methodSearch.toLowerCase()) ||
      m.code?.toLowerCase().includes(methodSearch.toLowerCase());
    return matchesCat && matchesSearch;
  });

  const grouped = METHOD_CATEGORIES.map(cat => ({
    ...cat,
    items: filtered.filter(m => m.category === cat.key),
  })).filter(g => g.items.length > 0);

  const addMethod = async (e: React.FormEvent) => {
    e.preventDefault();
    if (editingMethodId) {
      await planningApi.updateConstructionMethod(editingMethodId, form);
      setEditingMethodId(null);
      setForm({ name:'', code:'', category:'CARCASS', description:'' });
      toast.success('Updated'); load();
    } else {
      await planningApi.createConstructionMethod(form);
      setForm({ name:'', code:'', category:'CARCASS', description:'' }); toast.success('Created'); load();
    }
  };

  const editMethod = (m: any) => {
    setEditingMethodId(m.id);
    setForm({ name: m.name, code: m.code, category: m.category || 'CARCASS', description: m.description || '' });
  };

  const delMethod = async (id: string) => {
    if (!confirm(t('construction.deleteMethodConfirm'))) return;
    await planningApi.deleteConstructionMethod(id);
    if (selId === id) setSelId('');
    toast.success(t('common.deleted', 'Deleted')); load();
  };

  const duplicateMethod = async (m: any) => {
    try {
      const { data: created } = await planningApi.createConstructionMethod({
        name: `${m.name} Copy`,
        code: `${m.code}-COPY`,
        category: m.category || 'CARCASS',
        description: m.description || '',
      });
      const newId = created?.id;
      if (newId && m.formulas?.length) {
        for (const f of m.formulas) {
          await planningApi.createFormulaPreset({
            dimension: f.dimension,
            name: f.name,
            formula: f.formula,
            partCategory: f.partCategory || '',
            description: f.description || '',
            displayOrder: f.displayOrder || 0,
            constructionMethodId: newId,
          });
        }
      }
      toast.success(t('common.saved', 'Duplicated'));
      await load();
      if (newId) setSelId(newId);
    } catch (error: any) {
      toast.error(error.response?.data?.message || t('common.saveFailed', 'Save failed'));
    }
  };

  const saveFp = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selId) return;
    const payload = { ...fp, constructionMethodId: selId, displayOrder: Number(fp.displayOrder||0) };
    if (editFpId) {
      const { constructionMethodId, ...upd } = payload;
      await planningApi.updateFormulaPreset(editFpId, upd);
    } else {
      await planningApi.createFormulaPreset(payload);
    }
    setFp({ dimension:'WIDTH', name:'', formula:'', partCategory:'', description:'', displayOrder:'0' });
    setEditFpId(null); toast.success('Saved'); load();
  };

  const editFp = (f: any) => {
    setEditFpId(f.id);
    setFp({ dimension: f.dimension, name: f.name, formula: f.formula, partCategory: f.partCategory||'', description: f.description||'', displayOrder: String(f.displayOrder||0) });
  };

  const delFp = async (id: string) => {
    if (!confirm(t('construction.deleteFormulaConfirm'))) return;
    await planningApi.deleteFormulaPreset(id); toast.success(t('common.deleted', 'Deleted')); load();
  };

  const toggleExplain = (id: string) => {
    setExpandedFormulas(prev => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id); else next.add(id);
      return next;
    });
  };

  const dimColor = (d: string) => {
    if (d === 'WIDTH') return { bg:'rgba(79,140,255,0.12)', fg:'#4f8cff' };
    if (d === 'HEIGHT') return { bg:'rgba(81,207,102,0.12)', fg:'#51cf66' };
    if (d === 'DEPTH') return { bg:'rgba(139,92,246,0.12)', fg:'#8b5cf6' };
    return { bg:'rgba(255,146,43,0.12)', fg:'#ff922b' };
  };

  const catColor = (key: string) => METHOD_CATEGORIES.find(c => c.key === key)?.color || '#94a3b8';

  const evalTestFormula = (formula: string): string => {
    if (!formula.trim()) return '—';
    try {
      const scope: Record<string, number> = {
        W: Number(testVars.W) || 0,
        H: Number(testVars.H) || 0,
        D: Number(testVars.D) || 0,
        T: Number(testVars.T) || 0,
        width: Number(testVars.W) || 0,
        height: Number(testVars.H) || 0,
        depth: Number(testVars.D) || 0,
      };
      let f = formula
        .replace(/\bWidth\b/gi, 'W')
        .replace(/\bHeight\b/gi, 'H')
        .replace(/\bDepth\b/gi, 'D')
        .replace(/\bThickness\b/gi, 'T');
      const keys = Object.keys(scope);
      const values = Object.values(scope);
      // eslint-disable-next-line no-new-func
      const fn = new Function(...keys, `return ${f};`);
      const res = fn(...values);
      return typeof res === 'number' && !isNaN(res) ? String(Math.round(res * 100) / 100) : 'Error';
    } catch {
      return 'Error';
    }
  };

  const F = ({ label, children }: { label: string; children: React.ReactNode }) => (
    <div style={{ flex:1, minWidth:'120px' }}><label style={{ display:'block', fontSize:'0.75rem', fontWeight:600, marginBottom:'4px', color:'var(--text-muted)' }}>{label}</label>{children}</div>
  );

  return (
    <div className="pc-page">
      <div className="pc-header"><div><h1>⚙️ {t('construction.title')}</h1><p className="text-muted">{t('construction.desc')}</p></div></div>

      {/* Category filter pills */}
      <div style={{ display:'flex', flexWrap:'wrap', gap:'6px', marginBottom:'12px' }}>
        <button className={`btn btn-sm ${!catFilter ? 'btn-primary' : 'btn-outline'}`} onClick={() => setCatFilter('')}>{t('construction.all')} ({methods.length})</button>
        {METHOD_CATEGORIES.map(cat => {
          const count = methods.filter(m => m.category === cat.key).length;
          if (!count) return null;
          return <button key={cat.key} className={`btn btn-sm ${catFilter === cat.key ? 'btn-primary' : 'btn-outline'}`} onClick={() => setCatFilter(cat.key)} style={catFilter === cat.key ? { background: cat.color, borderColor: cat.color } : {}}>{cat.label} ({count})</button>;
        })}
      </div>

      <div className="pc-grid">
        {/* LEFT: Methods */}
        <div className="pc-card" style={{ maxHeight:'80vh', overflowY:'auto' }}>
          <h3>{t('construction.methods')}</h3>
          <input
            className="input"
            placeholder={t('common.search', 'Search...')}
            value={methodSearch}
            onChange={e => setMethodSearch(e.target.value)}
            style={{ marginBottom:'10px', width:'100%' }}
          />
          <form onSubmit={addMethod} style={{ marginBottom:'12px' }}>
            <div className="pc-row" style={{ gap:'6px', marginBottom:'6px' }}>
              <input className="input" value={form.name} onChange={e => setForm({...form, name: e.target.value})} placeholder={t('construction.methodName')} required />
              <input className="input" value={form.code} onChange={e => setForm({...form, code: e.target.value})} placeholder={t('construction.methodCode')} required style={{ maxWidth:'140px' }} />
            </div>
            <div className="pc-row" style={{ gap:'6px', marginBottom:'6px' }}>
              <select className="select" value={form.category} onChange={e => setForm({...form, category: e.target.value})} style={{ maxWidth:'160px' }}>
                {METHOD_CATEGORIES.map(c => <option key={c.key} value={c.key}>{c.label}</option>)}
              </select>
              <input className="input" value={form.description} onChange={e => setForm({...form, description: e.target.value})} placeholder={t('construction.methodDescription')} />
            </div>
            <button className="btn btn-primary btn-sm" type="submit">{editingMethodId ? t('construction.updateMethod') : t('construction.addMethod')}</button>
            {editingMethodId && <button type="button" className="btn btn-outline btn-sm" onClick={() => { setEditingMethodId(null); setForm({ name:'', code:'', category:'CARCASS', description:'' }); }} style={{ marginLeft:'6px' }}>{t('common.cancel')}</button>}
          </form>
          <div className="pc-list">
            {grouped.map(group => (
              <div key={group.key}>
                <div style={{ fontSize:'0.72rem', fontWeight:700, textTransform:'uppercase', letterSpacing:'0.05em', color: group.color, padding:'8px 4px 4px', borderTop:'1px solid var(--border-color)', marginTop:'6px' }}>{group.label}</div>
                {group.items.map(m => (
                  <div key={m.id} className={`pc-list-item ${selId===m.id?'pc-list-item--active':''}`} style={{ cursor:'pointer' }}>
                    <div className="pc-row" style={{ justifyContent:'space-between', alignItems:'center' }}>
                      <div onClick={() => setSelId(m.id)} style={{ flex:1 }}>
                        <div style={{ fontWeight:700 }}>{m.name}</div>
                        <div className="text-muted text-sm">{m.code} • {m.formulas?.length||0} {t('construction.formulas', 'formulas')}</div>
                      </div>
                      <button className="btn btn-ghost btn-sm" onClick={() => duplicateMethod(m)} title={t('construction.duplicateMethod', 'Duplicate method')}>📋</button>
                      <button className="btn btn-ghost btn-sm" onClick={() => editMethod(m)} title={t('common.edit')}>✏️</button>
                      <button className="btn btn-ghost btn-sm" onClick={() => delMethod(m.id)} title={t('common.delete')}>🗑️</button>
                    </div>
                  </div>
                ))}
              </div>
            ))}
            {methods.length===0 && <div className="text-muted">{t('construction.noMethods')}</div>}
          </div>
        </div>

        {/* RIGHT: Formulas */}
        <div className="pc-card" style={{ maxHeight:'80vh', overflowY:'auto' }}>
          {sel ? (<>
            <div style={{ marginBottom:'12px' }}>
              <h3 style={{ display:'flex', alignItems:'center', gap:'8px' }}>
                📐 {t('construction.formulasFor', { name: sel.name })}
                <span style={{ fontSize:'0.7rem', padding:'2px 8px', borderRadius:'6px', background: catColor(sel.category) + '22', color: catColor(sel.category), fontWeight:700 }}>{sel.category}</span>
              </h3>
              {sel.description && <p className="text-muted" style={{ fontSize:'0.82rem', marginTop:'4px' }}>{sel.description}</p>}
            </div>
            <div className="pc-table-wrap">
              <table className="pc-table" style={{ fontSize:'0.85rem' }}>
                <thead><tr><th>{t('construction.dim')}</th><th>{t('construction.formulaName')}</th><th>{t('construction.formula')}</th><th>{t('construction.partCategory')}</th><th></th><th></th></tr></thead>
                <tbody>
                  {(sel.formulas||[]).sort((a:any,b:any) => (a.displayOrder||0)-(b.displayOrder||0)).map((f: any) => {
                    const dc = dimColor(f.dimension);
                    const isExpanded = expandedFormulas.has(f.id);
                    return (
                      <tr key={f.id}>
                        <td><span style={{ background: dc.bg, color: dc.fg, padding:'2px 6px', borderRadius:'4px', fontSize:'0.7rem', fontWeight:700 }}>{f.dimension}</span></td>
                        <td style={{ fontWeight:600 }}>{f.name}</td>
                        <td>
                          <code style={{ fontSize:'0.8rem', background:'rgba(99,102,241,0.1)', padding:'3px 8px', borderRadius:'6px', color:'#a5b4fc' }}>{f.formula}</code>
                          {isExpanded && f.description && (
                            <div style={{ marginTop:'6px', padding:'8px 10px', borderRadius:'8px', background:'rgba(16,185,129,0.08)', border:'1px solid rgba(16,185,129,0.2)', fontSize:'0.78rem', color:'#6ee7b7', lineHeight:'1.5' }}>
                              💡 {f.description}
                            </div>
                          )}
                        </td>
                        <td className="text-muted">{f.partCategory||t('construction.any', 'Any')}</td>
                        <td>
                          <button
                            type="button"
                            className="btn btn-ghost btn-sm"
                            title={isExpanded ? t('construction.collapse') : t('construction.expand')}
                            onClick={() => toggleExplain(f.id)}
                            style={{
                              fontSize:'0.8rem', fontWeight:700, width:'26px', height:'26px', padding:0,
                              borderRadius:'50%', display:'grid', placeItems:'center',
                              background: isExpanded ? 'rgba(16,185,129,0.2)' : 'rgba(99,102,241,0.1)',
                              color: isExpanded ? '#10b981' : '#6366f1',
                              border: `1px solid ${isExpanded ? 'rgba(16,185,129,0.4)' : 'rgba(99,102,241,0.3)'}`,
                            }}
                          >?</button>
                        </td>
                        <td>
                          <div style={{ display:'flex', gap:'4px' }}>
                            <button className="btn btn-ghost btn-sm" onClick={() => editFp(f)} title={t('common.edit')}>✏️</button>
                            <button className="btn btn-ghost btn-sm" onClick={() => delFp(f.id)} title={t('common.delete')}>🗑️</button>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                  {!(sel.formulas?.length) && <tr><td colSpan={6} className="text-muted">{t('construction.noFormulas', 'No formulas. Add width/height/qty formulas below.')}</td></tr>}
                </tbody>
              </table>
            </div>
            <form onSubmit={saveFp} style={{ marginTop:'14px', border:'1px solid var(--border-color)', borderRadius:'8px', padding:'14px' }}>
              <div style={{ fontWeight:700, marginBottom:'10px' }}>{editFpId ? `✏️ ${t('construction.updateFormula')}` : `➕ ${t('construction.addFormula')}`}</div>
              <div className="pc-row" style={{ gap:'8px', flexWrap:'wrap', marginBottom:'8px' }}>
                <F label={t('construction.dimension')}><select className="select" value={fp.dimension} onChange={e => setFp({...fp, dimension: e.target.value})}>{DIMS.map(d => <option key={d} value={d}>{d}</option>)}</select></F>
                <F label={t('construction.formulaName')}><input className="input" value={fp.name} onChange={e => setFp({...fp, name: e.target.value})} placeholder={t('construction.formulaNamePlaceholder', 'e.g. Bottom Width (deduct 2×T)')} required /></F>
                <F label={t('construction.formula')}><input className="input" value={fp.formula} onChange={e => setFp({...fp, formula: e.target.value})} placeholder={t('construction.formulaPlaceholder', 'e.g. W - 2 * T')} required /></F>
              </div>
              <div className="pc-row" style={{ gap:'8px', flexWrap:'wrap', marginBottom:'8px' }}>
                <F label={t('construction.partCategoryOptional', 'Part Category (optional)')}><select className="select" value={fp.partCategory} onChange={e => setFp({...fp, partCategory: e.target.value})}>{CATS.map(c => <option key={c} value={c}>{c||t('construction.any', 'Any')}</option>)}</select></F>
                <F label={t('construction.explanation', 'Explanation (shown on ? click)')}><input className="input" value={fp.description} onChange={e => setFp({...fp, description: e.target.value})} placeholder={t('construction.explanationPlaceholder', 'e.g. W = Cabinet width, T = Panel thickness')} /></F>
                <F label={t('construction.displayOrder')}><input className="input" type="number" value={fp.displayOrder} onChange={e => setFp({...fp, displayOrder: e.target.value})} style={{ width:'60px' }} /></F>
              </div>
              <div style={{ marginTop:'8px', display:'flex', gap:'8px' }}>
                <button className="btn btn-primary" type="submit">{editFpId ? t('common.update', 'Update') : t('construction.addFormula')}</button>
                {editFpId && <button type="button" className="btn btn-outline" onClick={() => { setEditFpId(null); setFp({ dimension:'WIDTH', name:'', formula:'', partCategory:'', description:'', displayOrder:'0' }); }}>{t('common.cancel')}</button>}
              </div>
            </form>
          </>) : <div className="text-muted">{t('construction.selectMethod', 'Select a construction method to manage its formulas')}</div>}
        </div>
      </div>

      {/* ── Formula Tester Panel ─── */}
      <div className="pc-card" style={{ marginTop: '16px' }}>
        <h3>🧪 {t('construction.testFormula')}</h3>
        <p className="text-muted" style={{ fontSize: '0.78rem', marginBottom: '10px' }}>
          {t('construction.testFormulaHint', 'Enter variable values and a formula to compute the result. Variables: W (width), H (height), D (depth), T (thickness).')}
        </p>
        <div style={{ display: 'flex', gap: '10px', flexWrap: 'wrap', alignItems: 'flex-end', marginBottom: '10px' }}>
          <div style={{ minWidth: '80px' }}>
            <label style={{ display: 'block', fontSize: '0.72rem', fontWeight: 600, color: 'var(--text-muted)', marginBottom: '3px' }}>W</label>
            <input className="input" type="number" value={testVars.W} onChange={e => setTestVars({ ...testVars, W: e.target.value })} style={{ width: '80px' }} />
          </div>
          <div style={{ minWidth: '80px' }}>
            <label style={{ display: 'block', fontSize: '0.72rem', fontWeight: 600, color: 'var(--text-muted)', marginBottom: '3px' }}>H</label>
            <input className="input" type="number" value={testVars.H} onChange={e => setTestVars({ ...testVars, H: e.target.value })} style={{ width: '80px' }} />
          </div>
          <div style={{ minWidth: '80px' }}>
            <label style={{ display: 'block', fontSize: '0.72rem', fontWeight: 600, color: 'var(--text-muted)', marginBottom: '3px' }}>D</label>
            <input className="input" type="number" value={testVars.D} onChange={e => setTestVars({ ...testVars, D: e.target.value })} style={{ width: '80px' }} />
          </div>
          <div style={{ minWidth: '80px' }}>
            <label style={{ display: 'block', fontSize: '0.72rem', fontWeight: 600, color: 'var(--text-muted)', marginBottom: '3px' }}>T</label>
            <input className="input" type="number" value={testVars.T} onChange={e => setTestVars({ ...testVars, T: e.target.value })} style={{ width: '80px' }} />
          </div>
          <div style={{ flex: 1, minWidth: '200px' }}>
            <label style={{ display: 'block', fontSize: '0.72rem', fontWeight: 600, color: 'var(--text-muted)', marginBottom: '3px' }}>{t('construction.formula')}</label>
            <input className="input" value={testFormula} onChange={e => setTestFormula(e.target.value)} placeholder={t('construction.formulaPlaceholder')} style={{ width: '100%' }} />
          </div>
          <div style={{ minWidth: '100px' }}>
            <label style={{ display: 'block', fontSize: '0.72rem', fontWeight: 600, color: 'var(--text-muted)', marginBottom: '3px' }}>{t('construction.testResult')}</label>
            <div style={{
              padding: '8px 12px', borderRadius: '6px', fontWeight: 700, fontSize: '1rem',
              background: evalTestFormula(testFormula) === 'Error' ? 'rgba(239,68,68,0.12)' : 'rgba(16,185,129,0.12)',
              color: evalTestFormula(testFormula) === 'Error' ? '#ef4444' : '#10b981',
              textAlign: 'center', minHeight: '38px', display: 'flex', alignItems: 'center', justifyContent: 'center',
            }}>
              {evalTestFormula(testFormula)}
            </div>
          </div>
        </div>
        {/* Quick-test all formulas of selected method */}
        {sel && sel.formulas?.length > 0 && (
          <div style={{ marginTop: '8px' }}>
            <div style={{ fontSize: '0.75rem', fontWeight: 600, color: 'var(--text-muted)', marginBottom: '6px' }}>
              {t('construction.quickResults', 'Quick results for "{{name}}" formulas:', { name: sel.name })}
            </div>
            <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
              {(sel.formulas || []).map((f: any) => (
                <div
                  key={f.id}
                  onClick={() => setTestFormula(f.formula)}
                  style={{
                    padding: '4px 10px', borderRadius: '6px', fontSize: '0.75rem', cursor: 'pointer',
                    background: 'rgba(99,102,241,0.08)', border: '1px solid rgba(99,102,241,0.2)',
                  }}
                >
                  <span style={{ fontWeight: 600 }}>{f.name}:</span>{' '}
                  <code style={{ color: '#a5b4fc' }}>{f.formula}</code>{' '}
                  = <strong style={{ color: '#10b981' }}>{evalTestFormula(f.formula)}</strong>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
