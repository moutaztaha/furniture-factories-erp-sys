import React, { useEffect, useState } from 'react';
import toast from 'react-hot-toast';
import { paymentsApi, Payment, CreatePaymentData } from '../../api/payments';
import { FiPlus } from 'react-icons/fi';
import '../Accounting/AccountingStyles.css';

export const PaymentsPage: React.FC = () => {
  const [payments, setPayments] = useState<Payment[]>([]);
  const [loading, setLoading] = useState(true);
  const [tab, setTab] = useState<'RECEIPT' | 'PAYMENT'>('RECEIPT');
  const [showModal, setShowModal] = useState(false);

  const [form, setForm] = useState<CreatePaymentData>({
    method: 'BANK',
    partyId: '',
    partyName: '',
    amount: 0,
    notes: '',
    bankReference: '',
    allocations: [],
  });

  const load = async () => {
    setLoading(true);
    try {
      const data = await paymentsApi.findAll(tab);
      setPayments(data);
    } catch (err: any) {
      toast.error(err.response?.data?.message || 'Failed to load payments');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => { load(); }, [tab]);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!form.partyName || form.amount <= 0) {
      toast.error('Party name and amount are required');
      return;
    }
    try {
      if (tab === 'RECEIPT') {
        await paymentsApi.createReceipt(form);
      } else {
        await paymentsApi.createVendorPayment(form);
      }
      toast.success(`${tab === 'RECEIPT' ? 'Receipt' : 'Payment'} recorded`);
      setShowModal(false);
      setForm({ method: 'BANK', partyId: '', partyName: '', amount: 0, notes: '', bankReference: '', allocations: [] });
      load();
    } catch (err: any) {
      toast.error(err.response?.data?.message || 'Failed to create payment');
    }
  };

  const handleVoid = async (id: string) => {
    if (!confirm('Void this payment? This will reverse the journal entry.')) return;
    try {
      await paymentsApi.voidPayment(id);
      toast.success('Payment voided');
      load();
    } catch (err: any) {
      toast.error(err.response?.data?.message || 'Failed to void');
    }
  };

  return (
    <div className="accounting-page glass-panel">
      <div className="page-header">
        <div>
          <h1 className="page-title">Payments</h1>
          <p className="page-subtitle">Record customer receipts and vendor payments</p>
        </div>
        <button className="btn btn-primary" onClick={() => setShowModal(true)}>
          <FiPlus /> {tab === 'RECEIPT' ? 'New Receipt' : 'New Payment'}
        </button>
      </div>

      {/* Tabs */}
      <div style={{ display: 'flex', gap: '0', marginTop: '16px', borderBottom: '2px solid var(--border-color)' }}>
        <button
          onClick={() => setTab('RECEIPT')}
          style={{
            padding: '10px 20px', border: 'none', cursor: 'pointer',
            background: tab === 'RECEIPT' ? 'var(--bg-primary)' : 'transparent',
            borderBottom: tab === 'RECEIPT' ? '2px solid var(--accent-primary)' : '2px solid transparent',
            color: tab === 'RECEIPT' ? 'var(--text-primary)' : 'var(--text-secondary)',
            fontWeight: tab === 'RECEIPT' ? 600 : 400, marginBottom: '-2px',
          }}
        >
          Customer Receipts
        </button>
        <button
          onClick={() => setTab('PAYMENT')}
          style={{
            padding: '10px 20px', border: 'none', cursor: 'pointer',
            background: tab === 'PAYMENT' ? 'var(--bg-primary)' : 'transparent',
            borderBottom: tab === 'PAYMENT' ? '2px solid var(--accent-primary)' : '2px solid transparent',
            color: tab === 'PAYMENT' ? 'var(--text-primary)' : 'var(--text-secondary)',
            fontWeight: tab === 'PAYMENT' ? 600 : 400, marginBottom: '-2px',
          }}
        >
          Vendor Payments
        </button>
      </div>

      <div className="table-container">
        <table className="data-table">
          <thead>
            <tr>
              <th>Number</th>
              <th>Date</th>
              <th>{tab === 'RECEIPT' ? 'Customer' : 'Supplier'}</th>
              <th>Method</th>
              <th style={{ textAlign: 'right' }}>Amount</th>
              <th>Status</th>
              <th>Actions</th>
            </tr>
          </thead>
          <tbody>
            {payments.map(p => (
              <tr key={p.id}>
                <td className="font-mono">{p.paymentNumber}</td>
                <td>{new Date(p.paymentDate).toLocaleDateString()}</td>
                <td>{p.partyName}</td>
                <td><span className="badge badge-neutral">{p.method}</span></td>
                <td style={{ textAlign: 'right', fontFamily: 'monospace', fontWeight: 600 }}>
                  {p.amount.toFixed(2)} {p.currency}
                </td>
                <td>
                  <span className={`badge ${p.status === 'POSTED' ? 'badge-success' : 'badge-error'}`}>
                    {p.status}
                  </span>
                </td>
                <td>
                  {p.status === 'POSTED' && (
                    <button className="btn btn-outline" style={{ fontSize: '0.75rem', padding: '3px 8px' }} onClick={() => handleVoid(p.id)}>
                      Void
                    </button>
                  )}
                </td>
              </tr>
            ))}
            {payments.length === 0 && !loading && (
              <tr><td colSpan={7} className="empty-state">No {tab === 'RECEIPT' ? 'receipts' : 'payments'} recorded yet.</td></tr>
            )}
          </tbody>
        </table>
      </div>

      {/* Create Modal */}
      {showModal && (
        <div className="modal-overlay" onClick={() => setShowModal(false)}>
          <div className="modal-content" onClick={e => e.stopPropagation()}>
            <div className="modal-header">
              <h2>{tab === 'RECEIPT' ? 'Record Customer Receipt' : 'Record Vendor Payment'}</h2>
              <button className="icon-btn" onClick={() => setShowModal(false)}>✕</button>
            </div>
            <form onSubmit={handleCreate} className="modal-form">
              <div className="form-group">
                <label>{tab === 'RECEIPT' ? 'Customer Name' : 'Supplier Name'}</label>
                <input type="text" className="form-control" required value={form.partyName} onChange={e => setForm({ ...form, partyName: e.target.value, partyId: e.target.value })} />
              </div>
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '12px' }}>
                <div className="form-group">
                  <label>Amount (SAR)</label>
                  <input type="number" className="form-control" required min="0.01" step="0.01" value={form.amount || ''} onChange={e => setForm({ ...form, amount: parseFloat(e.target.value) || 0 })} />
                </div>
                <div className="form-group">
                  <label>Method</label>
                  <select className="form-control" value={form.method} onChange={e => setForm({ ...form, method: e.target.value })}>
                    <option value="CASH">Cash</option>
                    <option value="BANK">Bank Transfer</option>
                    <option value="CHEQUE">Cheque</option>
                    <option value="TRANSFER">Transfer</option>
                  </select>
                </div>
              </div>
              <div className="form-group">
                <label>Bank Reference / Cheque No.</label>
                <input type="text" className="form-control" value={form.bankReference || ''} onChange={e => setForm({ ...form, bankReference: e.target.value })} />
              </div>
              <div className="form-group">
                <label>Notes</label>
                <textarea className="form-control" rows={2} value={form.notes || ''} onChange={e => setForm({ ...form, notes: e.target.value })} />
              </div>
              <div className="modal-footer">
                <button type="button" className="btn btn-outline" onClick={() => setShowModal(false)}>Cancel</button>
                <button type="submit" className="btn btn-primary">Record {tab === 'RECEIPT' ? 'Receipt' : 'Payment'}</button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
