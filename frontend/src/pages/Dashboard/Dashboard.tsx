// ============================================================
// Dashboard Page - Live KPIs + Weekly Trend Charts (i18n)
// ============================================================

import { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { useAuthStore } from '../../store/authStore';
import api from '../../api/client';
import { AccountingWidgets } from './AccountingWidgets';
import './Dashboard.css';

interface Stats {
  activeOrders: number;
  completedOrders: number;
  totalItems: number;
  activeSteps: number;
  completedToday: number;
  overdueOrders: number;
  ordersDueThisWeek: number;
}

interface RiskOrder {
  orderId: string;
  orderNumber: string;
  clientName: string;
  priority: string;
  dueDate: string;
  progressPct: number;
  totalSteps: number;
  completedSteps: number;
  activeSteps: number;
  pendingSteps: number;
  delayedSteps: number;
  daysUntilDue: number;
  behindSchedulePct: number;
  riskScore: number;
  riskLevel: 'LOW' | 'MEDIUM' | 'HIGH';
  reasons: string[];
}

interface RiskOverview {
  summary: {
    total: number;
    low: number;
    medium: number;
    high: number;
  };
  orders: RiskOrder[];
}

interface TimingInsight {
  summary: {
    avgWaitMinutes: number;
    avgProcessMinutes: number;
    delayedActiveSteps: number;
    staleReadySteps: number;
  };
  bottlenecks: {
    departmentId: string;
    departmentName: string;
    completedSteps: number;
    delayedSteps: number;
    avgWaitMinutes: number;
    avgProcessMinutes: number;
  }[];
  staleTasks: {
    stepId: string;
    stepName: string;
    departmentName: string;
    productName: string;
    orderNumber: string;
    priority: string;
    status: string;
    minutesWaiting: number;
  }[];
}

interface DeptLoad {
  department: string;
  departmentType: string;
  totalActiveSteps: number;
  totalBookedMinutes: number;
  avgUtilization: number;
  machines: { machineName: string; machineCode: string; avgUtilization: number; activeSteps: number }[];
}

export default function DashboardPage() {
  const { t } = useTranslation();
  const { user } = useAuthStore();
  const navigate = useNavigate();
  const [stats, setStats] = useState<Stats | null>(null);
  const [deptLoads, setDeptLoads] = useState<DeptLoad[]>([]);
  const [riskOverview, setRiskOverview] = useState<RiskOverview | null>(null);
  const [timingInsight, setTimingInsight] = useState<TimingInsight | null>(null);
  const [alertCount, setAlertCount] = useState(0);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    loadDashboard();
    const interval = setInterval(loadDashboard, 30000);
    return () => clearInterval(interval);
  }, []);

  const loadDashboard = async () => {
    try {
      const end = new Date();
      end.setDate(end.getDate() + 7);
      const [statsRes, deptRes, alertRes, riskRes, timingRes] = await Promise.all([
        api.get('/dashboard/stats'),
        api.get('/capacity/departments', {
          params: { startDate: new Date().toISOString(), endDate: end.toISOString() },
        }).catch(() => ({ data: [] })),
        api.get('/alerts/count').catch(() => ({ data: { count: 0 } })),
        api.get('/dashboard/risk-overview').catch(() => ({ data: null })),
        api.get('/dashboard/timing-insights').catch(() => ({ data: null })),
      ]);
      setStats(statsRes.data);
      setDeptLoads(deptRes.data);
      setAlertCount(alertRes.data.count);
      setRiskOverview(riskRes.data);
      setTimingInsight(timingRes.data);
    } catch (err) {
      console.error('Dashboard load error:', err);
    } finally {
      setLoading(false);
    }
  };

  const kpiCards = [
    { label: t('dashboard.activeOrders'), value: stats?.activeOrders ?? 0, color: 'var(--accent-primary)', icon: '📦', route: '/orders' },
    { label: t('dashboard.overdue'), value: stats?.overdueOrders ?? 0, color: 'var(--danger)', icon: '⚠️', route: '/orders' },
    { label: t('dashboard.dueThisWeek'), value: stats?.ordersDueThisWeek ?? 0, color: 'var(--warning)', icon: '📅', route: '/orders' },
    { label: t('dashboard.completedToday'), value: stats?.completedToday ?? 0, color: 'var(--success)', icon: '✅', route: '/tracking' },
    { label: t('dashboard.activeSteps'), value: stats?.activeSteps ?? 0, color: 'var(--info)', icon: '⚡', route: '/tracking' },
    { label: t('dashboard.alerts'), value: alertCount, color: alertCount > 0 ? 'var(--danger)' : 'var(--text-muted)', icon: '🔔', route: '/alerts' },
  ];

  if (loading) {
    return (
      <div className="dashboard-loading">
        <div className="animate-pulse">{t('dashboard.loading')}</div>
      </div>
    );
  }

  return (
    <div className="dashboard animate-fade-in">
      <div className="page-header">
        <div>
          <h1 style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
            {t('dashboard.title')}
            {user && !['ADMIN', 'PRODUCTION_MANAGER'].includes(user.role) && (
              <span className="badge badge-sm badge-info text-xs" style={{ fontWeight: 'normal', marginTop: '2px' }}>
                {t('dashboard.filteredBySection')}
              </span>
            )}
          </h1>
        </div>
        <span className="text-xs text-muted">{t('dashboard.autoRefresh')}</span>
      </div>

      {/* -- KPI Cards ---------------------------------------- */}
      <div className="grid-stats">
        {kpiCards.map((kpi) => (
          <div key={kpi.label} className="kpi-card glass-card" onClick={() => navigate(kpi.route)} style={{ cursor: 'pointer' }}>
            <div className="kpi-icon">{kpi.icon}</div>
            <div className="kpi-content">
              <div className="kpi-value" style={{ color: kpi.color }}>{kpi.value}</div>
              <div className="kpi-label">{kpi.label}</div>
            </div>
          </div>
        ))}
      </div>

      {/* -- Department Utilization Chart ---------------------- */}
      {deptLoads.length > 0 && (
        <div className="dashboard-section">
          <div className="section-header">
            <h2>{t('dashboard.deptUtilization')}</h2>
            <button className="btn btn-ghost btn-sm" onClick={() => navigate('/capacity')}>{t('dashboard.viewCapacity')}</button>
          </div>
          <div className="util-chart glass-card">
            {deptLoads.map((dept) => (
              <div key={dept.department} className="util-row">
                <div className="util-dept-name">{t(`departments.${dept.department}`, { defaultValue: dept.department })}</div>
                <div className="util-bar-track">
                  <div
                    className="util-bar-fill"
                    style={{
                      width: `${Math.min(dept.avgUtilization, 100)}%`,
                      background: dept.avgUtilization >= 90 ? 'var(--danger)' :
                        dept.avgUtilization >= 70 ? 'var(--warning)' :
                        dept.avgUtilization >= 40 ? 'var(--info)' : 'var(--success)',
                    }}
                  />
                </div>
                <div className="util-pct" style={{
                  color: dept.avgUtilization >= 90 ? 'var(--danger)' :
                    dept.avgUtilization >= 70 ? 'var(--warning)' : 'var(--text-secondary)',
                }}>
                  {dept.avgUtilization}%
                </div>
                <div className="util-items text-xs text-muted">
                  {dept.totalActiveSteps} {t('dashboard.items')}
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {riskOverview && riskOverview.summary.total > 0 && (
        <div className="dashboard-section">
          <div className="section-header">
            <h2>{t('dashboard.riskForecast')}</h2>
            <button className="btn btn-ghost btn-sm" onClick={() => navigate('/orders')}>{t('dashboard.viewOrders')}</button>
          </div>

          <div className="risk-summary-grid">
            <div className="risk-chip glass-card">
              <span className="risk-chip-label">{t('dashboard.highRisk')}</span>
              <span className="risk-chip-value risk-high">{riskOverview.summary.high}</span>
            </div>
            <div className="risk-chip glass-card">
              <span className="risk-chip-label">{t('dashboard.mediumRisk')}</span>
              <span className="risk-chip-value risk-medium">{riskOverview.summary.medium}</span>
            </div>
            <div className="risk-chip glass-card">
              <span className="risk-chip-label">{t('dashboard.lowRisk')}</span>
              <span className="risk-chip-value risk-low">{riskOverview.summary.low}</span>
            </div>
          </div>

          <div className="risk-list glass-card">
            {riskOverview.orders.map((order) => (
              <button
                key={order.orderId}
                className="risk-row"
                onClick={() => navigate(`/orders/${order.orderId}`)}
              >
                <div className="risk-row-main">
                  <div className="risk-row-title">
                    <span className="risk-order-number">{order.orderNumber}</span>
                    <span className={`badge ${order.riskLevel === 'HIGH' ? 'badge-danger' : order.riskLevel === 'MEDIUM' ? 'badge-warning' : 'badge-info'}`}>
                      {order.riskLevel}
                    </span>
                  </div>
                  <div className="risk-row-meta">
                    {order.clientName} - {t('dashboard.due')} {new Date(order.dueDate).toLocaleDateString()}
                  </div>
                  <div className="risk-row-reasons">
                    {order.reasons.map(r => typeof r === 'string' && r.toLowerCase().includes('behind schedule') ? t('dashboard.behindSchedule') : r).join(' - ')}
                  </div>
                </div>
                <div className="risk-row-side">
                  <div className="risk-progress">{order.progressPct}%</div>
                  <div className="risk-progress-label">{t('dashboard.progress')}</div>
                  <div className="risk-side-subtle">
                    {order.delayedSteps > 0 ? `${order.delayedSteps} ${t('dashboard.delayed')}` : `${order.activeSteps} ${t('dashboard.active')}`}
                  </div>
                </div>
              </button>
            ))}
          </div>
        </div>
      )}

      {timingInsight && (
        <div className="dashboard-section">
          <div className="section-header">
            <h2>{t('dashboard.timingIntelligence')}</h2>
            <button className="btn btn-ghost btn-sm" onClick={() => navigate('/reports')}>{t('dashboard.viewReports')}</button>
          </div>

          <div className="timing-summary-grid">
            <div className="timing-chip glass-card">
              <span className="timing-chip-label">{t('dashboard.avgWait')}</span>
              <span className="timing-chip-value">{timingInsight.summary.avgWaitMinutes}m</span>
            </div>
            <div className="timing-chip glass-card">
              <span className="timing-chip-label">{t('dashboard.avgProcess')}</span>
              <span className="timing-chip-value">{timingInsight.summary.avgProcessMinutes}m</span>
            </div>
            <div className="timing-chip glass-card">
              <span className="timing-chip-label">{t('dashboard.delayedActive')}</span>
              <span className="timing-chip-value timing-chip-danger">{timingInsight.summary.delayedActiveSteps}</span>
            </div>
            <div className="timing-chip glass-card">
              <span className="timing-chip-label">{t('dashboard.staleReady')}</span>
              <span className="timing-chip-value timing-chip-warning">{timingInsight.summary.staleReadySteps}</span>
            </div>
          </div>

          <div className="timing-grid">
            <div className="timing-card glass-card">
              <div className="timing-card-title">{t('dashboard.topBottlenecks')}</div>
              <div className="timing-list">
                {timingInsight.bottlenecks.length === 0 ? (
                  <div className="text-muted text-sm">{t('dashboard.notEnoughData')}</div>
                ) : timingInsight.bottlenecks.map((dept) => (
                  <div key={dept.departmentId} className="timing-row">
                    <div>
                      <div className="timing-row-title">{t(`departments.${dept.departmentName}`, { defaultValue: dept.departmentName })}</div>
                      <div className="timing-row-meta">
                        {t('dashboard.wait')} {dept.avgWaitMinutes}{t('common.minutesShort', 'm')} - {t('dashboard.process')} {dept.avgProcessMinutes}{t('common.minutesShort', 'm')}
                      </div>
                    </div>
                    <div className="timing-row-side">
                      {dept.delayedSteps > 0 ? `${dept.delayedSteps} ${t('dashboard.delayed')}` : `${dept.completedSteps} ${t('dashboard.done')}`}
                    </div>
                  </div>
                ))}
              </div>
            </div>

            <div className="timing-card glass-card">
              <div className="timing-card-title">{t('dashboard.staleReadyTasks')}</div>
              <div className="timing-list">
                {timingInsight.staleTasks.length === 0 ? (
                  <div className="text-muted text-sm">{t('dashboard.noStaleTasks')}</div>
                ) : timingInsight.staleTasks.map((task) => (
                  <button
                    key={task.stepId}
                    className="timing-row timing-row-button"
                    onClick={() => navigate('/work-center')}
                  >
                    <div>
                      <div className="timing-row-title">{task.orderNumber} - {task.productName}</div>
                      <div className="timing-row-meta">
                        {t(`departments.${task.departmentName}`, { defaultValue: task.departmentName })} - {task.stepName} - {t(`tracking.status.${task.status}`, task.status.replace(/_/g, ' ')) as string}
                      </div>
                    </div>
                    <div className="timing-row-side">{task.minutesWaiting}{t('common.minutesShort', 'm')}</div>
                  </button>
                ))}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* -- Financial Overview (Accounting Widgets) -------- */}
      {user && ['ADMIN', 'PRODUCTION_MANAGER'].includes(user.role) && (
        <AccountingWidgets />
      )}

      {/* -- Quick Actions ------------------------------------ */}
      <div className="dashboard-section">
        <h2>{t('dashboard.quickActions')}</h2>
        <div className="quick-actions">
          <button className="qa-btn glass-card" onClick={() => navigate('/orders')}>
            <span className="qa-icon">📦</span>
            <span>{t('dashboard.newOrder')}</span>
          </button>
          <button className="qa-btn glass-card" onClick={() => navigate('/tracking')}>
            <span className="qa-icon">📋</span>
            <span>{t('dashboard.trackingBoard')}</span>
          </button>
          <button className="qa-btn glass-card" onClick={() => navigate('/capacity')}>
            <span className="qa-icon">📊</span>
            <span>{t('capacity.title')}</span>
          </button>
          <button className="qa-btn glass-card" onClick={() => navigate('/workflows')}>
            <span className="qa-icon">⚙️</span>
            <span>{t('nav.workflows')}</span>
          </button>
          <button className="qa-btn glass-card" onClick={() => navigate('/reports/item-demand')}>
            <span className="qa-icon">📊</span>
            <span>Item Demand</span>
          </button>
        </div>
      </div>
    </div>
  );
}
