// ============================================================
// Audit Log Page - Admin view of system audit trail
// ============================================================

import { useState, useEffect, useCallback } from 'react';
import { useTranslation } from 'react-i18next';
import api from '../../api/client';
import toast from 'react-hot-toast';
import './AuditLog.css';

const ACTION_COLORS: Record<string, string> = {
  CREATE: '#10b981',
  UPDATE: '#6366f1',
  DELETE: '#ef4444',
  STEP_ACKNOWLEDGE: '#3b82f6',
  QUALITY_ISSUE: '#f59e0b',
};

export default function AuditLog() {
  const { t } = useTranslation();
  const [logs, setLogs] = useState<any[]>([]);
  const [meta, setMeta] = useState<any>({ total: 0, page: 1, totalPages: 1 });
  const [loading, setLoading] = useState(true);
  const [filters, setFilters] = useState({ action: '', entity: '', from: '', to: '' });
  const [page, setPage] = useState(1);

  const loadLogs = useCallback(async () => {
    setLoading(true);
    try {
      const params: Record<string, string> = { page: String(page), limit: '30' };
      if (filters.action) params.action = filters.action;
      if (filters.entity) params.entity = filters.entity;
      if (filters.from) params.from = filters.from;
      if (filters.to) params.to = filters.to;

      const { data } = await api.get('/audit-logs', { params });
      setLogs(data.data);
      setMeta(data.meta);
    } catch {
      toast.error(t('common.error'));
    } finally {
      setLoading(false);
    }
  }, [page, filters, t]);

  useEffect(() => { loadLogs(); }, [loadLogs]);

  const ACTIONS = ['CREATE', 'UPDATE', 'DELETE', 'STEP_ACKNOWLEDGE', 'QUALITY_ISSUE'];
  const ENTITIES = ['orders', 'items', 'workflows', 'machines', 'users', 'departments'];

  return (
    <div className="audit-page animate-fade-in">
      <div className="page-header">
        <h1>{t('auditLog.title')}</h1>
        <span className="text-muted text-xs">{meta.total} {t('auditLog.records', 'records')}</span>
      </div>

      {/* Filters */}
      <div className="audit-filters glass-card">
        <select className="aud-input" value={filters.action}
          onChange={e => { setFilters({ ...filters, action: e.target.value }); setPage(1); }}>
          <option value="">{t('auditLog.allActions', 'All Actions')}</option>
          {ACTIONS.map(a => <option key={a} value={a}>{a}</option>)}
        </select>
        <select className="aud-input" value={filters.entity}
          onChange={e => { setFilters({ ...filters, entity: e.target.value }); setPage(1); }}>
          <option value="">{t('auditLog.allEntities', 'All Entities')}</option>
          {ENTITIES.map(e => <option key={e} value={e}>{e}</option>)}
        </select>
        <input type="date" className="aud-input" value={filters.from}
          onChange={e => { setFilters({ ...filters, from: e.target.value }); setPage(1); }} />
        <input type="date" className="aud-input" value={filters.to}
          onChange={e => { setFilters({ ...filters, to: e.target.value }); setPage(1); }} />
      </div>

      {loading ? (
        <div className="glass-card p-6 text-center text-muted">{t('common.loading')}</div>
      ) : logs.length === 0 ? (
        <div className="glass-card p-6 text-center text-muted">{t('auditLog.noLogs', 'No audit logs found')}</div>
      ) : (
        <>
          <table className="aud-table">
            <thead>
              <tr>
                <th>{t('auditLog.time', 'Time')}</th>
                <th>{t('auditLog.user', 'User')}</th>
                <th>{t('auditLog.action', 'Action')}</th>
                <th>{t('auditLog.entity', 'Entity')}</th>
                <th>{t('auditLog.details', 'Details')}</th>
              </tr>
            </thead>
            <tbody>
              {logs.map(log => (
                <tr key={log.id}>
                  <td className="aud-time">{new Date(log.createdAt).toLocaleString()}</td>
                  <td>{log.user?.name || '-'}</td>
                  <td>
                    <span className="aud-action-badge" style={{ background: ACTION_COLORS[log.action] || '#6b7280' }}>
                      {log.action}
                    </span>
                  </td>
                  <td className="aud-entity">
                    {log.entity}
                    {log.entityId && <span className="aud-entity-id">#{log.entityId.slice(0, 8)}</span>}
                  </td>
                  <td className="aud-details">
                    {log.newValue ? (
                      <details>
                        <summary className="aud-summary">{t('auditLog.viewData', 'View data')}</summary>
                        <pre className="aud-json">{JSON.stringify(log.newValue, null, 2)}</pre>
                      </details>
                    ) : '-'}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>

          {/* Pagination */}
          <div className="aud-pagination">
            <button className="btn btn-ghost btn-sm" disabled={page <= 1}
              onClick={() => setPage(p => p - 1)}>← Prev</button>
            <span className="text-xs text-muted">{page} / {meta.totalPages}</span>
            <button className="btn btn-ghost btn-sm" disabled={page >= meta.totalPages}
              onClick={() => setPage(p => p + 1)}>Next →</button>
          </div>
        </>
      )}
    </div>
  );
}
