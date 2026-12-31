import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import toast from 'react-hot-toast';
import { planningApi } from '../../api/planning';
import { FiPlus, FiCheckCircle, FiSend, FiFileText, FiList, FiTrash2, FiSettings } from 'react-icons/fi';
import './Requisitions.css';

export default function MaterialRequisitionsPage() {
  const { t } = useTranslation();
  const [requisitions, setRequisitions] = useState<any[]>([]);
  const [materials, setMaterials] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);

  const [isModalOpen, setIsModalOpen] = useState(false);
  const [isIssueModalOpen, setIsIssueModalOpen] = useState(false);
  const [selectedReq, setSelectedReq] = useState<any>(null);
  
  const [formData, setFormData] = useState({
    department: '',
    workOrderId: '',
    notes: '',
    items: [] as any[]
  });

  const [issueData, setIssueData] = useState<any[]>([]);

  const loadData = async () => {
    try {
      setLoading(true);
      const [reqRes, matRes] = await Promise.all([
        planningApi.listMaterialRequisitions(),
        planningApi.listMaterials({ pageSize: 1000 })
      ]);
      setRequisitions(reqRes.data || []);
      setMaterials(matRes.data.data || []);
    } catch (err) {
      toast.error('Failed to load material requisitions');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => { loadData(); }, []);

  const handleAddItem = () => {
    setFormData({
      ...formData,
      items: [...formData.items, { materialId: '', requestedQty: 1, unit: 'pcs', notes: '' }]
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
      await planningApi.createMaterialRequisition(formData);
      toast.success('Material Requisition created successfully');
      setIsModalOpen(false);
      loadData();
    } catch (err: any) {
      toast.error(err.response?.data?.message || 'Failed to create requisition');
    }
  };

  const handleAction = async (id: string, action: 'submit' | 'approve', payload?: any) => {
    try {
      if (action === 'submit') {
        await planningApi.submitMaterialRequisition(id);
      } else if (action === 'approve') {
        await planningApi.approveMaterialRequisition(id, payload);
      }
      toast.success(`Requisition ${action}ed successfully`);
      loadData();
    } catch (err: any) {
      toast.error(err.response?.data?.message || `Failed to ${action} requisition`);
    }
  };

  const openIssueModal = (req: any) => {
    setSelectedReq(req);
    setIssueData(req.items.map((i: any) => ({
      itemId: i.id,
      materialName: i.material.name,
      approvedQty: i.approvedQty,
      issuedQty: i.issuedQty,
      issueQty: Math.max(0, i.approvedQty - i.issuedQty)
    })));
    setIsIssueModalOpen(true);
  };

  const handleIssueSubmit = async () => {
    try {
      await planningApi.issueMaterialRequisition(selectedReq.id, { issues: issueData });
      toast.success('Materials issued successfully');
      setIsIssueModalOpen(false);
      loadData();
    } catch (err: any) {
      toast.error(err.response?.data?.message || 'Failed to issue materials');
    }
  };

  const getStatusClass = (status: string) => {
    switch(status) {
      case 'DRAFT': return 'status-draft';
      case 'SUBMITTED': return 'status-submitted';
      case 'APPROVED': return 'status-approved';
      case 'PARTLY_APPROVED': return 'status-partly';
      case 'ISSUED': return 'status-issued';
      case 'PARTLY_ISSUED': return 'status-partly';
      default: return 'status-draft';
    }
  };

  return (
    <div className="requisitions-page">
      <div className="req-header">
        <h1>Material Requisitions (Production)</h1>
        <button className="btn-primary-action" onClick={() => {
          setFormData({ department: '', workOrderId: '', notes: '', items: [] });
          setIsModalOpen(true);
        }}>
          <FiPlus /> New Requisition
        </button>
      </div>

      <div className="req-dashboard">
        <div className="req-stat-card">
          <div className="req-stat-info">
            <h3>Total Requisitions</h3>
            <p>{requisitions.length}</p>
          </div>
          <div className="req-stat-icon icon-purple"><FiList /></div>
        </div>
        <div className="req-stat-card">
          <div className="req-stat-info">
            <h3>Pending Approval</h3>
            <p>{requisitions.filter(r => r.status === 'SUBMITTED').length}</p>
          </div>
          <div className="req-stat-icon icon-yellow"><FiFileText /></div>
        </div>
        <div className="req-stat-card">
          <div className="req-stat-info">
            <h3>Completed (Issued)</h3>
            <p>{requisitions.filter(r => r.status === 'ISSUED').length}</p>
          </div>
          <div className="req-stat-icon icon-green"><FiCheckCircle /></div>
        </div>
      </div>

      {loading ? (
        <div className="text-center" style={{ padding: '40px', color: 'var(--text-secondary)' }}>Loading...</div>
      ) : (
        <div className="req-list-container">
          <table className="req-table">
            <thead>
              <tr>
                <th>Requisition No</th>
                <th>Work Order</th>
                <th>Department</th>
                <th>Date</th>
                <th>Status</th>
                <th>Actions</th>
              </tr>
            </thead>
            <tbody>
              {requisitions.map(req => (
                <tr key={req.id}>
                  <td style={{ fontWeight: 600 }}>{req.requisitionNo}</td>
                  <td>{req.workOrderId || '-'}</td>
                  <td>{req.department || '-'}</td>
                  <td>{new Date(req.createdAt).toLocaleDateString()}</td>
                  <td>
                    <span className={`status-badge ${getStatusClass(req.status)}`}>
                      {req.status}
                    </span>
                  </td>
                  <td>
                    <div style={{ display: 'flex', gap: '8px' }}>
                      {req.status === 'DRAFT' && (
                        <button className="btn-icon" title="Submit" onClick={() => handleAction(req.id, 'submit')}>
                          <FiSend />
                        </button>
                      )}
                      {(req.status === 'SUBMITTED' || req.status === 'PARTLY_APPROVED') && (
                        <button className="btn-icon" title="Approve All" onClick={() => handleAction(req.id, 'approve', { approvals: req.items.map((i: any) => ({ itemId: i.id, approvedQty: i.requestedQty })) })}>
                          <FiCheckCircle />
                        </button>
                      )}
                      {(req.status === 'APPROVED' || req.status === 'PARTLY_ISSUED') && (
                        <button className="btn-icon" title="Issue Materials" onClick={() => openIssueModal(req)}>
                          <FiSettings />
                        </button>
                      )}
                    </div>
                  </td>
                </tr>
              ))}
              {requisitions.length === 0 && (
                <tr><td colSpan={6} style={{ textAlign: 'center', padding: '40px', color: 'var(--text-secondary)' }}>No material requisitions found</td></tr>
              )}
            </tbody>
          </table>
        </div>
      )}

      {/* Create Modal */}
      {isModalOpen && (
        <div className="req-modal-overlay">
          <div className="req-modal">
            <div className="req-modal-header">
              <h2>Create Material Requisition</h2>
              <button className="btn-close" onClick={() => setIsModalOpen(false)}>&times;</button>
            </div>
            <form onSubmit={handleSubmit} style={{ display: 'flex', flexDirection: 'column', overflow: 'hidden' }}>
              <div className="req-modal-body">
                <div className="row">
                  <div className="col">
                    <label className="form-label">Department</label>
                    <input className="form-control" value={formData.department} onChange={e => setFormData({...formData, department: e.target.value})} placeholder="e.g. Assembly, Woodwork" />
                  </div>
                  <div className="col">
                    <label className="form-label">Work Order ID</label>
                    <input className="form-control" value={formData.workOrderId} onChange={e => setFormData({...formData, workOrderId: e.target.value})} placeholder="PO-123" />
                  </div>
                </div>
                <div className="form-group">
                  <label className="form-label">Notes</label>
                  <textarea className="form-control" value={formData.notes} onChange={e => setFormData({...formData, notes: e.target.value})} rows={2} />
                </div>
                
                <h3 style={{ fontSize: '1.1rem', marginTop: '24px', marginBottom: '12px' }}>Materials Needed</h3>
                <table className="req-items-table">
                  <thead>
                    <tr>
                      <th style={{ width: '40%' }}>Material</th>
                      <th style={{ width: '20%' }}>Quantity</th>
                      <th style={{ width: '15%' }}>Unit</th>
                      <th style={{ width: '20%' }}>Remarks</th>
                      <th style={{ width: '5%' }}></th>
                    </tr>
                  </thead>
                  <tbody>
                    {formData.items.map((item, index) => (
                      <tr key={index}>
                        <td>
                          <select className="form-control" value={item.materialId} onChange={e => {
                            const newItems = [...formData.items];
                            newItems[index].materialId = e.target.value;
                            setFormData({ ...formData, items: newItems });
                          }} required>
                            <option value="">Select...</option>
                            {materials.map(m => <option key={m.id} value={m.id}>{m.name}</option>)}
                          </select>
                        </td>
                        <td>
                          <input type="number" className="form-control" min="0.01" step="0.01" value={item.requestedQty} onChange={e => {
                            const newItems = [...formData.items];
                            newItems[index].requestedQty = Number(e.target.value);
                            setFormData({ ...formData, items: newItems });
                          }} required />
                        </td>
                        <td>
                          <input type="text" className="form-control" value={item.unit} onChange={e => {
                            const newItems = [...formData.items];
                            newItems[index].unit = e.target.value;
                            setFormData({ ...formData, items: newItems });
                          }} />
                        </td>
                        <td>
                          <input type="text" className="form-control" value={item.notes} onChange={e => {
                            const newItems = [...formData.items];
                            newItems[index].notes = e.target.value;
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
                <button type="button" className="btn-add-item" onClick={handleAddItem}>
                  <FiPlus /> Add Item
                </button>
              </div>
              <div className="req-modal-footer">
                <button type="button" className="btn-secondary" onClick={() => setIsModalOpen(false)}>Cancel</button>
                <button type="submit" className="btn-primary">Create Requisition</button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Issue Modal */}
      {isIssueModalOpen && (
        <div className="req-modal-overlay">
          <div className="req-modal" style={{ maxWidth: '600px' }}>
            <div className="req-modal-header">
              <h2>Issue Materials for {selectedReq?.requisitionNo}</h2>
              <button className="btn-close" onClick={() => setIsIssueModalOpen(false)}>&times;</button>
            </div>
            <div className="req-modal-body">
              <table className="req-items-table">
                <thead>
                  <tr>
                    <th>Material</th>
                    <th>Approved</th>
                    <th>Issued</th>
                    <th>Issue Now</th>
                  </tr>
                </thead>
                <tbody>
                  {issueData.map((item, index) => (
                    <tr key={index}>
                      <td style={{ fontWeight: 500 }}>{item.materialName}</td>
                      <td>{item.approvedQty}</td>
                      <td>{item.issuedQty}</td>
                      <td>
                        <input 
                          type="number" 
                          className="form-control" 
                          max={item.approvedQty - item.issuedQty} 
                          min="0"
                          value={item.issueQty}
                          onChange={e => {
                            const newData = [...issueData];
                            newData[index].issueQty = Number(e.target.value);
                            setIssueData(newData);
                          }}
                        />
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <div className="req-modal-footer">
              <button className="btn-secondary" onClick={() => setIsIssueModalOpen(false)}>Cancel</button>
              <button className="btn-primary" onClick={handleIssueSubmit}>Confirm Issue</button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
