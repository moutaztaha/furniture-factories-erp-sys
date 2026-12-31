import React, { useEffect, useState } from 'react';
import { salesApi, Customer } from '../../api/sales';
import { FiPlus, FiEdit2, FiTrash2 } from 'react-icons/fi';
import './SalesStyles.css';

export const CustomersPage: React.FC = () => {
  const [customers, setCustomers] = useState<Customer[]>([]);
  const [loading, setLoading] = useState(true);
  const [showModal, setShowModal] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);

  const [formData, setFormData] = useState({
    name: '',
    contactPerson: '',
    email: '',
    phone: '',
    creditLimit: 0,
    isActive: true
  });

  const fetchCustomers = async () => {
    try {
      const data = await salesApi.getCustomers();
      setCustomers(data);
    } catch (err) {
      console.error(err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchCustomers();
  }, []);

  const openModal = (customer?: Customer) => {
    if (customer) {
      setEditingId(customer.id);
      setFormData({
        name: customer.name,
        contactPerson: customer.contactPerson || '',
        email: customer.email || '',
        phone: customer.phone || '',
        creditLimit: customer.creditLimit,
        isActive: customer.isActive
      });
    } else {
      setEditingId(null);
      setFormData({ name: '', contactPerson: '', email: '', phone: '', creditLimit: 0, isActive: true });
    }
    setShowModal(true);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      if (editingId) {
        await salesApi.updateCustomer(editingId, formData);
      } else {
        await salesApi.createCustomer(formData);
      }
      setShowModal(false);
      fetchCustomers();
    } catch (err) {
      alert('Failed to save customer');
    }
  };

  const handleDelete = async (id: string) => {
    if (confirm('Are you sure you want to disable this customer?')) {
      try {
        await salesApi.deleteCustomer(id);
        fetchCustomers();
      } catch (err) {
        alert('Failed to delete customer');
      }
    }
  };

  if (loading) return <div className="loading-state">Loading CRM...</div>;

  return (
    <div className="sales-page glass-panel">
      <div className="page-header">
        <div>
          <h1 className="page-title">CRM & Customers</h1>
          <p className="page-subtitle">Manage clients and contact info</p>
        </div>
        <button className="btn btn-primary" onClick={() => openModal()}><FiPlus /> New Customer</button>
      </div>

      <div className="table-container">
        <table className="data-table">
          <thead>
            <tr>
              <th>Name</th>
              <th>Contact</th>
              <th>Email</th>
              <th>Credit Limit</th>
              <th>Status</th>
              <th>Actions</th>
            </tr>
          </thead>
          <tbody>
            {customers.map(c => (
              <tr key={c.id}>
                <td className="font-bold">{c.name}</td>
                <td>{c.contactPerson || '-'}</td>
                <td>{c.email || '-'}</td>
                <td className="font-mono text-right">{c.creditLimit.toFixed(2)}</td>
                <td>
                  <span className={`badge ${c.isActive ? 'badge-success' : 'badge-error'}`}>
                    {c.isActive ? 'Active' : 'Inactive'}
                  </span>
                </td>
                <td>
                  <button className="icon-btn" onClick={() => openModal(c)}><FiEdit2 /></button>
                  <button className="icon-btn text-danger" onClick={() => handleDelete(c.id)}><FiTrash2 /></button>
                </td>
              </tr>
            ))}
            {customers.length === 0 && (
              <tr>
                <td colSpan={6} className="empty-state">No customers found.</td>
              </tr>
            )}
          </tbody>
        </table>
      </div>

      {showModal && (
        <div className="modal-overlay" onClick={() => setShowModal(false)}>
          <div className="modal-content" onClick={e => e.stopPropagation()}>
            <div className="modal-header">
              <h2>{editingId ? 'Edit Customer' : 'New Customer'}</h2>
              <button className="icon-btn" onClick={() => setShowModal(false)}>✕</button>
            </div>
            <form onSubmit={handleSave} className="modal-form">
              <div className="form-group">
                <label>Company/Customer Name</label>
                <input type="text" className="form-control" required value={formData.name} onChange={e => setFormData({...formData, name: e.target.value})} />
              </div>
              <div className="form-row">
                <div className="form-group">
                  <label>Contact Person</label>
                  <input type="text" className="form-control" value={formData.contactPerson} onChange={e => setFormData({...formData, contactPerson: e.target.value})} />
                </div>
                <div className="form-group">
                  <label>Email</label>
                  <input type="email" className="form-control" value={formData.email} onChange={e => setFormData({...formData, email: e.target.value})} />
                </div>
              </div>
              <div className="form-row">
                <div className="form-group">
                  <label>Phone</label>
                  <input type="text" className="form-control" value={formData.phone} onChange={e => setFormData({...formData, phone: e.target.value})} />
                </div>
                <div className="form-group">
                  <label>Credit Limit</label>
                  <input type="number" min="0" className="form-control" required value={formData.creditLimit} onChange={e => setFormData({...formData, creditLimit: Number(e.target.value)})} />
                </div>
              </div>
              <div className="modal-footer">
                <button type="button" className="btn btn-outline" onClick={() => setShowModal(false)}>Cancel</button>
                <button type="submit" className="btn btn-primary">Save Customer</button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
