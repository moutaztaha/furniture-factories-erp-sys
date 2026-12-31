import React, { useEffect, useState } from 'react';
import toast from 'react-hot-toast';
import { accountingApi, BalanceSheet } from '../../api/accounting';
import './AccountingStyles.css';

function todayIso() {
  return new Date().toISOString().slice(0, 10);
}

export const BalanceSheetPage: React.FC = () => {
  const [asOf, setAsOf] = useState(todayIso());
  const [data, setData] = useState<BalanceSheet | null>(null);
  const [loading, setLoading] = useState(false);

  const load = async () => {
    setLoading(true);
    try {
      const res = await accountingApi.balanceSheet(asOf);
      setData(res);
    } catch (err: any) {
      toast.error(err.response?.data?.message || 'Failed to load balance sheet');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => { load(); }, []);

  const exportCsv = () => {
    if (!data) return;
    const header = ['Code', 'Account', 'Type', 'Balance'];
    const rows: string[][] = [];
    rows.push(['', '--- ASSETS ---', '', '']);
    data.assets.rows.forEach(r => rows.push([r.accountCode, r.accountName, r.type, r.balance.toFixed(2)]));
    rows.push(['', 'Total Assets', '', data.assets.total.toFixed(2)]);
    rows.push(['', '', '', '']);
    rows.push(['', '--- LIABILITIES ---', '', '']);
    data.liabilities.rows.forEach(r => rows.push([r.accountCode, r.accountName, r.type, r.balance.toFixed(2)]));
    rows.push(['', 'Total Liabilities', '', data.liabilities.total.toFixed(2)]);
    rows.push(['', '', '', '']);
    rows.push(['', '--- EQUITY ---', '', '']);
    data.equity.rows.forEach(r => rows.push([r.accountCode, r.accountName, r.type, r.balance.toFixed(2)]));
    rows.push(['', 'Total Equity', '', data.equity.total.toFixed(2)]);
    rows.push(['', '', '', '']);
    rows.push(['', 'LIABILITIES + EQUITY', '', (data.liabilities.total + data.equity.total).toFixed(2)]);

    const csv = [header, ...rows]
      .map(row => row.map(c => `"${String(c).replace(/"/g, '""')}"`).join(','))
      .join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8' });
    const url = window.URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `balance-sheet_${asOf}.csv`;
    link.click();
    link.remove();
  };

  return (
    <div className="accounting-page glass-panel">
      <div className="page-header">
        <div>
          <h1 className="page-title">Balance Sheet</h1>
          <p className="page-subtitle">Assets = Liabilities + Equity as of a given date</p>
        </div>
        <div style={{ display: 'flex', gap: '8px', alignItems: 'flex-end' }}>
          <label style={{ display: 'flex', flexDirection: 'column', gap: '4px', fontSize: '0.8rem' }}>
            As Of
            <input className="form-control" type="date" value={asOf} onChange={(e) => setAsOf(e.target.value)} />
          </label>
          <button className="btn btn-primary" onClick={load} disabled={loading}>{loading ? '…' : 'Refresh'}</button>
          <button className="btn btn-outline" onClick={exportCsv} disabled={!data}>Export CSV</button>
        </div>
      </div>

      {data && (
        <div style={{ marginTop: '24px', display: 'flex', gap: '16px', flexWrap: 'wrap' }}>
          <div style={{ flex: 1, minWidth: '180px', background: 'var(--bg-primary)', border: '1px solid var(--border-color)', borderRadius: '12px', padding: '20px' }}>
            <div style={{ fontSize: '0.8rem', color: 'var(--text-secondary)', textTransform: 'uppercase', letterSpacing: '0.05em' }}>Total Assets</div>
            <div style={{ fontSize: '1.5rem', fontWeight: 700, color: '#1e3a8a', fontFamily: 'monospace' }}>SAR {data.assets.total.toFixed(2)}</div>
          </div>
          <div style={{ flex: 1, minWidth: '180px', background: 'var(--bg-primary)', border: '1px solid var(--border-color)', borderRadius: '12px', padding: '20px' }}>
            <div style={{ fontSize: '0.8rem', color: 'var(--text-secondary)', textTransform: 'uppercase', letterSpacing: '0.05em' }}>Total Liabilities</div>
            <div style={{ fontSize: '1.5rem', fontWeight: 700, color: '#991b1b', fontFamily: 'monospace' }}>SAR {data.liabilities.total.toFixed(2)}</div>
          </div>
          <div style={{ flex: 1, minWidth: '180px', background: 'var(--bg-primary)', border: '1px solid var(--border-color)', borderRadius: '12px', padding: '20px' }}>
            <div style={{ fontSize: '0.8rem', color: 'var(--text-secondary)', textTransform: 'uppercase', letterSpacing: '0.05em' }}>Total Equity</div>
            <div style={{ fontSize: '1.5rem', fontWeight: 700, color: '#6b21a8', fontFamily: 'monospace' }}>SAR {data.equity.total.toFixed(2)}</div>
          </div>
          <div style={{ flex: 1, minWidth: '180px', background: 'var(--bg-primary)', border: '1px solid var(--border-color)', borderRadius: '12px', padding: '20px' }}>
            <div style={{ fontSize: '0.8rem', color: 'var(--text-secondary)', textTransform: 'uppercase', letterSpacing: '0.05em' }}>Check</div>
            <div style={{ fontSize: '1rem', fontWeight: 700 }}>
              <span className={`badge ${data.check.assetsEqualsLiabEquity ? 'badge-success' : 'badge-error'}`}>
                {data.check.assetsEqualsLiabEquity ? '✓ Balanced' : `Off by ${data.check.difference.toFixed(2)}`}
              </span>
            </div>
          </div>
        </div>
      )}

      {/* Assets */}
      <div className="table-container">
        <table className="data-table">
          <thead>
            <tr><th colSpan={3} style={{ background: '#dbeafe', color: '#1e3a8a', fontSize: '0.9rem' }}>Assets</th></tr>
            <tr><th>Code</th><th>Account</th><th style={{ textAlign: 'right' }}>Balance</th></tr>
          </thead>
          <tbody>
            {data?.assets.rows.map(r => (
              <tr key={r.accountCode}>
                <td className="font-mono">{r.accountCode}</td>
                <td>{r.accountName}</td>
                <td style={{ textAlign: 'right', fontFamily: 'monospace' }}>{r.balance.toFixed(2)}</td>
              </tr>
            ))}
            {!data?.assets.rows.length && !loading && (
              <tr><td colSpan={3} className="empty-state">No asset accounts.</td></tr>
            )}
          </tbody>
          {data && (
            <tfoot><tr style={{ fontWeight: 700 }}><td colSpan={2}>Total Assets</td><td style={{ textAlign: 'right', fontFamily: 'monospace' }}>{data.assets.total.toFixed(2)}</td></tr></tfoot>
          )}
        </table>
      </div>

      {/* Liabilities */}
      <div className="table-container">
        <table className="data-table">
          <thead>
            <tr><th colSpan={3} style={{ background: '#fee2e2', color: '#991b1b', fontSize: '0.9rem' }}>Liabilities</th></tr>
            <tr><th>Code</th><th>Account</th><th style={{ textAlign: 'right' }}>Balance</th></tr>
          </thead>
          <tbody>
            {data?.liabilities.rows.map(r => (
              <tr key={r.accountCode}>
                <td className="font-mono">{r.accountCode}</td>
                <td>{r.accountName}</td>
                <td style={{ textAlign: 'right', fontFamily: 'monospace' }}>{r.balance.toFixed(2)}</td>
              </tr>
            ))}
            {!data?.liabilities.rows.length && !loading && (
              <tr><td colSpan={3} className="empty-state">No liability accounts.</td></tr>
            )}
          </tbody>
          {data && (
            <tfoot><tr style={{ fontWeight: 700 }}><td colSpan={2}>Total Liabilities</td><td style={{ textAlign: 'right', fontFamily: 'monospace' }}>{data.liabilities.total.toFixed(2)}</td></tr></tfoot>
          )}
        </table>
      </div>

      {/* Equity */}
      <div className="table-container">
        <table className="data-table">
          <thead>
            <tr><th colSpan={3} style={{ background: '#f3e8ff', color: '#6b21a8', fontSize: '0.9rem' }}>Equity</th></tr>
            <tr><th>Code</th><th>Account</th><th style={{ textAlign: 'right' }}>Balance</th></tr>
          </thead>
          <tbody>
            {data?.equity.rows.map(r => (
              <tr key={r.accountCode}>
                <td className="font-mono">{r.accountCode}</td>
                <td>{r.accountName}</td>
                <td style={{ textAlign: 'right', fontFamily: 'monospace' }}>{r.balance.toFixed(2)}</td>
              </tr>
            ))}
            {!data?.equity.rows.length && !loading && (
              <tr><td colSpan={3} className="empty-state">No equity accounts.</td></tr>
            )}
          </tbody>
          {data && (
            <tfoot><tr style={{ fontWeight: 700 }}><td colSpan={2}>Total Equity</td><td style={{ textAlign: 'right', fontFamily: 'monospace' }}>{data.equity.total.toFixed(2)}</td></tr></tfoot>
          )}
        </table>
      </div>
    </div>
  );
};
