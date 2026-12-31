import { useState } from 'react';
import api from '../../api/client';
import toast from 'react-hot-toast';

interface VatReturnData {
  from: string;
  to: string;
  outputVat: number;
  inputVat: number;
  netVat: number;
  status: 'PAYABLE' | 'REFUNDABLE';
  breakdown: Array<{ sourceType: string; outputVat: number; inputVat: number; net: number }>;
}

function formatSAR(amount: number) {
  return new Intl.NumberFormat('en-SA', { style: 'currency', currency: 'SAR', minimumFractionDigits: 2 }).format(amount);
}

export function VatReturnPage() {
  const [from, setFrom] = useState(() => {
    const d = new Date();
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-01`;
  });
  const [to, setTo] = useState(() => {
    const d = new Date();
    const lastDay = new Date(d.getFullYear(), d.getMonth() + 1, 0);
    return lastDay.toISOString().slice(0, 10);
  });
  const [data, setData] = useState<VatReturnData | null>(null);
  const [loading, setLoading] = useState(false);

  const loadReport = async () => {
    if (!from || !to) { toast.error('Select date range'); return; }
    setLoading(true);
    try {
      const res = await api.get('/accounting/reports/vat-return', { params: { from, to } });
      setData(res.data);
    } catch { toast.error('Failed to load VAT return'); }
    setLoading(false);
  };

  const exportCsv = () => {
    if (!data) return;
    const rows = [
      ['Source Type', 'Output VAT', 'Input VAT', 'Net'],
      ...data.breakdown.map(b => [b.sourceType, b.outputVat.toString(), b.inputVat.toString(), b.net.toString()]),
      ['', '', '', ''],
      ['TOTAL', data.outputVat.toString(), data.inputVat.toString(), data.netVat.toString()],
    ];
    const csv = rows.map(r => r.join(',')).join('\n');
    const blob = new Blob([csv], { type: 'text/csv' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `vat-return_${data.from}_${data.to}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="page-container">
      <div className="page-header">
        <h1>VAT Return Helper</h1>
      </div>

      {/* Period Selector */}
      <div className="glass-card" style={{ padding: '1.5rem', marginBottom: '1.5rem' }}>
        <div style={{ display: 'flex', gap: '1rem', alignItems: 'flex-end', flexWrap: 'wrap' }}>
          <div>
            <label style={{ fontSize: '0.85rem', color: 'var(--text-muted)' }}>From</label>
            <input className="input" type="date" value={from} onChange={e => setFrom(e.target.value)} />
          </div>
          <div>
            <label style={{ fontSize: '0.85rem', color: 'var(--text-muted)' }}>To</label>
            <input className="input" type="date" value={to} onChange={e => setTo(e.target.value)} />
          </div>
          <button className="btn btn-primary" onClick={loadReport} disabled={loading}>
            {loading ? 'Loading...' : 'Generate Report'}
          </button>
          {data && <button className="btn" onClick={exportCsv}>Export CSV</button>}
        </div>
      </div>

      {data && (
        <>
          {/* Summary Cards */}
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))', gap: '1rem', marginBottom: '1.5rem' }}>
            <div className="glass-card" style={{ padding: '1.5rem' }}>
              <div style={{ color: 'var(--text-muted)', fontSize: '0.8rem', marginBottom: '0.25rem' }}>Output VAT (Collected)</div>
              <div style={{ fontSize: '1.4rem', fontWeight: 700 }}>{formatSAR(data.outputVat)}</div>
            </div>
            <div className="glass-card" style={{ padding: '1.5rem' }}>
              <div style={{ color: 'var(--text-muted)', fontSize: '0.8rem', marginBottom: '0.25rem' }}>Input VAT (Paid)</div>
              <div style={{ fontSize: '1.4rem', fontWeight: 700 }}>{formatSAR(data.inputVat)}</div>
            </div>
            <div className="glass-card" style={{ padding: '1.5rem' }}>
              <div style={{ color: 'var(--text-muted)', fontSize: '0.8rem', marginBottom: '0.25rem' }}>
                Net VAT ({data.status === 'PAYABLE' ? 'Payable to ZATCA' : 'Refundable'})
              </div>
              <div style={{ fontSize: '1.4rem', fontWeight: 700, color: data.status === 'PAYABLE' ? '#ef4444' : '#22c55e' }}>
                {formatSAR(Math.abs(data.netVat))}
              </div>
              <div style={{ fontSize: '0.75rem', marginTop: '0.25rem' }}>
                <span className={`badge ${data.status === 'PAYABLE' ? 'badge-warning' : 'badge-success'}`}>{data.status}</span>
              </div>
            </div>
          </div>

          {/* Breakdown Table */}
          <div className="glass-card" style={{ overflowX: 'auto' }}>
            <h3 style={{ padding: '1rem 1rem 0' }}>Breakdown by Source</h3>
            <table className="data-table">
              <thead>
                <tr>
                  <th>Source Type</th>
                  <th>Output VAT</th>
                  <th>Input VAT</th>
                  <th>Net</th>
                </tr>
              </thead>
              <tbody>
                {data.breakdown.map((b, i) => (
                  <tr key={i}>
                    <td>{b.sourceType}</td>
                    <td>{formatSAR(b.outputVat)}</td>
                    <td>{formatSAR(b.inputVat)}</td>
                    <td style={{ color: b.net >= 0 ? '#ef4444' : '#22c55e', fontWeight: 600 }}>{formatSAR(b.net)}</td>
                  </tr>
                ))}
                {data.breakdown.length === 0 && (
                  <tr><td colSpan={4} style={{ textAlign: 'center', color: 'var(--text-muted)' }}>No VAT transactions in this period</td></tr>
                )}
              </tbody>
              <tfoot>
                <tr style={{ fontWeight: 700 }}>
                  <td>TOTAL</td>
                  <td>{formatSAR(data.outputVat)}</td>
                  <td>{formatSAR(data.inputVat)}</td>
                  <td style={{ color: data.netVat >= 0 ? '#ef4444' : '#22c55e' }}>{formatSAR(data.netVat)}</td>
                </tr>
              </tfoot>
            </table>
          </div>

          <div style={{ marginTop: '1rem', color: 'var(--text-muted)', fontSize: '0.8rem' }}>
            <p>Period: {data.from} to {data.to} | VAT Rate: 15% | Currency: SAR</p>
            <p>Output VAT = Credits on account 2200 | Input VAT = Debits on account 1220</p>
          </div>
        </>
      )}
    </div>
  );
}
