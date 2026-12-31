import React, { useEffect, useState } from 'react';
import toast from 'react-hot-toast';
import { paymentsApi, AgingReport } from '../../api/payments';
import '../Accounting/AccountingStyles.css';

function todayIso() {
  return new Date().toISOString().slice(0, 10);
}

export const ARAgingPage: React.FC = () => {
  const [asOf, setAsOf] = useState(todayIso());
  const [data, setData] = useState<AgingReport | null>(null);
  const [loading, setLoading] = useState(false);

  const load = async () => {
    setLoading(true);
    try {
      const res = await paymentsApi.arAging(asOf);
      setData(res);
    } catch (err: any) {
      toast.error(err.response?.data?.message || 'Failed to load AR aging');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => { load(); }, []);

  const exportCsv = () => {
    if (!data) return;
    const header = ['Customer', 'Current (0-30)', '31-60 Days', '61-90 Days', 'Over 90 Days', 'Total'];
    const rows = data.rows.map(r => [r.partyName, r.current.toFixed(2), r.days30.toFixed(2), r.days60.toFixed(2), r.daysOver90.toFixed(2), r.total.toFixed(2)]);
    rows.push(['TOTAL', data.totals.current.toFixed(2), data.totals.days30.toFixed(2), data.totals.days60.toFixed(2), data.totals.daysOver90.toFixed(2), data.totals.total.toFixed(2)]);
    const csv = [header, ...rows].map(row => row.map(c => `"${c}"`).join(',')).join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8' });
    const url = window.URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `ar-aging_${asOf}.csv`;
    link.click();
    link.remove();
  };

  return (
    <div className="accounting-page glass-panel">
      <div className="page-header">
        <div>
          <h1 className="page-title">Accounts Receivable Aging</h1>
          <p className="page-subtitle">Outstanding customer invoices grouped by age</p>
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
        <div style={{ marginTop: '24px', display: 'flex', gap: '12px', flexWrap: 'wrap' }}>
          <div style={{ flex: 1, minWidth: '140px', background: 'var(--bg-primary)', border: '1px solid var(--border-color)', borderRadius: '12px', padding: '16px', textAlign: 'center' }}>
            <div style={{ fontSize: '0.75rem', color: 'var(--text-secondary)', textTransform: 'uppercase' }}>Current</div>
            <div style={{ fontSize: '1.2rem', fontWeight: 700, fontFamily: 'monospace' }}>{data.totals.current.toFixed(2)}</div>
          </div>
          <div style={{ flex: 1, minWidth: '140px', background: 'var(--bg-primary)', border: '1px solid var(--border-color)', borderRadius: '12px', padding: '16px', textAlign: 'center' }}>
            <div style={{ fontSize: '0.75rem', color: 'var(--text-secondary)', textTransform: 'uppercase' }}>31-60 Days</div>
            <div style={{ fontSize: '1.2rem', fontWeight: 700, fontFamily: 'monospace', color: '#d97706' }}>{data.totals.days30.toFixed(2)}</div>
          </div>
          <div style={{ flex: 1, minWidth: '140px', background: 'var(--bg-primary)', border: '1px solid var(--border-color)', borderRadius: '12px', padding: '16px', textAlign: 'center' }}>
            <div style={{ fontSize: '0.75rem', color: 'var(--text-secondary)', textTransform: 'uppercase' }}>61-90 Days</div>
            <div style={{ fontSize: '1.2rem', fontWeight: 700, fontFamily: 'monospace', color: '#ea580c' }}>{data.totals.days60.toFixed(2)}</div>
          </div>
          <div style={{ flex: 1, minWidth: '140px', background: 'var(--bg-primary)', border: '1px solid var(--border-color)', borderRadius: '12px', padding: '16px', textAlign: 'center' }}>
            <div style={{ fontSize: '0.75rem', color: 'var(--text-secondary)', textTransform: 'uppercase' }}>Over 90</div>
            <div style={{ fontSize: '1.2rem', fontWeight: 700, fontFamily: 'monospace', color: '#dc2626' }}>{data.totals.daysOver90.toFixed(2)}</div>
          </div>
          <div style={{ flex: 1, minWidth: '140px', background: 'var(--bg-primary)', border: '1px solid var(--border-color)', borderRadius: '12px', padding: '16px', textAlign: 'center' }}>
            <div style={{ fontSize: '0.75rem', color: 'var(--text-secondary)', textTransform: 'uppercase' }}>Total AR</div>
            <div style={{ fontSize: '1.2rem', fontWeight: 700, fontFamily: 'monospace' }}>{data.totals.total.toFixed(2)}</div>
          </div>
        </div>
      )}

      <div className="table-container">
        <table className="data-table">
          <thead>
            <tr>
              <th>Customer</th>
              <th style={{ textAlign: 'right' }}>Current (0-30)</th>
              <th style={{ textAlign: 'right' }}>31-60 Days</th>
              <th style={{ textAlign: 'right' }}>61-90 Days</th>
              <th style={{ textAlign: 'right' }}>Over 90 Days</th>
              <th style={{ textAlign: 'right' }}>Total</th>
            </tr>
          </thead>
          <tbody>
            {data?.rows.map((r, i) => (
              <tr key={i}>
                <td style={{ fontWeight: 600 }}>{r.partyName}</td>
                <td style={{ textAlign: 'right', fontFamily: 'monospace' }}>{r.current > 0 ? r.current.toFixed(2) : ''}</td>
                <td style={{ textAlign: 'right', fontFamily: 'monospace', color: r.days30 > 0 ? '#d97706' : '' }}>{r.days30 > 0 ? r.days30.toFixed(2) : ''}</td>
                <td style={{ textAlign: 'right', fontFamily: 'monospace', color: r.days60 > 0 ? '#ea580c' : '' }}>{r.days60 > 0 ? r.days60.toFixed(2) : ''}</td>
                <td style={{ textAlign: 'right', fontFamily: 'monospace', color: r.daysOver90 > 0 ? '#dc2626' : '' }}>{r.daysOver90 > 0 ? r.daysOver90.toFixed(2) : ''}</td>
                <td style={{ textAlign: 'right', fontFamily: 'monospace', fontWeight: 700 }}>{r.total.toFixed(2)}</td>
              </tr>
            ))}
            {!data?.rows.length && !loading && (
              <tr><td colSpan={6} className="empty-state">No outstanding receivables.</td></tr>
            )}
          </tbody>
          {data && data.rows.length > 0 && (
            <tfoot>
              <tr style={{ fontWeight: 700 }}>
                <td>Total</td>
                <td style={{ textAlign: 'right', fontFamily: 'monospace' }}>{data.totals.current.toFixed(2)}</td>
                <td style={{ textAlign: 'right', fontFamily: 'monospace' }}>{data.totals.days30.toFixed(2)}</td>
                <td style={{ textAlign: 'right', fontFamily: 'monospace' }}>{data.totals.days60.toFixed(2)}</td>
                <td style={{ textAlign: 'right', fontFamily: 'monospace' }}>{data.totals.daysOver90.toFixed(2)}</td>
                <td style={{ textAlign: 'right', fontFamily: 'monospace' }}>{data.totals.total.toFixed(2)}</td>
              </tr>
            </tfoot>
          )}
        </table>
      </div>
    </div>
  );
};
