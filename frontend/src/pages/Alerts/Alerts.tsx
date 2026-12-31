// ============================================================
// Alerts Page - Smart alert feed with actions (i18n)
// ============================================================

import { useState, useEffect, useCallback } from 'react';
import { useTranslation } from 'react-i18next';
import { useNavigate } from 'react-router-dom';
import api from '../../api/client';
import toast from 'react-hot-toast';
import {
  HiOutlineBell,
  HiOutlineCheck,
  HiOutlineCheckCircle,
  HiOutlineExclamation,
  HiOutlineExclamationCircle,
  HiOutlineInformationCircle,
  HiOutlineLightningBolt,
  HiOutlineRefresh,
} from 'react-icons/hi';
import './Alerts.css';

interface Alert {
  id: string;
  type: string;
  severity: string;
  title: string;
  message: string;
  isRead: boolean;
  resolvedAt: string | null;
  createdAt: string;
  order: { orderNumber: string; clientName: string } | null;
  item: { productName: string } | null;
  machine: { name: string; code: string } | null;
}

const SEVERITY_ICONS: Record<string, JSX.Element> = {
  CRITICAL: <HiOutlineExclamationCircle size={20} style={{ color: 'var(--danger)' }} />,
  WARNING: <HiOutlineExclamation size={20} style={{ color: 'var(--warning)' }} />,
  INFO: <HiOutlineInformationCircle size={20} style={{ color: 'var(--info)' }} />,
};

export default function AlertsPage() {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const [alerts, setAlerts] = useState<Alert[]>([]);
  const [loading, setLoading] = useState(true);
  const [typeFilter, setTypeFilter] = useState('');
  const [severityFilter, setSeverityFilter] = useState('');
  const [unreadOnly, setUnreadOnly] = useState(false);

  const TYPE_LABELS: Record<string, string> = {
    DELAY_RISK: t('alerts.delayRisk'),
    BOTTLENECK: t('alerts.bottleneck'),
    IDLE_STAGE: t('alerts.idleStage'),
    DEADLINE_RISK: t('alerts.deadlineRisk'),
    MACHINE_DOWN: t('alerts.machineDown'),
    QUALITY_ISSUE: t('alerts.qualityIssue'),
    WORKFLOW_ASSIGNED: 'Workflow Assigned',
  };

  const loadAlerts = useCallback(async () => {
    setLoading(true);
    try {
      const params: any = {};
      if (typeFilter) params.type = typeFilter;
      if (severityFilter) params.severity = severityFilter;
      if (unreadOnly) params.unreadOnly = 'true';
      const { data } = await api.get('/alerts', { params });
      setAlerts(data);
    } catch {
      toast.error(t('common.error'));
    } finally {
      setLoading(false);
    }
  }, [typeFilter, severityFilter, unreadOnly, t]);

  useEffect(() => { loadAlerts(); }, [loadAlerts]);

  const handleRunDetection = async () => {
    try {
      const { data } = await api.post('/alerts/detect');
      toast.success(t('alerts.detectionComplete', { count: data.alertsCreated }));
      loadAlerts();
    } catch {
      toast.error(t('common.error'));
    }
  };

  const handleMarkRead = async (id: string) => {
    try {
      await api.patch(`/alerts/${id}/read`);
      setAlerts(alerts.map((a) => a.id === id ? { ...a, isRead: true } : a));
    } catch {
      toast.error(t('common.error'));
    }
  };

  const handleResolve = async (id: string) => {
    try {
      await api.patch(`/alerts/${id}/resolve`);
      toast.success(t('alerts.alertResolved'));
      loadAlerts();
    } catch {
      toast.error(t('common.error'));
    }
  };

  const handleMarkAllRead = async () => {
    try {
      await api.post('/alerts/read-all');
      setAlerts(alerts.map((a) => ({ ...a, isRead: true })));
      toast.success(t('alerts.markAllRead'));
    } catch {
      toast.error(t('common.error'));
    }
  };

  const timeAgo = (d: string) => {
    const mins = Math.round((Date.now() - new Date(d).getTime()) / 60000);
    if (mins < 1) return t('alerts.justNow');
    if (mins < 60) return t('alerts.minsAgo', { count: mins });
    if (mins < 1440) return t('alerts.hoursAgo', { count: Math.floor(mins / 60) });
    return t('alerts.daysAgo', { count: Math.floor(mins / 1440) });
  };

  return (
    <div className="alerts-page animate-fade-in">
      <div className="page-header">
        <h1>{t('alerts.title')}</h1>
        <div className="alert-actions">
          <button className="btn btn-primary btn-sm" onClick={handleRunDetection}>
            <HiOutlineLightningBolt size={16} /> {t('alerts.runDetection')}
          </button>
          <button className="btn btn-secondary btn-sm" onClick={handleMarkAllRead}>
            <HiOutlineCheckCircle size={16} /> {t('alerts.markAllRead')}
          </button>
        </div>
      </div>

      {/* -- Filters --------------------------------------- */}
      <div className="alert-filters glass-card">
        <select className="select" value={typeFilter} onChange={(e) => setTypeFilter(e.target.value)}>
          <option value="">{t('alerts.allTypes')}</option>
          {Object.entries(TYPE_LABELS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
        </select>
        <select className="select" value={severityFilter} onChange={(e) => setSeverityFilter(e.target.value)}>
          <option value="">{t('alerts.allSeverities')}</option>
          <option value="CRITICAL">{t('alerts.critical')}</option>
          <option value="WARNING">{t('alerts.warning')}</option>
          <option value="INFO">{t('alerts.info')}</option>
        </select>
        <label className="toggle-label">
          <input type="checkbox" checked={unreadOnly} onChange={(e) => setUnreadOnly(e.target.checked)} />
          {t('alerts.unreadOnly')}
        </label>
        <button className="btn btn-ghost btn-sm" onClick={loadAlerts}>
          <HiOutlineRefresh size={16} />
        </button>
      </div>

      {/* -- Alert List ------------------------------------ */}
      {loading ? (
        <div className="text-center text-muted mt-4 animate-pulse">{t('common.loading')}</div>
      ) : alerts.length === 0 ? (
        <div className="empty-state glass-card">
          <HiOutlineBell size={48} />
          <h3>{t('alerts.noAlerts')}</h3>
          <p className="text-muted">{t('alerts.noAlertsDesc')}</p>
        </div>
      ) : (
        <div className="alert-list">
          {alerts.map((alert) => (
            <div key={alert.id}
              className={`alert-item glass-card ${!alert.isRead ? 'alert-unread' : ''} ${alert.order ? 'alert-clickable' : ''}`}
              onClick={() => { if (alert.order) navigate(`/orders/${(alert as any).orderId || ''}`); }}
              style={alert.order ? { cursor: 'pointer' } : {}}
            >
              <div className="alert-icon">{SEVERITY_ICONS[alert.severity] || SEVERITY_ICONS.INFO}</div>
              <div className="alert-body">
                <div className="alert-title-row">
                  <h3 className="alert-title">{alert.title}</h3>
                  <div className="alert-badges">
                    <span className={`badge badge-sm ${alert.severity === 'CRITICAL' ? 'badge-danger' : alert.severity === 'WARNING' ? 'badge-warning' : 'badge-info'}`}>
                      {alert.severity}
                    </span>
                    <span className="badge badge-sm badge-default">{TYPE_LABELS[alert.type] || alert.type}</span>
                  </div>
                </div>
                <p className="alert-message text-sm text-muted">{alert.message}</p>
                <div className="alert-meta text-xs text-muted">
                  {timeAgo(alert.createdAt)}
                  {alert.order && ` - ${t('alerts.order')}: ${alert.order.orderNumber}`}
                  {alert.machine && ` - ${t('alerts.machine')}: ${alert.machine.code}`}
                </div>
              </div>
              <div className="alert-item-actions">
                {!alert.isRead && (
                  <button className="btn btn-ghost btn-sm" title={t('alerts.markRead')} onClick={() => handleMarkRead(alert.id)}>
                    <HiOutlineCheck size={16} />
                  </button>
                )}
                <button className="btn btn-ghost btn-sm" title={t('alerts.resolve')} onClick={() => handleResolve(alert.id)}>
                  <HiOutlineCheckCircle size={16} />
                </button>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
