import React, { useEffect, useState } from 'react';
import { hrApi, Employee, EmployeeLoan } from '../../api/hr';
import { FiPlus, FiDollarSign } from 'react-icons/fi';
import './HrStyles.css';

export const LoansPage: React.FC = () => {
  const [loans, setLoans] = useState<EmployeeLoan[]>([]);
  const [employees, setEmployees] = useState<Employee[]>([]);
  const [loading, setLoading] = useState(true);
  const [showModal, setShowModal] = useState(false);
  const [filterEmployee, setFilterEmployee] = useState('');
  const [formData, setFormData] = useState({
    employeeId: '',
    type: 'LOAN',
    totalAmount: 0,
    monthlyDeduction: 0,
    startDate: new Date().toISOString().split('T')[0],
    endDate: '',
    notes: '',
  });

  const fetchData = async () => {
    try {
      const [loansData, empsData] = await Promise.all([
        hrApi.getLoans(filterEmployee || undefined),
        hrApi.getEmployees(),
      ]);
      setLoans(loansData);
      setEmployees(empsData.filter(e => e.isActive));
    } catch (err) {
      console.error(err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => { fetchData(); }, [filterEmployee]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await hrApi.createLoan({
        employeeId: formData.employeeId,
        type: formData.type,
        totalAmount: formData.totalAmount,
        monthlyDeduction: formData.monthlyDeduction,
        startDate: formData.startDate,
        endDate: formData.endDate || undefined,
        notes: formData.notes || undefined,
      });
      setShowModal(false);
      setFormData({
        employeeId: '', type: 'LOAN', totalAmount: 0, monthlyDeduction: 0,
        startDate: new Date().toISOString().split('T')[0], endDate: '', notes: '',
      });
      fetchData();
    } catch (err: any) {
      alert(err?.response?.data?.message || 'Failed to create loan');
    }
  };

  if (loading) return <div className="loading-state">Loading loans...</div>;

  const totalOutstanding = loans.filter(l => l.status === 'ACTIVE').reduce((s, l) => s + l.outstandingBalance, 0);

  return (
    <div className="hr-page glass-panel">
      <div className="page-header">
        <div>
          <h1 className="page-title"><FiDollarSign /> Employee Loans</h1>
          <p className="page-subtitle">Manage loans with auto-deduction during payroll</p>
        </div>
        <button className="btn btn-primary" onClick={() => setShowModal(true)}><FiPlus /> New Loan</button>
      </div>

      {/* Filter */}
      <div style={{ display: 'flex', gap: '16px', marginBottom: '24px', flexWrap: 'wrap', alignItems: 'end' }}>
        <div className="form-group" style={{ minWidth: '250px' }}>
          <label>Filter by Employee</label>
          <select className="form-control" value={filterEmployee} onChange={e => setFilterEmployee(e.target.value)}>
            <option value="">All Employees</option>
            {employees.map(emp => (
              <option key={emp.id} value={emp.id}>{emp.fullName} ({emp.employeeCode || 'N/A'})</option>
            ))}
          </select>
        </div>
        <div className="summary-box" style={{ padding: '12px 20px' }}>
          <span className="label">Total Outstanding</span>
          <span className="value font-mono">{totalOutstanding.toFixed(2)} SAR</span>
        </div>
      </div>

      {/* Loans Table */}
      <div style={{ background: 'var(--bg-secondary)', borderRadius: '12px', border: '1px solid var(--border-color)', overflow: 'auto' }}>
        <table style={{ width: '100%', borderCollapse: 'collapse' }}>
          <thead>
            <tr>
              <th style={thStyle}>Loan #</th>
              <th style={thStyle}>Employee</th>
              <th style={thStyle}>Type</th>
              <th style={thStyle}>Total</th>
              <th style={thStyle}>Monthly</th>
              <th style={thStyle}>Outstanding</th>
              <th style={thStyle}>Progress</th>
              <th style={thStyle}>Status</th>
              <th style={thStyle}>Start Date</th>
            </tr>
          </thead>
          <tbody>
            {loans.map(loan => {
              const progress = ((loan.totalAmount - loan.outstandingBalance) / loan.totalAmount) * 100;
              return (
                <tr key={loan.id} style={{ borderBottom: '1px solid var(--border-color)' }}>
                  <td style={tdStyle} className="font-mono">{loan.loanNumber}</td>
                  <td style={tdStyle}>{loan.employee?.fullName || '-'}</td>
                  <td style={tdStyle}><span className="badge badge-neutral">{loan.type}</span></td>
                  <td style={tdStyle} className="font-mono">{loan.totalAmount.toFixed(2)}</td>
                  <td style={tdStyle} className="font-mono">{loan.monthlyDeduction.toFixed(2)}</td>
                  <td style={tdStyle} className="font-mono">{loan.outstandingBalance.toFixed(2)}</td>
                  <td style={tdStyle}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                      <div style={{ flex: 1, height: '6px', background: 'var(--bg-hover)', borderRadius: '3px', overflow: 'hidden' }}>
                        <div style={{ width: `${progress}%`, height: '100%', background: 'var(--color-success)', borderRadius: '3px' }} />
                      </div>
                      <span style={{ fontSize: '12px', color: 'var(--text-secondary)' }}>{progress.toFixed(0)}%</span>
                    </div>
                  </td>
                  <td style={tdStyle}>
                    <span className={`badge ${loan.status === 'ACTIVE' ? 'badge-success' : loan.status === 'PAID' ? 'badge-neutral' : 'badge-error'}`}>
                      {loan.status}
                    </span>
                  </td>
                  <td style={tdStyle} className="font-mono">{new Date(loan.startDate).toLocaleDateString()}</td>
                </tr>
              );
            })}
            {loans.length === 0 && (
              <tr>
                <td colSpan={9} style={{ ...tdStyle, textAlign: 'center', color: 'var(--text-secondary)', fontStyle: 'italic' }}>
                  No loans found.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>

      {/* Create Loan Modal */}
      {showModal && (
        <div className="modal-overlay" onClick={() => setShowModal(false)}>
          <div className="modal-content" onClick={e => e.stopPropagation()} style={{ maxWidth: '550px' }}>
            <div className="modal-header">
              <h2>Create Employee Loan</h2>
              <button className="icon-btn" onClick={() => setShowModal(false)}>✕</button>
            </div>
            <form onSubmit={handleSubmit} className="modal-form">
              <div className="form-group">
                <label>Employee</label>
                <select className="form-control" required value={formData.employeeId} onChange={e => setFormData({...formData, employeeId: e.target.value})}>
                  <option value="">Select employee...</option>
                  {employees.map(emp => (
                    <option key={emp.id} value={emp.id}>{emp.fullName} ({emp.employeeCode || 'N/A'})</option>
                  ))}
                </select>
              </div>
              <div className="form-row">
                <div className="form-group">
                  <label>Loan Type</label>
                  <select className="form-control" value={formData.type} onChange={e => setFormData({...formData, type: e.target.value})}>
                    <option value="LOAN">Loan</option>
                    <option value="ADVANCE">Salary Advance</option>
                    <option value="HOUSING">Housing Loan</option>
                  </select>
                </div>
                <div className="form-group">
                  <label>Total Amount (SAR)</label>
                  <input type="number" step="0.01" className="form-control" required min="1" value={formData.totalAmount} onChange={e => setFormData({...formData, totalAmount: Number(e.target.value)})} />
                </div>
              </div>
              <div className="form-row">
                <div className="form-group">
                  <label>Monthly Deduction (SAR)</label>
                  <input type="number" step="0.01" className="form-control" required min="1" value={formData.monthlyDeduction} onChange={e => setFormData({...formData, monthlyDeduction: Number(e.target.value)})} />
                </div>
                <div className="form-group">
                  <label>Start Date</label>
                  <input type="date" className="form-control" required value={formData.startDate} onChange={e => setFormData({...formData, startDate: e.target.value})} />
                </div>
              </div>
              <div className="form-group">
                <label>Notes (optional)</label>
                <input type="text" className="form-control" value={formData.notes} onChange={e => setFormData({...formData, notes: e.target.value})} placeholder="Reason for loan..." />
              </div>
              {formData.totalAmount > 0 && formData.monthlyDeduction > 0 && (
                <p style={{ fontSize: '12px', color: 'var(--text-secondary)', marginTop: '8px' }}>
                  Estimated repayment: {Math.ceil(formData.totalAmount / formData.monthlyDeduction)} months
                </p>
              )}
              <div className="modal-footer" style={{ marginTop: '32px' }}>
                <button type="button" className="btn btn-outline" onClick={() => setShowModal(false)}>Cancel</button>
                <button type="submit" className="btn btn-primary">Create Loan</button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};

const thStyle: React.CSSProperties = {
  padding: '14px 12px',
  textAlign: 'left',
  borderBottom: '1px solid var(--border-color)',
  fontWeight: 600,
  color: 'var(--text-secondary)',
  background: 'var(--bg-secondary)',
  position: 'sticky',
  top: 0,
  fontSize: '13px',
};

const tdStyle: React.CSSProperties = {
  padding: '14px 12px',
  textAlign: 'left',
  fontSize: '13px',
};
