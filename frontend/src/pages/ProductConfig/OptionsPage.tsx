import { useEffect, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import toast from 'react-hot-toast';
import { productConfigApi } from '../../api/productConfig';
import './ProductConfig.css';

export default function OptionsPage() {
  const { t } = useTranslation();
  const [groups, setGroups] = useState<any[]>([]);
  const [selectedGroupId, setSelectedGroupId] = useState('');
  const [options, setOptions] = useState<any[]>([]);
  const [form, setForm] = useState({ name: '', optionCode: '', value: '', priceModifier: '0' });

  const loadGroups = async () => {
    const { data } = await productConfigApi.listGroups();
    setGroups(data);
    if (!selectedGroupId && data[0]) setSelectedGroupId(data[0].id);
  };

  const loadOptions = async (groupId: string) => {
    if (!groupId) return;
    const { data } = await productConfigApi.listOptions(groupId);
    setOptions(data);
  };

  useEffect(() => { loadGroups().catch(() => toast.error('Failed to load groups')); }, []);
  useEffect(() => { loadOptions(selectedGroupId).catch(() => toast.error('Failed to load options')); }, [selectedGroupId]);

  const filtered = useMemo(() => options.filter((option) => option.groupId === selectedGroupId), [options, selectedGroupId]);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await productConfigApi.createOption({
        groupId: selectedGroupId,
        name: form.name,
        optionCode: form.optionCode,
        value: form.value ? { value: form.value } : undefined,
        priceModifier: Number(form.priceModifier || 0),
        displayOrder: filtered.length + 1,
      });
      setForm({ name: '', optionCode: '', value: '', priceModifier: '0' });
      toast.success('Option saved');
      loadOptions(selectedGroupId);
    } catch (error: any) {
      toast.error(error.response?.data?.message || 'Failed to save option');
    }
  };

  return (
    <div className="pc-page">
      <div className="pc-header">
        <div>
          <h1>{t('modules.options')}</h1>
          <p className="text-muted">{t('pc.modelsDesc')}</p>
        </div>
        <select className="select" value={selectedGroupId} onChange={(e) => setSelectedGroupId(e.target.value)} style={{ minWidth: 320 }}>
          <option value="">{t('pc.filterByGroup')}</option>
          {groups.map((group) => <option key={group.id} value={group.id}>{group.model?.name} • {group.name}</option>)}
        </select>
      </div>

      <div className="pc-grid">
        <div className="pc-card">
          <h3>Group Options</h3>
          <table className="pc-table">
            <thead>
              <tr>
                <th>{t('pc.optionName')}</th>
                <th>{t('pc.optionCode')}</th>
                <th>{t('pc.value')}</th>
                <th>{t('pc.priceModifier')}</th>
              </tr>
            </thead>
            <tbody>
              {filtered.map((option) => (
                <tr key={option.id}>
                  <td>{option.name}</td>
                  <td>{option.optionCode || '-'}</td>
                  <td>{option.value?.value ?? JSON.stringify(option.value ?? {})}</td>
                  <td>{option.priceModifier || 0}</td>
                </tr>
              ))}
              {filtered.length === 0 && (
                <tr>
                  <td colSpan={4} className="text-muted">No options yet for the selected group.</td>
                </tr>
              )}
            </tbody>
          </table>
        </div>

        <div className="pc-card">
          <h3>{t('pc.createOption')}</h3>
          <form onSubmit={submit} className="pc-list">
            <div className="pc-field">
              <label>Name</label>
              <input className="input" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} required />
            </div>
            <div className="pc-row">
              <div className="pc-field">
                <label>Code</label>
                <input className="input" value={form.optionCode} onChange={(e) => setForm({ ...form, optionCode: e.target.value })} />
              </div>
              <div className="pc-field">
                <label>Value</label>
                <input className="input" value={form.value} onChange={(e) => setForm({ ...form, value: e.target.value })} />
              </div>
            </div>
            <div className="pc-field">
              <label>Price Modifier</label>
              <input className="input" type="number" value={form.priceModifier} onChange={(e) => setForm({ ...form, priceModifier: e.target.value })} />
            </div>
            <button className="btn btn-primary" type="submit" disabled={!selectedGroupId}>{t('pc.createOption')}</button>
          </form>
        </div>
      </div>
    </div>
  );
}
