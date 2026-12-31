import React, { useEffect, useState } from 'react';
import toast from 'react-hot-toast';
import { accountingApi, TrialBalance } from '../../api/accounting';
import './AccountingStyles.css';

function defaultFromDate() {
  const d = new Date();
  d.setDate(1);
  return d.toISOString().slice(0, 10);
}
function todayIso() {
  return new Date().toISOString().slice(0, 10);
}

export const TrialBalancePage: React.FC = () => {
  const [from, setFrom] = useState(defaultFromDate());
  const [to, setTo] = useState(todayIso());
  const [data, setData] = useState<TrialBalance | null>(null);
  const [loading, setLoading] = useState(false);

  const load = async () => {
    setLoading(true);
    try {
      const res = await accountingApi.trialBalance(from, to);
      setData(res);
    } catch (err: any) {
      toast.error(err.response?.data?.message || 'Failed to load trial balance');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => { load(); }, []);

  const exportCsv = () => {
    if (!data) return;
    const header = ['Code', 'Name', 'Type', 'Debit', 'Credit', 'Balance'];
    const rows = data.rows.map((r) => [r.accountCode, r.accountName, r.type, r.debit.toFixed(2), r.credit.toFixed(2), r.balance.toFixed(2)]);
    const csv = [header, ...rows, ['', 'TOTAL', '', data.totals.debit.toFixed(2), data.totals.credit.toFixed(2), '']]
      .map((row) => row.map((c) => `"${String(c).replace(/"/g, '""')}"`).join(','))
      .join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8' });
    const url = window.URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `trial-balance_${from}_${to}.csv`;
    link.click();
    link.remove();
  };

  return (
    <div className="accounting-page glass-panel">
      <div className="page-header">
        <div>
          <h1 className="page-title">Trial Balance</h1>
          <p className="page-subtitle">Debit/credit totals for every account in the selected range</p>
        </div>
        <div style={{ display: 'flex', gap: '8px', alignItems: 'flex-end' }}>
          <label style={{ display: 'flex', flexDirection: 'column', gap: '4px', fontSize: '0.8rem' }}>
            From
            <input className="form-control" type="date" value={from} onChange={(e) => setFrom(e.target.value)} />
          </label>
          <label style={{ display: 'flex', flexDirection: 'column', gap: '4px', fontSize: '0.8rem' }}>
            To
            <input className="form-control" type="date" value={to} onChange={(e) => setTo(e.target.value)} />
          </label>
          <button className="btn btn-primary" onClick={load} disabled={loading}>{loading ? '…' : 'Refresh'}</button>
          <button className="btn btn-outline" onClick={exportCsv} disabled={!data}>Export CSV</button>
        </div>
      </div>

      <div className="table-container">
        <table className="data-table">
          <thead>
            <tr>
              <th>Code</th>
              <th>Account</th>
              <th>Type</th>
              <th style={{ textAlign: 'right' }}>Debit</th>
              <th style={{ textAlign: 'right' }}>Credit</th>
              <th style={{ textAlign: 'right' }}>Balance</th>
            </tr>
          </thead>
          <tbody>
            {data?.rows.map((r) => (
              <tr key={r.accountCode}>
                <td className="font-mono">{r.accountCode}</td>
                <td>{r.accountName}</td>
                <td><span className={`badge badge-${r.type.toLowerCase()}`}>{r.type}</span></td>
                <td style={{ textAlign: 'right', fontFamily: 'monospace' }}>{r.debit > 0 ? r.debit.toFixed(2) : ''}</td>
                <td style={{ textAlign: 'right', fontFamily: 'monospace' }}>{r.credit > 0 ? r.credit.toFixed(2) : ''}</td>
                <td style={{ textAlign: 'right', fontFamily: 'monospace', fontWeight: 600 }}>{r.balance.toFixed(2)}</td>
              </tr>
            ))}
            {!data?.rows.length && !loading && (
              <tr><td colSpan={6} className="empty-state">No movement in this period.</td></tr>
            )}
          </tbody>
          {data && (
            <tfoot>
              <tr style={{ fontWeight: 700 }}>
                <td colSpan={3}>Total</td>
                <td style={{ textAlign: 'right', fontFamily: 'monospace' }}>{data.totals.debit.toFixed(2)}</td>
                <td style={{ textAlign: 'right', fontFamily: 'monospace' }}>{data.totals.credit.toFixed(2)}</td>
                <td style={{ textAlign: 'right' }}>
                  <span className={`badge ${data.totals.balanced ? 'badge-success' : 'badge-neutral'}`}>
                    {data.totals.balanced ? 'Balanced' : `Off by ${(data.totals.debit - data.totals.credit).toFixed(2)}`}
                  </span>
                </td>
              </tr>
            </tfoot>
          )}
        </table>
      </div>
    </div>
  );
};
