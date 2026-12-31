// ============================================================
// Backup & Restore Page — Full database backup management
// ============================================================

import { useState, useEffect, useCallback } from 'react';
import { useTranslation } from 'react-i18next';
import api from '../../api/client';
import toast from 'react-hot-toast';
import {
  HiOutlineDatabase,
  HiOutlineDownload,
  HiOutlineRefresh,
  HiOutlineTrash,
  HiOutlinePlus,
  HiOutlineExclamation,
  HiOutlineArchive,
  HiOutlineClock,
  HiOutlineShieldCheck,
} from 'react-icons/hi';
import './Backup.css';

interface BackupMeta {
  filename: string;
  sizeBytes: number;
  sizeFormatted: string;
  createdAt: string;
  label?: string;
}

type DbStats = Record<string, number>;

export default function BackupPage() {
  const { t } = useTranslation();
  const [backups, setBackups] = useState<BackupMeta[]>([]);
  const [stats, setStats] = useState<DbStats>({});
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [busyMessage, setBusyMessage] = useState('');
  const [restoreTarget, setRestoreTarget] = useState<BackupMeta | null>(null);
  const [confirmText, setConfirmText] = useState('');
  const [resetConfirm, setResetConfirm] = useState(false);
  const [resetConfirmText, setResetConfirmText] = useState('');

  const loadData = useCallback(async () => {
    try {
      const [backupsRes, statsRes] = await Promise.all([
        api.get('/backup'),
        api.get('/backup/stats'),
      ]);
      setBackups(backupsRes.data);
      setStats(statsRes.data);
    } catch {
      toast.error(t('backup.loadFailed'));
    } finally {
      setLoading(false);
    }
  }, [t]);

  useEffect(() => { loadData(); }, [loadData]);

  // -- Create backup --
  const handleCreateBackup = async () => {
    setBusy(true);
    setBusyMessage(t('backup.creating'));
    try {
      const res = await api.post('/backup', {});
      toast.success(t('backup.createSuccess') + ` (${res.data.sizeFormatted})`);
      loadData();
    } catch (err: any) {
      toast.error(err.response?.data?.message || t('backup.createFailed'));
    } finally {
      setBusy(false);
    }
  };

  // -- Download backup --
  const handleDownload = async (filename: string) => {
    try {
      const response = await api.get(`/backup/${filename}/download`, { responseType: 'blob' });
      const url = window.URL.createObjectURL(new Blob([response.data]));
      const link = document.createElement('a');
      link.href = url;
      link.setAttribute('download', filename);
      document.body.appendChild(link);
      link.click();
      link.remove();
      window.URL.revokeObjectURL(url);
    } catch {
      toast.error(t('backup.downloadFailed'));
    }
  };

  // -- Restore backup --
  const handleRestore = async () => {
    if (!restoreTarget || confirmText !== 'RESTORE') return;
    setRestoreTarget(null);
    setConfirmText('');
    setBusy(true);
    setBusyMessage(t('backup.restoring'));
    try {
      const res = await api.post(`/backup/${restoreTarget.filename}/restore`);
      toast.success(t('backup.restoreSuccess'));
      if (res.data.safetyBackup) {
        toast(t('backup.safetyCreated') + `: ${res.data.safetyBackup}`, { icon: '🛡️', duration: 6000 });
      }
      loadData();
    } catch (err: any) {
      toast.error(err.response?.data?.message || t('backup.restoreFailed'));
    } finally {
      setBusy(false);
    }
  };

  // -- Delete backup --
  const handleDelete = async (filename: string) => {
    if (!confirm(t('backup.deleteConfirm') as string)) return;
    try {
      await api.delete(`/backup/${filename}`);
      toast.success(t('backup.deleteSuccess'));
      loadData();
    } catch {
      toast.error(t('backup.deleteFailed'));
    }
  };

  // -- Reset orders only --
  const handleResetOrders = async () => {
    if (resetConfirmText !== 'RESET') return;
    setResetConfirm(false);
    setResetConfirmText('');
    setBusy(true);
    setBusyMessage(t('backup.resettingOrders', 'Resetting all orders...'));
    try {
      const res = await api.post('/backup/reset-orders');
      toast.success(t('backup.resetOrdersSuccess', `All orders deleted. (${res.data.orders} orders, ${res.data.items} items removed)`));
      loadData();
    } catch (err: any) {
      toast.error(err.response?.data?.message || t('backup.resetOrdersFailed', 'Failed to reset orders'));
    } finally {
      setBusy(false);
    }
  };

  // -- Format date --
  const formatDate = (iso: string) => {
    const d = new Date(iso);
    return d.toLocaleDateString(undefined, { year: 'numeric', month: 'short', day: 'numeric' })
      + ' ' + d.toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit' });
  };

  // -- Stat display labels (grouped) --
  const STAT_GROUPS = [
    { title: '🏭 Production', keys: [
      { key: 'orders', label: t('backup.stats.orders') },
      { key: 'items', label: t('backup.stats.items') },
      { key: 'workflows', label: t('backup.stats.workflows') },
      { key: 'workflowSteps', label: t('backup.stats.workflowSteps') },
      { key: 'itemWorkflowSteps', label: t('backup.stats.assignedSteps') },
      { key: 'itemSubProcesses', label: t('backup.stats.subProcesses') },
    ]},
    { title: '👤 System', keys: [
      { key: 'users', label: t('backup.stats.users') },
      { key: 'departments', label: t('backup.stats.departments') },
      { key: 'machines', label: t('backup.stats.machines') },
      { key: 'alerts', label: t('backup.stats.alerts') },
      { key: 'auditLogs', label: t('backup.stats.auditLogs') },
      { key: 'chatMessages', label: t('backup.stats.chatMessages') },
    ]},
    { title: '📐 Product Config', keys: [
      { key: 'productModels', label: 'Product Models' },
      { key: 'configGroups', label: 'Config Groups' },
      { key: 'configOptions', label: 'Config Options' },
      { key: 'modelRules', label: 'Model Rules' },
      { key: 'constructionMethods', label: 'Construction Methods' },
      { key: 'formulaPresets', label: 'Formula Presets' },
    ]},
    { title: '🔩 BOM Templates', keys: [
      { key: 'bomTemplates', label: 'BOM Templates' },
      { key: 'bomParts', label: 'BOM Parts' },
      { key: 'bomAccessories', label: 'BOM Accessories' },
      { key: 'bomConditions', label: 'BOM Conditions' },
    ]},
    { title: '📦 Materials & Stock', keys: [
      { key: 'materials', label: 'Materials' },
      { key: 'materialCategories', label: 'Categories' },
      { key: 'materialSubCategories', label: 'Sub-Categories' },
      { key: 'materialSheetSizes', label: 'Sheet Sizes' },
      { key: 'materialPriceHistory', label: 'Price History' },
      { key: 'stockLevels', label: 'Stock Levels' },
      { key: 'stockMovements', label: 'Stock Movements' },
      { key: 'stockLocations', label: 'Locations' },
    ]},
    { title: '🛒 Purchasing', keys: [
      { key: 'suppliers', label: 'Suppliers' },
      { key: 'purchaseOrders', label: 'Purchase Orders' },
      { key: 'purchaseOrderItems', label: 'PO Items' },
      { key: 'materialRequirements', label: 'Material Reqs' },
    ]},
    { title: '✂️ Cutting', keys: [
      { key: 'cuttingParts', label: 'Cutting Parts' },
      { key: 'cuttingBatches', label: 'Cutting Batches' },
      { key: 'cuttingLayouts', label: 'Cutting Layouts' },
    ]},
    { title: '👥 HR', keys: [
      { key: 'employees', label: 'Employees' },
      { key: 'attendance', label: 'Attendance' },
      { key: 'leaveRequests', label: 'Leave Requests' },
      { key: 'payrollRuns', label: 'Payroll Runs' },
      { key: 'holidays', label: 'Holidays' },
    ]},
    { title: '💰 Accounting & CRM', keys: [
      { key: 'accountingAccounts', label: 'Accounts' },
      { key: 'journalEntries', label: 'Journal Entries' },
      { key: 'salesInvoices', label: 'Sales Invoices' },
      { key: 'customers', label: 'Customers' },
      { key: 'quotations', label: 'Quotations' },
    ]},
  ];

  if (loading) {
    return (
      <div className="text-center text-muted mt-4 animate-pulse">
        {t('common.loading')}
      </div>
    );
  }

  return (
    <div className="backup-page animate-fade-in">
      {/* -- Header -------------------------------------------- */}
      <div className="backup-header">
        <h1>
          <HiOutlineDatabase size={24} />
          {t('backup.title')}
        </h1>
        <div className="backup-header-actions">
          <button
            className="backup-create-btn"
            onClick={handleCreateBackup}
            disabled={busy}
            id="create-backup-btn"
          >
            <HiOutlinePlus size={16} />
            {t('backup.createBackup')}
          </button>
          <button
            className="backup-create-btn"
            style={{ background: 'linear-gradient(135deg, #ef4444 0%, #dc2626 100%)', boxShadow: '0 2px 8px rgba(239,68,68,0.3)' }}
            onClick={() => { setResetConfirm(true); setResetConfirmText(''); }}
            disabled={busy}
            id="reset-orders-btn"
          >
            <HiOutlineTrash size={16} />
            {t('backup.resetOrders', 'Reset All Orders')}
          </button>
        </div>
      </div>

      {/* -- Database Stats (grouped) ----------------------------- */}
      {STAT_GROUPS.map(group => {
        const total = group.keys.reduce((sum, s) => sum + (stats[s.key] ?? 0), 0);
        if (total === 0 && group.title !== '🏭 Production' && group.title !== '👤 System') return null;
        return (
          <div key={group.title} style={{ marginBottom: '16px' }}>
            <div style={{ fontSize: '0.82rem', fontWeight: 700, color: '#94a3b8', marginBottom: '8px', display: 'flex', alignItems: 'center', gap: '6px' }}>
              {group.title}
              <span style={{ fontSize: '0.7rem', fontWeight: 500, color: '#64748b', background: 'rgba(100,116,139,0.1)', padding: '1px 6px', borderRadius: '8px' }}>{total}</span>
            </div>
            <div className="backup-stats-grid">
              {group.keys.map(s => (
                <div className="backup-stat-card" key={s.key}>
                  <div className="backup-stat-value">{(stats[s.key] ?? 0).toLocaleString()}</div>
                  <div className="backup-stat-label">{s.label}</div>
                </div>
              ))}
            </div>
          </div>
        );
      })}

      {/* -- Backup History ------------------------------------ */}
      <div className="backups-section">
        <div className="backups-section-header">
          <h2>
            <HiOutlineArchive size={18} />
            {t('backup.history')}
            <span className="backup-count-badge">{backups.length}</span>
          </h2>
        </div>

        {backups.length === 0 ? (
          <div className="backups-empty">
            <div className="backups-empty-icon">📦</div>
            <p>{t('backup.noBackups')}</p>
            <p style={{ fontSize: '0.8rem' }}>{t('backup.noBackupsHint')}</p>
          </div>
        ) : (
          <div className="backups-table-wrapper">
            <table className="backups-table">
              <thead>
                <tr>
                  <th>{t('backup.colFilename')}</th>
                  <th>{t('backup.colSize')}</th>
                  <th>{t('backup.colDate')}</th>
                  <th>{t('backup.colActions')}</th>
                </tr>
              </thead>
              <tbody>
                {backups.map(b => (
                  <tr key={b.filename}>
                    <td>
                      <span className="backup-filename">{b.filename}</span>
                      {b.label && (
                        <span className={`backup-label-tag ${b.label.includes('safety') ? 'backup-label-safety' : ''}`}>
                          {b.label.includes('safety') ? (
                            <><HiOutlineShieldCheck size={10} style={{ marginRight: 2 }} /> {t('backup.safetyLabel')}</>
                          ) : b.label}
                        </span>
                      )}
                    </td>
                    <td><span className="backup-size">{b.sizeFormatted}</span></td>
                    <td>
                      <span className="backup-date">
                        <HiOutlineClock size={12} style={{ marginRight: 4, verticalAlign: 'middle' }} />
                        {formatDate(b.createdAt)}
                      </span>
                    </td>
                    <td>
                      <div className="backup-actions-cell">
                        <button
                          className="backup-action-btn"
                          onClick={() => handleDownload(b.filename)}
                          title={t('backup.download') as string}
                        >
                          <HiOutlineDownload size={14} /> {t('backup.download')}
                        </button>
                        <button
                          className="backup-action-btn restore-btn"
                          onClick={() => { setRestoreTarget(b); setConfirmText(''); }}
                          title={t('backup.restore') as string}
                        >
                          <HiOutlineRefresh size={14} /> {t('backup.restore')}
                        </button>
                        <button
                          className="backup-action-btn delete-btn"
                          onClick={() => handleDelete(b.filename)}
                          title={t('backup.delete') as string}
                        >
                          <HiOutlineTrash size={14} />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* -- Restore Confirmation Modal ------------------------ */}
      {restoreTarget && (
        <div className="restore-confirm-overlay" onClick={() => setRestoreTarget(null)}>
          <div className="restore-confirm-card" onClick={e => e.stopPropagation()}>
            <h3>
              <HiOutlineExclamation size={20} />
              {t('backup.restoreConfirmTitle')}
            </h3>
            <p>
              {t('backup.restoreConfirmDesc')}
              <br />
              <strong>{restoreTarget.filename}</strong>
              <br /><br />
              {t('backup.restoreConfirmType')}
            </p>
            <input
              className="restore-confirm-input"
              value={confirmText}
              onChange={e => setConfirmText(e.target.value.toUpperCase())}
              placeholder="RESTORE"
              autoFocus
              id="restore-confirm-input"
            />
            <div className="restore-confirm-actions">
              <button className="btn btn-secondary" onClick={() => setRestoreTarget(null)}>
                {t('common.cancel')}
              </button>
              <button
                className="btn btn-primary"
                disabled={confirmText !== 'RESTORE'}
                onClick={handleRestore}
                style={{ background: confirmText === 'RESTORE' ? '#f59e0b' : undefined, borderColor: confirmText === 'RESTORE' ? '#f59e0b' : undefined }}
                id="confirm-restore-btn"
              >
                {t('backup.confirmRestore')}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* -- Reset Orders Confirmation Modal -------------------- */}
      {resetConfirm && (
        <div className="restore-confirm-overlay" onClick={() => setResetConfirm(false)}>
          <div className="restore-confirm-card" onClick={e => e.stopPropagation()}>
            <h3 style={{ color: '#ef4444' }}>
              <HiOutlineExclamation size={20} />
              {t('backup.resetOrdersTitle', 'Reset All Orders')}
            </h3>
            <p>
              {t('backup.resetOrdersDesc', 'This will permanently delete ALL orders, items, workflow progress, attachments, and related audit logs. Users, departments, machines, workflows, and your product/client name suggestions will NOT be affected.')}
              <br /><br />
              {t('backup.resetOrdersType', 'Type RESET to confirm:')}
            </p>
            <input
              className="restore-confirm-input"
              value={resetConfirmText}
              onChange={e => setResetConfirmText(e.target.value.toUpperCase())}
              placeholder="RESET"
              autoFocus
            />
            <div className="restore-confirm-actions">
              <button className="btn btn-secondary" onClick={() => setResetConfirm(false)}>
                {t('common.cancel')}
              </button>
              <button
                className="btn btn-danger"
                disabled={resetConfirmText !== 'RESET'}
                onClick={handleResetOrders}
              >
                {t('backup.confirmResetOrders', 'Delete All Orders')}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* -- Progress Overlay ---------------------------------- */}
      {busy && (
        <div className="backup-progress-overlay">
          <div className="backup-progress-card">
            <div className="backup-progress-spinner" />
            <div className="backup-progress-title">{busyMessage}</div>
            <div className="backup-progress-message">{t('backup.pleaseWait')}</div>
          </div>
        </div>
      )}
    </div>
  );
}
