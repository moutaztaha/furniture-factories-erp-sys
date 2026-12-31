import React, { useEffect, useState } from 'react';
import { accountingApi, AccountingAccount } from '../../api/accounting';
import { FiPlus, FiEdit2 } from 'react-icons/fi';
import './AccountingStyles.css';

export const ChartOfAccountsPage: React.FC = () => {
  const [accounts, setAccounts] = useState<AccountingAccount[]>([]);
  const [loading, setLoading] = useState(true);
  const [showModal, setShowModal] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  
  const [formData, setFormData] = useState({
    code: '',
    name: '',
    type: 'ASSET',
    isActive: true
  });

  const fetchAccounts = async () => {
    try {
      const data = await accountingApi.getAccounts();
      setAccounts(data);
    } catch (err) {
      console.error(err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchAccounts();
  }, []);

  const openModal = (account?: AccountingAccount) => {
    if (account) {
      setEditingId(account.id);
      setFormData({ code: account.code, name: account.name, type: account.type, isActive: account.isActive });
    } else {
      setEditingId(null);
      setFormData({ code: '', name: '', type: 'ASSET', isActive: true });
    }
    setShowModal(true);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      if (editingId) {
        await accountingApi.updateAccount(editingId, formData);
      } else {
        await accountingApi.createAccount(formData);
      }
      setShowModal(false);
      fetchAccounts();
    } catch (err) {
      alert('Failed to save account');
    }
  };

  if (loading) return <div className="loading-state">Loading accounts...</div>;

  return (
    <div className="accounting-page glass-panel">
      <div className="page-header">
        <div>
          <h1 className="page-title">Chart of Accounts</h1>
          <p className="page-subtitle">Manage General Ledger accounts</p>
        </div>
        <button className="btn btn-primary" onClick={() => openModal()}><FiPlus /> New Account</button>
      </div>

      <div className="table-container">
        <table className="data-table">
          <thead>
            <tr>
              <th>Code</th>
              <th>Name</th>
              <th>Type</th>
              <th>Status</th>
              <th>Actions</th>
            </tr>
          </thead>
          <tbody>
            {accounts.map(acc => (
              <tr key={acc.id}>
                <td className="font-mono">{acc.code}</td>
                <td>{acc.name}</td>
                <td><span className={`badge badge-${acc.type.toLowerCase()}`}>{acc.type}</span></td>
                <td>
                  <span className={`badge ${acc.isActive ? 'badge-success' : 'badge-neutral'}`}>
                    {acc.isActive ? 'Active' : 'Inactive'}
                  </span>
                </td>
                <td>
                  <button className="icon-btn" onClick={() => openModal(acc)}><FiEdit2 /></button>
                </td>
              </tr>
            ))}
            {accounts.length === 0 && (
              <tr>
                <td colSpan={5} className="empty-state">No accounts found. Create your first account.</td>
              </tr>
            )}
          </tbody>
        </table>
      </div>

      {showModal && (
        <div className="modal-overlay" onClick={() => setShowModal(false)}>
          <div className="modal-content" onClick={e => e.stopPropagation()}>
            <div className="modal-header">
              <h2>{editingId ? 'Edit Account' : 'New Account'}</h2>
              <button className="icon-btn" onClick={() => setShowModal(false)}>✕</button>
            </div>
            <form onSubmit={handleSave} className="modal-form">
              <div className="form-group">
                <label>Account Code</label>
                <input type="text" className="form-control" required value={formData.code} onChange={e => setFormData({...formData, code: e.target.value})} />
              </div>
              <div className="form-group">
                <label>Account Name</label>
                <input type="text" className="form-control" required value={formData.name} onChange={e => setFormData({...formData, name: e.target.value})} />
              </div>
              <div className="form-group">
                <label>Account Type</label>
                <select className="form-control" value={formData.type} onChange={e => setFormData({...formData, type: e.target.value})}>
                  <option value="ASSET">Asset</option>
                  <option value="LIABILITY">Liability</option>
                  <option value="EQUITY">Equity</option>
                  <option value="REVENUE">Revenue</option>
                  <option value="EXPENSE">Expense</option>
                </select>
              </div>
              <div className="form-group" style={{ display: 'flex', alignItems: 'center', gap: '8px', marginTop: '16px' }}>
                <input type="checkbox" id="isActive" checked={formData.isActive} onChange={e => setFormData({...formData, isActive: e.target.checked})} />
                <label htmlFor="isActive" style={{ margin: 0 }}>Active Account</label>
              </div>
              <div className="modal-footer">
                <button type="button" className="btn btn-outline" onClick={() => setShowModal(false)}>Cancel</button>
                <button type="submit" className="btn btn-primary">Save Account</button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
