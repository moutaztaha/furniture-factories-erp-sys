import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import toast from 'react-hot-toast';
import { planningApi } from '../../api/planning';
import { FiPlus, FiSend, FiCheckCircle, FiXCircle, FiShoppingCart, FiClock, FiFileText, FiTrash2 } from 'react-icons/fi';
import { useRuntimeSettingsStore } from '../../store/runtimeSettingsStore';
import './Purchasing.css';
import './StockControl.css'; // Reusing modal classes

export default function PurchaseOrdersPage() {
  const { t } = useTranslation();
  const { settings } = useRuntimeSettingsStore();
  const currency = settings.regional.currency;
  const [orders, setOrders] = useState<any[]>([]);
  const [suppliers, setSuppliers] = useState<any[]>([]);
  const [materials, setMaterials] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);

  const [isModalOpen, setIsModalOpen] = useState(false);
  const [formData, setFormData] = useState({
    supplierId: '',
    expectedDate: '',
    items: [] as any[]
  });

  const loadData = async () => {
    try {
      setLoading(true);
      const [poRes, supRes, matRes] = await Promise.all([
        planningApi.listPurchaseOrders(),
        planningApi.listSuppliers(),
        planningApi.listMaterials({ pageSize: 1000 })
      ]);
      setOrders(poRes.data || []);
      setSuppliers(supRes.data || []);
      setMaterials(matRes.data.data || []);
    } catch (err) {
      toast.error('Failed to load purchase orders');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => { loadData(); }, []);

  const handleAddItem = () => {
    setFormData({
      ...formData,
      items: [...formData.items, { materialId: '', quantity: 1, unitPrice: 0 }]
    });
  };

  const handleRemoveItem = (index: number) => {
    const newItems = [...formData.items];
    newItems.splice(index, 1);
    setFormData({ ...formData, items: newItems });
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (formData.items.length === 0) return toast.error('Add at least one item');
    try {
      const payload = {
        ...formData,
        expectedDate: formData.expectedDate ? new Date(formData.expectedDate).toISOString() : undefined,
      };
      await planningApi.createPurchaseOrder(payload);
      toast.success('Purchase order created successfully');
      setIsModalOpen(false);
      loadData();
    } catch (err: any) {
      toast.error(err.response?.data?.message || 'Failed to create purchase order');
    }
  };

  const updateStatus = async (id: string, status: string) => {
    if (!window.confirm(`Are you sure you want to change status to ${status}?`)) return;
    try {
      await planningApi.updatePurchaseOrderStatus(id, status);
      toast.success('Status updated successfully');
      loadData();
    } catch (err: any) {
      toast.error(err.response?.data?.message || 'Failed to update status');
    }
  };

  const calculateTotal = (items: any[]) => {
    return items.reduce((acc, item) => acc + (item.quantity * (item.unitPrice || 0)), 0);
  };

  return (
    <div className="purchasing-page">
      <div className="po-header">
        <h1>Purchase Orders</h1>
        <button className="btn-primary-action" onClick={() => {
          setFormData({ supplierId: '', expectedDate: '', items: [] });
          setIsModalOpen(true);
        }}>
          <FiPlus /> Create PO
        </button>
      </div>

      <div className="po-dashboard">
        <div className="po-stat-card">
          <div className="po-stat-info">
            <h3>Total Orders</h3>
            <p>{orders.length}</p>
          </div>
          <div className="po-stat-icon icon-blue"><FiShoppingCart /></div>
        </div>
        <div className="po-stat-card">
          <div className="po-stat-info">
            <h3>Pending Receive</h3>
            <p>{orders.filter(o => o.status === 'ORDERED').length}</p>
          </div>
          <div className="po-stat-icon icon-orange"><FiClock /></div>
        </div>
        <div className="po-stat-card">
          <div className="po-stat-info">
            <h3>Completed</h3>
            <p>{orders.filter(o => o.status === 'RECEIVED').length}</p>
          </div>
          <div className="po-stat-icon icon-green"><FiCheckCircle /></div>
        </div>
      </div>

      {loading ? (
        <div className="text-center" style={{ padding: '40px', color: 'var(--text-secondary)' }}>Loading...</div>
      ) : (
        <div className="po-list-container">
          <table className="po-table">
            <thead>
              <tr>
                <th>Date</th>
                <th>Supplier</th>
                <th>Total Value</th>
                <th>Expected Date</th>
                <th>Status</th>
                <th>Actions</th>
              </tr>
            </thead>
            <tbody>
              {orders.map(po => {
                const total = calculateTotal(po.items);
                return (
                  <tr key={po.id}>
                    <td>{new Date(po.createdAt).toLocaleDateString()}</td>
                    <td style={{ fontWeight: 600 }}>{po.supplier?.name}</td>
                    <td>{total.toLocaleString()} {currency}</td>
                    <td>{po.expectedDate ? new Date(po.expectedDate).toLocaleDateString() : '-'}</td>
                    <td>
                      <span className={`status-badge status-po-${po.status.toLowerCase()}`}>
                        {po.status}
                      </span>
                    </td>
                    <td>
                      <div style={{ display: 'flex', gap: '8px' }}>
                        {po.status === 'DRAFT' && (
                          <button className="btn-icon" title="Mark as Ordered" onClick={() => updateStatus(po.id, 'ORDERED')}>
                            <FiSend />
                          </button>
                        )}
                        {po.status === 'ORDERED' && (
                          <button className="btn-icon" title="Mark as Received" onClick={() => updateStatus(po.id, 'RECEIVED')}>
                            <FiCheckCircle style={{ color: '#166534' }} />
                          </button>
                        )}
                        {(po.status === 'DRAFT' || po.status === 'ORDERED') && (
                          <button className="btn-icon" title="Cancel Order" onClick={() => updateStatus(po.id, 'CANCELLED')}>
                            <FiXCircle style={{ color: '#991b1b' }} />
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                );
              })}
              {orders.length === 0 && (
                <tr><td colSpan={6} style={{ textAlign: 'center', padding: '40px', color: 'var(--text-secondary)' }}>No purchase orders found</td></tr>
              )}
            </tbody>
          </table>
        </div>
      )}

      {/* Create Modal */}
      {isModalOpen && (
        <div className="sup-modal-overlay">
          <div className="sup-modal" style={{ maxWidth: '800px', width: '90%' }}>
            <div className="modal-header">
              <h2>Create Purchase Order</h2>
              <button className="btn-close" onClick={() => setIsModalOpen(false)}>&times;</button>
            </div>
            <form onSubmit={handleSubmit} style={{ display: 'flex', flexDirection: 'column' }}>
              <div className="modal-body" style={{ maxHeight: '60vh', overflowY: 'auto' }}>
                <div className="row">
                  <div className="col">
                    <label className="form-label">Supplier *</label>
                    <select className="form-control" required value={formData.supplierId} onChange={e => setFormData({...formData, supplierId: e.target.value})}>
                      <option value="">Select Supplier...</option>
                      {suppliers.map(s => <option key={s.id} value={s.id}>{s.name}</option>)}
                    </select>
                  </div>
                  <div className="col">
                    <label className="form-label">Expected Delivery Date</label>
                    <input type="date" className="form-control" value={formData.expectedDate} onChange={e => setFormData({...formData, expectedDate: e.target.value})} />
                  </div>
                </div>

                <h3 style={{ fontSize: '1.1rem', marginTop: '24px', marginBottom: '12px' }}>Order Items</h3>
                <table className="po-items-table">
                  <thead>
                    <tr>
                      <th style={{ width: '50%' }}>Material</th>
                      <th style={{ width: '20%' }}>Quantity</th>
                      <th style={{ width: '20%' }}>Unit Price ({currency})</th>
                      <th style={{ width: '10%' }}></th>
                    </tr>
                  </thead>
                  <tbody>
                    {formData.items.map((item, index) => (
                      <tr key={index}>
                        <td>
                          <select className="form-control" value={item.materialId} onChange={e => {
                            const newItems = [...formData.items];
                            newItems[index].materialId = e.target.value;
                            // Auto-fill price
                            const mat = materials.find(m => m.id === e.target.value);
                            if (mat) newItems[index].unitPrice = mat.currentCost || mat.defaultCost || 0;
                            setFormData({ ...formData, items: newItems });
                          }} required>
                            <option value="">Select Material...</option>
                            {materials.map(m => <option key={m.id} value={m.id}>{m.name}</option>)}
                          </select>
                        </td>
                        <td>
                          <input type="number" className="form-control" required min="0.01" step="0.01" value={item.quantity} onChange={e => {
                            const newItems = [...formData.items];
                            newItems[index].quantity = Number(e.target.value);
                            setFormData({ ...formData, items: newItems });
                          }} />
                        </td>
                        <td>
                          <input type="number" className="form-control" required min="0" step="0.01" value={item.unitPrice} onChange={e => {
                            const newItems = [...formData.items];
                            newItems[index].unitPrice = Number(e.target.value);
                            setFormData({ ...formData, items: newItems });
                          }} />
                        </td>
                        <td>
                          <button type="button" className="btn-icon" onClick={() => handleRemoveItem(index)}>
                            <FiTrash2 />
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
                <button type="button" className="btn-add-item" style={{ width: '100%', padding: '12px', background: 'var(--bg-secondary)', border: '1px dashed var(--border-color)', borderRadius: '8px', marginTop: '16px', cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '8px', color: 'var(--text-secondary)' }} onClick={handleAddItem}>
                  <FiPlus /> Add Material
                </button>
              </div>
              <div className="modal-footer">
                <button type="button" className="btn-secondary" onClick={() => setIsModalOpen(false)}>Cancel</button>
                <button type="submit" className="btn-primary">Create PO</button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
