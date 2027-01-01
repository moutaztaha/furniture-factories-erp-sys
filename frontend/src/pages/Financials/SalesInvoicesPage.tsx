import React, { useEffect, useState } from 'react';
import { accountingApi } from '../../api/accounting';
import { financialsApi, SalesInvoice } from '../../api/financials';
import { FiPlus, FiDollarSign, FiFileText } from 'react-icons/fi';
import { useRuntimeSettingsStore } from '../../store/runtimeSettingsStore';
import './FinancialStyles.css';

export const SalesInvoicesPage: React.FC = () => {
  const [invoices, setInvoices] = useState<SalesInvoice[]>([]);
  const [loading, setLoading] = useState(true);
  const [showModal, setShowModal] = useState(false);
  const [defaultVatRate, setDefaultVatRate] = useState<number>();
  const { settings } = useRuntimeSettingsStore();
  const currency = settings.regional.currency;
  
  const [formData, setFormData] = useState({
    orderId: '',
    customerName: '',
    dueDate: '',
    taxRate: undefined as number | undefined, // undefined: the default VAT rate of the settings
    discountAmount: 0,
    items: [
      { description: '', quantity: 1, unitCost: 0, sellingPrice: 0, discountPct: 0 }
    ]
  });

  const fetchInvoices = async () => {
    try {
      const data = await financialsApi.getInvoices();
      setInvoices(data);
    } catch (err) {
      console.error(err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchInvoices();
    // Without it the field is empty, and the server uses the default rate.
    accountingApi.getGlSettings().then((gl) => setDefaultVatRate(gl.defaultVatRate)).catch(console.error);
  }, []);

  const handlePost = async (id: string) => {
    try {
      await financialsApi.postInvoice(id);
      fetchInvoices();
    } catch (e) {
      alert('Failed to post invoice. Ensure GL accounts are configured.');
      console.error(e);
    }
  };

  const handleAddItem = () => {
    setFormData({
      ...formData,
      items: [...formData.items, { description: '', quantity: 1, unitCost: 0, sellingPrice: 0, discountPct: 0 }]
    });
  };

  const handleItemChange = (index: number, field: string, value: string | number) => {
    const newItems = [...formData.items];
    newItems[index] = { ...newItems[index], [field]: value };
    setFormData({ ...formData, items: newItems });
  };

  const handleRemoveItem = (index: number) => {
    const newItems = formData.items.filter((_, i) => i !== index);
    setFormData({ ...formData, items: newItems });
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await financialsApi.createInvoice({
        ...formData,
        orderId: formData.orderId || undefined,
        dueDate: formData.dueDate ? new Date(formData.dueDate).toISOString() : undefined,
        items: formData.items.map(i => ({
          ...i,
          quantity: Number(i.quantity),
          unitCost: Number(i.unitCost),
          sellingPrice: Number(i.sellingPrice),
          discountPct: Number(i.discountPct)
        }))
      });
      setShowModal(false);
      fetchInvoices();
      setFormData({
        orderId: '', customerName: '', dueDate: '', taxRate: undefined, discountAmount: 0,
        items: [{ description: '', quantity: 1, unitCost: 0, sellingPrice: 0, discountPct: 0 }]
      });
    } catch (err) {
      alert('Failed to create invoice');
    }
  };

  if (loading) return <div className="loading-state">Loading invoices...</div>;

  return (
    <div className="financials-page glass-panel">
      <div className="page-header">
        <div>
          <h1 className="page-title">Sales Invoices</h1>
          <p className="page-subtitle">Billing and revenue tracking</p>
        </div>
        <button className="btn btn-primary" onClick={() => setShowModal(true)}><FiPlus /> New Invoice</button>
      </div>

      <div className="table-container">
        <table className="data-table">
          <thead>
            <tr>
              <th>Invoice No</th>
              <th>Date</th>
              <th>Customer</th>
              <th>Subtotal</th>
              <th>Total Amount ({currency})</th>
              <th>Profit ({currency})</th>
              <th>Status</th>
              <th>Actions</th>
            </tr>
          </thead>
          <tbody>
            {invoices.map(inv => (
              <tr key={inv.id}>
                <td className="font-mono">{inv.invoiceNo}</td>
                <td>{new Date(inv.invoiceDate).toLocaleDateString()}</td>
                <td>{inv.customerName}</td>
                <td className="font-mono text-right">{inv.subtotal.toFixed(2)}</td>
                <td className="font-mono text-right font-bold text-success">{inv.totalAmount.toFixed(2)}</td>
                <td className="font-mono text-right">{inv.grossProfit.toFixed(2)}</td>
                <td>
                  <span className={`badge ${inv.status === 'POSTED' ? 'badge-success' : 'badge-neutral'}`}>
                    {inv.status}
                  </span>
                </td>
                <td>
                  {inv.status === 'DRAFT' && (
                    <button className="btn-sm btn-outline" onClick={() => handlePost(inv.id)}>Post to GL</button>
                  )}
                  {inv.status === 'POSTED' && (
                    <button className="icon-btn" title="View Journal Entry"><FiFileText /></button>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {showModal && (
        <div className="modal-overlay" onClick={() => setShowModal(false)}>
          <div className="modal-content" onClick={e => e.stopPropagation()} style={{ maxWidth: '800px' }}>
            <div className="modal-header">
              <h2>Create Sales Invoice</h2>
              <button className="icon-btn" onClick={() => setShowModal(false)}>✕</button>
            </div>
            <form onSubmit={handleSubmit} className="modal-form">
              <div className="form-row">
                <div className="form-group">
                  <label>Order ID (Optional)</label>
                  <input type="text" className="form-control" value={formData.orderId} onChange={e => setFormData({...formData, orderId: e.target.value})} />
                </div>
                <div className="form-group">
                  <label>Customer Name</label>
                  <input type="text" className="form-control" required value={formData.customerName} onChange={e => setFormData({...formData, customerName: e.target.value})} />
                </div>
                <div className="form-group">
                  <label>Due Date</label>
                  <input type="date" className="form-control" value={formData.dueDate} onChange={e => setFormData({...formData, dueDate: e.target.value})} />
                </div>
              </div>
              <div className="form-row">
                <div className="form-group">
                  <label>Tax Rate (%)</label>
                  <input type="number" step="0.01" className="form-control" value={formData.taxRate ?? defaultVatRate ?? ''} onChange={e => setFormData({...formData, taxRate: Number(e.target.value)})} />
                </div>
                <div className="form-group">
                  <label>Global Discount Amount</label>
                  <input type="number" step="0.01" className="form-control" value={formData.discountAmount} onChange={e => setFormData({...formData, discountAmount: Number(e.target.value)})} />
                </div>
              </div>

              <div className="invoice-items-editor" style={{ marginTop: '24px' }}>
                <h3 style={{ marginBottom: '12px', fontSize: '1rem' }}>Invoice Items</h3>
                <table className="je-lines-table" style={{ width: '100%', marginBottom: '16px' }}>
                  <thead>
                    <tr>
                      <th>Description</th>
                      <th style={{ width: '80px' }}>Qty</th>
                      <th style={{ width: '100px' }}>Unit Cost ({currency})</th>
                      <th style={{ width: '120px' }}>Selling Price ({currency})</th>
                      <th style={{ width: '80px' }}>Disc %</th>
                      <th style={{ width: '40px' }}></th>
                    </tr>
                  </thead>
                  <tbody>
                    {formData.items.map((item, idx) => (
                      <tr key={idx}>
                        <td>
                          <input type="text" className="form-control" required value={item.description} onChange={e => handleItemChange(idx, 'description', e.target.value)} />
                        </td>
                        <td>
                          <input type="number" min="1" className="form-control" required value={item.quantity} onChange={e => handleItemChange(idx, 'quantity', e.target.value)} />
                        </td>
                        <td>
                          <input type="number" step="0.01" className="form-control text-right" required value={item.unitCost} onChange={e => handleItemChange(idx, 'unitCost', e.target.value)} />
                        </td>
                        <td>
                          <input type="number" step="0.01" className="form-control text-right" required value={item.sellingPrice} onChange={e => handleItemChange(idx, 'sellingPrice', e.target.value)} />
                        </td>
                        <td>
                          <input type="number" step="0.1" className="form-control text-right" value={item.discountPct} onChange={e => handleItemChange(idx, 'discountPct', e.target.value)} />
                        </td>
                        <td>
                          <button type="button" className="btn-ghost text-danger" onClick={() => handleRemoveItem(idx)}>✕</button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
                <button type="button" className="btn btn-outline btn-sm" onClick={handleAddItem}><FiPlus /> Add Item</button>
              </div>

              <div className="modal-footer" style={{ marginTop: '32px' }}>
                <button type="button" className="btn btn-outline" onClick={() => setShowModal(false)}>Cancel</button>
                <button type="submit" className="btn btn-primary">Create Invoice</button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
