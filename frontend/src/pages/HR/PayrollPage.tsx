import React, { useEffect, useState } from 'react';
import { hrApi, PayrollRun, PayrollLine } from '../../api/hr';
import { FiPlus, FiDownload, FiChevronDown, FiChevronUp } from 'react-icons/fi';
import './HrStyles.css';

export const PayrollPage: React.FC = () => {
  const [runs, setRuns] = useState<PayrollRun[]>([]);
  const [loading, setLoading] = useState(true);
  const [showModal, setShowModal] = useState(false);
  const [expandedRun, setExpandedRun] = useState<string | null>(null);
  const [runLines, setRunLines] = useState<PayrollLine[]>([]);
  const [formData, setFormData] = useState({
    from: (() => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-01`; })(),
    to: new Date().toISOString().split('T')[0],
    description: ''
  });

  const fetchRuns = async () => {
    try {
      const data = await hrApi.getPayrollRuns();
      setRuns(data);
    } catch (err) {
      console.error(err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchRuns();
  }, []);

  const handlePost = async (id: string) => {
    try {
      await hrApi.postPayrollRun(id);
      fetchRuns();
    } catch (e: any) {
      alert(e?.response?.data?.message || 'Failed to post payroll. Check accounting setup.');
    }
  };

  const handlePay = async (id: string) => {
    const cashAccountId = prompt('Enter Cash/Bank Account ID for payment:');
    if (!cashAccountId) return;
    try {
      await hrApi.payPayrollRun(id, cashAccountId);
      fetchRuns();
    } catch (e: any) {
      alert(e?.response?.data?.message || 'Failed to pay payroll.');
    }
  };

  const handleWpsDownload = async (id: string) => {
    try {
      const res = await hrApi.downloadWps(id);
      const blob = new Blob([res.data], { type: 'text/csv' });
      const url = window.URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `WPS_${id.substring(0, 8)}.csv`;
      a.click();
      window.URL.revokeObjectURL(url);
    } catch (e: any) {
      if (e?.response?.data) {
        const reader = new FileReader();
        reader.onload = () => {
          try {
            const json = JSON.parse(reader.result as string);
            if (json.errors) {
              alert('WPS Validation Errors:\n' + json.errors.map((err: any) => `${err.employeeName}: ${err.message}`).join('\n'));
            }
          } catch { alert('Failed to download WPS file'); }
        };
        reader.readAsText(e.response.data);
      } else {
        alert('Failed to download WPS file');
      }
    }
  };

  const toggleLines = async (runId: string) => {
    if (expandedRun === runId) {
      setExpandedRun(null);
      setRunLines([]);
      return;
    }
    try {
      const lines = await hrApi.getPayrollLines(runId);
      setRunLines(lines);
      setExpandedRun(runId);
    } catch {
      alert('Failed to load payroll lines');
    }
  };

  const handleGenerate = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await hrApi.generatePayrollRunV2({
        from: formData.from,
        to: formData.to,
        description: formData.description,
      });
      setShowModal(false);
      fetchRuns();
      setFormData({
        from: (() => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-01`; })(),
        to: new Date().toISOString().split('T')[0],
        description: ''
      });
    } catch (err: any) {
      alert(err?.response?.data?.message || 'Failed to generate payroll run');
    }
  };

  if (loading) return <div className="loading-state">Loading payroll data...</div>;

  return (
    <div className="hr-page glass-panel">
      <div className="page-header">
        <div>
          <h1 className="page-title">Payroll Runs</h1>
          <p className="page-subtitle">KSA payroll with GOSI, EOSB, and WPS</p>
        </div>
        <button className="btn btn-primary" onClick={() => setShowModal(true)}><FiPlus /> Generate Payroll</button>
      </div>

      <div className="payroll-list">
        {runs.map(run => {
          const totalGross = run.items.reduce((s, i) => s + i.grossAmount, 0);
          const totalNet = run.items.reduce((s, i) => s + i.netAmount, 0);
          const totalEmployerCost = run.items.reduce((s, i) => s + (i.employerCost || 0), 0);

          return (
            <div key={run.id} className="payroll-card">
              <div className="payroll-header">
                <div>
                  <h4>{run.description}</h4>
                  <span className="text-secondary">
                    {run.periodFrom && run.periodTo
                      ? `${new Date(run.periodFrom).toLocaleDateString()} – ${new Date(run.periodTo).toLocaleDateString()}`
                      : new Date(run.runDate).toLocaleDateString()
                    }
                  </span>
                </div>
                <div className="payroll-actions" style={{ display: 'flex', gap: '8px', alignItems: 'center' }}>
                  <span className={`badge ${run.status === 'POSTED' ? 'badge-success' : run.status === 'PAID' ? 'badge-neutral' : 'badge-neutral'}`}>
                    {run.status}
                  </span>
                  {run.status === 'DRAFT' && (
                    <button className="btn-sm btn-outline" onClick={() => handlePost(run.id)}>Post to GL</button>
                  )}
                  {run.status === 'POSTED' && (
                    <>
                      <button className="btn-sm btn-outline" onClick={() => handlePay(run.id)}>Pay</button>
                      <button className="btn-sm btn-outline" onClick={() => handleWpsDownload(run.id)} title="Download WPS">
                        <FiDownload /> WPS
                      </button>
                    </>
                  )}
                  <button className="btn-sm btn-outline" onClick={() => toggleLines(run.id)}>
                    {expandedRun === run.id ? <FiChevronUp /> : <FiChevronDown />} Lines
                  </button>
                </div>
              </div>

              <div className="payroll-summary">
                <div className="summary-box">
                  <span className="label">Total Gross</span>
                  <span className="value font-mono">{totalGross.toFixed(2)} SAR</span>
                </div>
                <div className="summary-box">
                  <span className="label">Total Net</span>
                  <span className="value font-mono text-success">{totalNet.toFixed(2)} SAR</span>
                </div>
                <div className="summary-box">
                  <span className="label">Employer Cost</span>
                  <span className="value font-mono">{totalEmployerCost.toFixed(2)} SAR</span>
                </div>
                <div className="summary-box">
                  <span className="label">Employees</span>
                  <span className="value">{run.items.length}</span>
                </div>
              </div>

              {/* Expanded lines */}
              {expandedRun === run.id && runLines.length > 0 && (
                <div style={{ marginTop: '16px', background: 'var(--bg-secondary)', borderRadius: '8px', padding: '12px', maxHeight: '400px', overflow: 'auto' }}>
                  <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '13px' }}>
                    <thead>
                      <tr>
                        <th style={thStyle}>Employee</th>
                        <th style={thStyle}>Component</th>
                        <th style={thStyle}>Type</th>
                        <th style={thStyle}>Label</th>
                        <th style={{ ...thStyle, textAlign: 'right' }}>Amount</th>
                      </tr>
                    </thead>
                    <tbody>
                      {runLines.map(line => (
                        <tr key={line.id} style={{ borderBottom: '1px solid var(--border-color)' }}>
                          <td style={tdStyle}>{line.employee?.fullName || '-'}</td>
                          <td style={tdStyle}><span className="badge badge-neutral">{line.component}</span></td>
                          <td style={tdStyle}>
                            <span className={`badge ${line.type === 'EARNING' ? 'badge-success' : line.type === 'DEDUCTION' ? 'badge-error' : 'badge-neutral'}`}>
                              {line.type}
                            </span>
                          </td>
                          <td style={tdStyle}>{line.label} {line.labelAr && <span style={{ color: 'var(--text-secondary)' }}>({line.labelAr})</span>}</td>
                          <td style={{ ...tdStyle, textAlign: 'right', fontFamily: 'monospace' }} className={line.amount >= 0 ? 'text-success' : 'text-error'}>
                            {line.amount.toFixed(2)}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          );
        })}
        {runs.length === 0 && (
          <div style={{ textAlign: 'center', padding: '48px', color: 'var(--text-secondary)' }}>
            No payroll runs yet. Click "Generate Payroll" to create one.
          </div>
        )}
      </div>

      {showModal && (
        <div className="modal-overlay" onClick={() => setShowModal(false)}>
          <div className="modal-content" onClick={e => e.stopPropagation()} style={{ maxWidth: '500px' }}>
            <div className="modal-header">
              <h2>Generate Payroll Run (V2)</h2>
              <button className="icon-btn" onClick={() => setShowModal(false)}>✕</button>
            </div>
            <form onSubmit={handleGenerate} className="modal-form">
              <div className="form-row">
                <div className="form-group">
                  <label>Period From</label>
                  <input type="date" className="form-control" required value={formData.from} onChange={e => setFormData({...formData, from: e.target.value})} />
                </div>
                <div className="form-group">
                  <label>Period To</label>
                  <input type="date" className="form-control" required value={formData.to} onChange={e => setFormData({...formData, to: e.target.value})} />
                </div>
              </div>
              <div className="form-group">
                <label>Description</label>
                <input type="text" className="form-control" required placeholder="e.g. May 2026 Payroll" value={formData.description} onChange={e => setFormData({...formData, description: e.target.value})} />
              </div>
              <p style={{ fontSize: '12px', color: 'var(--text-secondary)', marginTop: '8px' }}>
                The engine will calculate GOSI, EOSB, overtime, loans, and deductions for all active employees.
              </p>
              <div className="modal-footer" style={{ marginTop: '32px' }}>
                <button type="button" className="btn btn-outline" onClick={() => setShowModal(false)}>Cancel</button>
                <button type="submit" className="btn btn-primary">Generate Run</button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};

const thStyle: React.CSSProperties = {
  padding: '8px 12px',
  textAlign: 'left',
  borderBottom: '1px solid var(--border-color)',
  fontWeight: 600,
  color: 'var(--text-secondary)',
  fontSize: '12px',
};

const tdStyle: React.CSSProperties = {
  padding: '8px 12px',
  textAlign: 'left',
};
