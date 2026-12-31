import React, { useEffect, useState } from 'react';
import { hrApi, Employee, SalaryStructure } from '../../api/hr';
import { FiUser, FiSave } from 'react-icons/fi';
import './HrStyles.css';

export const SalaryStructurePage: React.FC = () => {
  const [employees, setEmployees] = useState<Employee[]>([]);
  const [selectedEmployee, setSelectedEmployee] = useState('');
  const [structure, setStructure] = useState<SalaryStructure | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [formData, setFormData] = useState({
    basic: 0,
    housing: 0,
    transport: 0,
    food: 0,
  });

  const fetchEmployees = async () => {
    try {
      const data = await hrApi.getEmployees();
      setEmployees(data.filter(e => e.isActive));
      if (data.length > 0 && !selectedEmployee) {
        setSelectedEmployee(data[0].id);
      }
    } catch (err) {
      console.error(err);
    } finally {
      setLoading(false);
    }
  };

  const fetchStructure = async () => {
    if (!selectedEmployee) return;
    try {
      const data = await hrApi.getSalaryStructure(selectedEmployee);
      setStructure(data);
      if (data) {
        setFormData({
          basic: data.basic,
          housing: data.housing,
          transport: data.transport,
          food: data.food,
        });
      } else {
        // Default from baseSalary
        const emp = employees.find(e => e.id === selectedEmployee);
        setFormData({
          basic: emp?.baseSalary || 0,
          housing: 0,
          transport: 0,
          food: 0,
        });
      }
    } catch {
      setStructure(null);
    }
  };

  useEffect(() => { fetchEmployees(); }, []);
  useEffect(() => { fetchStructure(); }, [selectedEmployee]);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      await hrApi.upsertSalaryStructure(selectedEmployee, formData);
      await fetchStructure();
      alert('Salary structure saved successfully');
    } catch (err) {
      alert('Failed to save salary structure');
    } finally {
      setSaving(false);
    }
  };

  const totalPackage = formData.basic + formData.housing + formData.transport + formData.food;
  const selectedEmp = employees.find(e => e.id === selectedEmployee);
  const gosiBase = Math.min(formData.basic + formData.housing, 45000);
  const gosiEe = selectedEmp?.isSaudi ? gosiBase * 0.0975 : 0;
  const gosiEr = selectedEmp?.isSaudi ? gosiBase * 0.1175 : gosiBase * 0.02;

  if (loading) return <div className="loading-state">Loading...</div>;

  return (
    <div className="hr-page glass-panel">
      <div className="page-header">
        <div>
          <h1 className="page-title">Salary Structure</h1>
          <p className="page-subtitle">Manage salary components per employee (KSA)</p>
        </div>
      </div>

      <div style={{ display: 'flex', gap: '24px', flexWrap: 'wrap' }}>
        {/* Left: Employee selector */}
        <div style={{ minWidth: '280px', flex: '0 0 280px' }}>
          <div className="form-group">
            <label><FiUser /> Select Employee</label>
            <select className="form-control" value={selectedEmployee} onChange={e => setSelectedEmployee(e.target.value)}>
              {employees.map(emp => (
                <option key={emp.id} value={emp.id}>{emp.fullName} ({emp.employeeCode || 'N/A'})</option>
              ))}
            </select>
          </div>

          {selectedEmp && (
            <div style={{ marginTop: '16px', padding: '16px', background: 'var(--bg-secondary)', borderRadius: '12px', border: '1px solid var(--border-color)' }}>
              <h4 style={{ marginBottom: '8px' }}>{selectedEmp.fullName}</h4>
              <p style={{ fontSize: '13px', color: 'var(--text-secondary)' }}>
                {selectedEmp.department || 'N/A'} • {selectedEmp.role || 'N/A'}
              </p>
              <p style={{ fontSize: '13px', color: 'var(--text-secondary)' }}>
                {selectedEmp.isSaudi ? '🇸🇦 Saudi' : '🌍 Non-Saudi'} • {selectedEmp.nationality || 'N/A'}
              </p>
              <p style={{ fontSize: '13px', color: 'var(--text-secondary)', marginTop: '8px' }}>
                Base Salary: <strong>{selectedEmp.baseSalary.toFixed(2)} SAR</strong>
              </p>
            </div>
          )}
        </div>

        {/* Right: Salary form */}
        <div style={{ flex: 1, minWidth: '400px' }}>
          <form onSubmit={handleSave}>
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '16px' }}>
              <div className="form-group">
                <label>Basic Salary (SAR)</label>
                <input type="number" step="0.01" className="form-control" value={formData.basic} onChange={e => setFormData({...formData, basic: Number(e.target.value)})} />
              </div>
              <div className="form-group">
                <label>Housing Allowance (SAR)</label>
                <input type="number" step="0.01" className="form-control" value={formData.housing} onChange={e => setFormData({...formData, housing: Number(e.target.value)})} />
              </div>
              <div className="form-group">
                <label>Transport Allowance (SAR)</label>
                <input type="number" step="0.01" className="form-control" value={formData.transport} onChange={e => setFormData({...formData, transport: Number(e.target.value)})} />
              </div>
              <div className="form-group">
                <label>Food Allowance (SAR)</label>
                <input type="number" step="0.01" className="form-control" value={formData.food} onChange={e => setFormData({...formData, food: Number(e.target.value)})} />
              </div>
            </div>

            {/* Summary */}
            <div className="payroll-summary" style={{ marginTop: '24px' }}>
              <div className="summary-box">
                <span className="label">Total Package</span>
                <span className="value font-mono">{totalPackage.toFixed(2)} SAR</span>
              </div>
              <div className="summary-box">
                <span className="label">GOSI Base</span>
                <span className="value font-mono">{gosiBase.toFixed(2)} SAR</span>
              </div>
              <div className="summary-box">
                <span className="label">GOSI (Employee)</span>
                <span className="value font-mono">{gosiEe.toFixed(2)} SAR</span>
              </div>
              <div className="summary-box">
                <span className="label">GOSI (Employer)</span>
                <span className="value font-mono">{gosiEr.toFixed(2)} SAR</span>
              </div>
            </div>

            <div style={{ marginTop: '24px' }}>
              <button type="submit" className="btn btn-primary" disabled={saving}>
                <FiSave /> {saving ? 'Saving...' : 'Save Structure'}
              </button>
            </div>
          </form>
        </div>
      </div>
    </div>
  );
};
