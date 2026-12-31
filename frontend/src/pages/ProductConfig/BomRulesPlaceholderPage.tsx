import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import toast from 'react-hot-toast';
import { bomRulesApi, BomRule, BomRuleType } from '../../api/bomRules';
import './ProductConfig.css';

const RULE_TYPES: { value: BomRuleType; label: string; desc: string }[] = [
  { value: 'COST_MARKUP', label: 'Cost Markup', desc: 'Apply percentage or flat cost adjustment' },
  { value: 'MATERIAL_SUBSTITUTE', label: 'Material Substitution', desc: 'Swap material when condition is met' },
  { value: 'CONSTRAINT', label: 'Constraint / Validation', desc: 'Block or warn when condition violated' },
  { value: 'AUTO_INCLUDE', label: 'Auto-Include Part', desc: 'Automatically add part to BOM when matched' },
  { value: 'WASTE_FACTOR', label: 'Waste Factor', desc: 'Add % waste allowance for saw kerf and trimming' },
  { value: 'EDGE_BAND_AUTO', label: 'Edge Band Auto', desc: 'Auto-assign edge banding based on part visibility' },
  { value: 'MIN_OFFCUT', label: 'Min Offcut Size', desc: 'Set minimum offcut size to keep vs. discard' },
  { value: 'GRAIN_OVERRIDE', label: 'Grain Override', desc: 'Force grain direction for specific materials' },
  { value: 'QUANTITY_MULTIPLIER', label: 'Quantity Multiplier', desc: 'Scale part quantities for spare/breakage allowance' },
  { value: 'THICKNESS_SUBSTITUTE', label: 'Thickness Substitute', desc: 'Swap thickness when stock is unavailable' },
];

const OPERATORS = ['==', '!=', 'contains', 'startsWith', 'endsWith', '>', '<', '>=', '<='];

const CONDITION_KEY_PRESETS = [
  'partCategory',
  'partType',
  'material.category',
  'material.code',
  'material.name',
  'width',
  'height',
  'thickness',
  'grainDirection',
  'sourcingStrategy',
];

const emptyForm = () => ({
  name: '',
  type: 'COST_MARKUP' as BomRuleType,
  priority: 10,
  conditionKey: '',
  conditionOperator: '==',
  conditionValue: '',
  action: '',
  actionValue: '',
  isActive: true,
});

export default function BomRulesPage() {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const [rules, setRules] = useState<BomRule[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [showModal, setShowModal] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [form, setForm] = useState(emptyForm());
  const [testOpen, setTestOpen] = useState(false);
  const [testRows, setTestRows] = useState(JSON.stringify([
    { partName: 'Side', partCategory: 'PANEL', materialId: 'mat-wood', width: 500, height: 700, quantity: 2 },
    { partName: 'Shelf', partCategory: 'SHELF', materialId: 'mat-wood', width: 400, height: 300, quantity: 4 },
  ], null, 2));
  const [testContext, setTestContext] = useState(JSON.stringify({ W: 800, H: 720, D: 600, T: 18, qty: 1 }, null, 2));
  const [testResults, setTestResults] = useState<any[] | null>(null);
  const [testLoading, setTestLoading] = useState(false);
  const [filterText, setFilterText] = useState('');

  const load = async () => {
    try {
      setLoading(true);
      const { data } = await bomRulesApi.listRules();
      setRules(data);
    } catch {
      toast.error(t('bomRules.loadError', 'Failed to load BOM rules'));
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => { load(); }, []);

  const openCreate = () => {
    setEditingId(null);
    setForm(emptyForm());
    setShowModal(true);
  };

  const openEdit = (rule: BomRule) => {
    setEditingId(rule.id);
    setForm({
      name: rule.name,
      type: rule.type,
      priority: rule.priority,
      conditionKey: rule.conditionKey || '',
      conditionOperator: rule.conditionOperator || '==',
      conditionValue: rule.conditionValue || '',
      action: rule.action || '',
      actionValue: rule.actionValue || '',
      isActive: rule.isActive,
    });
    setShowModal(true);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      const payload = {
        ...form,
        priority: Number(form.priority) || 10,
      };
      if (editingId) {
        await bomRulesApi.updateRule(editingId, payload);
      } else {
        await bomRulesApi.createRule(payload);
      }
      toast.success(t('common.saved'));
      setShowModal(false);
      load();
    } catch (err: any) {
      toast.error(err.response?.data?.message || t('bomRules.saveFailed', 'Failed to save rule'));
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (id: string) => {
    if (!confirm(t('bomRules.confirmDelete', 'Delete this rule?'))) return;
    try {
      await bomRulesApi.deleteRule(id);
      toast.success(t('common.deleted'));
      load();
    } catch (err: any) {
      toast.error(err.response?.data?.message || t('bomRules.deleteFailed', 'Failed to delete rule'));
    }
  };

  const duplicateRule = async (rule: BomRule) => {
    try {
      const { id, createdAt, updatedAt, tenantId, ...rest } = rule;
      await bomRulesApi.createRule({
        ...rest,
        name: `${rule.name} (copy)`,
        priority: rule.priority + 1,
      });
      toast.success(t('common.saved'));
      load();
    } catch (err: any) {
      toast.error(err.response?.data?.message || t('bomRules.saveFailed', 'Failed to duplicate rule'));
    }
  };

  const toggleActive = async (rule: BomRule) => {
    try {
      await bomRulesApi.updateRule(rule.id, { ...rule, isActive: !rule.isActive });
      load();
    } catch (err: any) {
      toast.error(err.response?.data?.message || t('bomRules.saveFailed'));
    }
  };

  const runTest = async () => {
    let rows: any[];
    let context: any;
    try {
      rows = JSON.parse(testRows);
    } catch {
      toast.error(t('bomRules.invalidTestRows', 'Invalid sample rows JSON'));
      return;
    }
    try {
      context = JSON.parse(testContext);
    } catch {
      toast.error(t('bomRules.invalidTestContext', 'Invalid context JSON'));
      return;
    }
    setTestLoading(true);
    try {
      const { data } = await bomRulesApi.evaluateRules(rows, context, form, editingId || undefined);
      setTestResults(data.results || []);
    } catch (err: any) {
      toast.error(err.response?.data?.message || t('bomRules.testFailed', 'Rule test failed'));
    } finally {
      setTestLoading(false);
    }
  };

  const sortedRules = [...rules]
    .filter(rule => {
      const text = filterText.toLowerCase();
      return (
        !text ||
        rule.name.toLowerCase().includes(text) ||
        rule.type.toLowerCase().includes(text) ||
        (rule.conditionKey || '').toLowerCase().includes(text) ||
        (rule.action || '').toLowerCase().includes(text)
      );
    })
    .sort((a, b) => a.priority - b.priority);

  const typeColor = (type: BomRuleType) => {
    switch (type) {
      case 'COST_MARKUP': return 'badge-warning';
      case 'MATERIAL_SUBSTITUTE': return 'badge-info';
      case 'CONSTRAINT': return 'badge-error';
      case 'AUTO_INCLUDE': return 'badge-success';
      case 'WASTE_FACTOR': return 'badge-warning';
      case 'EDGE_BAND_AUTO': return 'badge-info';
      case 'MIN_OFFCUT': return 'badge-neutral';
      case 'GRAIN_OVERRIDE': return 'badge-success';
      case 'QUANTITY_MULTIPLIER': return 'badge-warning';
      case 'THICKNESS_SUBSTITUTE': return 'badge-info';
      default: return 'badge-neutral';
    }
  };

  return (
    <div className="pc-page">
      <div className="pc-header">
        <div>
          <h1>{t('bomRules.title', 'BOM Rules Engine')}</h1>
          <p className="text-muted">{t('bomRules.subtitle', 'Business rules for cost calculations, material substitutions, constraints, and auto-includes.')}</p>
        </div>
        <div style={{ display: 'flex', gap: '8px' }}>
          <button
            className="btn btn-outline"
            onClick={() => navigate('/product-config/labor-rates')}
            title={t('bomRules.laborRatesTitle', 'Hourly cost rates used by the PCO labor bucket')}
          >
            🔧 {t('bomRules.laborRates', 'Labor rates')}
          </button>
          <button
            className="btn btn-outline"
            onClick={() => navigate('/product-config/bom-rules-settings')}
            title={t('bomRules.settingsTitle', 'Tune trim, thickness tolerance, and max layers')}
          >
            ⚙ {t('bomRules.settings', 'Settings')}
          </button>
          <button className="btn btn-primary" onClick={openCreate}>+ {t('bomRules.newRule', 'New Rule')}</button>
        </div>
      </div>

      {loading ? (
        <div className="pc-card"><div className="text-muted">{t('common.loading')}…</div></div>
      ) : sortedRules.length === 0 ? (
        <div className="pc-card">
          <div className="pc-preview-box" style={{ textAlign: 'center', padding: '48px' }}>
            <h3>{t('bomRules.noRules', 'No Rules Defined')}</h3>
            <p className="text-muted" style={{ maxWidth: '500px', margin: '12px auto' }}>
              {t('bomRules.noRulesDesc', 'Create business rules to automate cost markups, enforce material constraints, trigger automatic part inclusion, or define material substitution logic for your BOM templates.')}
            </p>
            <button className="btn btn-primary" onClick={openCreate} style={{ marginTop: '16px' }}>+ {t('bomRules.createFirst', 'Create First Rule')}</button>
          </div>
        </div>
      ) : (
        <div className="pc-card">
          <div style={{ display: 'flex', gap: '8px', marginBottom: '12px' }}>
            <input
              type="text"
              className="input"
              placeholder={t('bomRules.filterRules', 'Filter rules by name, type, condition or action')}
              value={filterText}
              onChange={e => setFilterText(e.target.value)}
              style={{ flex: 1, maxWidth: '360px' }}
            />
          </div>
          <div className="pc-table-wrap">
            <table className="pc-table">
              <thead>
                <tr>
                  <th style={{ width: '50px' }}>{t('bomRules.priority', 'Pri')}</th>
                  <th>{t('bomRules.ruleName', 'Rule Name')}</th>
                  <th>{t('bomRules.type', 'Type')}</th>
                  <th>{t('bomRules.condition', 'Condition')}</th>
                  <th>{t('bomRules.action', 'Action')}</th>
                  <th>{t('bomRules.status', 'Status')}</th>
                  <th style={{ width: '100px' }}></th>
                </tr>
              </thead>
              <tbody>
                {sortedRules.map(rule => (
                  <tr key={rule.id} style={{ opacity: rule.isActive ? 1 : 0.5 }}>
                    <td className="font-mono" style={{ fontWeight: 600 }}>{rule.priority}</td>
                    <td style={{ fontWeight: 600 }}>{rule.name}</td>
                    <td>
                      <span className={`badge ${typeColor(rule.type)}`}>
                        {RULE_TYPES.find(rt => rt.value === rule.type)?.label}
                      </span>
                    </td>
                    <td className="font-mono text-sm">
                      <code>{rule.conditionKey} {rule.conditionOperator} {rule.conditionValue}</code>
                    </td>
                    <td className="text-sm">
                      {rule.action}{rule.actionValue ? `: ${rule.actionValue}` : ''}
                    </td>
                    <td>
                      <button
                        className={`badge ${rule.isActive ? 'badge-success' : 'badge-neutral'}`}
                        onClick={() => toggleActive(rule)}
                        style={{ cursor: 'pointer', border: 'none' }}
                      >
                        {rule.isActive ? t('bomRules.active', 'Active') : t('bomRules.disabled', 'Disabled')}
                      </button>
                    </td>
                    <td>
                      <button className="btn btn-ghost btn-sm" onClick={() => openEdit(rule)} title="Edit">✏️</button>
                      <button className="btn btn-ghost btn-sm" onClick={() => duplicateRule(rule)} title="Duplicate">📋</button>
                      <button className="btn btn-ghost btn-sm" onClick={() => handleDelete(rule.id)} title="Delete">🗑️</button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Rule Type Reference Cards */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: '16px', marginTop: '24px' }}>
        {RULE_TYPES.map(rt => (
          <div key={rt.value} className="pc-card" style={{ padding: '16px' }}>
            <span className={`badge ${typeColor(rt.value)}`} style={{ marginBottom: '8px' }}>{rt.label}</span>
            <p className="text-muted text-sm">{rt.desc}</p>
          </div>
        ))}
      </div>

      {/* Modal */}
      {showModal && (
        <div className="modal-overlay" onClick={() => setShowModal(false)}>
          <div className="modal-content" onClick={e => e.stopPropagation()} style={{ maxWidth: '600px' }}>
            <div className="modal-header">
              <h2>{editingId ? t('bomRules.editRule', 'Edit Rule') : t('bomRules.newRule', 'New Rule')}</h2>
              <button className="icon-btn" onClick={() => setShowModal(false)}>✕</button>
            </div>
            <form onSubmit={handleSave} className="modal-form">
              <div className="form-group">
                <label htmlFor="rule-name">{t('bomRules.ruleName', 'Rule Name')}</label>
                <input id="rule-name" type="text" className="form-control" required value={form.name}
                  onChange={e => setForm({...form, name: e.target.value})}
                  placeholder={t('bomRules.namePlaceholder', 'e.g. Premium Material Markup')} />
              </div>

              <div style={{ display: 'flex', gap: '16px' }}>
                <div className="form-group" style={{ flex: 2 }}>
                  <label htmlFor="rule-type">{t('bomRules.type', 'Rule Type')}</label>
                  <select id="rule-type" className="form-control" value={form.type} onChange={e => setForm({...form, type: e.target.value as BomRuleType})}>
                    {RULE_TYPES.map(rt => (
                      <option key={rt.value} value={rt.value}>{rt.label}</option>
                    ))}
                  </select>
                </div>
                <div className="form-group" style={{ flex: 1 }}>
                  <label htmlFor="rule-priority">{t('bomRules.priority', 'Priority')}</label>
                  <input id="rule-priority" type="number" className="form-control" min={1} max={100} value={form.priority}
                    onChange={e => setForm({...form, priority: Number(e.target.value)})} />
                </div>
              </div>

              <fieldset style={{ border: '1px solid var(--border-color)', borderRadius: '8px', padding: '16px', marginTop: '16px' }}>
                <legend style={{ fontWeight: 600, fontSize: '0.9rem', padding: '0 8px' }}>{t('bomRules.conditionWhen', 'Condition (WHEN)')}</legend>
                <div style={{ display: 'flex', gap: '12px' }}>
                  <div className="form-group" style={{ flex: 2 }}>
                    <label htmlFor="rule-condition-key">{t('bomRules.parameter', 'Parameter')}</label>
                    <input id="rule-condition-key" type="text" className="form-control" value={form.conditionKey}
                      onChange={e => setForm({...form, conditionKey: e.target.value})}
                      placeholder={t('bomRules.parameterPlaceholder', 'e.g. material.category')}
                      list="condition-key-presets" />
                    <datalist id="condition-key-presets">
                      {CONDITION_KEY_PRESETS.map(k => <option key={k} value={k} />)}
                    </datalist>
                  </div>
                  <div className="form-group" style={{ flex: 1 }}>
                    <label htmlFor="rule-condition-operator">{t('bomRules.operator', 'Operator')}</label>
                    <select id="rule-condition-operator" className="form-control" value={form.conditionOperator} onChange={e => setForm({...form, conditionOperator: e.target.value})}>
                      {OPERATORS.map(op => <option key={op} value={op}>{op}</option>)}
                    </select>
                  </div>
                  <div className="form-group" style={{ flex: 2 }}>
                    <label htmlFor="rule-condition-value">{t('bomRules.value', 'Value')}</label>
                    <input id="rule-condition-value" type="text" className="form-control" value={form.conditionValue}
                      onChange={e => setForm({...form, conditionValue: e.target.value})}
                      placeholder={t('bomRules.valuePlaceholder', 'e.g. PREMIUM')} />
                  </div>
                </div>
              </fieldset>

              <fieldset style={{ border: '1px solid var(--border-color)', borderRadius: '8px', padding: '16px', marginTop: '16px' }}>
                <legend style={{ fontWeight: 600, fontSize: '0.9rem', padding: '0 8px' }}>{t('bomRules.actionThen', 'Action (THEN)')}</legend>
                <div style={{ display: 'flex', gap: '12px' }}>
                  <div className="form-group" style={{ flex: 1 }}>
                    <label htmlFor="rule-action">{t('bomRules.action', 'Action')}</label>
                    <input id="rule-action" type="text" className="form-control" value={form.action}
                      onChange={e => setForm({...form, action: e.target.value})}
                      placeholder={t('bomRules.actionPlaceholder', 'e.g. markup_pct')} />
                  </div>
                  <div className="form-group" style={{ flex: 1 }}>
                    <label htmlFor="rule-action-value">{t('bomRules.value', 'Value')}</label>
                    <input id="rule-action-value" type="text" className="form-control" value={form.actionValue}
                      onChange={e => setForm({...form, actionValue: e.target.value})}
                      placeholder={t('bomRules.actionValuePlaceholder', 'e.g. 15')} />
                  </div>
                </div>
              </fieldset>

              <fieldset style={{ border: '1px solid var(--border-color)', borderRadius: '8px', padding: '16px', marginTop: '16px' }}>
                <legend style={{ fontWeight: 600, fontSize: '0.9rem', padding: '0 8px' }}>{t('bomRules.testRule', 'Test Rule')}</legend>
                <div style={{ marginBottom: '12px' }}>
                  <button type="button" className="btn btn-outline btn-sm" onClick={() => setTestOpen(v => !v)}>
                    {testOpen ? t('bomRules.hideTester', 'Hide tester') : t('bomRules.showTester', 'Show tester')}
                  </button>
                </div>
                {testOpen && (
                  <div style={{ display: 'grid', gap: '12px' }}>
                    <div className="form-group">
                      <label htmlFor="rule-test-rows">{t('bomRules.sampleRows', 'Sample rows (JSON)')}</label>
                      <textarea
                        id="rule-test-rows"
                        className="form-control"
                        rows={4}
                        value={testRows}
                        onChange={e => setTestRows(e.target.value)}
                        placeholder={t('bomRules.sampleRowsPlaceholder', '[{ "partName": "Side", "width": 500, ... }]')}
                      />
                    </div>
                    <div className="form-group">
                      <label htmlFor="rule-test-context">{t('bomRules.sampleContext', 'Formula context (JSON)')}</label>
                      <textarea
                        id="rule-test-context"
                        className="form-control"
                        rows={3}
                        value={testContext}
                        onChange={e => setTestContext(e.target.value)}
                        placeholder={t('bomRules.sampleContextPlaceholder', '{ "W": 800, "H": 720, ... }')}
                      />
                    </div>
                    <div>
                      <button type="button" className="btn btn-secondary btn-sm" onClick={runTest} disabled={testLoading}>
                        {testLoading ? t('bomRules.testing', 'Running…') : t('bomRules.runTest', 'Run Test')}
                      </button>
                    </div>
                    {testResults && (
                      <div className="pc-card" style={{ padding: '12px', background: 'var(--surface-2)' }}>
                        <strong>{t('bomRules.testResults', 'Results')}</strong>
                        {testResults.length === 0 ? (
                          <p className="text-muted text-sm" style={{ marginTop: '8px' }}>{t('bomRules.noRuleMatches', 'No rules matched the sample rows.')}</p>
                        ) : (
                          <ul style={{ margin: '8px 0 0', paddingLeft: '18px', fontSize: '0.85rem' }}>
                            {testResults.map((r, idx) => (
                              <li key={idx} style={{ marginBottom: '4px' }}>
                                <span className={`badge ${r.applied ? 'badge-success' : r.severity === 'WARN' || r.severity === 'BLOCK' ? 'badge-error' : 'badge-neutral'}`}>
                                  {r.type}
                                </span>{' '}
                                {r.ruleName}: {r.message}
                              </li>
                            ))}
                          </ul>
                        )}
                      </div>
                    )}
                  </div>
                )}
              </fieldset>

              <div className="modal-footer" style={{ marginTop: '32px' }}>
                <button type="button" className="btn btn-outline" onClick={() => setShowModal(false)}>{t('common.cancel', 'Cancel')}</button>
                <button type="submit" className="btn btn-primary" disabled={saving}>
                  {saving ? t('common.saving') : (editingId ? t('bomRules.updateRule', 'Update Rule') : t('bomRules.createRule', 'Create Rule'))}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
