import { useState, useEffect } from 'react';
import { useTranslation } from 'react-i18next';
import api from '../../api/client';
import toast from 'react-hot-toast';
import {
  HiOutlineCalendar,
  HiOutlineExclamation,
  HiOutlineLightningBolt,
  HiOutlineRefresh,
} from 'react-icons/hi';
import './Capacity.css';

interface MachineLoad {
  machineId: string;
  machineName: string;
  machineCode: string;
  department: string;
  departmentType: string;
  machineStatus: string;
  activeSteps: number;
  totalBookedMinutes: number;
  avgUtilization: number;
  capacityByDay: DayCapacity[];
  queuedItems: QueuedItem[];
}

interface DayCapacity {
  date: string;
  available: number;
  effective: number;
  booked: number;
  remaining: number;
  utilizationPercent: number;
  status: string;
}

interface QueuedItem {
  productName: string;
  orderNumber: string;
  dueDate: string;
  priority: string;
  estimatedMinutes: number;
  status: string;
}

interface Bottleneck {
  machineId: string;
  machineName: string;
  machineCode: string;
  department: string;
  overloadedDays: number;
  avgUtilization: number;
  severity: string;
  queuedItemCount: number;
}

const STATUS_COLORS: Record<string, string> = {
  idle: 'var(--text-muted)',
  light: 'var(--success)',
  moderate: 'var(--info)',
  heavy: 'var(--warning)',
  overloaded: 'var(--danger)',
  offline: 'var(--text-muted)',
};

const HEATMAP_BG: Record<string, string> = {
  idle: 'rgba(127, 127, 127, 0.1)',
  light: 'rgba(85, 166, 48, 0.15)',
  moderate: 'rgba(72, 149, 239, 0.2)',
  heavy: 'rgba(251, 191, 36, 0.25)',
  overloaded: 'rgba(239, 68, 68, 0.3)',
  offline: 'rgba(60, 60, 60, 0.15)',
};

export default function CapacityPage() {
  const { t, i18n } = useTranslation();
  const [machines, setMachines] = useState<MachineLoad[]>([]);
  const [bottlenecks, setBottlenecks] = useState<Bottleneck[]>([]);
  const [loading, setLoading] = useState(true);
  const [daysAhead, setDaysAhead] = useState(7);
  const [expandedMachine, setExpandedMachine] = useState<string | null>(null);

  const loadData = async () => {
    setLoading(true);
    try {
      const end = new Date();
      end.setDate(end.getDate() + daysAhead);
      const [machineRes, bnRes] = await Promise.all([
        api.get('/capacity/machines', {
          params: { startDate: new Date().toISOString(), endDate: end.toISOString() },
        }),
        api.get('/capacity/forecast', { params: { days: daysAhead } }),
      ]);
      setMachines(machineRes.data);
      setBottlenecks(bnRes.data);
    } catch {
      toast.error(t('capacity.messages.loadFailed'));
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => { loadData(); }, [daysAhead]);

  // Group machines by department
  const byDept: Record<string, MachineLoad[]> = {};
  machines.forEach((m) => {
    if (!byDept[m.department]) byDept[m.department] = [];
    byDept[m.department].push(m);
  });

  const formatDate = (d: string) => {
    const dt = new Date(d);
    const lang = i18n.language === 'ar' ? 'ar-EG' : i18n.language === 'hi' ? 'hi-IN' : 'en-US';
    return dt.toLocaleDateString(lang, { weekday: 'short', month: 'short', day: 'numeric' });
  };

  if (loading) return <div className="text-center text-muted mt-4 animate-pulse">{t('capacity.loading')}</div>;

  return (
    <div className="capacity-page animate-fade-in">
      <div className="page-header">
        <h1>{t('capacity.title')}</h1>
        <div className="cap-actions">
          <select className="select" value={daysAhead} onChange={(e) => setDaysAhead(Number(e.target.value))}>
            <option value={3}>3 {t('capacity.days')}</option>
            <option value={7}>7 {t('capacity.days')}</option>
            <option value={14}>14 {t('capacity.days')}</option>
            <option value={30}>30 {t('capacity.days')}</option>
          </select>
          <button className="btn btn-secondary btn-sm" onClick={loadData}>
            <HiOutlineRefresh size={16} /> {t('capacity.refresh')}
          </button>
        </div>
      </div>

      {/* -- Bottleneck Warnings --------------------------- */}
      {bottlenecks.length > 0 && (
        <div className="bottleneck-section">
          <h2 className="section-title">
            <HiOutlineExclamation size={20} /> {t('capacity.bottleneckAlerts')}
          </h2>
          <div className="bottleneck-grid">
            {bottlenecks.map((bn) => (
              <div key={bn.machineId} className={`bottleneck-card glass-card bn-${bn.severity.toLowerCase()}`}>
                <div className="bn-header">
                  <h3>{bn.machineName}</h3>
                  <span className={`badge ${bn.severity === 'CRITICAL' ? 'badge-danger' : 'badge-warning'}`}>
                    {t(`alerts.severities.${bn.severity}`, bn.severity) as string}
                  </span>
                </div>
                <div className="bn-meta text-xs text-muted">{t(`departments.${bn.department}`, { defaultValue: bn.department })} - {bn.machineCode}</div>
                <div className="bn-stats">
                  <div className="bn-stat">
                    <span className="bn-val">{bn.avgUtilization}%</span>
                    <span className="bn-label">{t('capacity.avgLoad')}</span>
                  </div>
                  <div className="bn-stat">
                    <span className="bn-val">{bn.overloadedDays}{t('common.daysShort', 'd')}</span>
                    <span className="bn-label">{t('capacity.overloaded')}</span>
                  </div>
                  <div className="bn-stat">
                    <span className="bn-val">{bn.queuedItemCount}</span>
                    <span className="bn-label">{t('capacity.queued')}</span>
                  </div>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* -- Capacity Heatmap by Department ---------------- */}
      {Object.entries(byDept).map(([dept, deptMachines]) => (
        <div key={dept} className="dept-section">
          <h2 className="section-title">{t(`departments.${dept}`, { defaultValue: dept })}</h2>

          <div className="heatmap-table">
            <div className="heatmap-header-row">
              <div className="heatmap-label">{t('capacity.machine')}</div>
              <div className="heatmap-label">{t('capacity.avg')}</div>
              {deptMachines[0]?.capacityByDay.map((d) => (
                <div key={d.date} className="heatmap-date-label">{formatDate(d.date)}</div>
              ))}
            </div>

            {deptMachines.map((machine) => (
              <div key={machine.machineId}>
                <div
                  className="heatmap-row"
                  onClick={() => setExpandedMachine(
                    expandedMachine === machine.machineId ? null : machine.machineId,
                  )}
                >
                  <div className="heatmap-machine">
                    <span className="hm-name">{machine.machineName}</span>
                    <span className="hm-code">{machine.machineCode}</span>
                  </div>
                  <div className="heatmap-avg">
                    <div
                      className="util-bar"
                      style={{
                        width: `${Math.min(machine.avgUtilization, 100)}%`,
                        background: STATUS_COLORS[machine.avgUtilization >= 100 ? 'overloaded' : machine.avgUtilization >= 80 ? 'heavy' : machine.avgUtilization >= 50 ? 'moderate' : 'light'],
                      }}
                    />
                    <span className="util-text">{machine.avgUtilization}%</span>
                  </div>
                  {machine.capacityByDay.map((day) => (
                    <div
                      key={day.date}
                      className="heatmap-cell"
                      style={{ background: HEATMAP_BG[day.status] }}
                      title={`${day.date}: ${day.utilizationPercent}% (${day.booked}/${day.effective}m)`}
                    >
                      <span style={{ color: STATUS_COLORS[day.status], fontWeight: 600 }}>
                        {day.utilizationPercent}%
                      </span>
                    </div>
                  ))}
                </div>

                {/* -- Expanded Detail ---------------------- */}
                {expandedMachine === machine.machineId && (
                  <div className="machine-detail animate-fade-in">
                    <div className="detail-grid">
                      <div className="detail-card glass-card">
                        <h4>{t('capacity.activeQueue')} ({machine.activeSteps} {t('capacity.items')})</h4>
                        {machine.queuedItems.length === 0 ? (
                          <p className="text-muted text-sm">{t('capacity.noItemsQueued')}</p>
                        ) : (
                          <div className="queue-list">
                            {machine.queuedItems.map((item, i) => (
                              <div key={i} className="queue-item">
                                <span className="qi-name">{item.productName}</span>
                                <span className="qi-order text-xs text-muted">{item.orderNumber}</span>
                                <span className={`badge badge-sm ${item.priority === 'URGENT' ? 'badge-danger' : item.priority === 'HIGH' ? 'badge-warning' : 'badge-info'}`}>
                                  {t(`orders.priorities.${item.priority}`, item.priority) as string}
                                </span>
                                <span className="qi-time text-xs">{item.estimatedMinutes}{t('common.minutesShort', 'm')}</span>
                              </div>
                            ))}
                          </div>
                        )}
                      </div>
                      <div className="detail-card glass-card">
                        <h4>{t('capacity.dailyBreakdown')}</h4>
                        <div className="day-breakdown">
                          {machine.capacityByDay.map((day) => (
                            <div key={day.date} className="day-row">
                              <span className="day-date">{formatDate(day.date)}</span>
                              <div className="day-bar-bg">
                                <div
                                  className="day-bar-fill"
                                  style={{
                                    width: `${Math.min(day.utilizationPercent, 100)}%`,
                                    background: STATUS_COLORS[day.status],
                                  }}
                                />
                              </div>
                              <span className="day-nums text-xs">
                                {day.booked}/{day.effective}{t('common.minutesShort', 'm')}
                              </span>
                            </div>
                          ))}
                        </div>
                      </div>
                    </div>
                  </div>
                )}
              </div>
            ))}
          </div>
        </div>
      ))}

      {/* -- Legend ---------------------------------------- */}
      <div className="heatmap-legend">
        {Object.entries(STATUS_COLORS).filter(([k]) => k !== 'offline').map(([status, color]) => (
          <div key={status} className="legend-item">
            <span className="legend-dot" style={{ background: color }}></span>
            <span className="legend-label">{t(`capacity.statuses.${status}`, status) as string}</span>
          </div>
        ))}
      </div>
    </div>
  );
}
