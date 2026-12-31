import React, { useEffect, useState } from 'react';
import toast from 'react-hot-toast';
import { FiPlus } from 'react-icons/fi';
import { expensesApi, Expense, CreateExpenseData, ExpenseCategory, CashAccount } from '../../api/expenses';
import './ExpensesStyles.css';

export const ExpensesPage: React.FC = () => {
  const [expenses, setExpenses] = useState<Expense[]>([]);
  const [categories, setCategories] = useState<ExpenseCategory[]>([]);
  const [cashAccounts, setCashAccounts] = useState<CashAccount[]>([]);
  const [loading, setLoading] = useState(true);
  const [tab, setTab] = useState<string>('');
  const [showModal, setShowModal] = useState(false);
  const [rejectId, setRejectId] = useState<string | null>(null);
  const [rejectReason, setRejectReason] = useState('');

  const [form, setForm] = useState<CreateExpenseData>({
    categoryId: '',
    description: '',
    paymentMethod: 'CASH',
    amount: 0,
  });

  const load = async () => {
    setLoading(true);
    try {
      const [data, cats, accounts] = await Promise.all([
        expensesApi.findAll(tab || undefined),
        expensesApi.getCategories(),
        expensesApi.getCashAccounts(),
      ]);
      setExpenses(data);
      setCategories(cats);
      setCashAccounts(accounts);
    } catch (err: any) {
      toast.error(err.response?.data?.message || 'Failed to load expenses');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => { load(); }, [tab]);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!form.categoryId || !form.description || form.amount <= 0) {
      toast.error('Category, description, and amount are required');
      return;
    }
    try {
      await expensesApi.create(form);
      toast.success('Expense recorded');
      setShowModal(false);
      setForm({ categoryId: '', description: '', paymentMethod: 'CASH', amount: 0 });
      load();
    } catch (err: any) {
      toast.error(err.response?.data?.message || 'Failed to create expense');
    }
  };

  const handleApprove = async (id: string) => {
    try {
      await expensesApi.approve(id);
      toast.success('Expense approved & posted');
      load();
    } catch (err: any) {
      toast.error(err.response?.data?.message || 'Failed to approve');
    }
  };

  const handleReject = async () => {
    if (!rejectId || !rejectReason) return;
    try {
      await expensesApi.reject(rejectId, rejectReason);
      toast.success('Expense rejected');
      setRejectId(null);
      setRejectReason('');
      load();
    } catch (err: any) {
      toast.error(err.response?.data?.message || 'Failed to reject');
    }
  };

  const statusBadge = (status: string) => {
    const cls = status === 'POSTED' ? 'badge-posted' : status === 'PENDING' ? 'badge-pending' : status === 'APPROVED' ? 'badge-approved' : 'badge-rejected';
    return <span className={`badge ${cls}`}>{status}</span>;
  };

  return (
    <div className="expenses-page">
      <div className="page-header">
        <h1>Daily Expenses</h1>
        <button className="btn-primary" onClick={() => setShowModal(true)}>
          <FiPlus /> New Expense
        </button>
      </div>

      <div className="tabs">
        <button className={`tab-btn ${tab === '' ? 'active' : ''}`} onClick={() => setTab('')}>All</button>
        <button className={`tab-btn ${tab === 'PENDING' ? 'active' : ''}`} onClick={() => setTab('PENDING')}>Pending</button>
        <button className={`tab-btn ${tab === 'POSTED' ? 'active' : ''}`} onClick={() => setTab('POSTED')}>Posted</button>
        <button className={`tab-btn ${tab === 'REJECTED' ? 'active' : ''}`} onClick={() => setTab('REJECTED')}>Rejected</button>
      </div>

      <div className="table-container">
        {loading ? (
          <div className="empty-state">Loading...</div>
        ) : expenses.length === 0 ? (
          <div className="empty-state">No expenses found</div>
        ) : (
          <table className="data-table">
            <thead>
              <tr>
                <th>#</th>
                <th>Date</th>
                <th>Description</th>
                <th>Vendor</th>
                <th>Method</th>
                <th>Amount</th>
                <th>VAT</th>
                <th>Total</th>
                <th>Status</th>
                <th>Actions</th>
              </tr>
            </thead>
            <tbody>
              {expenses.map((exp) => (
                <tr key={exp.id}>
                  <td>{exp.expenseNumber}</td>
                  <td>{new Date(exp.expenseDate).toLocaleDateString()}</td>
                  <td>{exp.description}</td>
                  <td>{exp.vendorName || '—'}</td>
                  <td>{exp.paymentMethod}</td>
                  <td>{exp.amount.toFixed(2)}</td>
                  <td>{exp.vatAmount.toFixed(2)}</td>
                  <td><strong>{exp.totalAmount.toFixed(2)}</strong></td>
                  <td>{statusBadge(exp.status)}</td>
                  <td>
                    {exp.status === 'PENDING' && (
                      <>
                        <button className="btn-sm btn-approve" onClick={() => handleApprove(exp.id)}>Approve</button>{' '}
                        <button className="btn-sm btn-reject" onClick={() => setRejectId(exp.id)}>Reject</button>
                      </>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>

      {/* Create Modal */}
      {showModal && (
        <div className="modal-overlay" onClick={() => setShowModal(false)}>
          <div className="modal" onClick={(e) => e.stopPropagation()}>
            <h2>New Expense</h2>
            <form onSubmit={handleCreate}>
              <div className="form-group">
                <label>Category</label>
                <select value={form.categoryId} onChange={(e) => setForm({ ...form, categoryId: e.target.value })}>
                  <option value="">Select category...</option>
                  {categories.filter(c => c.isActive).map((c) => (
                    <option key={c.id} value={c.id}>{c.name}</option>
                  ))}
                </select>
              </div>
              <div className="form-group">
                <label>Description</label>
                <input value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} placeholder="What was this expense for?" />
              </div>
              <div className="form-row">
                <div className="form-group">
                  <label>Amount (SAR)</label>
                  <input type="number" step="0.01" min="0" value={form.amount || ''} onChange={(e) => setForm({ ...form, amount: parseFloat(e.target.value) || 0 })} />
                </div>
                <div className="form-group">
                  <label>VAT Rate (%)</label>
                  <input type="number" step="0.01" min="0" value={form.vatRate ?? ''} onChange={(e) => setForm({ ...form, vatRate: parseFloat(e.target.value) || 0 })} placeholder="15" />
                </div>
              </div>
              <div className="form-row">
                <div className="form-group">
                  <label>Payment Method</label>
                  <select value={form.paymentMethod} onChange={(e) => setForm({ ...form, paymentMethod: e.target.value })}>
                    <option value="CASH">Cash</option>
                    <option value="BANK">Bank</option>
                    <option value="CREDIT">Credit (AP)</option>
                  </select>
                </div>
                {(form.paymentMethod === 'CASH' || form.paymentMethod === 'BANK') && (
                  <div className="form-group">
                    <label>Cash Account</label>
                    <select value={form.cashAccountId || ''} onChange={(e) => setForm({ ...form, cashAccountId: e.target.value })}>
                      <option value="">Select account...</option>
                      {cashAccounts.filter(a => a.isActive).map((a) => (
                        <option key={a.id} value={a.id}>{a.name} ({a.type})</option>
                      ))}
                    </select>
                  </div>
                )}
              </div>
              <div className="form-group">
                <label>Vendor Name (optional)</label>
                <input value={form.vendorName || ''} onChange={(e) => setForm({ ...form, vendorName: e.target.value })} />
              </div>
              {form.paymentMethod === 'CREDIT' && (
                <div className="form-group">
                  <label>Creditor Name</label>
                  <input value={form.creditorName || ''} onChange={(e) => setForm({ ...form, creditorName: e.target.value })} />
                </div>
              )}
              <div className="form-actions">
                <button type="button" className="btn-sm" onClick={() => setShowModal(false)}>Cancel</button>
                <button type="submit" className="btn-primary">Save Expense</button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Reject Modal */}
      {rejectId && (
        <div className="modal-overlay" onClick={() => setRejectId(null)}>
          <div className="modal" onClick={(e) => e.stopPropagation()}>
            <h2>Reject Expense</h2>
            <div className="form-group">
              <label>Reason for rejection</label>
              <textarea value={rejectReason} onChange={(e) => setRejectReason(e.target.value)} rows={3} placeholder="Enter reason..." />
            </div>
            <div className="form-actions">
              <button className="btn-sm" onClick={() => setRejectId(null)}>Cancel</button>
              <button className="btn-primary" onClick={handleReject}>Reject</button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

export default ExpensesPage;
