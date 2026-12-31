import { useState, useEffect } from 'react';
import { accountingApi } from '../../api/accounting';
import toast from 'react-hot-toast';

interface CostCentre {
  id: string;
  code: string;
  name: string;
  nameAr?: string;
  parentId?: string;
  isActive: boolean;
}

export function CostCentresPage() {
  const [centres, setCentres] = useState<CostCentre[]>([]);
  const [loading, setLoading] = useState(true);
  const [showModal, setShowModal] = useState(false);
  const [editing, setEditing] = useState<CostCentre | null>(null);
  const [form, setForm] = useState({ code: '', name: '', nameAr: '', parentId: '' });
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    loadCentres();
  }, []);

  const loadCentres = async () => {
    try {
      const data = await accountingApi.getCostCentres();
      setCentres(data);
    } catch (err: any) {
      toast.error('Failed to load cost centres');
    } finally {
      setLoading(false);
    }
  };

  const openCreate = () => {
    setEditing(null);
    setForm({ code: '', name: '', nameAr: '', parentId: '' });
    setShowModal(true);
  };

  const openEdit = (cc: CostCentre) => {
    setEditing(cc);
    setForm({ code: cc.code, name: cc.name, nameAr: cc.nameAr || '', parentId: cc.parentId || '' });
    setShowModal(true);
  };

  const handleSave = async () => {
    if (!form.code.trim() || !form.name.trim()) {
      toast.error('Code and Name are required');
      return;
    }
    setSaving(true);
    try {
      const payload: any = { code: form.code.trim(), name: form.name.trim() };
      if (form.nameAr.trim()) payload.nameAr = form.nameAr.trim();
      if (form.parentId.trim()) payload.parentId = form.parentId.trim();

      if (editing) {
        await accountingApi.updateCostCentre(editing.id, payload);
        toast.success('Cost centre updated');
      } else {
        await accountingApi.createCostCentre(payload);
        toast.success('Cost centre created');
      }
      setShowModal(false);
      loadCentres();
    } catch (err: any) {
      toast.error(err?.response?.data?.message || 'Failed to save');
    } finally {
      setSaving(false);
    }
  };

  const toggleActive = async (cc: CostCentre) => {
    try {
      await accountingApi.updateCostCentre(cc.id, { isActive: !cc.isActive });
      toast.success(`Cost centre ${cc.isActive ? 'deactivated' : 'activated'}`);
      loadCentres();
    } catch (err: any) {
      toast.error('Failed to update');
    }
  };

  if (loading) {
    return <div style={{ padding: '2rem', textAlign: 'center' }}>Loading...</div>;
  }

  return (
    <div className="animate-fade-in" style={{ padding: '1.5rem' }}>
      <div className="page-header" style={{ marginBottom: '1.5rem', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
        <h1>Cost Centres</h1>
        <button className="btn btn-primary" onClick={openCreate}>+ New Cost Centre</button>
      </div>

      <div className="glass-card" style={{ overflow: 'auto' }}>
        <table className="data-table" style={{ width: '100%' }}>
          <thead>
            <tr>
              <th>Code</th>
              <th>Name</th>
              <th>Name (AR)</th>
              <th>Parent</th>
              <th>Status</th>
              <th>Actions</th>
            </tr>
          </thead>
          <tbody>
            {centres.length === 0 ? (
              <tr>
                <td colSpan={6} style={{ textAlign: 'center', padding: '2rem', color: 'var(--text-muted)' }}>
                  No cost centres yet. Create one to get started.
                </td>
              </tr>
            ) : (
              centres.map((cc) => (
                <tr key={cc.id}>
                  <td style={{ fontFamily: 'monospace', fontWeight: 600 }}>{cc.code}</td>
                  <td>{cc.name}</td>
                  <td style={{ direction: 'rtl' }}>{cc.nameAr || '—'}</td>
                  <td>{cc.parentId ? centres.find(p => p.id === cc.parentId)?.code || cc.parentId : '—'}</td>
                  <td>
                    <span className={`badge ${cc.isActive ? 'badge-success' : 'badge-muted'}`}>
                      {cc.isActive ? 'Active' : 'Inactive'}
                    </span>
                  </td>
                  <td>
                    <div style={{ display: 'flex', gap: '0.5rem' }}>
                      <button className="btn btn-ghost btn-sm" onClick={() => openEdit(cc)}>Edit</button>
                      <button className="btn btn-ghost btn-sm" onClick={() => toggleActive(cc)}>
                        {cc.isActive ? 'Deactivate' : 'Activate'}
                      </button>
                    </div>
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>

      {/* Modal */}
      {showModal && (
        <div className="modal-overlay" onClick={() => setShowModal(false)}>
          <div className="modal-content glass-card" onClick={(e) => e.stopPropagation()} style={{ maxWidth: '480px', padding: '1.5rem' }}>
            <h2 style={{ marginBottom: '1rem' }}>{editing ? 'Edit Cost Centre' : 'New Cost Centre'}</h2>
            <div style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
              <div>
                <label style={{ display: 'block', marginBottom: '0.25rem', fontSize: '0.875rem' }}>Code *</label>
                <input
                  className="input"
                  value={form.code}
                  onChange={(e) => setForm({ ...form, code: e.target.value })}
                  placeholder="e.g. CC-001"
                  disabled={!!editing}
                />
              </div>
              <div>
                <label style={{ display: 'block', marginBottom: '0.25rem', fontSize: '0.875rem' }}>Name *</label>
                <input
                  className="input"
                  value={form.name}
                  onChange={(e) => setForm({ ...form, name: e.target.value })}
                  placeholder="e.g. Production Floor"
                />
              </div>
              <div>
                <label style={{ display: 'block', marginBottom: '0.25rem', fontSize: '0.875rem' }}>Name (Arabic)</label>
                <input
                  className="input"
                  value={form.nameAr}
                  onChange={(e) => setForm({ ...form, nameAr: e.target.value })}
                  placeholder="الاسم بالعربية"
                  dir="rtl"
                />
              </div>
              <div>
                <label style={{ display: 'block', marginBottom: '0.25rem', fontSize: '0.875rem' }}>Parent Cost Centre</label>
                <select
                  className="input"
                  value={form.parentId}
                  onChange={(e) => setForm({ ...form, parentId: e.target.value })}
                >
                  <option value="">— None —</option>
                  {centres.filter(c => c.id !== editing?.id).map(c => (
                    <option key={c.id} value={c.id}>{c.code} — {c.name}</option>
                  ))}
                </select>
              </div>
              <div style={{ display: 'flex', gap: '0.75rem', justifyContent: 'flex-end', marginTop: '0.5rem' }}>
                <button className="btn btn-ghost" onClick={() => setShowModal(false)}>Cancel</button>
                <button className="btn btn-primary" onClick={handleSave} disabled={saving}>
                  {saving ? 'Saving...' : editing ? 'Update' : 'Create'}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
