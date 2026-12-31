import React, { useEffect, useState, useRef } from 'react';
import { hrApi, Employee, Attendance } from '../../api/hr';
import { FiPlus, FiClock, FiCheckCircle, FiCalendar, FiUser, FiUpload } from 'react-icons/fi';
import './HrStyles.css';

export const AttendancePage: React.FC = () => {
  const [employees, setEmployees] = useState<Employee[]>([]);
  const [selectedEmployee, setSelectedEmployee] = useState('');
  const [month, setMonth] = useState(() => {
    const now = new Date();
    return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
  });
  const [records, setRecords] = useState<Attendance[]>([]);
  const [loading, setLoading] = useState(true);
  const [showModal, setShowModal] = useState(false);
  const [showImportModal, setShowImportModal] = useState(false);
  const [importResult, setImportResult] = useState<any>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const [formData, setFormData] = useState({
    employeeId: '',
    attendanceDate: new Date().toISOString().split('T')[0],
    checkIn: '08:00',
    checkOut: '17:00'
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

  const fetchRecords = async () => {
    if (!selectedEmployee || !month) return;
    try {
      const data = await hrApi.getAttendance(selectedEmployee, month);
      setRecords(data);
    } catch (err) {
      console.error(err);
    }
  };

  useEffect(() => { fetchEmployees(); }, []);
  useEffect(() => { fetchRecords(); }, [selectedEmployee, month]);

  const handleClockIn = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await hrApi.logAttendance({
        employeeId: formData.employeeId || selectedEmployee,
        attendanceDate: formData.attendanceDate,
        checkIn: formData.checkIn,
        checkOut: formData.checkOut
      });
      setShowModal(false);
      fetchRecords();
    } catch (err) {
      alert('Failed to log attendance');
    }
  };

  const handleImport = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    try {
      const result = await hrApi.importAttendance(file, 'zkteco-biotime');
      setImportResult(result);
      setShowImportModal(true);
      fetchRecords();
    } catch (err: any) {
      alert(err?.response?.data?.message || 'Failed to import attendance');
    }

    // Reset file input
    if (fileInputRef.current) fileInputRef.current.value = '';
  };

  const currentEmployee = employees.find(e => e.id === selectedEmployee);
  const totalHours = records.reduce((sum, r) => sum + r.hours, 0);
  const daysPresent = records.length;

  if (loading) return <div className="loading-state">Loading attendance...</div>;

  return (
    <div className="hr-page glass-panel">
      <div className="page-header">
        <div>
          <h1 className="page-title"><FiClock /> Attendance Tracking</h1>
          <p className="page-subtitle">Daily clock-in/out and timesheet management</p>
        </div>
        <div style={{ display: 'flex', gap: '8px' }}>
          <label className="btn btn-outline" style={{ cursor: 'pointer' }}>
            <FiUpload /> Import ZKTeco
            <input
              ref={fileInputRef}
              type="file"
              accept=".csv,.xls,.xlsx"
              style={{ display: 'none' }}
              onChange={handleImport}
            />
          </label>
          <button className="btn btn-primary" onClick={() => {
            setFormData({
              employeeId: selectedEmployee,
              attendanceDate: new Date().toISOString().split('T')[0],
              checkIn: '08:00',
              checkOut: '17:00'
            });
            setShowModal(true);
          }}>
            <FiPlus /> Log Attendance
          </button>
        </div>
      </div>

      {/* Filters */}
      <div className="attendance-filters" style={{ display: 'flex', gap: '16px', marginBottom: '24px', flexWrap: 'wrap' }}>
        <div className="form-group" style={{ minWidth: '250px' }}>
          <label><FiUser /> Employee</label>
          <select className="form-control" value={selectedEmployee} onChange={e => setSelectedEmployee(e.target.value)}>
            {employees.map(emp => (
              <option key={emp.id} value={emp.id}>{emp.fullName} ({emp.employeeCode || 'N/A'})</option>
            ))}
          </select>
        </div>
        <div className="form-group" style={{ minWidth: '180px' }}>
          <label><FiCalendar /> Month</label>
          <input type="month" className="form-control" value={month} onChange={e => setMonth(e.target.value)} />
        </div>
      </div>

      {/* Summary Cards */}
      <div className="payroll-summary" style={{ marginBottom: '24px' }}>
        <div className="summary-box">
          <span className="label">Employee</span>
          <span className="value">{currentEmployee?.fullName || '-'}</span>
        </div>
        <div className="summary-box">
          <span className="label">Days Present</span>
          <span className="value font-mono">{daysPresent}</span>
        </div>
        <div className="summary-box">
          <span className="label">Total Hours</span>
          <span className="value font-mono text-success">{totalHours.toFixed(1)}h</span>
        </div>
        <div className="summary-box">
          <span className="label">Avg Hours/Day</span>
          <span className="value font-mono">{daysPresent > 0 ? (totalHours / daysPresent).toFixed(1) : '0.0'}h</span>
        </div>
      </div>

      {/* Records Table */}
      <div style={{ background: 'var(--bg-secondary)', borderRadius: '12px', border: '1px solid var(--border-color)', overflow: 'auto' }}>
        <table style={{ width: '100%', borderCollapse: 'collapse' }}>
          <thead>
            <tr>
              <th style={thStyle}>Date</th>
              <th style={thStyle}>Day</th>
              <th style={thStyle}>Check In</th>
              <th style={thStyle}>Check Out</th>
              <th style={thStyle}>Hours</th>
              <th style={thStyle}>Source</th>
              <th style={thStyle}>Status</th>
            </tr>
          </thead>
          <tbody>
            {records.map(r => {
              const d = new Date(r.attendanceDate);
              const dayName = d.toLocaleDateString('en', { weekday: 'short' });
              return (
                <tr key={r.id} style={{ borderBottom: '1px solid var(--border-color)' }}>
                  <td style={tdStyle} className="font-mono">{d.toLocaleDateString()}</td>
                  <td style={tdStyle}>{dayName}</td>
                  <td style={tdStyle} className="font-mono">{r.checkIn || '-'}</td>
                  <td style={tdStyle} className="font-mono">{r.checkOut || '-'}</td>
                  <td style={tdStyle} className="font-mono font-bold text-success">{r.hours.toFixed(1)}</td>
                  <td style={tdStyle}>
                    <span className={`badge ${r.source === 'IMPORT' ? 'badge-neutral' : 'badge-success'}`}>{r.source || 'MANUAL'}</span>
                  </td>
                  <td style={tdStyle}>
                    <span className="badge badge-success"><FiCheckCircle /> Present</span>
                  </td>
                </tr>
              );
            })}
            {records.length === 0 && (
              <tr>
                <td colSpan={7} style={{ ...tdStyle, textAlign: 'center', color: 'var(--text-secondary)', fontStyle: 'italic' }}>
                  No attendance records for this period.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>

      {/* Log Attendance Modal */}
      {showModal && (
        <div className="modal-overlay" onClick={() => setShowModal(false)}>
          <div className="modal-content" onClick={e => e.stopPropagation()} style={{ maxWidth: '500px' }}>
            <div className="modal-header">
              <h2>Log Attendance</h2>
              <button className="icon-btn" onClick={() => setShowModal(false)}>✕</button>
            </div>
            <form onSubmit={handleClockIn} className="modal-form">
              <div className="form-group">
                <label>Employee</label>
                <select className="form-control" required value={formData.employeeId} onChange={e => setFormData({...formData, employeeId: e.target.value})}>
                  {employees.map(emp => (
                    <option key={emp.id} value={emp.id}>{emp.fullName}</option>
                  ))}
                </select>
              </div>
              <div className="form-group">
                <label>Date</label>
                <input type="date" className="form-control" required value={formData.attendanceDate} onChange={e => setFormData({...formData, attendanceDate: e.target.value})} />
              </div>
              <div className="form-row" style={{ display: 'flex', gap: '16px' }}>
                <div className="form-group" style={{ flex: 1 }}>
                  <label>Check In</label>
                  <input type="time" className="form-control" required value={formData.checkIn} onChange={e => setFormData({...formData, checkIn: e.target.value})} />
                </div>
                <div className="form-group" style={{ flex: 1 }}>
                  <label>Check Out</label>
                  <input type="time" className="form-control" required value={formData.checkOut} onChange={e => setFormData({...formData, checkOut: e.target.value})} />
                </div>
              </div>
              <div className="modal-footer" style={{ marginTop: '32px' }}>
                <button type="button" className="btn btn-outline" onClick={() => setShowModal(false)}>Cancel</button>
                <button type="submit" className="btn btn-primary">Save Record</button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Import Result Modal */}
      {showImportModal && importResult && (
        <div className="modal-overlay" onClick={() => setShowImportModal(false)}>
          <div className="modal-content" onClick={e => e.stopPropagation()} style={{ maxWidth: '500px' }}>
            <div className="modal-header">
              <h2>Import Results</h2>
              <button className="icon-btn" onClick={() => setShowImportModal(false)}>✕</button>
            </div>
            <div style={{ padding: '24px' }}>
              <div className="payroll-summary">
                <div className="summary-box">
                  <span className="label">Imported</span>
                  <span className="value font-mono text-success">{importResult.imported}</span>
                </div>
                <div className="summary-box">
                  <span className="label">Updated</span>
                  <span className="value font-mono">{importResult.updated}</span>
                </div>
                <div className="summary-box">
                  <span className="label">Skipped</span>
                  <span className="value font-mono">{importResult.skipped}</span>
                </div>
              </div>
              {importResult.errors?.length > 0 && (
                <div style={{ marginTop: '16px' }}>
                  <h4 style={{ color: 'var(--text-secondary)' }}>Errors:</h4>
                  <ul style={{ fontSize: '13px', color: 'var(--text-secondary)' }}>
                    {importResult.errors.slice(0, 10).map((err: any, i: number) => (
                      <li key={i}>Row {err.row}: {err.reason}</li>
                    ))}
                  </ul>
                </div>
              )}
              <div className="modal-footer" style={{ marginTop: '24px' }}>
                <button className="btn btn-primary" onClick={() => setShowImportModal(false)}>Close</button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

const thStyle: React.CSSProperties = {
  padding: '16px',
  textAlign: 'left',
  borderBottom: '1px solid var(--border-color)',
  fontWeight: 600,
  color: 'var(--text-secondary)',
  background: 'var(--bg-secondary)',
  position: 'sticky',
  top: 0
};

const tdStyle: React.CSSProperties = {
  padding: '16px',
  textAlign: 'left'
};
