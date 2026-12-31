import React, { useEffect, useState } from 'react';
import toast from 'react-hot-toast';
import { FiPlus } from 'react-icons/fi';
import { expensesApi, CashAccount, CashStatement, CreateCashAccountData, CreateCashTransferData } from '../../api/expenses';
import './ExpensesStyles.css';

export const CashAccountsPage: React.FC = () => {
  const [accounts, setAccounts] = useState<CashAccount[]>([]);
  const [loading, setLoading] = useState(true);
  const [showCreateModal, setShowCreateModal] = useState(false);
  const [showTransferModal, setShowTransferModal] = useState(false);
  const [statement, setStatement] = useState<CashStatement | null>(null);
  const [statementAccountId, setStatementAccountId] = useState<string | null>(null);

  const [createForm, setCreateForm] = useState<CreateCashAccountData>({
    name: '',
    type: 'CASH',
    glAccountId: '',
    openingBalance: 0,
  });

  const [transferForm, setTransferForm] = useState<CreateCashTransferData>({
    fromAccountId: '',
    toAccountId: '',
    amount: 0,
  });

  const load = async () => {
    setLoading(true);
    try {
      const data = await expensesApi.getCashAccounts();
      setAccounts(data);
    } catch (err: any) {
      toast.error(err.response?.data?.message || 'Failed to load cash accounts');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => { load(); }, []);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!createForm.name || !createForm.glAccountId) {
      toast.error('Name and GL Account are required');
      return;
    }
    try {
      await expensesApi.createCashAccount(createForm);
      toast.success('Cash account created');
      setShowCreateModal(false);
      setCreateForm({ name: '', type: 'CASH', glAccountId: '', openingBalance: 0 });
      load();
    } catch (err: any) {
      toast.error(err.response?.data?.message || 'Failed to create');
    }
  };

  const handleTransfer = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!transferForm.fromAccountId || !transferForm.toAccountId || transferForm.amount <= 0) {
      toast.error('All fields are required');
      return;
    }
    try {
      await expensesApi.createTransfer(transferForm);
      toast.success('Transfer completed');
      setShowTransferModal(false);
      setTransferForm({ fromAccountId: '', toAccountId: '', amount: 0 });
      load();
    } catch (err: any) {
      toast.error(err.response?.data?.message || 'Transfer failed');
    }
  };

  const viewStatement = async (accountId: string) => {
    try {
      const data = await expensesApi.getStatement(accountId);
      setStatement(data);
      setStatementAccountId(accountId);
    } catch (err: any) {
      toast.error(err.response?.data?.message || 'Failed to load statement');
    }
  };

  return (
    <div className="expenses-page">
      <div className="page-header">
        <h1>Cash Accounts</h1>
        <div style={{ display: 'flex', gap: 8 }}>
          <button className="btn-sm" onClick={() => setShowTransferModal(true)}>Transfer</button>
          <button className="btn-primary" onClick={() => setShowCreateModal(true)}>
            <FiPlus /> New Account
          </button>
        </div>
      </div>

      {loading ? (
        <div className="empty-state">Loading...</div>
      ) : accounts.length === 0 ? (
        <div className="empty-state">No cash accounts yet. Create one to get started.</div>
      ) : (
        <>
          <div className="balance-cards">
            {accounts.map((acc) => (
              <div key={acc.id} className="balance-card" onClick={() => viewStatement(acc.id)} style={{ cursor: 'pointer' }}>
                <h3>{acc.name}</h3>
                <div className="amount">{acc.currentBalance.toLocaleString('en-SA', { minimumFractionDigits: 2 })} SAR</div>
                <span className="type-badge">{acc.type}</span>
              </div>
            ))}
          </div>

          {/* Statement */}
          {statement && (
            <div className="table-container">
              <div style={{ padding: '12px 16px', borderBottom: '1px solid var(--border-color)', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <strong>Statement: {statement.account.name}</strong>
                <button className="btn-sm" onClick={() => setStatement(null)}>Close</button>
              </div>
              {statement.entries.length === 0 ? (
                <div className="empty-state">No transactions found</div>
              ) : (
                <table className="data-table">
                  <thead>
                    <tr>
                      <th>Date</th>
                      <th>Type</th>
                      <th>Reference</th>
                      <th>Description</th>
                      <th>Debit</th>
                      <th>Credit</th>
                    </tr>
                  </thead>
                  <tbody>
                    {statement.entries.map((entry, i) => (
                      <tr key={i}>
                        <td>{new Date(entry.date).toLocaleDateString()}</td>
                        <td>{entry.type}</td>
                        <td>{entry.reference}</td>
                        <td>{entry.description}</td>
                        <td style={{ color: entry.debit > 0 ? '#dc2626' : undefined }}>{entry.debit > 0 ? entry.debit.toFixed(2) : '—'}</td>
                        <td style={{ color: entry.credit > 0 ? '#16a34a' : undefined }}>{entry.credit > 0 ? entry.credit.toFixed(2) : '—'}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </div>
          )}
        </>
      )}

      {/* Create Modal */}
      {showCreateModal && (
        <div className="modal-overlay" onClick={() => setShowCreateModal(false)}>
          <div className="modal" onClick={(e) => e.stopPropagation()}>
            <h2>New Cash Account</h2>
            <form onSubmit={handleCreate}>
              <div className="form-group">
                <label>Account Name</label>
                <input value={createForm.name} onChange={(e) => setCreateForm({ ...createForm, name: e.target.value })} placeholder="e.g. Main Cash Box" />
              </div>
              <div className="form-row">
                <div className="form-group">
                  <label>Type</label>
                  <select value={createForm.type} onChange={(e) => setCreateForm({ ...createForm, type: e.target.value as 'CASH' | 'BANK' })}>
                    <option value="CASH">Cash</option>
                    <option value="BANK">Bank</option>
                  </select>
                </div>
                <div className="form-group">
                  <label>Opening Balance (SAR)</label>
                  <input type="number" step="0.01" min="0" value={createForm.openingBalance || ''} onChange={(e) => setCreateForm({ ...createForm, openingBalance: parseFloat(e.target.value) || 0 })} />
                </div>
              </div>
              <div className="form-group">
                <label>GL Account ID</label>
                <input value={createForm.glAccountId} onChange={(e) => setCreateForm({ ...createForm, glAccountId: e.target.value })} placeholder="Accounting account ID" />
              </div>
              <div className="form-actions">
                <button type="button" className="btn-sm" onClick={() => setShowCreateModal(false)}>Cancel</button>
                <button type="submit" className="btn-primary">Create</button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Transfer Modal */}
      {showTransferModal && (
        <div className="modal-overlay" onClick={() => setShowTransferModal(false)}>
          <div className="modal" onClick={(e) => e.stopPropagation()}>
            <h2>Cash Transfer</h2>
            <form onSubmit={handleTransfer}>
              <div className="form-group">
                <label>From Account</label>
                <select value={transferForm.fromAccountId} onChange={(e) => setTransferForm({ ...transferForm, fromAccountId: e.target.value })}>
                  <option value="">Select source...</option>
                  {accounts.filter(a => a.isActive).map((a) => (
                    <option key={a.id} value={a.id}>{a.name} (Balance: {a.currentBalance.toFixed(2)})</option>
                  ))}
                </select>
              </div>
              <div className="form-group">
                <label>To Account</label>
                <select value={transferForm.toAccountId} onChange={(e) => setTransferForm({ ...transferForm, toAccountId: e.target.value })}>
                  <option value="">Select destination...</option>
                  {accounts.filter(a => a.isActive && a.id !== transferForm.fromAccountId).map((a) => (
                    <option key={a.id} value={a.id}>{a.name}</option>
                  ))}
                </select>
              </div>
              <div className="form-group">
                <label>Amount (SAR)</label>
                <input type="number" step="0.01" min="0" value={transferForm.amount || ''} onChange={(e) => setTransferForm({ ...transferForm, amount: parseFloat(e.target.value) || 0 })} />
              </div>
              <div className="form-group">
                <label>Notes (optional)</label>
                <input value={transferForm.notes || ''} onChange={(e) => setTransferForm({ ...transferForm, notes: e.target.value })} />
              </div>
              <div className="form-actions">
                <button type="button" className="btn-sm" onClick={() => setShowTransferModal(false)}>Cancel</button>
                <button type="submit" className="btn-primary">Transfer</button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};

export default CashAccountsPage;
