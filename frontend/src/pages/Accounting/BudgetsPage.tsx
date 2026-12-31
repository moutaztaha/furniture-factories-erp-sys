import { useState, useEffect } from 'react';
import { budgetsApi, Budget, BudgetVsActual } from '../../api/budgets';
import { accountingApi, AccountingAccount } from '../../api/accounting';
import toast from 'react-hot-toast';

function formatSAR(amount: number) {
  return new Intl.NumberFormat('en-SA', { style: 'currency', currency: 'SAR', minimumFractionDigits: 2 }).format(amount);
}

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

export function BudgetsPage() {
  const [budgets, setBudgets] = useState<Budget[]>([]);
  const [accounts, setAccounts] = useState<AccountingAccount[]>([]);
  const [loading, setLoading] = useState(true);
  const [showCreate, setShowCreate] = useState(false);
  const [showVsActual, setShowVsActual] = useState(false);
  const [vsActualData, setVsActualData] = useState<BudgetVsActual | null>(null);
  const [selectedBudget, setSelectedBudget] = useState<Budget | null>(null);

  // Create form
  const [form, setForm] = useState({ name: '', fiscalYear: new Date().getFullYear() });
  const [gridLines, setGridLines] = useState<Array<{ accountId: string; months: number[] }>>([]);
  const [saving, setSaving] = useState(false);

  useEffect(() => { loadData(); }, []);

  const loadData = async () => {
    try {
      const [b, a] = await Promise.all([budgetsApi.findAll(), accountingApi.getAccounts()]);
      setBudgets(b);
      setAccounts(a.filter(acc => acc.type === 'EXPENSE' || acc.type === 'REVENUE'));
    } catch { toast.error('Failed to load budgets'); }
    setLoading(false);
  };

  const handleCreate = async () => {
    if (!form.name) { toast.error('Name is required'); return; }
    setSaving(true);
    try {
      const lines = gridLines.flatMap(gl =>
        gl.months.map((amount, idx) => ({
          accountId: gl.accountId,
          month: idx + 1,
          amount,
        })).filter(l => l.amount > 0)
      );
      await budgetsApi.create({ name: form.name, fiscalYear: form.fiscalYear, lines });
      toast.success('Budget created');
      setShowCreate(false);
      setForm({ name: '', fiscalYear: new Date().getFullYear() });
      setGridLines([]);
      loadData();
    } catch (e: any) { toast.error(e?.response?.data?.message || 'Failed to create budget'); }
    setSaving(false);
  };

  const handleApprove = async (id: string) => {
    try {
      await budgetsApi.approve(id);
      toast.success('Budget approved');
      loadData();
    } catch (e: any) { toast.error(e?.response?.data?.message || 'Failed'); }
  };

  const handleViewVsActual = async (budget: Budget) => {
    try {
      const data = await budgetsApi.vsActual(budget.id);
      setVsActualData(data);
      setSelectedBudget(budget);
      setShowVsActual(true);
    } catch { toast.error('Failed to load comparison'); }
  };

  const addGridRow = () => {
    setGridLines([...gridLines, { accountId: accounts[0]?.id || '', months: Array(12).fill(0) }]);
  };

  if (loading) return <div className="page-loader">Loading...</div>;

  return (
    <div className="page-container">
      <div className="page-header">
        <h1>Budgets</h1>
        <button className="btn btn-primary" onClick={() => setShowCreate(true)}>+ Create Budget</button>
      </div>

      <div className="glass-card" style={{ overflowX: 'auto' }}>
        <table className="data-table">
          <thead>
            <tr>
              <th>Name</th>
              <th>Fiscal Year</th>
              <th>Status</th>
              <th>Lines</th>
              <th>Actions</th>
            </tr>
          </thead>
          <tbody>
            {budgets.map(b => (
              <tr key={b.id}>
                <td>{b.name}</td>
                <td>{b.fiscalYear}</td>
                <td><span className={`badge ${b.status === 'APPROVED' ? 'badge-success' : 'badge-warning'}`}>{b.status}</span></td>
                <td>{b.lines.length}</td>
                <td style={{ display: 'flex', gap: '0.5rem' }}>
                  <button className="btn btn-sm" onClick={() => handleViewVsActual(b)}>vs Actual</button>
                  {b.status === 'DRAFT' && (
                    <button className="btn btn-sm btn-primary" onClick={() => handleApprove(b.id)}>Approve</button>
                  )}
                </td>
              </tr>
            ))}
            {budgets.length === 0 && <tr><td colSpan={5} style={{ textAlign: 'center', color: 'var(--text-muted)' }}>No budgets yet</td></tr>}
          </tbody>
        </table>
      </div>

      {/* Create Modal */}
      {showCreate && (
        <div className="modal-overlay" onClick={() => setShowCreate(false)}>
          <div className="modal-content" onClick={e => e.stopPropagation()} style={{ maxWidth: '900px', width: '95%' }}>
            <h2>Create Budget</h2>
            <div style={{ display: 'flex', gap: '1rem', marginBottom: '1rem' }}>
              <input className="input" placeholder="Budget Name" value={form.name} onChange={e => setForm({ ...form, name: e.target.value })} />
              <input className="input" type="number" placeholder="Fiscal Year" value={form.fiscalYear} onChange={e => setForm({ ...form, fiscalYear: parseInt(e.target.value) })} style={{ width: '120px' }} />
            </div>

            <div style={{ marginBottom: '1rem' }}>
              <button className="btn btn-sm" onClick={addGridRow}>+ Add Account Row</button>
            </div>

            {gridLines.length > 0 && (
              <div style={{ overflowX: 'auto', maxHeight: '400px' }}>
                <table className="data-table" style={{ fontSize: '0.8rem' }}>
                  <thead>
                    <tr>
                      <th>Account</th>
                      {MONTHS.map(m => <th key={m}>{m}</th>)}
                      <th></th>
                    </tr>
                  </thead>
                  <tbody>
                    {gridLines.map((row, ri) => (
                      <tr key={ri}>
                        <td>
                          <select className="input" value={row.accountId} onChange={e => {
                            const updated = [...gridLines];
                            updated[ri].accountId = e.target.value;
                            setGridLines(updated);
                          }} style={{ minWidth: '150px' }}>
                            {accounts.map(a => <option key={a.id} value={a.id}>{a.code} - {a.name}</option>)}
                          </select>
                        </td>
                        {row.months.map((val, mi) => (
                          <td key={mi}>
                            <input className="input" type="number" value={val || ''} onChange={e => {
                              const updated = [...gridLines];
                              updated[ri].months[mi] = parseFloat(e.target.value) || 0;
                              setGridLines(updated);
                            }} style={{ width: '70px' }} />
                          </td>
                        ))}
                        <td>
                          <button className="btn btn-sm" onClick={() => setGridLines(gridLines.filter((_, i) => i !== ri))}>×</button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}

            <div style={{ display: 'flex', gap: '1rem', marginTop: '1rem', justifyContent: 'flex-end' }}>
              <button className="btn" onClick={() => setShowCreate(false)}>Cancel</button>
              <button className="btn btn-primary" onClick={handleCreate} disabled={saving}>{saving ? 'Saving...' : 'Create'}</button>
            </div>
          </div>
        </div>
      )}

      {/* Vs Actual Modal */}
      {showVsActual && vsActualData && (
        <div className="modal-overlay" onClick={() => setShowVsActual(false)}>
          <div className="modal-content" onClick={e => e.stopPropagation()} style={{ maxWidth: '900px', width: '95%' }}>
            <h2>Budget vs Actual — {vsActualData.budget.name} ({vsActualData.budget.fiscalYear})</h2>

            <div style={{ display: 'flex', gap: '1rem', marginBottom: '1rem', flexWrap: 'wrap' }}>
              <div className="glass-card" style={{ padding: '1rem', flex: 1, minWidth: '150px' }}>
                <div style={{ color: 'var(--text-muted)', fontSize: '0.8rem' }}>Total Budgeted</div>
                <div style={{ fontSize: '1.2rem', fontWeight: 600 }}>{formatSAR(vsActualData.totals.budgeted)}</div>
              </div>
              <div className="glass-card" style={{ padding: '1rem', flex: 1, minWidth: '150px' }}>
                <div style={{ color: 'var(--text-muted)', fontSize: '0.8rem' }}>Total Actual</div>
                <div style={{ fontSize: '1.2rem', fontWeight: 600 }}>{formatSAR(vsActualData.totals.actual)}</div>
              </div>
              <div className="glass-card" style={{ padding: '1rem', flex: 1, minWidth: '150px' }}>
                <div style={{ color: 'var(--text-muted)', fontSize: '0.8rem' }}>Variance</div>
                <div style={{ fontSize: '1.2rem', fontWeight: 600, color: vsActualData.totals.variance < 0 ? '#ef4444' : '#22c55e' }}>
                  {formatSAR(vsActualData.totals.variance)}
                </div>
              </div>
              <div className="glass-card" style={{ padding: '1rem', flex: 1, minWidth: '150px' }}>
                <div style={{ color: 'var(--text-muted)', fontSize: '0.8rem' }}>% Used</div>
                <div style={{ fontSize: '1.2rem', fontWeight: 600, color: vsActualData.totals.percentUsed > 100 ? '#ef4444' : 'var(--text-primary)' }}>
                  {vsActualData.totals.percentUsed}%
                </div>
              </div>
            </div>

            <div style={{ overflowX: 'auto', maxHeight: '400px' }}>
              <table className="data-table">
                <thead>
                  <tr>
                    <th>Account</th>
                    <th>Month</th>
                    <th>Budgeted</th>
                    <th>Actual</th>
                    <th>Variance</th>
                    <th>% Used</th>
                  </tr>
                </thead>
                <tbody>
                  {vsActualData.lines.map((line, i) => (
                    <tr key={i} style={{ background: line.percentUsed > 100 ? 'rgba(239,68,68,0.1)' : undefined }}>
                      <td>{line.accountCode} — {line.accountName}</td>
                      <td>{MONTHS[line.month - 1]}</td>
                      <td>{formatSAR(line.budgeted)}</td>
                      <td>{formatSAR(line.actual)}</td>
                      <td style={{ color: line.variance < 0 ? '#ef4444' : '#22c55e' }}>{formatSAR(line.variance)}</td>
                      <td style={{ color: line.percentUsed > 100 ? '#ef4444' : 'var(--text-primary)', fontWeight: line.percentUsed > 100 ? 600 : 400 }}>
                        {line.percentUsed}%
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <div style={{ marginTop: '1rem', textAlign: 'right' }}>
              <button className="btn" onClick={() => setShowVsActual(false)}>Close</button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
