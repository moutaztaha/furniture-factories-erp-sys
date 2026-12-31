import React, { useEffect, useState } from 'react';
import toast from 'react-hot-toast';
import { FiPlus } from 'react-icons/fi';
import { expensesApi, ExpenseCategory, CreateExpenseCategoryData } from '../../api/expenses';
import './ExpensesStyles.css';

export const ExpenseCategoriesPage: React.FC = () => {
  const [categories, setCategories] = useState<ExpenseCategory[]>([]);
  const [loading, setLoading] = useState(true);
  const [showModal, setShowModal] = useState(false);
  const [editId, setEditId] = useState<string | null>(null);

  const [form, setForm] = useState<CreateExpenseCategoryData>({
    name: '',
    nameAr: '',
    glAccountId: '',
    vatDefault: undefined,
    approvalThreshold: undefined,
  });

  const load = async () => {
    setLoading(true);
    try {
      const data = await expensesApi.getCategories();
      setCategories(data);
    } catch (err: any) {
      toast.error(err.response?.data?.message || 'Failed to load categories');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => { load(); }, []);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!form.name || !form.glAccountId) {
      toast.error('Name and GL Account are required');
      return;
    }
    try {
      if (editId) {
        await expensesApi.updateCategory(editId, form);
        toast.success('Category updated');
      } else {
        await expensesApi.createCategory(form);
        toast.success('Category created');
      }
      setShowModal(false);
      setEditId(null);
      setForm({ name: '', nameAr: '', glAccountId: '', vatDefault: undefined, approvalThreshold: undefined });
      load();
    } catch (err: any) {
      toast.error(err.response?.data?.message || 'Failed to save');
    }
  };

  const handleEdit = (cat: ExpenseCategory) => {
    setEditId(cat.id);
    setForm({
      name: cat.name,
      nameAr: cat.nameAr || '',
      glAccountId: cat.glAccountId,
      vatDefault: cat.vatDefault ?? undefined,
      approvalThreshold: cat.approvalThreshold ?? undefined,
    });
    setShowModal(true);
  };

  const handleDelete = async (id: string) => {
    if (!confirm('Delete or deactivate this category?')) return;
    try {
      await expensesApi.deleteCategory(id);
      toast.success('Category removed');
      load();
    } catch (err: any) {
      toast.error(err.response?.data?.message || 'Failed to delete');
    }
  };

  const handleSeed = async () => {
    try {
      const result = await expensesApi.seedCategories();
      toast.success(`Seeded ${result.length} categories`);
      load();
    } catch (err: any) {
      toast.error(err.response?.data?.message || 'Seed failed');
    }
  };

  return (
    <div className="expenses-page">
      <div className="page-header">
        <h1>Expense Categories</h1>
        <div style={{ display: 'flex', gap: 8 }}>
          <button className="btn-seed" onClick={handleSeed}>Seed Defaults</button>
          <button className="btn-primary" onClick={() => { setEditId(null); setForm({ name: '', nameAr: '', glAccountId: '', vatDefault: undefined, approvalThreshold: undefined }); setShowModal(true); }}>
            <FiPlus /> New Category
          </button>
        </div>
      </div>

      <div className="table-container">
        {loading ? (
          <div className="empty-state">Loading...</div>
        ) : categories.length === 0 ? (
          <div className="empty-state">No categories. Click "Seed Defaults" to create standard categories.</div>
        ) : (
          <table className="data-table">
            <thead>
              <tr>
                <th>Name</th>
                <th>Name (AR)</th>
                <th>GL Account</th>
                <th>VAT Default</th>
                <th>Approval Threshold</th>
                <th>Active</th>
                <th>Actions</th>
              </tr>
            </thead>
            <tbody>
              {categories.map((cat) => (
                <tr key={cat.id}>
                  <td>{cat.name}</td>
                  <td>{cat.nameAr || '—'}</td>
                  <td style={{ fontFamily: 'monospace', fontSize: '0.8rem' }}>{cat.glAccountId.slice(0, 8)}...</td>
                  <td>{cat.vatDefault != null ? `${cat.vatDefault}%` : '—'}</td>
                  <td>{cat.approvalThreshold != null ? `${cat.approvalThreshold.toLocaleString()} SAR` : '—'}</td>
                  <td>{cat.isActive ? '✓' : '✗'}</td>
                  <td>
                    <button className="btn-sm" onClick={() => handleEdit(cat)}>Edit</button>{' '}
                    <button className="btn-sm btn-reject" onClick={() => handleDelete(cat.id)}>Delete</button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>

      {/* Create/Edit Modal */}
      {showModal && (
        <div className="modal-overlay" onClick={() => setShowModal(false)}>
          <div className="modal" onClick={(e) => e.stopPropagation()}>
            <h2>{editId ? 'Edit Category' : 'New Category'}</h2>
            <form onSubmit={handleSave}>
              <div className="form-row">
                <div className="form-group">
                  <label>Name (EN)</label>
                  <input value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} placeholder="e.g. Fuel & Transport" />
                </div>
                <div className="form-group">
                  <label>Name (AR)</label>
                  <input value={form.nameAr || ''} onChange={(e) => setForm({ ...form, nameAr: e.target.value })} placeholder="e.g. وقود ونقل" dir="rtl" />
                </div>
              </div>
              <div className="form-group">
                <label>GL Account ID</label>
                <input value={form.glAccountId} onChange={(e) => setForm({ ...form, glAccountId: e.target.value })} placeholder="Accounting account ID for this category" />
              </div>
              <div className="form-row">
                <div className="form-group">
                  <label>Default VAT Rate (%)</label>
                  <input type="number" step="0.01" min="0" value={form.vatDefault ?? ''} onChange={(e) => setForm({ ...form, vatDefault: e.target.value ? parseFloat(e.target.value) : undefined })} placeholder="15" />
                </div>
                <div className="form-group">
                  <label>Approval Threshold (SAR)</label>
                  <input type="number" step="1" min="0" value={form.approvalThreshold ?? ''} onChange={(e) => setForm({ ...form, approvalThreshold: e.target.value ? parseFloat(e.target.value) : undefined })} placeholder="e.g. 5000" />
                </div>
              </div>
              <div className="form-actions">
                <button type="button" className="btn-sm" onClick={() => setShowModal(false)}>Cancel</button>
                <button type="submit" className="btn-primary">{editId ? 'Update' : 'Create'}</button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};

export default ExpenseCategoriesPage;
