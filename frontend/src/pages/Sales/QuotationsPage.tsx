import React, { useEffect, useState } from 'react';
import { salesApi, Quotation, Customer } from '../../api/sales';
import { FiPlus, FiFileText, FiRefreshCw } from 'react-icons/fi';
import { useRuntimeSettingsStore } from '../../store/runtimeSettingsStore';
import './SalesStyles.css';

export const QuotationsPage: React.FC = () => {
  const [quotations, setQuotations] = useState<Quotation[]>([]);
  const [customers, setCustomers] = useState<Customer[]>([]);
  const [loading, setLoading] = useState(true);
  const [showModal, setShowModal] = useState(false);
  const { settings } = useRuntimeSettingsStore();
  const currency = settings.regional.currency;

  const [formData, setFormData] = useState({
    customerId: '',
    customerName: '',
    validUntil: '',
    taxRate: 0,
    discountPct: 0,
    notes: '',
    items: [
      { description: '', quantity: 1, unitCost: 0, sellingPrice: 0 }
    ]
  });

  const fetchData = async () => {
    try {
      const [qData, cData] = await Promise.all([
        salesApi.getQuotations(),
        salesApi.getCustomers()
      ]);
      setQuotations(qData);
      setCustomers(cData.filter(c => c.isActive));
    } catch (err) {
      console.error(err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchData();
  }, []);

  const handleAddItem = () => {
    setFormData({
      ...formData,
      items: [...formData.items, { description: '', quantity: 1, unitCost: 0, sellingPrice: 0 }]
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
      // Find customer name if customerId is provided
      let cName = formData.customerName;
      if (formData.customerId) {
        const c = customers.find(c => c.id === formData.customerId);
        if (c) cName = c.name;
      }

      await salesApi.createQuotation({
        ...formData,
        customerName: cName,
        validUntil: formData.validUntil ? new Date(formData.validUntil).toISOString() : undefined,
        items: formData.items.map(i => ({
          ...i,
          quantity: Number(i.quantity),
          unitCost: Number(i.unitCost),
          sellingPrice: Number(i.sellingPrice)
        }))
      });
      setShowModal(false);
      fetchData();
      setFormData({
        customerId: '', customerName: '', validUntil: '', taxRate: 0, discountPct: 0, notes: '',
        items: [{ description: '', quantity: 1, unitCost: 0, sellingPrice: 0 }]
      });
    } catch (err) {
      alert('Failed to create quotation');
    }
  };

  const handleUpdateStatus = async (id: string, status: string) => {
    try {
      await salesApi.updateQuotationStatus(id, status);
      fetchData();
    } catch (e) {
      alert('Failed to update status');
    }
  };

  const handleConvert = async (id: string) => {
    try {
      await salesApi.convertToOrder(id);
      alert('Quotation successfully converted to Production Order!');
      fetchData();
    } catch (e) {
      alert('Failed to convert quotation. Make sure it is ACCEPTED first.');
    }
  };

  if (loading) return <div className="loading-state">Loading quotations...</div>;

  return (
    <div className="sales-page glass-panel">
      <div className="page-header">
        <div>
          <h1 className="page-title">Sales Quotations</h1>
          <p className="page-subtitle">Pricing proposals and quotes</p>
        </div>
        <button className="btn btn-primary" onClick={() => setShowModal(true)}><FiPlus /> New Quotation</button>
      </div>

      <div className="table-container">
        <table className="data-table">
          <thead>
            <tr>
              <th>Quote No</th>
              <th>Date</th>
              <th>Customer</th>
              <th>Total Value</th>
              <th>Margin</th>
              <th>Status</th>
              <th>Actions</th>
            </tr>
          </thead>
          <tbody>
            {quotations.map(q => (
              <tr key={q.id}>
                <td className="font-mono font-bold text-accent"><FiFileText /> {q.quoteNumber}</td>
                <td>{new Date(q.createdAt).toLocaleDateString()}</td>
                <td>{q.customerName}</td>
                <td className="font-mono text-right font-bold text-success">{currency} {q.totalAmount.toFixed(2)}</td>
                <td className="font-mono text-right">
                  <span className={`badge ${q.marginPct > 20 ? 'badge-success' : 'badge-warning'}`}>
                    {q.marginPct.toFixed(1)}%
                  </span>
                </td>
                <td>
                  <span className={`badge badge-neutral`}>{q.status}</span>
                </td>
                <td>
                  {q.status === 'DRAFT' && <button className="btn-sm btn-outline" onClick={() => handleUpdateStatus(q.id, 'SENT')}>Mark Sent</button>}
                  {q.status === 'SENT' && <button className="btn-sm btn-success" onClick={() => handleUpdateStatus(q.id, 'ACCEPTED')}>Accept</button>}
                  {q.status === 'ACCEPTED' && (
                    <button className="btn-sm btn-primary" onClick={() => handleConvert(q.id)}>
                      <FiRefreshCw /> Convert to Order
                    </button>
                  )}
                </td>
              </tr>
            ))}
            {quotations.length === 0 && (
              <tr>
                <td colSpan={7} className="empty-state">No quotations found.</td>
              </tr>
            )}
          </tbody>
        </table>
      </div>

      {showModal && (
        <div className="modal-overlay" onClick={() => setShowModal(false)}>
          <div className="modal-content" onClick={e => e.stopPropagation()} style={{ maxWidth: '800px' }}>
            <div className="modal-header">
              <h2>Create Quotation</h2>
              <button className="icon-btn" onClick={() => setShowModal(false)}>✕</button>
            </div>
            <form onSubmit={handleSubmit} className="modal-form">
              <div className="form-row">
                <div className="form-group">
                  <label>Customer CRM Link</label>
                  <select className="form-control" value={formData.customerId} onChange={e => setFormData({...formData, customerId: e.target.value})}>
                    <option value="">-- Select Customer --</option>
                    {customers.map(c => (
                      <option key={c.id} value={c.id}>{c.name}</option>
                    ))}
                  </select>
                </div>
                <div className="form-group">
                  <label>Customer Name (if not in CRM)</label>
                  <input type="text" className="form-control" value={formData.customerName} onChange={e => setFormData({...formData, customerName: e.target.value})} disabled={!!formData.customerId} />
                </div>
                <div className="form-group">
                  <label>Valid Until</label>
                  <input type="date" className="form-control" value={formData.validUntil} onChange={e => setFormData({...formData, validUntil: e.target.value})} />
                </div>
              </div>

              <div className="form-row">
                <div className="form-group">
                  <label>Tax Rate (%)</label>
                  <input type="number" step="0.01" className="form-control" value={formData.taxRate} onChange={e => setFormData({...formData, taxRate: Number(e.target.value)})} />
                </div>
                <div className="form-group">
                  <label>Global Discount (%)</label>
                  <input type="number" step="0.01" className="form-control" value={formData.discountPct} onChange={e => setFormData({...formData, discountPct: Number(e.target.value)})} />
                </div>
              </div>

              <div className="invoice-items-editor" style={{ marginTop: '24px' }}>
                <h3 style={{ marginBottom: '12px', fontSize: '1rem' }}>Quote Lines</h3>
                <table className="je-lines-table" style={{ width: '100%', marginBottom: '16px' }}>
                  <thead>
                    <tr>
                      <th>Description</th>
                      <th style={{ width: '80px' }}>Qty</th>
                      <th style={{ width: '100px' }}>Est. Cost ({currency})</th>
                      <th style={{ width: '120px' }}>Selling Price ({currency})</th>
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
                          <button type="button" className="btn-ghost text-danger" onClick={() => handleRemoveItem(idx)}>✕</button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
                <button type="button" className="btn btn-outline btn-sm" onClick={handleAddItem}><FiPlus /> Add Line</button>
              </div>

              <div className="form-group" style={{ marginTop: '24px' }}>
                <label>Notes / Terms</label>
                <textarea className="form-control" value={formData.notes} onChange={e => setFormData({...formData, notes: e.target.value})} rows={3} />
              </div>

              <div className="modal-footer" style={{ marginTop: '32px' }}>
                <button type="button" className="btn btn-outline" onClick={() => setShowModal(false)}>Cancel</button>
                <button type="submit" className="btn btn-primary" disabled={!formData.customerId && !formData.customerName}>Create Quotation</button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
