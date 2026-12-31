import React, { useEffect, useState } from 'react';
import { logisticsApi, DeliveryNote } from '../../api/logistics';
import { FiTruck, FiBox, FiCheckCircle, FiClock, FiPlus } from 'react-icons/fi';
import './DeliveryNotesPage.css';

export const DeliveryNotesPage: React.FC = () => {
  const [notes, setNotes] = useState<DeliveryNote[]>([]);
  const [loading, setLoading] = useState(true);
  const [showModal, setShowModal] = useState(false);
  
  // Modal State
  const [formData, setFormData] = useState({
    orderId: '',
    customerName: '',
    deliveryDate: '',
    driverName: '',
    vehicleInfo: '',
    deliveryAddress: '',
    contactPhone: '',
    totalItems: 0,
    notes: ''
  });

  const fetchNotes = async () => {
    try {
      const data = await logisticsApi.getDeliveryNotes();
      setNotes(data);
    } catch (err) {
      console.error(err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchNotes();
  }, []);

  const getStatusIcon = (status: string) => {
    switch (status) {
      case 'PENDING': return <FiClock />;
      case 'PACKED': return <FiBox />;
      case 'IN_TRANSIT': return <FiTruck />;
      case 'DELIVERED': return <FiCheckCircle />;
      default: return <FiBox />;
    }
  };

  const handleUpdateStatus = async (id: string, newStatus: string) => {
    try {
      await logisticsApi.updateStatus(id, newStatus);
      fetchNotes();
    } catch (e) {
      console.error('Failed to update status', e);
    }
  };

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await logisticsApi.createDeliveryNote(formData);
      setShowModal(false);
      fetchNotes();
      setFormData({
        orderId: '', customerName: '', deliveryDate: '', driverName: '',
        vehicleInfo: '', deliveryAddress: '', contactPhone: '', totalItems: 0, notes: ''
      });
    } catch (e) {
      alert('Failed to create delivery note');
    }
  };

  if (loading) return <div className="loading-state">Loading logistics...</div>;

  return (
    <div className="logistics-page glass-panel">
      <div className="page-header">
        <div>
          <h1 className="page-title">Delivery Notes & Logistics</h1>
          <p className="page-subtitle">Manage dispatch and shipments</p>
        </div>
        <button className="btn btn-primary" onClick={() => setShowModal(true)}><FiPlus /> New Delivery Note</button>
      </div>

      <div className="kanban-board">
        {['PENDING', 'PACKED', 'IN_TRANSIT', 'DELIVERED'].map((status) => (
          <div key={status} className="kanban-column">
            <h3 className="column-title">
              {getStatusIcon(status)} {status.replace('_', ' ')}
            </h3>
            <div className="column-cards">
              {notes.filter(n => n.status === status).map(note => (
                <div key={note.id} className="kanban-card">
                  <div className="card-header">
                    <strong>{note.deliveryNumber}</strong>
                  </div>
                  <div className="card-body">
                    <p>Order: {note.order?.orderNumber || 'N/A'}</p>
                    <p>Customer: {note.customerName}</p>
                    <p>Driver: {note.driverName}</p>
                    <p>Items: {note.totalItems}</p>
                  </div>
                  {status !== 'DELIVERED' && (
                    <div className="card-actions">
                      {status === 'PENDING' && <button className="btn-sm btn-outline" onClick={() => handleUpdateStatus(note.id, 'PACKED')}>Mark Packed</button>}
                      {status === 'PACKED' && <button className="btn-sm btn-outline" onClick={() => handleUpdateStatus(note.id, 'IN_TRANSIT')}>Dispatch</button>}
                      {status === 'IN_TRANSIT' && <button className="btn-sm btn-success" onClick={() => handleUpdateStatus(note.id, 'DELIVERED')}>Mark Delivered</button>}
                    </div>
                  )}
                </div>
              ))}
            </div>
          </div>
        ))}
      </div>

      {showModal && (
        <div className="modal-overlay" onClick={() => setShowModal(false)}>
          <div className="modal-content" onClick={e => e.stopPropagation()}>
            <div className="modal-header">
              <h2>Create Delivery Note</h2>
              <button className="icon-btn" onClick={() => setShowModal(false)}>✕</button>
            </div>
            <form onSubmit={handleCreate} className="modal-form">
              <div className="form-group">
                <label>Order ID (Optional)</label>
                <input type="text" className="form-control" value={formData.orderId} onChange={e => setFormData({...formData, orderId: e.target.value})} />
              </div>
              <div className="form-group">
                <label>Customer Name</label>
                <input type="text" className="form-control" required value={formData.customerName} onChange={e => setFormData({...formData, customerName: e.target.value})} />
              </div>
              <div className="form-group">
                <label>Delivery Date</label>
                <input type="date" className="form-control" value={formData.deliveryDate} onChange={e => setFormData({...formData, deliveryDate: e.target.value})} />
              </div>
              <div className="form-row">
                <div className="form-group">
                  <label>Driver Name</label>
                  <input type="text" className="form-control" value={formData.driverName} onChange={e => setFormData({...formData, driverName: e.target.value})} />
                </div>
                <div className="form-group">
                  <label>Vehicle Info</label>
                  <input type="text" className="form-control" value={formData.vehicleInfo} onChange={e => setFormData({...formData, vehicleInfo: e.target.value})} />
                </div>
              </div>
              <div className="form-group">
                <label>Delivery Address</label>
                <textarea className="form-control" value={formData.deliveryAddress} onChange={e => setFormData({...formData, deliveryAddress: e.target.value})} />
              </div>
              <div className="form-row">
                <div className="form-group">
                  <label>Contact Phone</label>
                  <input type="text" className="form-control" value={formData.contactPhone} onChange={e => setFormData({...formData, contactPhone: e.target.value})} />
                </div>
                <div className="form-group">
                  <label>Total Items</label>
                  <input type="number" className="form-control" required min="1" value={formData.totalItems} onChange={e => setFormData({...formData, totalItems: parseInt(e.target.value)})} />
                </div>
              </div>
              <div className="form-group">
                <label>Notes</label>
                <textarea className="form-control" value={formData.notes} onChange={e => setFormData({...formData, notes: e.target.value})} />
              </div>
              <div className="modal-footer">
                <button type="button" className="btn btn-outline" onClick={() => setShowModal(false)}>Cancel</button>
                <button type="submit" className="btn btn-primary">Create</button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
