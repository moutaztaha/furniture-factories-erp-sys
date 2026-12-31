import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import toast from 'react-hot-toast';
import { laborRatesApi, LaborRate } from '../../api/laborRates';
import './ProductConfig.css';

export default function LaborRatesPage() {
  const { t } = useTranslation();
  const [rates, setRates] = useState<LaborRate[]>([]);
  const [loading, setLoading] = useState(false);
  const [form, setForm] = useState({ code: '', name: '', costPerHour: '' });
  const [editingId, setEditingId] = useState<string | null>(null);

  const load = async () => {
    setLoading(true);
    try {
      const { data } = await laborRatesApi.list();
      setRates(data);
    } catch {
      toast.error(t('laborRates.loadError'));
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => { load(); }, []);

  const reset = () => { setForm({ code: '', name: '', costPerHour: '' }); setEditingId(null); };

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    const payload = { code: form.code.trim(), name: form.name.trim(), costPerHour: Number(form.costPerHour) || 0 };
    if (!payload.code || !payload.name) return toast.error(t('laborRates.codeAndNameRequired', 'Code and name are required'));
    try {
      if (editingId) await laborRatesApi.update(editingId, payload);
      else await laborRatesApi.create(payload);
      toast.success(t('common.saved', 'Saved'));
      reset();
      load();
    } catch (err: any) {
      toast.error(err.response?.data?.message || t('laborRates.saveFailed'));
    }
  };

  const edit = (r: LaborRate) => {
    setEditingId(r.id);
    setForm({ code: r.code, name: r.name, costPerHour: String(r.costPerHour) });
  };

  const toggle = async (r: LaborRate) => {
    await laborRatesApi.update(r.id, { isActive: !r.isActive });
    load();
  };

  const remove = async (r: LaborRate) => {
    if (!confirm(t('laborRates.deleteConfirm', 'Delete {{code}}?', { code: r.code }))) return;
    await laborRatesApi.remove(r.id);
    load();
  };

  return (
    <div className="pc-page">
      <div className="pc-header">
        <div>
          <h1>🔧 {t('laborRates.title')}</h1>
          <p className="text-muted">{t('laborRates.desc')}</p>
        </div>
      </div>

      <div className="pc-card" style={{ padding: '16px' }}>
        <form onSubmit={submit} style={{ display: 'grid', gridTemplateColumns: '120px 1fr 140px auto', gap: '8px', marginBottom: '12px' }}>
          <input
            className="input"
            placeholder={t('laborRates.code')}
            value={form.code}
            onChange={(e) => setForm({ ...form, code: e.target.value.toUpperCase() })}
            disabled={!!editingId}
          />
          <input
            className="input"
            placeholder={t('laborRates.name')}
            value={form.name}
            onChange={(e) => setForm({ ...form, name: e.target.value })}
          />
          <input
            className="input"
            type="number"
            step="0.01"
            min="0"
            placeholder={t('laborRates.costPerHour')}
            value={form.costPerHour}
            onChange={(e) => setForm({ ...form, costPerHour: e.target.value })}
          />
          <div style={{ display: 'flex', gap: '6px' }}>
            {editingId && <button type="button" className="btn btn-outline" onClick={reset}>{t('common.cancel')}</button>}
            <button type="submit" className="btn btn-primary">{editingId ? t('laborRates.update') : t('laborRates.add')}</button>
          </div>
        </form>

        <div className="pc-table-wrap">
          <table className="pc-table" style={{ fontSize: '0.85rem' }}>
            <thead>
              <tr>
                <th>{t('laborRates.code')}</th>
                <th>{t('laborRates.name')}</th>
                <th>{t('laborRates.costPerHour')}</th>
                <th>{t('common.status')}</th>
                <th></th>
              </tr>
            </thead>
            <tbody>
              {loading && <tr><td colSpan={5}>{t('common.loading')}…</td></tr>}
              {!loading && rates.length === 0 && <tr><td colSpan={5} className="text-muted">{t('laborRates.noRates')}</td></tr>}
              {rates.map((r) => (
                <tr key={r.id} style={{ opacity: r.isActive ? 1 : 0.5 }}>
                  <td style={{ fontFamily: 'monospace', fontWeight: 600 }}>{r.code}</td>
                  <td>{r.name}</td>
                  <td className="font-mono">{r.costPerHour.toFixed(2)}</td>
                  <td>
                    <button type="button" className={`btn btn-sm ${r.isActive ? 'btn-primary' : 'btn-outline'}`} onClick={() => toggle(r)}>
                      {r.isActive ? t('laborRates.active') : t('laborRates.disabled')}
                    </button>
                  </td>
                  <td style={{ display: 'flex', gap: '4px' }}>
                    <button type="button" className="btn btn-ghost btn-sm" onClick={() => edit(r)} title={t('common.edit')}>✏️</button>
                    <button type="button" className="btn btn-ghost btn-sm" onClick={() => remove(r)} title={t('common.delete')}>🗑️</button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        <p className="text-muted" style={{ fontSize: '0.72rem', marginTop: '10px' }}>
          {t('laborRates.defaultRateTip')}
        </p>
      </div>
    </div>
  );
}
