import { useEffect, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import toast from 'react-hot-toast';
import { productConfigApi } from '../../api/productConfig';
import './ProductConfig.css';

export default function ConfigurationGroupsPage() {
  const { t } = useTranslation();
  const [models, setModels] = useState<any[]>([]);
  const [selectedModelId, setSelectedModelId] = useState('');
  const [groups, setGroups] = useState<any[]>([]);
  const [form, setForm] = useState({ name: '', type: 'REQUIRED', inputKind: 'OPTION', parameterKey: '', min: '100' });

  const loadModels = async () => {
    const { data } = await productConfigApi.listModels();
    setModels(data);
    if (!selectedModelId && data[0]) setSelectedModelId(data[0].id);
  };

  const loadGroups = async (modelId: string) => {
    if (!modelId) return;
    const { data } = await productConfigApi.listGroups(modelId);
    setGroups(data);
  };

  useEffect(() => { loadModels().catch(() => toast.error('Failed to load models')); }, []);
  useEffect(() => { loadGroups(selectedModelId).catch(() => toast.error('Failed to load groups')); }, [selectedModelId]);

  const selectedGroups = useMemo(() => groups.filter((group) => group.modelId === selectedModelId), [groups, selectedModelId]);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedModelId) return;
    try {
      await productConfigApi.createGroup({
        modelId: selectedModelId,
        name: form.name,
        type: form.type,
        inputKind: form.inputKind,
        parameterKey: form.parameterKey || form.name.toLowerCase(),
        validationJson: form.inputKind === 'NUMBER' ? { min: Number(form.min || 0) } : undefined,
        displayOrder: selectedGroups.length + 1,
      });
      setForm({ name: '', type: 'REQUIRED', inputKind: 'OPTION', parameterKey: '', min: '100' });
      toast.success('Group saved');
      loadGroups(selectedModelId);
    } catch (error: any) {
      toast.error(error.response?.data?.message || 'Failed to save group');
    }
  };

  const move = async (index: number, direction: -1 | 1) => {
    const nextIndex = index + direction;
    if (nextIndex < 0 || nextIndex >= selectedGroups.length) return;
    const reordered = [...selectedGroups];
    const [moved] = reordered.splice(index, 1);
    reordered.splice(nextIndex, 0, moved);
    setGroups(reordered);
    await productConfigApi.reorderGroups(selectedModelId, reordered.map((group) => group.id));
    loadGroups(selectedModelId);
  };

  return (
    <div className="pc-page">
      <div className="pc-header">
        <div>
          <h1>{t('modules.groups')}</h1>
          <p className="text-muted">Assign dynamic fields like size, color, drawers, and accessories to each model.</p>
        </div>
        <select className="select" value={selectedModelId} onChange={(e) => setSelectedModelId(e.target.value)} style={{ minWidth: 260 }}>
          <option value="">{t('pc.selectModel')}</option>
          {models.map((model) => <option key={model.id} value={model.id}>{model.code} - {model.name}</option>)}
        </select>
      </div>

      <div className="pc-grid">
        <div className="pc-card">
          <h3>Assigned Groups</h3>
          <div className="pc-list">
            {selectedGroups.map((group, index) => (
              <div key={group.id} className="pc-list-item">
                <div className="pc-row" style={{ justifyContent: 'space-between' }}>
                  <div>
                    <div style={{ fontWeight: 700 }}>{group.name}</div>
                    <div className="text-muted text-sm">{group.inputKind} • {group.type} • key: {group.parameterKey || group.name}</div>
                  </div>
                  <div className="pc-actions">
                    <button className="btn btn-ghost btn-sm" onClick={() => move(index, -1)}>Up</button>
                    <button className="btn btn-ghost btn-sm" onClick={() => move(index, 1)}>Down</button>
                  </div>
                </div>
              </div>
            ))}
            {selectedGroups.length === 0 && <div className="text-muted">No groups linked to this model yet.</div>}
          </div>
        </div>

        <div className="pc-card">
          <h3>Add Group</h3>
          <form onSubmit={submit} className="pc-list">
            <div className="pc-field">
              <label>Name</label>
              <input className="input" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} required />
            </div>
            <div className="pc-row">
              <div className="pc-field">
                <label>Type</label>
                <select className="select" value={form.type} onChange={(e) => setForm({ ...form, type: e.target.value })}>
                  <option value="REQUIRED">Required</option>
                  <option value="OPTIONAL">Optional</option>
                </select>
              </div>
              <div className="pc-field">
                <label>Input Kind</label>
                <select className="select" value={form.inputKind} onChange={(e) => setForm({ ...form, inputKind: e.target.value })}>
                  <option value="OPTION">Dropdown</option>
                  <option value="NUMBER">Number</option>
                  <option value="BOOLEAN">Boolean</option>
                  <option value="TEXT">Text</option>
                </select>
              </div>
            </div>
            <div className="pc-field">
              <label>Parameter Key</label>
              <input className="input" value={form.parameterKey} onChange={(e) => setForm({ ...form, parameterKey: e.target.value })} placeholder="width" />
            </div>
            {form.inputKind === 'NUMBER' && (
              <div className="pc-field">
                <label>Minimum Value</label>
                <input className="input" type="number" value={form.min} onChange={(e) => setForm({ ...form, min: e.target.value })} />
              </div>
            )}
            <button className="btn btn-primary" type="submit" disabled={!selectedModelId}>Save Group</button>
          </form>
        </div>
      </div>
    </div>
  );
}
