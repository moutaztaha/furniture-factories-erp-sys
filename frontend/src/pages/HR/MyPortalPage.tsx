import { useState, useEffect } from 'react';
import { myHrApi, MyPayslip, MyAttendance, MyLeave, MyExpense } from '../../api/myHr';
import toast from 'react-hot-toast';

type Tab = 'payslips' | 'attendance' | 'leaves' | 'expenses';

function formatSAR(amount: number) {
  return new Intl.NumberFormat('en-SA', { style: 'currency', currency: 'SAR', minimumFractionDigits: 2 }).format(amount);
}

export function MyPortalPage() {
  const [tab, setTab] = useState<Tab>('payslips');
  const [payslips, setPayslips] = useState<MyPayslip[]>([]);
  const [attendance, setAttendance] = useState<MyAttendance[]>([]);
  const [leaves, setLeaves] = useState<MyLeave[]>([]);
  const [expenses, setExpenses] = useState<MyExpense[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  // Leave form
  const [showLeaveForm, setShowLeaveForm] = useState(false);
  const [leaveForm, setLeaveForm] = useState({ leaveType: 'ANNUAL', startDate: '', endDate: '', reason: '' });

  // Expense form
  const [showExpenseForm, setShowExpenseForm] = useState(false);
  const [expenseForm, setExpenseForm] = useState({ description: '', amount: '', categoryId: '', expenseDate: new Date().toISOString().slice(0, 10), paymentMethod: 'CASH' });

  // Attendance month filter
  const [attMonth, setAttMonth] = useState(() => {
    const d = new Date();
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
  });

  useEffect(() => { loadTab(); }, [tab, attMonth]);

  const loadTab = async () => {
    setLoading(true);
    setError('');
    try {
      switch (tab) {
        case 'payslips': {
          const data = await myHrApi.getPayslips();
          setPayslips(data.payrollLines || []);
          break;
        }
        case 'attendance': {
          const data = await myHrApi.getAttendance(attMonth);
          setAttendance(data);
          break;
        }
        case 'leaves': {
          const data = await myHrApi.getLeaves();
          setLeaves(data);
          break;
        }
        case 'expenses': {
          const data = await myHrApi.getExpenses();
          setExpenses(data);
          break;
        }
      }
    } catch (e: any) {
      const msg = e?.response?.data?.message || 'Failed to load data';
      setError(msg);
    }
    setLoading(false);
  };

  const submitLeave = async () => {
    if (!leaveForm.startDate || !leaveForm.endDate) { toast.error('Select dates'); return; }
    try {
      await myHrApi.submitLeave(leaveForm);
      toast.success('Leave request submitted');
      setShowLeaveForm(false);
      setLeaveForm({ leaveType: 'ANNUAL', startDate: '', endDate: '', reason: '' });
      loadTab();
    } catch (e: any) { toast.error(e?.response?.data?.message || 'Failed'); }
  };

  const submitExpense = async () => {
    if (!expenseForm.description || !expenseForm.amount) { toast.error('Fill required fields'); return; }
    try {
      await myHrApi.submitExpense({
        description: expenseForm.description,
        amount: parseFloat(expenseForm.amount),
        categoryId: expenseForm.categoryId,
        expenseDate: expenseForm.expenseDate,
        paymentMethod: expenseForm.paymentMethod,
      });
      toast.success('Expense submitted');
      setShowExpenseForm(false);
      setExpenseForm({ description: '', amount: '', categoryId: '', expenseDate: new Date().toISOString().slice(0, 10), paymentMethod: 'CASH' });
      loadTab();
    } catch (e: any) { toast.error(e?.response?.data?.message || 'Failed'); }
  };

  const tabs: { key: Tab; label: string }[] = [
    { key: 'payslips', label: 'My Payslips' },
    { key: 'attendance', label: 'My Attendance' },
    { key: 'leaves', label: 'My Leaves' },
    { key: 'expenses', label: 'My Expenses' },
  ];

  return (
    <div className="page-container">
      <div className="page-header">
        <h1>My Portal</h1>
      </div>

      {/* Tabs */}
      <div style={{ display: 'flex', gap: '0.5rem', marginBottom: '1.5rem', flexWrap: 'wrap' }}>
        {tabs.map(t => (
          <button
            key={t.key}
            className={`btn ${tab === t.key ? 'btn-primary' : ''}`}
            onClick={() => setTab(t.key)}
          >
            {t.label}
          </button>
        ))}
      </div>

      {error && (
        <div className="glass-card" style={{ padding: '1.5rem', color: '#ef4444', marginBottom: '1rem' }}>
          {error}
        </div>
      )}

      {loading ? (
        <div style={{ textAlign: 'center', padding: '2rem', color: 'var(--text-muted)' }}>Loading...</div>
      ) : (
        <>
          {/* Payslips Tab */}
          {tab === 'payslips' && (
            <div className="glass-card" style={{ overflowX: 'auto' }}>
              <table className="data-table">
                <thead>
                  <tr>
                    <th>Period</th>
                    <th>Status</th>
                    <th>Basic</th>
                    <th>Gross</th>
                    <th>Deductions</th>
                    <th>Net Pay</th>
                  </tr>
                </thead>
                <tbody>
                  {payslips.map(p => (
                    <tr key={p.id}>
                      <td>{p.run?.periodFrom ? new Date(p.run.periodFrom).toLocaleDateString() + ' – ' + new Date(p.run.periodTo!).toLocaleDateString() : '—'}</td>
                      <td><span className={`badge ${p.run?.status === 'PAID' ? 'badge-success' : 'badge-warning'}`}>{p.run?.status || '—'}</span></td>
                      <td>{formatSAR(p.basicSalary || 0)}</td>
                      <td>{formatSAR(p.grossPay || 0)}</td>
                      <td>{formatSAR(p.totalDeductions || 0)}</td>
                      <td style={{ fontWeight: 600 }}>{formatSAR(p.netPay || 0)}</td>
                    </tr>
                  ))}
                  {payslips.length === 0 && <tr><td colSpan={6} style={{ textAlign: 'center', color: 'var(--text-muted)' }}>No payslips found</td></tr>}
                </tbody>
              </table>
            </div>
          )}

          {/* Attendance Tab */}
          {tab === 'attendance' && (
            <>
              <div style={{ marginBottom: '1rem' }}>
                <input className="input" type="month" value={attMonth} onChange={e => setAttMonth(e.target.value)} />
              </div>
              <div className="glass-card" style={{ overflowX: 'auto' }}>
                <table className="data-table">
                  <thead>
                    <tr>
                      <th>Date</th>
                      <th>Check In</th>
                      <th>Check Out</th>
                      <th>Hours</th>
                      <th>Source</th>
                    </tr>
                  </thead>
                  <tbody>
                    {attendance.map(a => (
                      <tr key={a.id}>
                        <td>{new Date(a.attendanceDate).toLocaleDateString()}</td>
                        <td>{a.checkIn || '—'}</td>
                        <td>{a.checkOut || '—'}</td>
                        <td>{a.hours.toFixed(1)}</td>
                        <td>{a.source}</td>
                      </tr>
                    ))}
                    {attendance.length === 0 && <tr><td colSpan={5} style={{ textAlign: 'center', color: 'var(--text-muted)' }}>No attendance records</td></tr>}
                  </tbody>
                </table>
              </div>
            </>
          )}

          {/* Leaves Tab */}
          {tab === 'leaves' && (
            <>
              <div style={{ marginBottom: '1rem' }}>
                <button className="btn btn-primary" onClick={() => setShowLeaveForm(true)}>+ Request Leave</button>
              </div>
              <div className="glass-card" style={{ overflowX: 'auto' }}>
                <table className="data-table">
                  <thead>
                    <tr>
                      <th>Type</th>
                      <th>Start</th>
                      <th>End</th>
                      <th>Status</th>
                      <th>Reason</th>
                    </tr>
                  </thead>
                  <tbody>
                    {leaves.map(l => (
                      <tr key={l.id}>
                        <td>{l.type}</td>
                        <td>{new Date(l.startDate).toLocaleDateString()}</td>
                        <td>{new Date(l.endDate).toLocaleDateString()}</td>
                        <td><span className={`badge ${l.status === 'APPROVED' ? 'badge-success' : l.status === 'REJECTED' ? 'badge-muted' : 'badge-warning'}`}>{l.status}</span></td>
                        <td>{l.reason || '—'}</td>
                      </tr>
                    ))}
                    {leaves.length === 0 && <tr><td colSpan={5} style={{ textAlign: 'center', color: 'var(--text-muted)' }}>No leave requests</td></tr>}
                  </tbody>
                </table>
              </div>

              {showLeaveForm && (
                <div className="modal-overlay" onClick={() => setShowLeaveForm(false)}>
                  <div className="modal-content" onClick={e => e.stopPropagation()} style={{ maxWidth: '400px' }}>
                    <h2>Request Leave</h2>
                    <div style={{ display: 'flex', flexDirection: 'column', gap: '0.75rem' }}>
                      <div>
                        <label style={{ fontSize: '0.85rem' }}>Leave Type</label>
                        <select className="input" value={leaveForm.leaveType} onChange={e => setLeaveForm({ ...leaveForm, leaveType: e.target.value })}>
                          <option value="ANNUAL">Annual</option>
                          <option value="SICK">Sick</option>
                          <option value="UNPAID">Unpaid</option>
                          <option value="OTHER">Other</option>
                        </select>
                      </div>
                      <div>
                        <label style={{ fontSize: '0.85rem' }}>Start Date</label>
                        <input className="input" type="date" value={leaveForm.startDate} onChange={e => setLeaveForm({ ...leaveForm, startDate: e.target.value })} />
                      </div>
                      <div>
                        <label style={{ fontSize: '0.85rem' }}>End Date</label>
                        <input className="input" type="date" value={leaveForm.endDate} onChange={e => setLeaveForm({ ...leaveForm, endDate: e.target.value })} />
                      </div>
                      <div>
                        <label style={{ fontSize: '0.85rem' }}>Reason</label>
                        <input className="input" value={leaveForm.reason} onChange={e => setLeaveForm({ ...leaveForm, reason: e.target.value })} />
                      </div>
                    </div>
                    <div style={{ display: 'flex', gap: '1rem', marginTop: '1.5rem', justifyContent: 'flex-end' }}>
                      <button className="btn" onClick={() => setShowLeaveForm(false)}>Cancel</button>
                      <button className="btn btn-primary" onClick={submitLeave}>Submit</button>
                    </div>
                  </div>
                </div>
              )}
            </>
          )}

          {/* Expenses Tab */}
          {tab === 'expenses' && (
            <>
              <div style={{ marginBottom: '1rem' }}>
                <button className="btn btn-primary" onClick={() => setShowExpenseForm(true)}>+ Submit Expense</button>
              </div>
              <div className="glass-card" style={{ overflowX: 'auto' }}>
                <table className="data-table">
                  <thead>
                    <tr>
                      <th>Number</th>
                      <th>Description</th>
                      <th>Amount</th>
                      <th>Date</th>
                      <th>Status</th>
                    </tr>
                  </thead>
                  <tbody>
                    {expenses.map(e => (
                      <tr key={e.id}>
                        <td>{e.expenseNumber}</td>
                        <td>{e.description}</td>
                        <td>{formatSAR(e.totalAmount)}</td>
                        <td>{new Date(e.expenseDate).toLocaleDateString()}</td>
                        <td><span className={`badge ${e.status === 'POSTED' ? 'badge-success' : e.status === 'REJECTED' ? 'badge-muted' : 'badge-warning'}`}>{e.status}</span></td>
                      </tr>
                    ))}
                    {expenses.length === 0 && <tr><td colSpan={5} style={{ textAlign: 'center', color: 'var(--text-muted)' }}>No expenses</td></tr>}
                  </tbody>
                </table>
              </div>

              {showExpenseForm && (
                <div className="modal-overlay" onClick={() => setShowExpenseForm(false)}>
                  <div className="modal-content" onClick={e => e.stopPropagation()} style={{ maxWidth: '400px' }}>
                    <h2>Submit Expense</h2>
                    <div style={{ display: 'flex', flexDirection: 'column', gap: '0.75rem' }}>
                      <div>
                        <label style={{ fontSize: '0.85rem' }}>Description</label>
                        <input className="input" value={expenseForm.description} onChange={e => setExpenseForm({ ...expenseForm, description: e.target.value })} />
                      </div>
                      <div>
                        <label style={{ fontSize: '0.85rem' }}>Amount (SAR)</label>
                        <input className="input" type="number" value={expenseForm.amount} onChange={e => setExpenseForm({ ...expenseForm, amount: e.target.value })} />
                      </div>
                      <div>
                        <label style={{ fontSize: '0.85rem' }}>Date</label>
                        <input className="input" type="date" value={expenseForm.expenseDate} onChange={e => setExpenseForm({ ...expenseForm, expenseDate: e.target.value })} />
                      </div>
                      <div>
                        <label style={{ fontSize: '0.85rem' }}>Payment Method</label>
                        <select className="input" value={expenseForm.paymentMethod} onChange={e => setExpenseForm({ ...expenseForm, paymentMethod: e.target.value })}>
                          <option value="CASH">Cash</option>
                          <option value="BANK">Bank</option>
                          <option value="CREDIT">Credit</option>
                        </select>
                      </div>
                    </div>
                    <div style={{ display: 'flex', gap: '1rem', marginTop: '1.5rem', justifyContent: 'flex-end' }}>
                      <button className="btn" onClick={() => setShowExpenseForm(false)}>Cancel</button>
                      <button className="btn btn-primary" onClick={submitExpense}>Submit</button>
                    </div>
                  </div>
                </div>
              )}
            </>
          )}
        </>
      )}
    </div>
  );
}
