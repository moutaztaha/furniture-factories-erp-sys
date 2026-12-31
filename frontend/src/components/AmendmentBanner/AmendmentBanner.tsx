// ============================================================
// AmendmentBanner - Loud, persistent department-level warning
// Shows before/after diff when an order amendment is filed
// ============================================================

import { useState, useCallback } from 'react';
import { TrackingAmendmentEvent } from '@pms/shared';
import './AmendmentBanner.css';

// Singleton queue for amendment alerts
let pushAlert: ((alert: TrackingAmendmentEvent) => void) | null = null;

/** Call this from useSocket to push a new amendment alert */
export function pushAmendmentAlert(alert: TrackingAmendmentEvent) {
  pushAlert?.(alert);
}

const STATUS_LABELS: Record<string, string> = {
  NOT_STARTED: 'Not Started',
  WAIT_TO_PROCESS: 'Not Started',
  ACKNOWLEDGED: 'Acknowledged',
  IN_PROGRESS: 'In Progress',
  COMPLETED: 'Completed',
};

const STATUS_CLASSES: Record<string, string> = {
  NOT_STARTED: 'not-started',
  WAIT_TO_PROCESS: 'not-started',
  ACKNOWLEDGED: 'in-progress',
  IN_PROGRESS: 'in-progress',
  COMPLETED: 'completed',
};

export default function AmendmentBanner() {
  const [alerts, setAlerts] = useState<TrackingAmendmentEvent[]>([]);

  // Register the push callback
  pushAlert = useCallback((alert: TrackingAmendmentEvent) => {
    setAlerts(prev => [...prev, alert]);
  }, []);

  const dismiss = (index: number) => {
    setAlerts(prev => prev.filter((_, i) => i !== index));
  };

  if (alerts.length === 0) return null;

  const currentAlert = alerts[0];

  return (
    <div className="amendment-overlay" onClick={() => dismiss(0)}>
      <div className="amendment-banner" onClick={e => e.stopPropagation()}>
        {/* Header */}
        <div className="amendment-header">
          <div className="amendment-header-left">
            <span className="warn-icon">⚠️</span>
            <div>
              <h2>ORDER AMENDMENT</h2>
              <span className="order-num">{currentAlert.orderNumber}</span>
            </div>
          </div>
          <span className={`amendment-severity ${currentAlert.severity === 'CRITICAL' ? 'critical' : 'warning'}`}>
            {currentAlert.severity}
          </span>
        </div>

        {/* Body */}
        <div className="amendment-body">
          {/* Meta */}
          <div className="amendment-meta">
            <div>Requested by: <strong>{currentAlert.requestedBy}</strong></div>
            {alerts.length > 1 && (
              <div style={{ color: '#f59e0b' }}>+{alerts.length - 1} more amendment(s) pending</div>
            )}
          </div>

          {/* Reason */}
          <div className="amendment-reason">
            <span>Reason for Change:</span>
            {currentAlert.reason}
          </div>

          {/* Diff Table */}
          <table className="amendment-diff-table">
            <thead>
              <tr>
                <th>Item</th>
                <th>Field</th>
                <th>Before</th>
                <th>After</th>
                <th>Production Status</th>
              </tr>
            </thead>
            <tbody>
              {currentAlert.changes.map((change, i) => (
                <tr key={i}>
                  <td style={{ fontWeight: 600 }}>{change.itemName}</td>
                  <td style={{ textTransform: 'capitalize' }}>{change.field}</td>
                  <td className="diff-old">{change.oldValue || '—'}</td>
                  <td className="diff-new">{change.newValue || '—'}</td>
                  <td>
                    <span className={`diff-status ${STATUS_CLASSES[change.productionStatus] || 'not-started'}`}>
                      {STATUS_LABELS[change.productionStatus] || change.productionStatus}
                    </span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        {/* Footer */}
        <div className="amendment-footer">
          <button className="btn-acknowledge" onClick={() => dismiss(0)}>
            ✓ Acknowledged
          </button>
        </div>
      </div>
    </div>
  );
}
