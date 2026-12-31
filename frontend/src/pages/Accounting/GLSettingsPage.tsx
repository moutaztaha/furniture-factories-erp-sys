import React, { useEffect, useState } from 'react';
import toast from 'react-hot-toast';
import { accountingApi, GlSettings } from '../../api/accounting';
import './AccountingStyles.css';

export const GLSettingsPage: React.FC = () => {
  const [settings, setSettings] = useState<GlSettings | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [seeding, setSeeding] = useState(false);

  const load = async () => {
    try {
      const data = await accountingApi.getGlSettings();
      setSettings(data);
    } catch (err: any) {
      toast.error(err.response?.data?.message || 'Failed to load GL settings');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => { load(); }, []);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!settings) return;
    setSaving(true);
    try {
      const updated = await accountingApi.updateGlSettings(settings);
      setSettings(updated);
      toast.success('GL settings saved');
    } catch (err: any) {
      toast.error(err.response?.data?.message || 'Failed to save');
    } finally {
      setSaving(false);
    }
  };

  const handleSeedCoa = async () => {
    setSeeding(true);
    try {
      const result = await accountingApi.seedCoa();
      toast.success(`COA seeded: ${result.created} created, ${result.skipped} already existed`);
    } catch (err: any) {
      toast.error(err.response?.data?.message || 'Failed to seed COA');
    } finally {
      setSeeding(false);
    }
  };

  const update = (field: keyof GlSettings, value: any) => {
    if (!settings) return;
    setSettings({ ...settings, [field]: value });
  };

  if (loading) return <div className="loading-state">Loading settings...</div>;
  if (!settings) return <div className="loading-state">No settings found.</div>;

  const accountFields: { key: keyof GlSettings; label: string }[] = [
    { key: 'arAccountCode', label: 'Accounts Receivable (AR)' },
    { key: 'apAccountCode', label: 'Accounts Payable (AP)' },
    { key: 'cashAccountCode', label: 'Cash' },
    { key: 'bankAccountCode', label: 'Bank' },
    { key: 'inventoryAccountCode', label: 'Inventory' },
    { key: 'wipAccountCode', label: 'Work in Process (WIP)' },
    { key: 'cogsAccountCode', label: 'Cost of Goods Sold' },
    { key: 'salesRevenueCode', label: 'Sales Revenue' },
    { key: 'outputVatCode', label: 'Output VAT Payable' },
    { key: 'inputVatCode', label: 'Input VAT Recoverable' },
    { key: 'inventoryVarianceCode', label: 'Inventory Variance' },
    { key: 'openingBalanceEquityCode', label: 'Opening Balance Equity' },
  ];

  return (
    <div className="accounting-page glass-panel">
      <div className="page-header">
        <div>
          <h1 className="page-title">General Ledger Settings</h1>
          <p className="page-subtitle">Configure WIP mode, VAT rate, approval thresholds, and default account mappings</p>
        </div>
        <button className="btn btn-outline" onClick={handleSeedCoa} disabled={seeding}>
          {seeding ? 'Seeding…' : '🌱 Seed Chart of Accounts'}
        </button>
      </div>

      <form onSubmit={handleSave} style={{ marginTop: '24px' }}>
        {/* Feature Toggles */}
        <div style={{ background: 'var(--bg-primary)', border: '1px solid var(--border-color)', borderRadius: '12px', padding: '20px', marginBottom: '20px' }}>
          <h3 style={{ margin: '0 0 16px 0', fontSize: '1rem' }}>Feature Toggles</h3>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(280px, 1fr))', gap: '16px' }}>
            <div className="form-group">
              <label>WIP Mode</label>
              <select className="form-control" value={settings.wipMode} onChange={e => update('wipMode', e.target.value)}>
                <option value="WIP">WIP — Material issues go to Work-in-Process, transfer to COGS on order completion</option>
                <option value="DIRECT_COGS">Direct COGS — Material issues go straight to Cost of Goods Sold</option>
              </select>
            </div>
            <div className="form-group">
              <label>Default VAT Rate (%)</label>
              <input type="number" className="form-control" step="0.01" min="0" max="100" value={settings.defaultVatRate} onChange={e => update('defaultVatRate', parseFloat(e.target.value) || 0)} />
            </div>
            <div className="form-group">
              <label>Expense Approval Threshold (SAR)</label>
              <input type="number" className="form-control" step="1" min="0" value={settings.expenseApprovalThreshold} onChange={e => update('expenseApprovalThreshold', parseFloat(e.target.value) || 0)} />
              <small style={{ color: 'var(--text-secondary)' }}>Expenses above this amount require manager approval</small>
            </div>
          </div>
        </div>

        {/* Account Mappings */}
        <div style={{ background: 'var(--bg-primary)', border: '1px solid var(--border-color)', borderRadius: '12px', padding: '20px', marginBottom: '20px' }}>
          <h3 style={{ margin: '0 0 16px 0', fontSize: '1rem' }}>Default Account Codes</h3>
          <p style={{ color: 'var(--text-secondary)', fontSize: '0.85rem', marginBottom: '16px' }}>
            Map each accounting function to a COA code. These are used when auto-posting journal entries.
          </p>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(280px, 1fr))', gap: '16px' }}>
            {accountFields.map(f => (
              <div className="form-group" key={f.key}>
                <label>{f.label}</label>
                <input
                  type="text"
                  className="form-control font-mono"
                  placeholder="e.g. 1100"
                  value={(settings as any)[f.key] || ''}
                  onChange={e => update(f.key, e.target.value || null)}
                />
              </div>
            ))}
          </div>
        </div>

        <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '12px' }}>
          <button type="button" className="btn btn-outline" onClick={load}>Reset</button>
          <button type="submit" className="btn btn-primary" disabled={saving}>{saving ? 'Saving…' : 'Save Settings'}</button>
        </div>
      </form>
    </div>
  );
};
