// ============================================================
// Users Page - User management with RBAC
// ============================================================

import { useState, useEffect } from 'react';
import { useTranslation } from 'react-i18next';
import api from '../../api/client';
import toast from 'react-hot-toast';
import { usePermissions } from '../../hooks/usePermissions';
import { HiOutlinePlus, HiOutlinePencil, HiOutlineTrash, HiOutlineUserCircle, HiOutlineShieldCheck, HiChevronDown, HiChevronRight, HiCheck } from 'react-icons/hi';
import './Users.css';
import './Users.css';

const ROLES = ['ADMIN', 'PRODUCTION_MANAGER', 'SUPERVISOR', 'OPERATOR', 'QC_INSPECTOR', 'VIEWER'];
const ROLE_COLORS: Record<string, string> = {
  ADMIN: 'badge-danger', PRODUCTION_MANAGER: 'badge-warning', SUPERVISOR: 'badge-info',
  OPERATOR: 'badge-success', QC_INSPECTOR: 'badge-info', VIEWER: 'badge-default',
};

const PERMISSION_IDS = [
  {
    category: 'orders',
    permissions: [
      'ORDERS_VIEW', 'ORDERS_CREATE', 'ORDERS_EDIT', 'ORDERS_DELETE',
      'ORDERS_IMPORT', 'ORDERS_EXPORT', 'ORDER_ITEMS_ADD', 'ORDER_ITEMS_EDIT',
      'ORDER_ITEMS_DELETE', 'ORDERS_CHANGE_PRIORITY', 'ORDERS_PRINT_QR',
      'ORDERS_ASSIGN_WOOD_SUPERVISOR', 'PCO_VIEW_ALL'
    ]
  },
  {
    category: 'tracking',
    permissions: [
      'TRACKING_VIEW', 'WORKCENTER_VIEW', 'WORKFLOW_ASSIGN', 'STEP_START',
      'STEP_COMPLETE', 'STEP_FAST_FORWARD', 'STEP_PAUSE', 'STEP_SKIP', 'HOLD_BYPASS',
      'MACHINE_ASSIGN', 'STEP_ACKNOWLEDGE', 'TRACKING_SCAN_QR', 'REROUTE_ITEM',
      'WORKCENTER_BATCH_CONTROL', 'WORKCENTER_DEPT_SWITCH'
    ]
  },
  {
    category: 'qc',
    permissions: [
      'QC_REPORT_ISSUE', 'QC_RESOLVE_ISSUE', 'QC_DEFECT_ITEM', 'QC_VIEW_ISSUES', 'QC_ADD_NOTES'
    ]
  },
  {
    category: 'templates',
    permissions: [
      'WORKFLOWS_VIEW', 'WORKFLOWS_CREATE', 'WORKFLOWS_EDIT', 'WORKFLOWS_DELETE', 'WORKFLOWS_DUPLICATE'
    ]
  },
  {
    category: 'machines',
    permissions: [
      'MACHINES_VIEW', 'MACHINES_CREATE', 'MACHINES_EDIT', 'MACHINES_DELETE', 'MACHINES_STATUS_OVERRIDE'
    ]
  },
  {
    category: 'capacity',
    permissions: [
      'CAPACITY_VIEW', 'CAPACITY_FORECAST', 'CAPACITY_RECALCULATE'
    ]
  },
  {
    category: 'alerts',
    permissions: [
      'ALERTS_VIEW', 'ALERTS_RESOLVE', 'ALERTS_RUN_DETECTION', 'ALERTS_MUTE'
    ]
  },
  {
    category: 'team',
    permissions: [
      'COMM_CHAT'
    ]
  },
  {
    category: 'bi',
    permissions: [
      'REPORTS_VIEW', 'REPORTS_VIEW_ORDERS', 'REPORTS_VIEW_CAPACITY', 'REPORTS_VIEW_QUALITY', 'REPORTS_EXPORT'
    ]
  },
  {
    category: 'system',
    permissions: [
      'USERS_VIEW', 'USERS_MANAGE', 'AUTHORITY_MANAGE', 'AUDIT_LOG_VIEW', 'SYSTEM_SETTINGS_EDIT'
    ]
  }
];

export default function UsersPage() {
  const { t } = useTranslation();
  const { hasPermission } = usePermissions();
  const canManageUsers = hasPermission('USERS_MANAGE');
  const canManageAuthority = hasPermission('AUTHORITY_MANAGE');

  const [users, setUsers] = useState<any[]>([]);
  const [departments, setDepartments] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [showCreate, setShowCreate] = useState(false);
  const [editingUser, setEditingUser] = useState<any>(null);
  const [managingPermsUser, setManagingPermsUser] = useState<any>(null);

  const loadUsers = async () => {
    try {
      const [usersRes, deptRes] = await Promise.all([
        api.get('/users'),
        api.get('/departments'),
      ]);
      setUsers(usersRes.data.data || usersRes.data);
      setDepartments(deptRes.data);
    } catch {
      toast.error(t('users.loadFailed'));
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => { loadUsers(); }, []);

  const handleDelete = async (id: string) => {
    if (!confirm(t('users.deactivateConfirm') as string)) return;
    try {
      await api.delete(`/users/${id}`);
      toast.success(t('users.deactivateSuccess'));
      loadUsers();
    } catch (err: any) {
      toast.error(err.response?.data?.message || t('common.error'));
    }
  };

  if (loading) return <div className="text-center text-muted mt-4 animate-pulse">{t('common.loading')}</div>;

  return (
    <div className="users-page animate-fade-in">
      <div className="page-header">
        <h1>{t('users.title')}</h1>
        {canManageUsers && (
          <button className="btn btn-primary" onClick={() => setShowCreate(true)}>
            <HiOutlinePlus size={18} /> {t('users.addUser')}
          </button>
        )}
      </div>

      <div className="table-container">
        <table>
          <thead>
            <tr>
              <th>{t('users.fullName')}</th>
              <th>{t('users.email')}</th>
              <th>{t('users.role')}</th>
              <th>{t('users.section')}</th>
              <th>{t('users.status')}</th>
              <th>{t('common.actions', 'Actions')}</th>
            </tr>
          </thead>
          <tbody>
            {users.map((u: any) => (
              <tr key={u.id}>
                <td>
                  <div className="user-cell">
                    <div className="user-avatar-sm">{u.name?.charAt(0)?.toUpperCase()}</div>
                    <span className="font-semibold">{u.name}</span>
                  </div>
                </td>
                <td className="text-muted text-sm">{u.email}</td>
                <td><span className={`badge ${ROLE_COLORS[u.role] || 'badge-default'}`}>{t(`users.roles.${u.role}`, u.role?.replace(/_/g, ' ')) as string}</span></td>
                <td className="text-sm">{u.department?.name || '-'}</td>
                <td><span className={`badge ${u.isActive ? 'badge-success' : 'badge-danger'}`}>{u.isActive ? t('users.active') : t('users.inactive')}</span></td>
                <td>
                  <div className="action-btns">
                    {canManageUsers && (
                      <button className="btn btn-ghost btn-sm" title={t('users.editUser') as string} onClick={() => setEditingUser(u)}>
                        <HiOutlinePencil size={14} />
                      </button>
                    )}
                    {canManageAuthority && (
                      <button className="btn btn-ghost btn-sm" title={t('users.managePermissions') as string} onClick={() => setManagingPermsUser(u)}>
                        <HiOutlineShieldCheck size={14} />
                      </button>
                    )}
                    {canManageUsers && (
                      <button className="btn btn-ghost btn-sm" title={t('users.deactivate') as string} onClick={() => handleDelete(u.id)}>
                        <HiOutlineTrash size={14} />
                      </button>
                    )}
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {showCreate && (
        <CreateUserModal
          departments={departments}
          onClose={() => setShowCreate(false)}
          onSaved={() => { setShowCreate(false); loadUsers(); }}
        />
      )}

      {editingUser && (
        <EditUserModal
          user={editingUser}
          departments={departments}
          onClose={() => setEditingUser(null)}
          onSaved={() => { setEditingUser(null); loadUsers(); }}
        />
      )}

      {managingPermsUser && (
        <ManagePermissionsModal
          user={managingPermsUser}
          onClose={() => setManagingPermsUser(null)}
          onSaved={() => { setManagingPermsUser(null); loadUsers(); }}
        />
      )}
    </div>
  );
}

function CreateUserModal({ departments, onClose, onSaved }: { departments: any[]; onClose: () => void; onSaved: () => void }) {
  const { t } = useTranslation();
  const [form, setForm] = useState({ name: '', email: '', password: '', role: 'OPERATOR', departmentId: '', language: 'en' });
  const [saving, setSaving] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      await api.post('/users', { ...form, departmentId: form.departmentId || undefined });
      toast.success(t('users.createSuccess'));
      onSaved();
    } catch (err: any) {
      toast.error(err.response?.data?.message || t('common.error'));
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="modal-overlay" onClick={onClose}>
      <div className="modal-content" onClick={(e) => e.stopPropagation()}>
        <h2 className="mb-4">{t('users.addUser')}</h2>
        <form onSubmit={handleSubmit} className="modal-form">
          <div className="form-group">
            <label className="label">{t('users.fullName')}</label>
            <input className="input" required value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} />
          </div>
          <div className="form-group">
            <label className="label">{t('users.email')}</label>
            <input type="email" className="input" required value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} />
          </div>
          <div className="form-group">
            <label className="label">{t('users.password')}</label>
            <input type="password" className="input" required minLength={6} value={form.password} onChange={(e) => setForm({ ...form, password: e.target.value })} />
          </div>
          <div className="form-row">
            <div className="form-group">
              <label className="label">{t('users.role')}</label>
              <select 
                className="select" 
                value={form.role} 
                onChange={(e) => {
                  const newRole = e.target.value;
                  const isManager = ['ADMIN', 'PRODUCTION_MANAGER'].includes(newRole);
                  setForm({ ...form, role: newRole, departmentId: isManager ? '' : form.departmentId });
                }}
              >
                {ROLES.map((r) => <option key={r} value={r}>{t(`users.roles.${r}`, r.replace(/_/g, ' ')) as string}</option>)}
              </select>
            </div>
            <div className="form-group">
              <label className="label">{t('users.section')}</label>
              <select 
                className="select" 
                value={form.departmentId} 
                onChange={(e) => setForm({ ...form, departmentId: e.target.value })}
                disabled={['ADMIN', 'PRODUCTION_MANAGER'].includes(form.role)}
                title={['ADMIN', 'PRODUCTION_MANAGER'].includes(form.role) ? t('machines.managerVisibility') as string : ""}
              >
                <option value="">{t('users.none')}</option>
                {departments.map((d: any) => <option key={d.id} value={d.id}>{d.name}</option>)}
              </select>
            </div>
          </div>
          <div className="modal-actions">
            <button type="button" className="btn btn-secondary" onClick={onClose}>{t('common.cancel')}</button>
            <button type="submit" className="btn btn-primary" disabled={saving}>{saving ? t('users.creating') : t('users.addUser')}</button>
          </div>
        </form>
      </div>
    </div>
  );
}

// -- Edit User Modal -------------------------------------------------------

function EditUserModal({ user, departments, onClose, onSaved }: { user: any; departments: any[]; onClose: () => void; onSaved: () => void }) {
  const { t } = useTranslation();
  const [form, setForm] = useState({ 
    name: user.name || '', 
    email: user.email || '', 
    password: '', 
    role: user.role || 'OPERATOR', 
    departmentId: user.departmentId || '', 
    language: user.language || 'en',
    isActive: user.isActive !== false 
  });
  const [saving, setSaving] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      const payload: any = { ...form };
      if (!payload.password) delete payload.password;
      if (!payload.departmentId) payload.departmentId = null;
      
      await api.patch(`/users/${user.id}`, payload);
      toast.success(t('users.updateSuccess'));
      onSaved();
    } catch (err: any) {
      toast.error(err.response?.data?.message || t('common.error'));
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="modal-overlay" onClick={onClose}>
      <div className="modal-content" onClick={(e) => e.stopPropagation()}>
        <h2 className="mb-4">{t('users.editUser')}</h2>
        <form onSubmit={handleSubmit} className="modal-form">
          <div className="form-group">
            <label className="label">{t('users.fullName')}</label>
            <input className="input" required value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} />
          </div>
          <div className="form-group">
            <label className="label">{t('users.email')}</label>
            <input type="email" className="input" required value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} />
          </div>
          <div className="form-group">
            <label className="label">{t('users.password')} <span className="text-muted text-xs font-normal">{t('users.passHint')}</span></label>
            <input type="password" className="input" minLength={6} value={form.password} onChange={(e) => setForm({ ...form, password: e.target.value })} />
          </div>
          <div className="form-row">
            <div className="form-group">
              <label className="label">{t('users.role')}</label>
              <select 
                className="select" 
                value={form.role} 
                onChange={(e) => {
                  const newRole = e.target.value;
                  const isManager = ['ADMIN', 'PRODUCTION_MANAGER'].includes(newRole);
                  setForm({ ...form, role: newRole, departmentId: isManager ? '' : form.departmentId });
                }}
              >
                {ROLES.map((r) => <option key={r} value={r}>{t(`users.roles.${r}`, r.replace(/_/g, ' ')) as string}</option>)}
              </select>
            </div>
            <div className="form-group">
              <label className="label">{t('users.section')}</label>
              <select 
                className="select" 
                value={form.departmentId} 
                onChange={(e) => setForm({ ...form, departmentId: e.target.value })}
                disabled={['ADMIN', 'PRODUCTION_MANAGER'].includes(form.role)}
                title={['ADMIN', 'PRODUCTION_MANAGER'].includes(form.role) ? t('machines.managerVisibility') as string : ""}
              >
                <option value="">{t('users.none')}</option>
                {departments.map((d: any) => <option key={d.id} value={d.id}>{d.name}</option>)}
              </select>
            </div>
          </div>
          <div style={{ marginBottom: '1rem', marginTop: '0.5rem' }}>
            <label style={{ display: 'flex', alignItems: 'center', cursor: 'pointer', gap: '0.5rem', fontWeight: 500, color: form.isActive ? '#166534' : '#991b1b' }}>
              <input 
                type="checkbox" 
                checked={form.isActive} 
                onChange={(e) => setForm({ ...form, isActive: e.target.checked })} 
                style={{ width: '16px', height: '16px', cursor: 'pointer' }} 
              />
              {form.isActive ? t('users.accountActive') : t('users.accountInactive')}
            </label>
          </div>
          <div className="modal-actions">
            <button type="button" className="btn btn-secondary" onClick={onClose}>{t('common.cancel')}</button>
            <button type="submit" className="btn btn-primary" disabled={saving}>{saving ? t('users.saving') : t('users.saveChanges')}</button>
          </div>
        </form>
      </div>
    </div>
  );
}

// -- Manage Permissions Modal ----------------------------------------------

function ManagePermissionsModal({ user, onClose, onSaved }: { user: any; onClose: () => void; onSaved: () => void }) {
  const { t } = useTranslation();
  const [permissions, setPermissions] = useState<string[]>(user.permissions || []);
  const [saving, setSaving] = useState(false);
  
  // Localized permission categories
  const PERMISSION_CATEGORIES = PERMISSION_IDS.map(p => ({
    category: t(`permissions.categories.${p.category}`, p.category),
    permissions: p.permissions.map(id => ({
      id,
      label: t(`permissions.labels.${id}`, id),
      desc: t(`permissions.descriptions.${id}`, '')
    }))
  }));

  const [openCategories, setOpenCategories] = useState<string[]>([PERMISSION_CATEGORIES[0].category]);

  const toggleCategory = (cat: string) => {
    setOpenCategories(prev => prev.includes(cat) ? prev.filter(c => c !== cat) : [...prev, cat]);
  };

  const handleToggle = (permId: string) => {
    setPermissions(prev => prev.includes(permId) ? prev.filter(p => p !== permId) : [...prev, permId]);
  };

  const selectAllCategory = (e: React.MouseEvent, categoryPermissions: any[]) => {
    e.stopPropagation();
    const ids = categoryPermissions.map(p => p.id);
    const allSelected = ids.every(id => permissions.includes(id));
    if (allSelected) {
      setPermissions(prev => prev.filter(p => !ids.includes(p)));
    } else {
      setPermissions(prev => Array.from(new Set([...prev, ...ids])));
    }
  };

  const handleSave = async () => {
    setSaving(true);
    try {
      await api.patch(`/users/${user.id}`, { permissions });
      toast.success(t('users.permsUpdateSuccess'));
      onSaved();
    } catch (err: any) {
      toast.error(err.response?.data?.message || t('common.error'));
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="modal-overlay" onClick={onClose}>
      <div className="modal-content" onClick={(e) => e.stopPropagation()} style={{ maxWidth: '800px', width: '90vw' }}>
        <h2 className="mb-1">{t('users.advancedAuthority')}</h2>
        <p className="text-muted text-sm mb-4">
          {t('users.authorityDesc')} <strong>{user.name}</strong> ({t(`users.roles.${user.role}`, user.role) as string})
        </p>

        <div className="permissions-accordion" style={{ maxHeight: '60vh', overflowY: 'auto', paddingRight: '0.5rem', marginBottom: '1.5rem' }}>
          {PERMISSION_CATEGORIES.map(group => {
            const isOpen = openCategories.includes(group.category);
            const allChecked = group.permissions.every(p => permissions.includes(p.id));

            return (
              <div key={group.category} style={{ border: '1px solid #e2e8f0', borderRadius: '8px', marginBottom: '1rem', overflow: 'hidden' }}>
                <div 
                  onClick={() => toggleCategory(group.category)}
                  style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '1rem', backgroundColor: '#f8fafc', cursor: 'pointer' }}
                >
                  <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', fontWeight: 600, color: '#1e293b' }}>
                    {isOpen ? <HiChevronDown size={18} /> : <HiChevronRight size={18} />}
                    {group.category} <span style={{ fontSize: '0.8rem', color: '#64748b', fontWeight: 400 }}>({group.permissions.filter(p => permissions.includes(p.id)).length}/{group.permissions.length} {t('users.selectedOf')})</span>
                  </div>
                  
                  <button 
                    onClick={(e) => selectAllCategory(e, group.permissions)}
                    className="btn btn-ghost btn-sm"
                    style={{ display: 'flex', alignItems: 'center', gap: '0.25rem', color: allChecked ? '#16a34a' : '#64748b' }}
                  >
                    <HiCheck size={16} /> {allChecked ? t('users.deselectAll') : t('users.selectAll')}
                  </button>
                </div>

                {isOpen && (
                  <div style={{ padding: '1rem', display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(320px, 1fr))', gap: '1rem', backgroundColor: '#fff' }}>
                    {group.permissions.map(perm => (
                      <label key={perm.id} style={{ display: 'flex', alignItems: 'flex-start', padding: '0.75rem', border: '1px solid #e2e8f0', borderRadius: '6px', cursor: 'pointer', backgroundColor: permissions.includes(perm.id) ? '#f0fdf4' : '#fff', transition: 'all 0.2s' }}>
                        <input 
                          type="checkbox" 
                          style={{ marginTop: '0.25rem', marginRight: '0.75rem', width: '16px', height: '16px', cursor: 'pointer' }}
                          checked={permissions.includes(perm.id)}
                          onChange={() => handleToggle(perm.id)}
                        />
                        <div>
                          <div style={{ fontWeight: 600, fontSize: '0.9rem', color: permissions.includes(perm.id) ? '#166534' : '#1e293b' }}>
                            {perm.label}
                          </div>
                          <div style={{ fontSize: '0.75rem', color: '#64748b', marginTop: '0.15rem', lineHeight: 1.3 }}>
                            {perm.desc}
                          </div>
                        </div>
                      </label>
                    ))}
                  </div>
                )}
              </div>
            );
          })}
        </div>

        <div className="modal-actions mt-4">
          <button className="btn btn-secondary" onClick={onClose}>{t('common.cancel')}</button>
          <button className="btn btn-primary" disabled={saving} onClick={handleSave}>
            {saving ? t('users.saving') : t('users.saveAllPerms')}
          </button>
        </div>
      </div>
    </div>
  );
}
