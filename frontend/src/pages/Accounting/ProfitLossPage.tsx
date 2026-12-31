import React, { useEffect, useState } from 'react';
import toast from 'react-hot-toast';
import { accountingApi, ProfitLoss } from '../../api/accounting';
import './AccountingStyles.css';

function defaultFromDate() {
  const d = new Date();
  d.setMonth(0, 1); // Jan 1 of current year
  return d.toISOString().slice(0, 10);
}
function todayIso() {
  return new Date().toISOString().slice(0, 10);
}

export const ProfitLossPage: React.FC = () => {
  const [from, setFrom] = useState(defaultFromDate());
  const [to, setTo] = useState(todayIso());
  const [data, setData] = useState<ProfitLoss | null>(null);
  const [loading, setLoading] = useState(false);

  const load = async () => {
    setLoading(true);
    try {
      const res = await accountingApi.profitLoss(from, to);
      setData(res);
    } catch (err: any) {
      toast.error(err.response?.data?.message || 'Failed to load P&L');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => { load(); }, []);

  const exportCsv = () => {
    if (!data) return;
    const header = ['Code', 'Account', 'Type', 'Amount'];
    const rows: string[][] = [];
    rows.push(['', '--- REVENUE ---', '', '']);
    data.revenue.rows.forEach(r => rows.push([r.accountCode, r.accountName, r.type, r.credit.toFixed(2)]));
    rows.push(['', 'Total Revenue', '', data.revenue.total.toFixed(2)]);
    rows.push(['', '', '', '']);
    rows.push(['', '--- EXPENSES ---', '', '']);
    data.expenses.rows.forEach(r => rows.push([r.accountCode, r.accountName, r.type, r.debit.toFixed(2)]));
    rows.push(['', 'Total Expenses', '', data.expenses.total.toFixed(2)]);
    rows.push(['', '', '', '']);
    rows.push(['', 'NET INCOME', '', data.netIncome.toFixed(2)]);

    const csv = [header, ...rows]
      .map(row => row.map(c => `"${String(c).replace(/"/g, '""')}"`).join(','))
      .join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8' });
    const url = window.URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `profit-loss_${from}_${to}.csv`;
    link.click();
    link.remove();
  };

  return (
    <div className="accounting-page glass-panel">
      <div className="page-header">
        <div>
          <h1 className="page-title">Profit & Loss</h1>
          <p className="page-subtitle">Revenue minus expenses for the selected period</p>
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

      {data && (
        <div style={{ marginTop: '24px', display: 'flex', gap: '16px', flexWrap: 'wrap' }}>
          <div className="summary-card" style={{ flex: 1, minWidth: '200px', background: 'var(--bg-primary)', border: '1px solid var(--border-color)', borderRadius: '12px', padding: '20px' }}>
            <div style={{ fontSize: '0.8rem', color: 'var(--text-secondary)', textTransform: 'uppercase', letterSpacing: '0.05em' }}>Total Revenue</div>
            <div style={{ fontSize: '1.5rem', fontWeight: 700, color: '#059669', fontFamily: 'monospace' }}>SAR {data.revenue.total.toFixed(2)}</div>
          </div>
          <div className="summary-card" style={{ flex: 1, minWidth: '200px', background: 'var(--bg-primary)', border: '1px solid var(--border-color)', borderRadius: '12px', padding: '20px' }}>
            <div style={{ fontSize: '0.8rem', color: 'var(--text-secondary)', textTransform: 'uppercase', letterSpacing: '0.05em' }}>Total Expenses</div>
            <div style={{ fontSize: '1.5rem', fontWeight: 700, color: '#dc2626', fontFamily: 'monospace' }}>SAR {data.expenses.total.toFixed(2)}</div>
          </div>
          <div className="summary-card" style={{ flex: 1, minWidth: '200px', background: 'var(--bg-primary)', border: '1px solid var(--border-color)', borderRadius: '12px', padding: '20px' }}>
            <div style={{ fontSize: '0.8rem', color: 'var(--text-secondary)', textTransform: 'uppercase', letterSpacing: '0.05em' }}>Net Income</div>
            <div style={{ fontSize: '1.5rem', fontWeight: 700, color: data.netIncome >= 0 ? '#059669' : '#dc2626', fontFamily: 'monospace' }}>SAR {data.netIncome.toFixed(2)}</div>
          </div>
        </div>
      )}

      {/* Revenue Section */}
      <div className="table-container">
        <table className="data-table">
          <thead>
            <tr>
              <th colSpan={3} style={{ background: '#d1fae5', color: '#065f46', fontSize: '0.9rem' }}>Revenue</th>
            </tr>
            <tr>
              <th>Code</th>
              <th>Account</th>
              <th style={{ textAlign: 'right' }}>Amount</th>
            </tr>
          </thead>
          <tbody>
            {data?.revenue.rows.map(r => (
              <tr key={r.accountCode}>
                <td className="font-mono">{r.accountCode}</td>
                <td>{r.accountName}</td>
                <td style={{ textAlign: 'right', fontFamily: 'monospace' }}>{r.credit.toFixed(2)}</td>
              </tr>
            ))}
            {!data?.revenue.rows.length && !loading && (
              <tr><td colSpan={3} className="empty-state">No revenue in this period.</td></tr>
            )}
          </tbody>
          {data && (
            <tfoot>
              <tr style={{ fontWeight: 700 }}>
                <td colSpan={2}>Total Revenue</td>
                <td style={{ textAlign: 'right', fontFamily: 'monospace' }}>{data.revenue.total.toFixed(2)}</td>
              </tr>
            </tfoot>
          )}
        </table>
      </div>

      {/* Expenses Section */}
      <div className="table-container">
        <table className="data-table">
          <thead>
            <tr>
              <th colSpan={3} style={{ background: '#ffedd5', color: '#9a3412', fontSize: '0.9rem' }}>Expenses</th>
            </tr>
            <tr>
              <th>Code</th>
              <th>Account</th>
              <th style={{ textAlign: 'right' }}>Amount</th>
            </tr>
          </thead>
          <tbody>
            {data?.expenses.rows.map(r => (
              <tr key={r.accountCode}>
                <td className="font-mono">{r.accountCode}</td>
                <td>{r.accountName}</td>
                <td style={{ textAlign: 'right', fontFamily: 'monospace' }}>{r.debit.toFixed(2)}</td>
              </tr>
            ))}
            {!data?.expenses.rows.length && !loading && (
              <tr><td colSpan={3} className="empty-state">No expenses in this period.</td></tr>
            )}
          </tbody>
          {data && (
            <tfoot>
              <tr style={{ fontWeight: 700 }}>
                <td colSpan={2}>Total Expenses</td>
                <td style={{ textAlign: 'right', fontFamily: 'monospace' }}>{data.expenses.total.toFixed(2)}</td>
              </tr>
            </tfoot>
          )}
        </table>
      </div>
    </div>
  );
};
