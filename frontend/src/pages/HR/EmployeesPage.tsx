import React, { useEffect, useState } from 'react';
import { hrApi, Employee } from '../../api/hr';
import { FiPlus, FiUser, FiBriefcase, FiEdit2 } from 'react-icons/fi';
import './HrStyles.css';

export const EmployeesPage: React.FC = () => {
  const [employees, setEmployees] = useState<Employee[]>([]);
  const [loading, setLoading] = useState(true);
  const [showModal, setShowModal] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [formData, setFormData] = useState({
    employeeCode: '',
    fullName: '',
    department: '',
    role: '',
    baseSalary: 0,
    taxRate: 0,
    deductionsRate: 0,
    nationalId: '',
    nationality: '',
    isSaudi: false,
    joinDate: '',
    bankName: '',
    iban: '',
  });

  const fetchEmployees = () => hrApi.getEmployees().then(setEmployees).finally(() => setLoading(false));

  useEffect(() => {
    fetchEmployees();
  }, []);

  const resetForm = () => {
    setFormData({
      employeeCode: '', fullName: '', department: '', role: '',
      baseSalary: 0, taxRate: 0, deductionsRate: 0,
      nationalId: '', nationality: '', isSaudi: false,
      joinDate: '', bankName: '', iban: '',
    });
    setEditingId(null);
  };

  const handleEdit = (emp: Employee) => {
    setFormData({
      employeeCode: emp.employeeCode || '',
      fullName: emp.fullName,
      department: emp.department || '',
      role: emp.role || '',
      baseSalary: emp.baseSalary,
      taxRate: emp.taxRate,
      deductionsRate: emp.deductionsRate,
      nationalId: emp.nationalId || '',
      nationality: emp.nationality || '',
      isSaudi: emp.isSaudi || false,
      joinDate: emp.joinDate ? emp.joinDate.split('T')[0] : '',
      bankName: emp.bankName || '',
      iban: emp.iban || '',
    });
    setEditingId(emp.id);
    setShowModal(true);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      if (editingId) {
        await hrApi.updateEmployee(editingId, formData);
      } else {
        await hrApi.createEmployee(formData);
      }
      setShowModal(false);
      resetForm();
      fetchEmployees();
    } catch (err) {
      alert('Failed to save employee');
    }
  };

  if (loading) return <div className="loading-state">Loading employees...</div>;

  return (
    <div className="hr-page glass-panel">
      <div className="page-header">
        <div>
          <h1 className="page-title">Employees Directory</h1>
          <p className="page-subtitle">Manage workforce and HR records</p>
        </div>
        <button className="btn btn-primary" onClick={() => { resetForm(); setShowModal(true); }}><FiPlus /> Add Employee</button>
      </div>

      <div className="employee-grid">
        {employees.map(emp => (
          <div key={emp.id} className="employee-card">
            <div className="emp-avatar">
              <FiUser size={32} />
            </div>
            <div className="emp-details">
              <h4>{emp.fullName}</h4>
              <p className="emp-role"><FiBriefcase /> {emp.role || 'Operator'} • {emp.department || 'Production'}</p>
              <div className="emp-stats">
                <span className="badge badge-neutral">Code: {emp.employeeCode || 'N/A'}</span>
                <span className={`badge ${emp.isActive ? 'badge-success' : 'badge-error'}`}>
                  {emp.isActive ? 'Active' : 'Inactive'}
                </span>
                {emp.isSaudi && <span className="badge badge-neutral">Saudi</span>}
              </div>
              {emp.nationalId && <p style={{ fontSize: '12px', color: 'var(--text-secondary)', marginTop: '4px' }}>ID: {emp.nationalId}</p>}
            </div>
            <button className="icon-btn" onClick={() => handleEdit(emp)} title="Edit" style={{ position: 'absolute', top: '12px', right: '12px' }}>
              <FiEdit2 />
            </button>
          </div>
        ))}
      </div>

      {showModal && (
        <div className="modal-overlay" onClick={() => { setShowModal(false); resetForm(); }}>
          <div className="modal-content" onClick={e => e.stopPropagation()} style={{ maxWidth: '700px' }}>
            <div className="modal-header">
              <h2>{editingId ? 'Edit Employee' : 'Add Employee'}</h2>
              <button className="icon-btn" onClick={() => { setShowModal(false); resetForm(); }}>✕</button>
            </div>
            <form onSubmit={handleSubmit} className="modal-form">
              <div className="form-group">
                <label>Full Name</label>
                <input type="text" className="form-control" required value={formData.fullName} onChange={e => setFormData({...formData, fullName: e.target.value})} />
              </div>
              <div className="form-row">
                <div className="form-group">
                  <label>Employee Code</label>
                  <input type="text" className="form-control" required value={formData.employeeCode} onChange={e => setFormData({...formData, employeeCode: e.target.value})} />
                </div>
                <div className="form-group">
                  <label>Department</label>
                  <input type="text" className="form-control" value={formData.department} onChange={e => setFormData({...formData, department: e.target.value})} />
                </div>
              </div>
              <div className="form-row">
                <div className="form-group">
                  <label>Role</label>
                  <input type="text" className="form-control" value={formData.role} onChange={e => setFormData({...formData, role: e.target.value})} />
                </div>
                <div className="form-group">
                  <label>Base Salary (SAR)</label>
                  <input type="number" step="0.01" className="form-control" required value={formData.baseSalary} onChange={e => setFormData({...formData, baseSalary: Number(e.target.value)})} />
                </div>
              </div>

              {/* KSA Fields */}
              <h3 style={{ marginTop: '24px', marginBottom: '12px', fontSize: '14px', color: 'var(--text-secondary)' }}>KSA Information</h3>
              <div className="form-row">
                <div className="form-group">
                  <label>National ID / Iqama</label>
                  <input type="text" className="form-control" value={formData.nationalId} onChange={e => setFormData({...formData, nationalId: e.target.value})} />
                </div>
                <div className="form-group">
                  <label>Nationality</label>
                  <input type="text" className="form-control" value={formData.nationality} onChange={e => setFormData({...formData, nationality: e.target.value})} />
                </div>
              </div>
              <div className="form-row">
                <div className="form-group" style={{ display: 'flex', alignItems: 'center', gap: '8px', paddingTop: '24px' }}>
                  <input type="checkbox" id="isSaudi" checked={formData.isSaudi} onChange={e => setFormData({...formData, isSaudi: e.target.checked})} />
                  <label htmlFor="isSaudi" style={{ margin: 0 }}>Saudi National (GOSI 9.75% + 11.75%)</label>
                </div>
                <div className="form-group">
                  <label>Join Date</label>
                  <input type="date" className="form-control" value={formData.joinDate} onChange={e => setFormData({...formData, joinDate: e.target.value})} />
                </div>
              </div>

              <h3 style={{ marginTop: '24px', marginBottom: '12px', fontSize: '14px', color: 'var(--text-secondary)' }}>Bank Details (WPS)</h3>
              <div className="form-row">
                <div className="form-group">
                  <label>Bank Name</label>
                  <input type="text" className="form-control" value={formData.bankName} onChange={e => setFormData({...formData, bankName: e.target.value})} placeholder="e.g. AlRajhi Bank" />
                </div>
                <div className="form-group">
                  <label>IBAN</label>
                  <input type="text" className="form-control" value={formData.iban} onChange={e => setFormData({...formData, iban: e.target.value})} placeholder="SA..." />
                </div>
              </div>

              <div className="modal-footer" style={{ marginTop: '32px' }}>
                <button type="button" className="btn btn-outline" onClick={() => { setShowModal(false); resetForm(); }}>Cancel</button>
                <button type="submit" className="btn btn-primary">{editingId ? 'Update' : 'Save'} Employee</button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
