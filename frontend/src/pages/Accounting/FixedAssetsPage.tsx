import { useState, useEffect } from 'react';
import { fixedAssetsApi, FixedAsset, DepreciationRun, DepreciationScheduleEntry } from '../../api/fixedAssets';
import { accountingApi, AccountingAccount } from '../../api/accounting';
import toast from 'react-hot-toast';

const CATEGORIES = ['ALL', 'MACHINERY', 'VEHICLES', 'FURNITURE', 'IT_EQUIPMENT', 'BUILDING'] as const;
const STATUSES = ['ALL', 'ACTIVE', 'FULLY_DEPRECIATED', 'DISPOSED'] as const;

const categoryLabels: Record<string, string> = {
  ALL: 'All',
  MACHINERY: 'Machinery',
  VEHICLES: 'Vehicles',
  FURNITURE: 'Furniture',
  IT_EQUIPMENT: 'IT Equipment',
  BUILDING: 'Building',
};

const statusBadge: Record<string, string> = {
  ACTIVE: 'badge-success',
  FULLY_DEPRECIATED: 'badge-warning',
  DISPOSED: 'badge-muted',
};

function formatSAR(amount: number) {
  return new Intl.NumberFormat('en-SA', { style: 'currency', currency: 'SAR', minimumFractionDigits: 2 }).format(amount);
}

export function FixedAssetsPage() {
  const [assets, setAssets] = useState<FixedAsset[]>([]);
  const [accounts, setAccounts] = useState<AccountingAccount[]>([]);
  const [depRuns, setDepRuns] = useState<DepreciationRun[]>([]);
  const [loading, setLoading] = useState(true);
  const [category, setCategory] = useState('ALL');
  const [statusFilter, setStatusFilter] = useState('ALL');
  const [showCreateModal, setShowCreateModal] = useState(false);
  const [showDepModal, setShowDepModal] = useState(false);
  const [showDisposeModal, setShowDisposeModal] = useState(false);
  const [showScheduleModal, setShowScheduleModal] = useState(false);
  const [showRunsModal, setShowRunsModal] = useState(false);
  const [selectedAsset, setSelectedAsset] = useState<FixedAsset | null>(null);
  const [schedule, setSchedule] = useState<DepreciationScheduleEntry[]>([]);
  const [saving, setSaving] = useState(false);

  // Create form
  const [form, setForm] = useState({
    assetCode: '',
    name: '',
    nameAr: '',
    category: 'MACHINERY',
    acquisitionDate: new Date().toISOString().slice(0, 10),
    acquisitionCost: '',
    residualValue: '0',
    usefulLifeMonths: '60',
    glAssetAccountId: '',
    glDepExpAccountId: '',
    glAccumDepAccountId: '',
    notes: '',
  });

  // Depreciation run form
  const [depMonth, setDepMonth] = useState(() => {
    const d = new Date();
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
  });

  // Dispose form
  const [disposeForm, setDisposeForm] = useState({
    disposalDate: new Date().toISOString().slice(0, 10),
    disposalAmount: '',
  });

  useEffect(() => {
    loadData();
  }, [category, statusFilter]);

  const loadData = async () => {
    try {
      const [assetData, accountData] = await Promise.all([
        fixedAssetsApi.findAll(
          category === 'ALL' ? undefined : category,
          statusFilter === 'ALL' ? undefined : statusFilter,
        ),
        accountingApi.getAccounts(),
      ]);
      setAssets(assetData);
      setAccounts(accountData);
    } catch (err: any) {
      toast.error('Failed to load fixed assets');
    } finally {
      setLoading(false);
    }
  };

  const loadDepRuns = async () => {
    try {
      const runs = await fixedAssetsApi.getDepreciationRuns();
      setDepRuns(runs);
      setShowRunsModal(true);
    } catch {
      toast.error('Failed to load depreciation runs');
    }
  };

  const handleCreate = async () => {
    if (!form.assetCode.trim() || !form.name.trim() || !form.acquisitionCost) {
      toast.error('Asset code, name, and acquisition cost are required');
      return;
    }
    if (!form.glAssetAccountId || !form.glDepExpAccountId || !form.glAccumDepAccountId) {
      toast.error('All GL accounts must be selected');
      return;
    }
    setSaving(true);
    try {
      await fixedAssetsApi.create({
        assetCode: form.assetCode.trim(),
        name: form.name.trim(),
        nameAr: form.nameAr.trim() || undefined,
        category: form.category,
        acquisitionDate: form.acquisitionDate,
        acquisitionCost: parseFloat(form.acquisitionCost),
        residualValue: parseFloat(form.residualValue) || 0,
        usefulLifeMonths: parseInt(form.usefulLifeMonths) || 60,
        glAssetAccountId: form.glAssetAccountId,
        glDepExpAccountId: form.glDepExpAccountId,
        glAccumDepAccountId: form.glAccumDepAccountId,
        notes: form.notes.trim() || undefined,
      } as any);
      toast.success('Asset created');
      setShowCreateModal(false);
      resetForm();
      loadData();
    } catch (err: any) {
      toast.error(err?.response?.data?.message || 'Failed to create asset');
    } finally {
      setSaving(false);
    }
  };

  const handleRunDepreciation = async () => {
    if (!depMonth) {
      toast.error('Select a month');
      return;
    }
    setSaving(true);
    try {
      const run = await fixedAssetsApi.runDepreciation(depMonth);
      toast.success(`Depreciation run complete: ${run.assetCount} assets, ${formatSAR(run.totalAmount)}`);
      setShowDepModal(false);
      loadData();
    } catch (err: any) {
      toast.error(err?.response?.data?.message || 'Failed to run depreciation');
    } finally {
      setSaving(false);
    }
  };

  const handleDispose = async () => {
    if (!selectedAsset || !disposeForm.disposalAmount) {
      toast.error('Disposal amount is required');
      return;
    }
    setSaving(true);
    try {
      await fixedAssetsApi.dispose(selectedAsset.id, {
        disposalDate: disposeForm.disposalDate,
        disposalAmount: parseFloat(disposeForm.disposalAmount),
      });
      toast.success('Asset disposed');
      setShowDisposeModal(false);
      setSelectedAsset(null);
      loadData();
    } catch (err: any) {
      toast.error(err?.response?.data?.message || 'Failed to dispose asset');
    } finally {
      setSaving(false);
    }
  };

  const viewSchedule = async (asset: FixedAsset) => {
    try {
      const data = await fixedAssetsApi.getSchedule(asset.id);
      setSchedule(data);
      setSelectedAsset(asset);
      setShowScheduleModal(true);
    } catch {
      toast.error('Failed to load schedule');
    }
  };

  const openDispose = (asset: FixedAsset) => {
    setSelectedAsset(asset);
    setDisposeForm({ disposalDate: new Date().toISOString().slice(0, 10), disposalAmount: '' });
    setShowDisposeModal(true);
  };

  const resetForm = () => {
    setForm({
      assetCode: '',
      name: '',
      nameAr: '',
      category: 'MACHINERY',
      acquisitionDate: new Date().toISOString().slice(0, 10),
      acquisitionCost: '',
      residualValue: '0',
      usefulLifeMonths: '60',
      glAssetAccountId: '',
      glDepExpAccountId: '',
      glAccumDepAccountId: '',
      notes: '',
    });
  };

  // Summary cards
  const totalAssets = assets.length;
  const totalNBV = assets.reduce((s, a) => s + a.netBookValue, 0);
  const totalCost = assets.reduce((s, a) => s + a.acquisitionCost, 0);
  const monthlyDep = assets
    .filter(a => a.status === 'ACTIVE')
    .reduce((s, a) => s + (a.acquisitionCost - a.residualValue) / a.usefulLifeMonths, 0);

  if (loading) {
    return <div style={{ padding: '2rem', textAlign: 'center' }}>Loading...</div>;
  }

  return (
    <div className="animate-fade-in" style={{ padding: '1.5rem' }}>
      {/* Header */}
      <div className="page-header" style={{ marginBottom: '1.5rem', display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '0.75rem' }}>
        <h1>Fixed Assets Register</h1>
        <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap' }}>
          <button className="btn btn-ghost" onClick={loadDepRuns}>Dep. Runs History</button>
          <button className="btn btn-ghost" onClick={() => setShowDepModal(true)}>Run Depreciation</button>
          <button className="btn btn-primary" onClick={() => { resetForm(); setShowCreateModal(true); }}>+ New Asset</button>
        </div>
      </div>

      {/* Summary Cards */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))', gap: '1rem', marginBottom: '1.5rem' }}>
        <div className="glass-card" style={{ padding: '1rem', textAlign: 'center' }}>
          <div style={{ fontSize: '0.75rem', color: 'var(--text-muted)', textTransform: 'uppercase' }}>Total Assets</div>
          <div style={{ fontSize: '1.5rem', fontWeight: 700 }}>{totalAssets}</div>
        </div>
        <div className="glass-card" style={{ padding: '1rem', textAlign: 'center' }}>
          <div style={{ fontSize: '0.75rem', color: 'var(--text-muted)', textTransform: 'uppercase' }}>Total Cost</div>
          <div style={{ fontSize: '1.5rem', fontWeight: 700 }}>{formatSAR(totalCost)}</div>
        </div>
        <div className="glass-card" style={{ padding: '1rem', textAlign: 'center' }}>
          <div style={{ fontSize: '0.75rem', color: 'var(--text-muted)', textTransform: 'uppercase' }}>Net Book Value</div>
          <div style={{ fontSize: '1.5rem', fontWeight: 700 }}>{formatSAR(totalNBV)}</div>
        </div>
        <div className="glass-card" style={{ padding: '1rem', textAlign: 'center' }}>
          <div style={{ fontSize: '0.75rem', color: 'var(--text-muted)', textTransform: 'uppercase' }}>Monthly Depreciation</div>
          <div style={{ fontSize: '1.5rem', fontWeight: 700 }}>{formatSAR(monthlyDep)}</div>
        </div>
      </div>

      {/* Category Filter Tabs */}
      <div style={{ display: 'flex', gap: '0.25rem', marginBottom: '1rem', flexWrap: 'wrap' }}>
        {CATEGORIES.map(cat => (
          <button
            key={cat}
            className={`btn btn-sm ${category === cat ? 'btn-primary' : 'btn-ghost'}`}
            onClick={() => setCategory(cat)}
          >
            {categoryLabels[cat]}
          </button>
        ))}
        <div style={{ marginLeft: 'auto' }}>
          <select className="input" style={{ fontSize: '0.875rem', padding: '0.25rem 0.5rem' }} value={statusFilter} onChange={e => setStatusFilter(e.target.value)}>
            {STATUSES.map(s => (
              <option key={s} value={s}>{s === 'ALL' ? 'All Statuses' : s.replace('_', ' ')}</option>
            ))}
          </select>
        </div>
      </div>

      {/* Assets Table */}
      <div className="glass-card" style={{ overflow: 'auto' }}>
        <table className="data-table" style={{ width: '100%' }}>
          <thead>
            <tr>
              <th>Code</th>
              <th>Name</th>
              <th>Category</th>
              <th style={{ textAlign: 'right' }}>Acquisition Cost</th>
              <th style={{ textAlign: 'right' }}>Accum. Dep.</th>
              <th style={{ textAlign: 'right' }}>NBV</th>
              <th>Status</th>
              <th>Actions</th>
            </tr>
          </thead>
          <tbody>
            {assets.length === 0 ? (
              <tr>
                <td colSpan={8} style={{ textAlign: 'center', padding: '2rem', color: 'var(--text-muted)' }}>
                  No fixed assets found. Create one to get started.
                </td>
              </tr>
            ) : (
              assets.map(asset => (
                <tr key={asset.id}>
                  <td style={{ fontFamily: 'monospace', fontWeight: 600 }}>{asset.assetCode}</td>
                  <td>{asset.name}</td>
                  <td>{categoryLabels[asset.category] || asset.category}</td>
                  <td style={{ textAlign: 'right' }}>{formatSAR(asset.acquisitionCost)}</td>
                  <td style={{ textAlign: 'right' }}>{formatSAR(asset.accumulatedDep)}</td>
                  <td style={{ textAlign: 'right', fontWeight: 600 }}>{formatSAR(asset.netBookValue)}</td>
                  <td>
                    <span className={`badge ${statusBadge[asset.status] || 'badge-muted'}`}>
                      {asset.status.replace('_', ' ')}
                    </span>
                  </td>
                  <td>
                    <div style={{ display: 'flex', gap: '0.25rem' }}>
                      <button className="btn btn-ghost btn-sm" onClick={() => viewSchedule(asset)}>Schedule</button>
                      {asset.status === 'ACTIVE' && (
                        <button className="btn btn-ghost btn-sm" onClick={() => openDispose(asset)}>Dispose</button>
                      )}
                    </div>
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>

      {/* Create Asset Modal */}
      {showCreateModal && (
        <div className="modal-overlay" onClick={() => setShowCreateModal(false)}>
          <div className="modal-content glass-card" onClick={e => e.stopPropagation()} style={{ maxWidth: '600px', padding: '1.5rem', maxHeight: '90vh', overflow: 'auto' }}>
            <h2 style={{ marginBottom: '1rem' }}>New Fixed Asset</h2>
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '1rem' }}>
              <div>
                <label style={{ display: 'block', marginBottom: '0.25rem', fontSize: '0.875rem' }}>Asset Code *</label>
                <input className="input" value={form.assetCode} onChange={e => setForm({ ...form, assetCode: e.target.value })} placeholder="FA-001" />
              </div>
              <div>
                <label style={{ display: 'block', marginBottom: '0.25rem', fontSize: '0.875rem' }}>Category *</label>
                <select className="input" value={form.category} onChange={e => setForm({ ...form, category: e.target.value })}>
                  {CATEGORIES.filter(c => c !== 'ALL').map(c => (
                    <option key={c} value={c}>{categoryLabels[c]}</option>
                  ))}
                </select>
              </div>
              <div style={{ gridColumn: '1 / -1' }}>
                <label style={{ display: 'block', marginBottom: '0.25rem', fontSize: '0.875rem' }}>Name *</label>
                <input className="input" value={form.name} onChange={e => setForm({ ...form, name: e.target.value })} placeholder="CNC Router Machine" />
              </div>
              <div style={{ gridColumn: '1 / -1' }}>
                <label style={{ display: 'block', marginBottom: '0.25rem', fontSize: '0.875rem' }}>Name (Arabic)</label>
                <input className="input" value={form.nameAr} onChange={e => setForm({ ...form, nameAr: e.target.value })} placeholder="الاسم بالعربية" dir="rtl" />
              </div>
              <div>
                <label style={{ display: 'block', marginBottom: '0.25rem', fontSize: '0.875rem' }}>Acquisition Date *</label>
                <input className="input" type="date" value={form.acquisitionDate} onChange={e => setForm({ ...form, acquisitionDate: e.target.value })} />
              </div>
              <div>
                <label style={{ display: 'block', marginBottom: '0.25rem', fontSize: '0.875rem' }}>Acquisition Cost (SAR) *</label>
                <input className="input" type="number" step="0.01" value={form.acquisitionCost} onChange={e => setForm({ ...form, acquisitionCost: e.target.value })} placeholder="50000" />
              </div>
              <div>
                <label style={{ display: 'block', marginBottom: '0.25rem', fontSize: '0.875rem' }}>Residual Value (SAR)</label>
                <input className="input" type="number" step="0.01" value={form.residualValue} onChange={e => setForm({ ...form, residualValue: e.target.value })} placeholder="5000" />
              </div>
              <div>
                <label style={{ display: 'block', marginBottom: '0.25rem', fontSize: '0.875rem' }}>Useful Life (Months)</label>
                <input className="input" type="number" value={form.usefulLifeMonths} onChange={e => setForm({ ...form, usefulLifeMonths: e.target.value })} placeholder="60" />
              </div>
              <div>
                <label style={{ display: 'block', marginBottom: '0.25rem', fontSize: '0.875rem' }}>Fixed Asset Account *</label>
                <select className="input" value={form.glAssetAccountId} onChange={e => setForm({ ...form, glAssetAccountId: e.target.value })}>
                  <option value="">— Select —</option>
                  {accounts.filter(a => a.type === 'ASSET' && a.isActive).map(a => (
                    <option key={a.id} value={a.id}>{a.code} — {a.name}</option>
                  ))}
                </select>
              </div>
              <div>
                <label style={{ display: 'block', marginBottom: '0.25rem', fontSize: '0.875rem' }}>Depreciation Expense Account *</label>
                <select className="input" value={form.glDepExpAccountId} onChange={e => setForm({ ...form, glDepExpAccountId: e.target.value })}>
                  <option value="">— Select —</option>
                  {accounts.filter(a => a.type === 'EXPENSE' && a.isActive).map(a => (
                    <option key={a.id} value={a.id}>{a.code} — {a.name}</option>
                  ))}
                </select>
              </div>
              <div style={{ gridColumn: '1 / -1' }}>
                <label style={{ display: 'block', marginBottom: '0.25rem', fontSize: '0.875rem' }}>Accumulated Depreciation Account *</label>
                <select className="input" value={form.glAccumDepAccountId} onChange={e => setForm({ ...form, glAccumDepAccountId: e.target.value })}>
                  <option value="">— Select —</option>
                  {accounts.filter(a => a.isActive).map(a => (
                    <option key={a.id} value={a.id}>{a.code} — {a.name}</option>
                  ))}
                </select>
              </div>
              <div style={{ gridColumn: '1 / -1' }}>
                <label style={{ display: 'block', marginBottom: '0.25rem', fontSize: '0.875rem' }}>Notes</label>
                <textarea className="input" rows={2} value={form.notes} onChange={e => setForm({ ...form, notes: e.target.value })} placeholder="Optional notes..." />
              </div>
            </div>
            <div style={{ display: 'flex', gap: '0.75rem', justifyContent: 'flex-end', marginTop: '1rem' }}>
              <button className="btn btn-ghost" onClick={() => setShowCreateModal(false)}>Cancel</button>
              <button className="btn btn-primary" onClick={handleCreate} disabled={saving}>
                {saving ? 'Creating...' : 'Create Asset'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Run Depreciation Modal */}
      {showDepModal && (
        <div className="modal-overlay" onClick={() => setShowDepModal(false)}>
          <div className="modal-content glass-card" onClick={e => e.stopPropagation()} style={{ maxWidth: '400px', padding: '1.5rem' }}>
            <h2 style={{ marginBottom: '1rem' }}>Run Monthly Depreciation</h2>
            <p style={{ fontSize: '0.875rem', color: 'var(--text-muted)', marginBottom: '1rem' }}>
              This will calculate and post depreciation for all active assets for the selected month.
            </p>
            <div>
              <label style={{ display: 'block', marginBottom: '0.25rem', fontSize: '0.875rem' }}>Month *</label>
              <input className="input" type="month" value={depMonth} onChange={e => setDepMonth(e.target.value)} />
            </div>
            <div style={{ display: 'flex', gap: '0.75rem', justifyContent: 'flex-end', marginTop: '1.5rem' }}>
              <button className="btn btn-ghost" onClick={() => setShowDepModal(false)}>Cancel</button>
              <button className="btn btn-primary" onClick={handleRunDepreciation} disabled={saving}>
                {saving ? 'Running...' : 'Run Depreciation'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Dispose Asset Modal */}
      {showDisposeModal && selectedAsset && (
        <div className="modal-overlay" onClick={() => setShowDisposeModal(false)}>
          <div className="modal-content glass-card" onClick={e => e.stopPropagation()} style={{ maxWidth: '420px', padding: '1.5rem' }}>
            <h2 style={{ marginBottom: '1rem' }}>Dispose Asset</h2>
            <p style={{ fontSize: '0.875rem', color: 'var(--text-muted)', marginBottom: '0.5rem' }}>
              <strong>{selectedAsset.assetCode}</strong> — {selectedAsset.name}
            </p>
            <p style={{ fontSize: '0.875rem', marginBottom: '1rem' }}>
              Current NBV: <strong>{formatSAR(selectedAsset.netBookValue)}</strong>
            </p>
            <div style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
              <div>
                <label style={{ display: 'block', marginBottom: '0.25rem', fontSize: '0.875rem' }}>Disposal Date *</label>
                <input className="input" type="date" value={disposeForm.disposalDate} onChange={e => setDisposeForm({ ...disposeForm, disposalDate: e.target.value })} />
              </div>
              <div>
                <label style={{ display: 'block', marginBottom: '0.25rem', fontSize: '0.875rem' }}>Disposal Amount (SAR) *</label>
                <input className="input" type="number" step="0.01" value={disposeForm.disposalAmount} onChange={e => setDisposeForm({ ...disposeForm, disposalAmount: e.target.value })} placeholder="0.00" />
              </div>
            </div>
            <div style={{ display: 'flex', gap: '0.75rem', justifyContent: 'flex-end', marginTop: '1.5rem' }}>
              <button className="btn btn-ghost" onClick={() => setShowDisposeModal(false)}>Cancel</button>
              <button className="btn btn-primary" onClick={handleDispose} disabled={saving}>
                {saving ? 'Processing...' : 'Dispose'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Depreciation Schedule Modal */}
      {showScheduleModal && selectedAsset && (
        <div className="modal-overlay" onClick={() => setShowScheduleModal(false)}>
          <div className="modal-content glass-card" onClick={e => e.stopPropagation()} style={{ maxWidth: '700px', padding: '1.5rem', maxHeight: '80vh', overflow: 'auto' }}>
            <h2 style={{ marginBottom: '0.5rem' }}>Depreciation Schedule</h2>
            <p style={{ fontSize: '0.875rem', color: 'var(--text-muted)', marginBottom: '1rem' }}>
              {selectedAsset.assetCode} — {selectedAsset.name} | Cost: {formatSAR(selectedAsset.acquisitionCost)} | Residual: {formatSAR(selectedAsset.residualValue)} | Life: {selectedAsset.usefulLifeMonths} months
            </p>
            <table className="data-table" style={{ width: '100%', fontSize: '0.8rem' }}>
              <thead>
                <tr>
                  <th>Month</th>
                  <th style={{ textAlign: 'right' }}>Opening NBV</th>
                  <th style={{ textAlign: 'right' }}>Depreciation</th>
                  <th style={{ textAlign: 'right' }}>Accum. Dep.</th>
                  <th style={{ textAlign: 'right' }}>Closing NBV</th>
                </tr>
              </thead>
              <tbody>
                {schedule.map((row, i) => (
                  <tr key={i}>
                    <td>{row.month}</td>
                    <td style={{ textAlign: 'right' }}>{formatSAR(row.openingNBV)}</td>
                    <td style={{ textAlign: 'right' }}>{formatSAR(row.depreciation)}</td>
                    <td style={{ textAlign: 'right' }}>{formatSAR(row.accumulatedDep)}</td>
                    <td style={{ textAlign: 'right' }}>{formatSAR(row.closingNBV)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            <div style={{ display: 'flex', justifyContent: 'flex-end', marginTop: '1rem' }}>
              <button className="btn btn-ghost" onClick={() => setShowScheduleModal(false)}>Close</button>
            </div>
          </div>
        </div>
      )}

      {/* Depreciation Runs History Modal */}
      {showRunsModal && (
        <div className="modal-overlay" onClick={() => setShowRunsModal(false)}>
          <div className="modal-content glass-card" onClick={e => e.stopPropagation()} style={{ maxWidth: '600px', padding: '1.5rem', maxHeight: '80vh', overflow: 'auto' }}>
            <h2 style={{ marginBottom: '1rem' }}>Depreciation Runs History</h2>
            {depRuns.length === 0 ? (
              <p style={{ color: 'var(--text-muted)', textAlign: 'center', padding: '2rem' }}>No depreciation runs yet.</p>
            ) : (
              <table className="data-table" style={{ width: '100%' }}>
                <thead>
                  <tr>
                    <th>Month</th>
                    <th>Run Date</th>
                    <th style={{ textAlign: 'right' }}>Assets</th>
                    <th style={{ textAlign: 'right' }}>Total Amount</th>
                    <th>JE</th>
                  </tr>
                </thead>
                <tbody>
                  {depRuns.map(run => (
                    <tr key={run.id}>
                      <td style={{ fontWeight: 600 }}>{run.month}</td>
                      <td>{new Date(run.runDate).toLocaleDateString()}</td>
                      <td style={{ textAlign: 'right' }}>{run.assetCount}</td>
                      <td style={{ textAlign: 'right' }}>{formatSAR(run.totalAmount)}</td>
                      <td>{run.jeId ? '✓ Posted' : '—'}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
            <div style={{ display: 'flex', justifyContent: 'flex-end', marginTop: '1rem' }}>
              <button className="btn btn-ghost" onClick={() => setShowRunsModal(false)}>Close</button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
