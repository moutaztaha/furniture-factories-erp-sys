import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import toast from 'react-hot-toast';
import { planningApi } from '../../api/planning';
import { FiPlus, FiPhone, FiMail, FiMapPin, FiTruck, FiEdit2, FiTrash2 } from 'react-icons/fi';
import './Suppliers.css';
import './StockControl.css'; // Reusing modal classes

export default function SuppliersPage() {
  const { t } = useTranslation();
  const [suppliers, setSuppliers] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);

  const [isModalOpen, setIsModalOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [formData, setFormData] = useState({ name: '', contactInfo: '' });

  const loadData = async () => {
    try {
      setLoading(true);
      const res = await planningApi.listSuppliers();
      setSuppliers(res.data || []);
    } catch (err) {
      toast.error('Failed to load suppliers');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => { loadData(); }, []);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      if (editingId) {
        await planningApi.updateSupplier(editingId, formData);
        toast.success('Supplier updated');
      } else {
        await planningApi.createSupplier(formData);
        toast.success('Supplier created');
      }
      setIsModalOpen(false);
      loadData();
    } catch (err: any) {
      toast.error(err.response?.data?.message || 'Failed to save supplier');
    }
  };

  const handleDelete = async (id: string) => {
    if (!window.confirm('Are you sure you want to delete this supplier?')) return;
    try {
      await planningApi.deleteSupplier(id);
      toast.success('Supplier deleted');
      loadData();
    } catch (err: any) {
      toast.error(err.response?.data?.message || 'Failed to delete supplier');
    }
  };

  const openEditModal = (sup: any) => {
    setEditingId(sup.id);
    setFormData({ name: sup.name, contactInfo: sup.contactInfo || '' });
    setIsModalOpen(true);
  };

  const openCreateModal = () => {
    setEditingId(null);
    setFormData({ name: '', contactInfo: '' });
    setIsModalOpen(true);
  };

  const parseContactInfo = (info: string) => {
    // Basic heuristics to format contact info if it contains email or phone
    const hasEmail = info.includes('@');
    const hasPhone = /\d{7,}/.test(info);
    return { hasEmail, hasPhone, text: info || 'No contact info provided' };
  };

  return (
    <div className="suppliers-page">
      <div className="sup-header">
        <h1>Suppliers Directory</h1>
        <button className="btn-primary-action" onClick={openCreateModal}>
          <FiPlus /> Add Supplier
        </button>
      </div>

      {loading ? (
        <div className="text-center" style={{ padding: '40px', color: 'var(--text-secondary)' }}>Loading...</div>
      ) : (
        <div className="sup-grid">
          {suppliers.map(sup => {
            const { hasEmail, hasPhone, text } = parseContactInfo(sup.contactInfo);
            const poCount = sup.purchaseOrders?.length || 0;
            return (
              <div key={sup.id} className="sup-card">
                <div className="sup-card-header">
                  <div className="sup-card-icon">
                    <FiTruck />
                  </div>
                  <div className="sup-card-actions">
                    <button className="btn-icon" onClick={() => openEditModal(sup)}>
                      <FiEdit2 />
                    </button>
                    <button className="btn-icon" style={{ color: '#ef4444' }} onClick={() => handleDelete(sup.id)}>
                      <FiTrash2 />
                    </button>
                  </div>
                </div>
                <h3>{sup.name}</h3>
                
                <div className="sup-card-info">
                  <div className="sup-info-item">
                    {hasEmail ? <FiMail /> : hasPhone ? <FiPhone /> : <FiMapPin />}
                    <span>{text}</span>
                  </div>
                </div>

                <div className="sup-card-footer">
                  <span>Added {new Date(sup.createdAt).toLocaleDateString()}</span>
                  <span className="sup-po-count">{poCount} POs</span>
                </div>
              </div>
            );
          })}
          {suppliers.length === 0 && (
            <div style={{ gridColumn: '1 / -1', textAlign: 'center', padding: '60px', color: 'var(--text-secondary)', background: 'var(--bg-primary)', borderRadius: '16px', border: '1px dashed var(--border-color)' }}>
              No suppliers found. Click "Add Supplier" to create one.
            </div>
          )}
        </div>
      )}

      {/* Modal */}
      {isModalOpen && (
        <div className="sup-modal-overlay">
          <div className="sup-modal">
            <div className="modal-header">
              <h2>{editingId ? 'Edit Supplier' : 'Add Supplier'}</h2>
              <button className="btn-close" onClick={() => setIsModalOpen(false)}>&times;</button>
            </div>
            <form onSubmit={handleSubmit}>
              <div className="modal-body">
                <div className="form-group">
                  <label className="form-label">Company Name *</label>
                  <input 
                    className="form-control" 
                    required 
                    value={formData.name}
                    onChange={e => setFormData({...formData, name: e.target.value})}
                    placeholder="e.g. Acme Corp"
                  />
                </div>
                <div className="form-group">
                  <label className="form-label">Contact Information</label>
                  <textarea 
                    className="form-control" 
                    rows={3}
                    value={formData.contactInfo}
                    onChange={e => setFormData({...formData, contactInfo: e.target.value})}
                    placeholder="Email, phone number, or address..."
                  />
                </div>
              </div>
              <div className="modal-footer">
                <button type="button" className="btn-secondary" onClick={() => setIsModalOpen(false)}>Cancel</button>
                <button type="submit" className="btn-primary">{editingId ? 'Update' : 'Create'}</button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
