import React, { useEffect, useState } from 'react';
import toast from 'react-hot-toast';
import { accountingApi, AccountingPeriod } from '../../api/accounting';
import { FiPlus, FiLock, FiUnlock } from 'react-icons/fi';
import './AccountingStyles.css';

export const PeriodsPage: React.FC = () => {
  const [periods, setPeriods] = useState<AccountingPeriod[]>([]);
  const [loading, setLoading] = useState(true);
  const [showModal, setShowModal] = useState(false);
  const [formData, setFormData] = useState({ name: '', startDate: '', endDate: '' });

  const fetchPeriods = async () => {
    try {
      const data = await accountingApi.listPeriods();
      setPeriods(data);
    } catch (err: any) {
      toast.error(err.response?.data?.message || 'Failed to load periods');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => { fetchPeriods(); }, []);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await accountingApi.createPeriod(formData);
      setShowModal(false);
      setFormData({ name: '', startDate: '', endDate: '' });
      fetchPeriods();
      toast.success('Period created');
    } catch (err: any) {
      toast.error(err.response?.data?.message || 'Failed to create period');
    }
  };

  const handleClose = async (id: string) => {
    if (!confirm('Close this period? No journal entries can be posted to closed periods.')) return;
    try {
      await accountingApi.closePeriod(id);
      fetchPeriods();
      toast.success('Period closed');
    } catch (err: any) {
      toast.error(err.response?.data?.message || 'Failed to close period');
    }
  };

  const handleReopen = async (id: string) => {
    if (!confirm('Reopen this period? This allows new journal entries to be posted.')) return;
    try {
      await accountingApi.reopenPeriod(id);
      fetchPeriods();
      toast.success('Period reopened');
    } catch (err: any) {
      toast.error(err.response?.data?.message || 'Failed to reopen period');
    }
  };

  if (loading) return <div className="loading-state">Loading periods...</div>;

  return (
    <div className="accounting-page glass-panel">
      <div className="page-header">
        <div>
          <h1 className="page-title">Fiscal Periods</h1>
          <p className="page-subtitle">Manage accounting periods — close to prevent backdated entries</p>
        </div>
        <button className="btn btn-primary" onClick={() => setShowModal(true)}><FiPlus /> New Period</button>
      </div>

      <div className="table-container">
        <table className="data-table">
          <thead>
            <tr>
              <th>Period Name</th>
              <th>Start Date</th>
              <th>End Date</th>
              <th>Status</th>
              <th>Actions</th>
            </tr>
          </thead>
          <tbody>
            {periods.map(p => (
              <tr key={p.id}>
                <td style={{ fontWeight: 600 }}>{p.name}</td>
                <td className="font-mono">{p.startDate?.slice(0, 10)}</td>
                <td className="font-mono">{p.endDate?.slice(0, 10)}</td>
                <td>
                  <span className={`badge ${p.status === 'OPEN' ? 'badge-success' : 'badge-neutral'}`}>
                    {p.status}
                  </span>
                </td>
                <td>
                  {p.status === 'OPEN' ? (
                    <button className="btn btn-outline" style={{ fontSize: '0.8rem', padding: '4px 10px' }} onClick={() => handleClose(p.id)}>
                      <FiLock style={{ marginRight: 4 }} /> Close
                    </button>
                  ) : (
                    <button className="btn btn-outline" style={{ fontSize: '0.8rem', padding: '4px 10px' }} onClick={() => handleReopen(p.id)}>
                      <FiUnlock style={{ marginRight: 4 }} /> Reopen
                    </button>
                  )}
                </td>
              </tr>
            ))}
            {periods.length === 0 && (
              <tr><td colSpan={5} className="empty-state">No periods defined. Create your first fiscal period.</td></tr>
            )}
          </tbody>
        </table>
      </div>

      {showModal && (
        <div className="modal-overlay" onClick={() => setShowModal(false)}>
          <div className="modal-content" onClick={e => e.stopPropagation()}>
            <div className="modal-header">
              <h2>New Fiscal Period</h2>
              <button className="icon-btn" onClick={() => setShowModal(false)}>✕</button>
            </div>
            <form onSubmit={handleCreate} className="modal-form">
              <div className="form-group">
                <label>Period Name</label>
                <input type="text" className="form-control" required placeholder="e.g. January 2026" value={formData.name} onChange={e => setFormData({ ...formData, name: e.target.value })} />
              </div>
              <div className="form-group">
                <label>Start Date</label>
                <input type="date" className="form-control" required value={formData.startDate} onChange={e => setFormData({ ...formData, startDate: e.target.value })} />
              </div>
              <div className="form-group">
                <label>End Date</label>
                <input type="date" className="form-control" required value={formData.endDate} onChange={e => setFormData({ ...formData, endDate: e.target.value })} />
              </div>
              <div className="modal-footer">
                <button type="button" className="btn btn-outline" onClick={() => setShowModal(false)}>Cancel</button>
                <button type="submit" className="btn btn-primary">Create Period</button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
