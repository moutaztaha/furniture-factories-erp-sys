// ============================================================
// Machines Page - Work Centers with Add/Edit/Status management
// ============================================================

import { useState, useEffect, useCallback } from 'react';
import { useTranslation } from 'react-i18next';
import api from '../../api/client';
import toast from 'react-hot-toast';
import { usePermissions } from '../../hooks/usePermissions';
import {
  HiOutlineCog,
  HiOutlinePlus,
  HiOutlinePencil,
  HiOutlineCheck,
  HiOutlineX,
} from 'react-icons/hi';
import './Machines.css';
import MachineLoadBoard from './MachineLoad';

const STATUSES = ['ACTIVE', 'MAINTENANCE', 'OFFLINE'];

const STATUS_COLORS: Record<string, string> = {
  ACTIVE: '#10b981',
  MAINTENANCE: '#f59e0b',
  OFFLINE: '#6b7280',
};

export default function MachinesPage() {
  const { t } = useTranslation();
  const { hasPermission } = usePermissions();
  const canCreate = hasPermission('MACHINES_CREATE');
  const canEdit = hasPermission('MACHINES_EDIT');
  const canStatusOverride = hasPermission('MACHINES_STATUS_OVERRIDE');

  const [tab, setTab] = useState<'DIRECTORY' | 'LOAD_BOARD'>('DIRECTORY');
  const [machines, setMachines] = useState<any[]>([]);
  const [departments, setDepartments] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [showAdd, setShowAdd] = useState(false);
  const [editMachine, setEditMachine] = useState<any>(null);

  const load = useCallback(async () => {
    try {
      const [mRes, dRes] = await Promise.all([api.get('/machines'), api.get('/departments')]);
      setMachines(mRes.data);
      setDepartments(dRes.data);
    } catch {
      toast.error(t('machines.messages.loadFailed'));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { load(); }, [load]);

  const handleStatusToggle = async (m: any) => {
    const next = m.status === 'ACTIVE' ? 'MAINTENANCE' : m.status === 'MAINTENANCE' ? 'OFFLINE' : 'ACTIVE';
    try {
      await api.patch(`/machines/${m.id}`, { status: next });
      toast.success(`${m.name} → ${t(`machines.statuses.${next}`, next)}`);
      load();
    } catch { toast.error(t('machines.messages.updateFailed')); }
  };

  // Group by department
  const grouped = machines.reduce((acc: Record<string, any[]>, m) => {
    const dept = m.department?.name || t('common.unassigned');
    if (!acc[dept]) acc[dept] = [];
    acc[dept].push(m);
    return acc;
  }, {});

  if (loading) return <div className="text-center text-muted mt-4 animate-pulse">{t('common.loading')}</div>;

  return (
    <div className="machines-page animate-fade-in">
      <div className="page-header pb-2" style={{ borderBottom: '1px solid var(--border-color)', marginBottom: '1.5rem' }}>
        <div>
          <h1>{t('machines.title')}</h1>
          <span className="text-muted text-sm">{t('machines.totalAcross', { count: machines.length, depts: Object.keys(grouped).length })}</span>
        </div>
        <div style={{ display: 'flex', gap: '1rem', alignItems: 'center' }}>
          <div className="rpt-tabs" style={{ marginBottom: 0 }}>
            <button className={`rpt-tab ${tab === 'DIRECTORY' ? 'rpt-tab-active' : ''}`} onClick={() => setTab('DIRECTORY')}>
              {t('machines.directory')}
            </button>
            <button className={`rpt-tab ${tab === 'LOAD_BOARD' ? 'rpt-tab-active' : ''}`} onClick={() => setTab('LOAD_BOARD')}>
              {t('machines.loadBoard')}
            </button>
          </div>
          {tab === 'DIRECTORY' && canCreate && (
            <button className="btn btn-primary btn-sm" onClick={() => setShowAdd(true)}>
              <HiOutlinePlus size={16} /> {t('machines.addMachine')}
            </button>
          )}
        </div>
      </div>

      {tab === 'LOAD_BOARD' ? (
        <MachineLoadBoard />
      ) : (
        <>
          {Object.entries(grouped).map(([dept, deptMachines]) => (
            <div key={dept} className="machine-group">
          <h2 className="group-title">{dept}</h2>
          <div className="machines-grid">
            {deptMachines.map((m: any) => (
              <div key={m.id} className="machine-card glass-card">
                <div className="mc-header">
                  <div className="mc-icon"><HiOutlineCog size={22} /></div>
                  <div style={{ flex: 1 }}>
                    <h3>{m.name}</h3>
                    <span className="mc-code">{m.code}</span>
                  </div>
                  {canEdit && (
                    <button className="btn btn-ghost btn-sm" onClick={() => setEditMachine(m)}
                      title={t('common.edit') as string}>
                      <HiOutlinePencil size={14} />
                    </button>
                  )}
                </div>

                <div className="mc-specs text-xs text-muted">
                  {t('machines.type')}: {t(`machines.types.${m.type}`, m.type?.replace(/_/g, ' ') || t('workflows.general')) as string}
                  {m.capacityPerHour && ` - ${m.capacityPerHour}/${t('common.hoursShort', 'h')}`}
                  {m.capacityPerDay && ` - ${m.capacityPerDay}/${t('common.daysShort', 'd')}`}
                </div>

                <div className="mc-status-row">
                  <button
                    className="mc-status-btn"
                    style={{ color: STATUS_COLORS[m.status] || '#6b7280', cursor: canStatusOverride ? 'pointer' : 'default' }}
                    onClick={() => canStatusOverride && handleStatusToggle(m)}
                    title={canStatusOverride ? t('machines.clickToCycle') as string : ""}
                  >
                    <span className="mc-status-dot" style={{ background: STATUS_COLORS[m.status] || '#6b7280' }} />
                    {t(`machines.statuses.${m.status || 'ACTIVE'}`, m.status || 'ACTIVE') as string}
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>
      ))}
      </>
      )}

      {showAdd && (
        <MachineModal
          departments={departments}
          onClose={() => setShowAdd(false)}
          onSaved={() => { setShowAdd(false); load(); }}
        />
      )}
      {editMachine && (
        <MachineModal
          machine={editMachine}
          departments={departments}
          onClose={() => setEditMachine(null)}
          onSaved={() => { setEditMachine(null); load(); }}
        />
      )}
    </div>
  );
}

// -- Machine Add / Edit Modal ----------------------------------

function MachineModal({ machine, departments, onClose, onSaved }: {
  machine?: any;
  departments: any[];
  onClose: () => void;
  onSaved: () => void;
}) {
  const { t } = useTranslation();
  const meta = machine?.metadata || {};
  const [form, setForm] = useState({
    name: machine?.name || '',
    code: machine?.code || '',
    type: machine?.type || '',
    departmentId: machine?.departmentId || '',
    status: machine?.status || 'ACTIVE',
    capacityPerHour: machine?.capacityPerHour || '',
    capacityPerDay: machine?.capacityPerDay || '',
    kerfMm: meta.kerfMm ?? '',
    trimMm: meta.trimMm ?? '',
    maxCutLengthMm: meta.maxCutLengthMm ?? '',
  });
  const [saving, setSaving] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      const metadata = {
        ...(machine?.metadata || {}),
        kerfMm: form.kerfMm === '' ? undefined : Number(form.kerfMm),
        trimMm: form.trimMm === '' ? undefined : Number(form.trimMm),
        maxCutLengthMm: form.maxCutLengthMm === '' ? undefined : Number(form.maxCutLengthMm),
      };
      const payload = {
        name: form.name,
        code: form.code,
        type: form.type,
        departmentId: form.departmentId,
        status: form.status,
        capacityPerHour: form.capacityPerHour ? Number(form.capacityPerHour) : undefined,
        capacityPerDay: form.capacityPerDay ? Number(form.capacityPerDay) : undefined,
        metadata: metadata,
      };
      if (machine) {
        await api.patch(`/machines/${machine.id}`, payload);
        toast.success(t('machines.messages.updateSuccess'));
      } else {
        await api.post('/machines', payload);
        toast.success(t('machines.messages.addSuccess'));
      }
      onSaved();
    } catch (err: any) {
      toast.error(err.response?.data?.message || t('machines.messages.saveFailed'));
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="modal-overlay" onClick={onClose}>
      <div className="modal-content" onClick={e => e.stopPropagation()}>
        <h2 className="mb-4">{machine ? t('machines.editMachine') : t('machines.addMachine')}</h2>
        <form onSubmit={handleSubmit} className="modal-form">
          <div className="form-row">
            <div className="form-group">
              <label className="label">{t('machines.name')}</label>
              <input className="input" required value={form.name}
                onChange={e => setForm({ ...form, name: e.target.value })} />
            </div>
            <div className="form-group">
              <label className="label">{t('machines.code')}</label>
              <input className="input" required placeholder="BS-01" value={form.code}
                onChange={e => setForm({ ...form, code: e.target.value })} />
            </div>
          </div>
          <div className="form-row">
            <div className="form-group">
              <label className="label">{t('machines.type')}</label>
              <input className="input" placeholder="Beam Saw" value={form.type}
                onChange={e => setForm({ ...form, type: e.target.value })} />
            </div>
            <div className="form-group">
              <label className="label">{t('machines.department')}</label>
              <select className="select" required value={form.departmentId}
                onChange={e => setForm({ ...form, departmentId: e.target.value })}>
                <option value="">{t('machines.selectDept')}</option>
                {departments.map((d: any) => (
                  <option key={d.id} value={d.id}>{d.name}</option>
                ))}
              </select>
            </div>
          </div>
          <div className="form-row">
            <div className="form-group">
              <label className="label">{t('machines.capacityPerHour')}</label>
              <input type="number" className="input" placeholder="20" value={form.capacityPerHour}
                onChange={e => setForm({ ...form, capacityPerHour: e.target.value })} />
            </div>
            <div className="form-group">
              <label className="label">{t('machines.capacityPerDay')}</label>
              <input type="number" className="input" placeholder="160" value={form.capacityPerDay}
                onChange={e => setForm({ ...form, capacityPerDay: e.target.value })} />
            </div>
            <div className="form-group">
              <label className="label">{t('machines.status')}</label>
              <select className="select" value={form.status}
                onChange={e => setForm({ ...form, status: e.target.value })}>
                {STATUSES.map(s => <option key={s} value={s}>{t(`machines.statuses.${s}`, s)}</option>)}
              </select>
            </div>
          </div>
          <div className="form-row">
            <div className="form-group">
              <label className="label">{t('machines.kerfMm', 'Kerf (mm)')}</label>
              <input type="number" step="0.1" min={0} className="input" placeholder="4.4"
                value={form.kerfMm}
                onChange={e => setForm({ ...form, kerfMm: e.target.value })} />
            </div>
            <div className="form-group">
              <label className="label">{t('machines.trimMm', 'Trim (mm)')}</label>
              <input type="number" step="0.1" min={0} className="input" placeholder="10"
                value={form.trimMm}
                onChange={e => setForm({ ...form, trimMm: e.target.value })} />
            </div>
            <div className="form-group">
              <label className="label">{t('machines.maxCutLengthMm', 'Max Cut Length (mm)')}</label>
              <input type="number" step="1" min={0} className="input" placeholder="0 = unlimited"
                value={form.maxCutLengthMm}
                onChange={e => setForm({ ...form, maxCutLengthMm: e.target.value })} />
            </div>
          </div>
          <div className="modal-actions">
            <button type="button" className="btn btn-secondary" onClick={onClose}>{t('orderForm.cancel')}</button>
            <button type="submit" className="btn btn-primary" disabled={saving}>
              {saving ? t('workflows.saving') : machine ? t('common.update') : t('machines.addMachine')}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
