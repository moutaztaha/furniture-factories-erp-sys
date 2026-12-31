// ============================================================
// Reports Page - Filterable production reports with CSV export
// ============================================================

import { useState, useEffect, useCallback, useRef } from 'react';
import { useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import api from '../../api/client';
import toast from 'react-hot-toast';
import './Reports.css';

// Returns days remaining until dueDate (negative = overdue)
const getDaysRemaining = (dueDate: string | Date, isOriginalDueDate?: boolean): number => {
  const due = new Date(dueDate);
  if (!isOriginalDueDate) {
    due.setDate(due.getDate() + 2);
  }
  due.setHours(23, 59, 59, 999);
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  return Math.ceil((due.getTime() - today.getTime()) / (1000 * 60 * 60 * 24));
};

const DaysRemainingBadge = ({ dueDate, isOriginalDueDate, t }: { dueDate: string | Date; isOriginalDueDate?: boolean; t: any }) => {
  const days = getDaysRemaining(dueDate, isOriginalDueDate);
  const isOverdue = days < 0;
  const isToday = days === 0;
  return (
    <span style={{
      display: 'inline-flex',
      alignItems: 'center',
      gap: '4px',
      padding: '2px 10px',
      borderRadius: '12px',
      fontSize: '0.78rem',
      fontWeight: 700,
      background: isOverdue ? 'rgba(239,68,68,0.12)' : isToday ? 'rgba(234,179,8,0.12)' : 'rgba(34,197,94,0.12)',
      color: isOverdue ? '#ef4444' : isToday ? '#ca8a04' : '#16a34a',
      border: `1px solid ${isOverdue ? '#ef4444' : isToday ? '#ca8a04' : '#16a34a'}`,
      whiteSpace: 'nowrap',
    }}>
      {isOverdue
        ? `⚠ ${Math.abs(days)} ${t('reports.daysOverdue', 'days overdue')}`
        : isToday
        ? `⏰ ${t('reports.dueToday', 'Due today')}`
        : `✓ ${days} ${t('reports.daysLeft', 'days left')}`}
    </span>
  );
};

type Tab = 'orders' | 'customers' | 'workcenters' | 'quality' | 'processTimes' | 'trackingShort' | 'trackingDetailed';

export default function Reports() {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const [tab, setTab] = useState<Tab>('orders');
  const [processTimesMode, setProcessTimesMode] = useState<'detailed' | 'combined'>('detailed');
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [customer, setCustomer] = useState('');
  const [orderNumber, setOrderNumber] = useState('');
  const [productName, setProductName] = useState('');
  const [expandedItems, setExpandedItems] = useState<Record<string, boolean>>({});
  const [departmentId, setDepartmentId] = useState('');
  const [departments, setDepartments] = useState<any[]>([]);
  const [data, setData] = useState<any>(null);
  const [loading, setLoading] = useState(false);
  const reportRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    api.get('/departments').then(r => setDepartments(r.data)).catch(() => {});
  }, []);

  const loadReport = useCallback(async () => {
    setLoading(true);
    try {
      const params: Record<string, string> = {};
      if (from) params.from = from;
      if (to) params.to = to;

      let url = '';
      switch (tab) {
        case 'orders':
          url = '/reports/orders-by-status';
          if (customer) params.customer = customer;
          break;
        case 'customers':
          url = '/reports/orders-by-customer';
          break;
        case 'workcenters':
          url = '/reports/work-center-load';
          if (departmentId) params.departmentId = departmentId;
          break;
        case 'quality':
          url = '/reports/qc-analytics';
          if (departmentId) params.departmentId = departmentId;
          break;
        case 'processTimes':
          url = '/reports/process-times';
          if (orderNumber) params.orderNumber = orderNumber;
          if (productName) params.productName = productName;
          params.mode = processTimesMode;
          break;
        case 'trackingShort':
        case 'trackingDetailed':
          url = '/reports/production-tracking';
          break;
      }

      const res = await api.get(url, { params });
      setData(res.data);
    } catch {
      toast.error(t('common.error'));
    } finally {
      setLoading(false);
    }
  }, [tab, from, to, customer, departmentId, orderNumber, productName, processTimesMode, t]);

  useEffect(() => { loadReport(); }, [loadReport]);

  // CSV Export
  const exportCSV = (rows: Record<string, any>[], filename: string) => {
    if (!rows.length) return;
    const headers = Object.keys(rows[0]);
    const csv = [
      headers.join(','),
      ...rows.map(r => headers.map(h => `"${String(r[h] ?? '').replace(/"/g, '""')}"`).join(',')),
    ].join('\n');
    const blob = new Blob([csv], { type: 'text/csv' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${filename}_${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  // Print: open a clean window with just the report content (bypasses dashboard layout clipping)
  const printReport = () => {
    const el = reportRef.current;
    if (!el) return;
    const win = window.open('', '_blank', 'width=900,height=700');
    if (!win) return;
    win.document.write(`<!DOCTYPE html><html><head><title>PMS — Report</title><style>
      * { margin: 0; padding: 0; box-sizing: border-box; }
      body { font-family: 'Inter', -apple-system, sans-serif; color: #000; padding: 20px; }
      h3, h4 { margin-bottom: 8px; }
      table { width: 100%; border-collapse: collapse; margin-bottom: 16px; }
      th { padding: 8px 12px; text-align: left; font-size: 0.75rem; font-weight: 600;
           text-transform: uppercase; letter-spacing: 0.5px; border-bottom: 2px solid #ccc; background: #f3f4f6; }
      td { padding: 8px 12px; font-size: 0.85rem; border-bottom: 1px solid #ddd; }
      .rpt-bar { display: flex; align-items: center; gap: 6px; }
      .rpt-bar-fill { height: 8px; border-radius: 4px; background: #6366f1; }
      .rpt-bar span { font-size: 0.75rem; font-weight: 600; }
      .rpt-summary-cards { display: flex; gap: 12px; margin-bottom: 16px; }
      .rpt-summary-card { border: 1px solid #ccc; border-radius: 8px; padding: 12px 20px; text-align: center; flex: 1; }
      .rpt-summary-value { display: block; font-size: 1.75rem; font-weight: 700; color: #4f46e5; }
      .rpt-summary-label { display: block; font-size: 0.75rem; color: #666; text-transform: uppercase; }
      .rpt-table-header { display: flex; justify-content: space-between; align-items: center; margin-bottom: 8px; }
      .rpt-table-header button { display: none; }
      .order-card { border: 1px solid #ccc; border-radius: 8px; padding: 16px; margin-bottom: 16px; page-break-inside: auto; }
      .order-header { display: flex; justify-content: space-between; align-items: center; margin-bottom: 12px; }
      .text-sm { font-size: 0.85rem; }
      .text-muted { color: #666; }
      .font-semibold { font-weight: 600; }
      .font-mono { font-family: monospace; }
      tr { page-break-inside: avoid; }
    </style></head><body>`);
    // Clone the content, remove buttons
    const clone = el.cloneNode(true) as HTMLElement;
    clone.querySelectorAll('button').forEach(b => b.remove());
    // Convert glass-card classes to order-card for print styling
    clone.querySelectorAll('.glass-card').forEach(c => c.classList.add('order-card'));
    win.document.write(clone.innerHTML);
    win.document.write('</body></html>');
    win.document.close();
    // Wait for rendering, then print
    setTimeout(() => { win.print(); win.close(); }, 400);
  };

  const TABS: { key: Tab; label: string }[] = [
    { key: 'orders', label: t('reports.ordersByStatus') },
    { key: 'customers', label: t('reports.ordersByCustomer') },
    { key: 'workcenters', label: t('reports.workCenterLoad') },
    { key: 'quality', label: t('reports.qualityIssues') },
    { key: 'processTimes', label: t('reports.processTimes', 'Process Time Analysis') },
    { key: 'trackingShort', label: t('reports.trackingShort', 'Production Tracking (Short)') },
    { key: 'trackingDetailed', label: t('reports.trackingDetailed', 'Production Tracking (Detailed)') },
  ];

  return (
    <div className="reports-page animate-fade-in">
      <div className="page-header" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '10px' }}>
        <h1>{t('reports.title')}</h1>
        <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
          <button
            className="btn btn-primary btn-sm"
            onClick={() => navigate('/reports/completed-orders')}
            style={{ display: 'flex', alignItems: 'center', gap: '6px', fontWeight: 600 }}
          >
            📋 {t('nav.completedOrders', 'Completed Orders & Delays')}
          </button>
          <button
            className="btn btn-outline btn-sm"
            onClick={() => navigate('/reports/item-demand')}
            style={{ display: 'flex', alignItems: 'center', gap: '6px', fontWeight: 600 }}
          >
            📊 {t('modules.itemDemand', 'Item Demand')}
          </button>
        </div>
      </div>

      {/* Tabs */}
      <div className="rpt-tabs">
        {TABS.map(tb => (
          <button
            key={tb.key}
            className={`rpt-tab ${tab === tb.key ? 'rpt-tab-active' : ''}`}
            onClick={() => { setTab(tb.key); setData(null); }}
          >
            {tb.label}
          </button>
        ))}
      </div>

      {/* Filters */}
      <div className="rpt-filters glass-card">
        <div className="rpt-filter-row">
          <div className="rpt-filter-group">
            <label>{t('reports.from')}</label>
            <input type="date" className="rpt-input" value={from} onChange={e => setFrom(e.target.value)} />
          </div>
          <div className="rpt-filter-group">
            <label>{t('reports.to')}</label>
            <input type="date" className="rpt-input" value={to} onChange={e => setTo(e.target.value)} />
          </div>

          {tab === 'orders' && (
            <div className="rpt-filter-group">
              <label>{t('reports.customer')}</label>
              <input type="text" className="rpt-input" placeholder={t('reports.filterByCustomer')}
                value={customer} onChange={e => setCustomer(e.target.value)} />
            </div>
          )}

          {(tab === 'workcenters' || tab === 'quality') && (
            <div className="rpt-filter-group">
              <label>{t('reports.department')}</label>
              <select className="rpt-input" value={departmentId} onChange={e => setDepartmentId(e.target.value)}>
                <option value="">{t('reports.allDepartments')}</option>
                {departments.map(d => <option key={d.id} value={d.id}>{t(`departments.${d.name}`, { defaultValue: d.name })}</option>)}
              </select>
            </div>
          )}

          {tab === 'processTimes' && (
            <>
              <div className="rpt-filter-group">
                <label>{t('orders.orderNumber')}</label>
                <input type="text" className="rpt-input" placeholder={t('reports.orderNumberPlaceholder') as string}
                  value={orderNumber} onChange={(e) => setOrderNumber(e.target.value)} />
              </div>
              <div className="rpt-filter-group">
                <label>{t('reports.productName')}</label>
                <input type="text" className="rpt-input" placeholder={t('reports.productNamePlaceholder') as string}
                  value={productName} onChange={(e) => setProductName(e.target.value)} />
              </div>
              <div className="rpt-filter-group">
                <label>{t('reports.viewMode', 'View Mode')}</label>
                <select className="rpt-input" value={processTimesMode} onChange={(e) => setProcessTimesMode(e.target.value as 'detailed' | 'combined')}>
                  <option value="detailed">{t('reports.viewDetailed', 'Detailed (Per Batch)')}</option>
                  <option value="combined">{t('reports.viewCombined', 'Combined (Logical Item)')}</option>
                </select>
              </div>
            </>
          )}

          <button className="btn btn-primary btn-sm" onClick={loadReport}>{t('reports.generate')}</button>
        </div>
      </div>

      {/* Content */}
      {loading ? (
        <div className="glass-card p-6 text-center text-muted">{t('common.loading')}</div>
      ) : !data ? (
        <div className="glass-card p-6 text-center text-muted">{t('reports.noData')}</div>
      ) : (
        <div className="rpt-content" ref={reportRef}>
          {/* -- Orders by Status ------------------- */}
          {tab === 'orders' && data.groups && (
            <>
              <div className="rpt-summary-cards">
                <div className="rpt-summary-card">
                  <span className="rpt-summary-value">{data.totalOrders}</span>
                  <span className="rpt-summary-label">{t('reports.totalOrders')}</span>
                </div>
                {Object.entries(data.groups).map(([status, g]: [string, any]) => (
                  <div key={status} className="rpt-summary-card">
                    <span className="rpt-summary-value">{g.count}</span>
                    <span className="rpt-summary-label">{t(`orders.statuses.${status}`, status.replace(/_/g, ' ')) as string}</span>
                  </div>
                ))}
              </div>

              {Object.entries(data.groups).map(([status, g]: [string, any]) => (
                <div key={status} className="rpt-table-section">
                  <div className="rpt-table-header">
                    <h3>{t(`orders.statuses.${status}`, status.replace(/_/g, ' ')) as string} ({g.count})</h3>
                    <button className="btn btn-ghost btn-sm"
                      onClick={() => exportCSV(g.orders, `orders_${status}`)}>
                      ⬇ CSV
                    </button>
                  </div>
                  <table className="rpt-table">
                    <thead>
                      <tr>
                        <th>{t('orders.orderNumber')}</th>
                        <th>{t('orders.client')}</th>
                        <th>{t('orders.priority')}</th>
                        <th>{t('orders.dueDate')}</th>
                        <th>{t('orders.items')}</th>
                      </tr>
                    </thead>
                    <tbody>
                      {g.orders.map((o: any) => (
                        <tr key={o.id}>
                          <td className="font-mono">{o.orderNumber}</td>
                          <td>{o.clientName}</td>
                          <td><span className={`rpt-priority rpt-priority-${o.priority.toLowerCase()}`}>{t(`orders.priorities.${o.priority}`, o.priority) as string}</span></td>
                          <td>{new Date(o.dueDate).toLocaleDateString()}</td>
                          <td>{o.itemCount}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              ))}
            </>
          )}

          {/* -- Orders by Customer ---------------- */}
          {tab === 'customers' && data.customers && (
            <>
              <div className="rpt-summary-cards">
                <div className="rpt-summary-card">
                  <span className="rpt-summary-value">{data.totalCustomers}</span>
                  <span className="rpt-summary-label">{t('reports.totalCustomers')}</span>
                </div>
              </div>

              <div className="rpt-table-header">
                <h3>{t('reports.customerBreakdown')}</h3>
                <button className="btn btn-ghost btn-sm"
                  onClick={() => exportCSV(data.customers.map((c: any) => ({
                    customer: c.clientName, orders: c.orderCount, items: c.totalItems,
                    completed: c.completedOrders, inProgress: c.inProgressOrders,
                  })), 'customers')}>
                  ⬇ CSV
                </button>
              </div>
              <table className="rpt-table">
                <thead>
                  <tr>
                    <th>{t('reports.customer')}</th>
                    <th>{t('reports.orders')}</th>
                    <th>{t('reports.items')}</th>
                    <th>{t('reports.completed')}</th>
                    <th>{t('reports.inProgress')}</th>
                  </tr>
                </thead>
                <tbody>
                  {data.customers.map((c: any) => (
                    <tr key={c.clientName}>
                      <td className="font-semibold">{c.clientName}</td>
                      <td>{c.orderCount}</td>
                      <td>{c.totalItems}</td>
                      <td>{c.completedOrders}</td>
                      <td>{c.inProgressOrders}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </>
          )}

          {/* -- Work Center Load ------------------ */}
          {tab === 'workcenters' && Array.isArray(data) && (
            <>
              <div className="rpt-summary-cards">
                {data.map((d: any) => (
                  <div key={d.departmentId} className="rpt-summary-card rpt-summary-wide">
                    <span className="rpt-summary-value">{d.utilizationPct}%</span>
                    <span className="rpt-summary-label">{d.departmentName}</span>
                  </div>
                ))}
              </div>

              <div className="rpt-table-header">
                <h3>{t('reports.departmentDetails')}</h3>
                <button className="btn btn-ghost btn-sm"
                  onClick={() => exportCSV(data.map((d: any) => ({
                    department: d.departmentName, pending: d.pending, active: d.active,
                    completed: d.completed, delayed: d.delayed, total: d.total,
                    avgDuration: d.avgDurationMinutes, utilization: d.utilizationPct,
                  })), 'work_center_load')}>
                  ⬇ CSV
                </button>
              </div>
              <table className="rpt-table">
                <thead>
                  <tr>
                    <th>{t('reports.department')}</th>
                    <th>{t('reports.pending')}</th>
                    <th>{t('reports.active')}</th>
                    <th>{t('reports.completed')}</th>
                    <th>{t('reports.delayed')}</th>
                    <th>{t('reports.avgDuration')}</th>
                    <th>{t('reports.utilization')}</th>
                  </tr>
                </thead>
                <tbody>
                  {data.map((d: any) => (
                    <tr key={d.departmentId}>
                      <td className="font-semibold">{d.departmentName}</td>
                      <td>{d.pending}</td>
                      <td>{d.active}</td>
                      <td>{d.completed}</td>
                      <td className={d.delayed > 0 ? 'text-danger' : ''}>{d.delayed}</td>
                      <td>{d.avgDurationMinutes}{t('common.minutesShort', 'm')}</td>
                      <td>
                        <div className="rpt-bar">
                          <div className="rpt-bar-fill" style={{ width: `${d.utilizationPct}%` }} />
                          <span>{d.utilizationPct}%</span>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </>
          )}

          {/* -- Quality Issues -------------------- */}
          {tab === 'quality' && data.qualitySteps && (
            <>
              <div className="rpt-summary-cards">
                <div className="rpt-summary-card rpt-summary-danger">
                  <span className="rpt-summary-value">{data.totalAlerts}</span>
                  <span className="rpt-summary-label">{t('reports.qualityAlerts')}</span>
                </div>
                <div className="rpt-summary-card">
                  <span className="rpt-summary-value">{data.totalQualitySteps}</span>
                  <span className="rpt-summary-label">{t('reports.stepsWithIssues')}</span>
                </div>
              </div>

              <div className="rpt-table-header">
                <h3>{t('reports.qualityDetails')}</h3>
                <button className="btn btn-ghost btn-sm"
                  onClick={() => exportCSV(data.qualitySteps, 'quality_issues')}>
                  ⬇ CSV
                </button>
              </div>
              <table className="rpt-table">
                <thead>
                  <tr>
                    <th>{t('reports.order')}</th>
                    <th>{t('reports.product')}</th>
                    <th>{t('reports.step')}</th>
                    <th>{t('reports.department')}</th>
                    <th>{t('reports.notes')}</th>
                    <th>{t('reports.date')}</th>
                  </tr>
                </thead>
                <tbody>
                  {data.qualitySteps.length === 0 ? (
                    <tr><td colSpan={6} className="text-center text-muted">{t('reports.noQualityIssues')}</td></tr>
                  ) : data.qualitySteps.map((s: any) => (
                    <tr key={s.stepId}>
                      <td className="font-mono">{s.orderNumber}</td>
                      <td>{s.productName}</td>
                      <td>{s.stepName}</td>
                      <td>{s.department}</td>
                      <td className="text-danger">{s.qualityNotes}</td>
                      <td>{new Date(s.updatedAt).toLocaleDateString()}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </>
          )}
          {/* -- Process Time Analytics ---------------- */}
          {tab === 'processTimes' && Array.isArray(data) && (
            <>
              <div className="rpt-summary-cards">
                <div className="rpt-summary-card rpt-summary-wide">
                  <span className="rpt-summary-value">{data.length}</span>
                  <span className="rpt-summary-label">
                    {processTimesMode === 'combined'
                      ? t('reports.logicalItemsFound', 'Logical Items Found')
                      : t('reports.itemsFound')}
                  </span>
                </div>
              </div>

              <div className="rpt-table-header">
                <h3>{t('reports.processingDiagnostics')}</h3>
                <button className="btn btn-ghost btn-sm"
                  onClick={() => {
                    const rows = data.flatMap((item: any) => item.steps.filter((s: any) => s.status !== 'SKIPPED').map((s: any) => ({
                      orderNumber: item.orderNumber,
                      clientName: item.clientName,
                      productName: item.productName,
                      quantity: item.quantity,
                      stepName: s.stepName,
                      department: s.department,
                      AckTime: s.acknowledgedAt ? new Date(s.acknowledgedAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' }) : '',
                      StartTime: s.startTime ? new Date(s.startTime).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' }) : '',
                      EndTime: s.endTime ? new Date(s.endTime).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' }) : '',
                      HoldTime_Mins: s.holdTimeMinutes,
                      WaitTime_Mins: s.waitTimeMinutes,
                      ProcessTime_Mins: s.processTimeMinutes,
                      TotalDuration_Mins: s.totalDurationMinutes,
                      AvgProcessTimePerUnit_Mins: s.avgProcessTimePerUnit
                    })));
                    exportCSV(rows, 'process_times');
                  }}>
                  ⬇ CSV
                </button>
                <button className="btn btn-ghost btn-sm" onClick={() => {
                  // Expand all items before printing so they are visible
                  const allExpanded = data.reduce((acc: any, item: any) => {
                    acc[item.itemId] = true;
                    return acc;
                  }, {});
                  setExpandedItems(allExpanded);
                  setTimeout(() => window.print(), 300);
                }}>
                  🖨️ {t('reports.printReport')}
                </button>
              </div>
              
              <div style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
                {data.map((item: any) => {
                  const isExp = expandedItems[item.itemId];
                  
                  const deptTimes: Record<string, { process: number, hold: number, wait: number }> = {};
                  let sortedSteps = [];
                  if (item.steps) {
                    sortedSteps = [...item.steps]
                      .filter((s: any) => s.status !== 'SKIPPED')
                      .sort((a: any, b: any) => {
                        const tA = a.acknowledgedAt ? new Date(a.acknowledgedAt).getTime() : 0;
                        const tB = b.acknowledgedAt ? new Date(b.acknowledgedAt).getTime() : 0;
                        if (tA === tB) {
                          return (a.department || '').localeCompare(b.department || '');
                        }
                        return tA - tB;
                      });

                    item.steps.forEach((s: any) => {
                      if (s.status !== 'SKIPPED') {
                        if (!deptTimes[s.department]) {
                          deptTimes[s.department] = { process: 0, hold: 0, wait: 0 };
                        }
                        deptTimes[s.department].process += (s.processTimeMinutes || 0);
                        deptTimes[s.department].hold += (s.holdTimeMinutes || 0);
                        deptTimes[s.department].wait += (s.waitTimeMinutes || 0);
                      }
                    });
                  }

                  return (
                    <div key={item.itemId} className="glass-card" style={{ padding: '1rem' }}>
                      <div 
                        style={{ display: 'flex', justifyContent: 'space-between', cursor: 'pointer', alignItems: 'center' }}
                        onClick={() => setExpandedItems(prev => ({ ...prev, [item.itemId]: !isExp }))}
                      >
                        <div>
                          <h4 style={{ margin: 0 }}>{t(`workflows.templates.${(item.productName || '').replace(/\s+/g, ' ').trim()}`, item.productName) as string} <span className="text-muted text-sm">({t(`materials.${item.material}`, item.material) as string})</span></h4>
                          <div className="text-sm text-muted mt-1">
                            {item.orderNumber} - {item.clientName} - {t('itemForm.quantity')}: {item.quantity}
                          </div>
                          {processTimesMode === 'combined' && item.sourceBatchCount > 1 && (
                            <div className="text-sm text-muted mt-1">
                              {t('reports.sourceBatches', 'Source Batches')}: {item.sourceBatchCount}
                            </div>
                          )}
                          {Object.keys(deptTimes).length > 0 && (
                            <div className="text-sm mt-3" style={{ display: 'flex', gap: '1rem', flexWrap: 'wrap' }}>
                              {Object.entries(deptTimes).map(([dept, times]) => (
                                <span key={dept} style={{ background: 'var(--bg-card)', padding: '4px 12px', borderRadius: '4px', border: '1px solid var(--border)', display: 'inline-flex', flexDirection: 'column' }}>
                                  <span className="font-semibold" style={{ borderBottom: '1px solid var(--border)', marginBottom: '4px', paddingBottom: '2px' }}>{t(`departments.${dept}`, dept) as string}</span>
                                  <span className="text-xs text-muted" style={{ display: 'flex', gap: '8px' }}>
                                    <span>{t('reports.processTime')}: <span style={{ color: 'var(--primary)', fontWeight: '600' }}>{times.process}m</span></span>
                                    <span>{t('reports.waitTime')}: <span style={{ color: 'var(--primary)', fontWeight: '600' }}>{times.wait}m</span></span>
                                    <span>{t('reports.holdTime', 'Hold Time')}: <span style={{ color: 'var(--primary)', fontWeight: '600' }}>{times.hold}m</span></span>
                                  </span>
                                </span>
                              ))}
                            </div>
                          )}
                        </div>
                        <button className="btn btn-ghost btn-sm">{isExp ? `▼ ${t('reports.hideSteps')}` : `▶ ${t('reports.showSteps')}`}</button>
                      </div>
                      
                      {isExp && (
                        <div style={{ marginTop: '1rem', borderTop: '1px solid var(--border)', paddingTop: '1rem' }}>
                          <table className="rpt-table" style={{ margin: 0 }}>
                            <thead>
                              <tr>
                                <th>{t('reports.step')}</th>
                                <th>{t('reports.dept')}</th>
                                <th>{t('orders.status')}</th>
                                <th>{t('reports.ackTime')}</th>
                                <th>{t('reports.startTime')}</th>
                                <th>{t('reports.endTime')}</th>
                                <th>{t('reports.holdTime', 'Hold Time')}</th>
                                <th>{t('reports.waitTime')}</th>
                                <th>{t('reports.processTime')}</th>
                                <th style={{ color: 'var(--primary)', fontWeight: 'bold' }}>{t('reports.avgTimePerUnit')}</th>
                              </tr>
                            </thead>
                            <tbody>
                              {sortedSteps.map((s: any) => (
                                <tr key={s.stepId}>
                                  <td className="font-semibold">{t(`workflows.stepNames.${(s.stepName || '').replace(/\s+/g, ' ').trim()}`, s.stepName) as string}</td>
                                  <td>{t(`departments.${s.department}`, s.department) as string}</td>
                                  <td><span className="badge badge-xs badge-info">{t(`orders.statuses.${s.status}`, s.status.replace(/_/g, ' ')) as string}</span></td>
                                  <td>{s.acknowledgedAt ? new Date(s.acknowledgedAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' }) : '-'}</td>
                                  <td>{s.startTime ? new Date(s.startTime).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' }) : '-'}</td>
                                  <td>{s.endTime ? new Date(s.endTime).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' }) : '-'}</td>
                                  <td>{s.holdTimeMinutes}{t('common.minutesShort', 'm')}</td>
                                  <td>{s.waitTimeMinutes}{t('common.minutesShort', 'm')}</td>
                                  <td>{s.processTimeMinutes}{t('common.minutesShort', 'm')}</td>
                                  <td style={{ color: 'var(--primary)', fontWeight: 'bold' }}>
                                    {s.avgProcessTimePerUnit}{t('common.minutesShort', 'm')}
                                  </td>
                                </tr>
                              ))}
                            </tbody>
                          </table>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            </>
          )}

          {/* -- Production Tracking (Short) ---------------- */}
          {tab === 'trackingShort' && Array.isArray(data) && (
            <>
              <div className="rpt-summary-cards">
                <div className="rpt-summary-card">
                  <span className="rpt-summary-value">{data.length}</span>
                  <span className="rpt-summary-label">{t('reports.totalOrders', 'Open Orders') as string}</span>
                </div>
              </div>

              <div className="rpt-table-header">
                <h3>{t('reports.productionTracking', 'Production Tracking') as string}</h3>
                <button className="btn btn-ghost btn-sm"
                  onClick={() => exportCSV(data.map((o: any) => ({
                    orderNumber: o.orderNumber, client: o.clientName, status: o.status,
                    due: new Date(o.dueDate).toLocaleDateString(), items: o.itemCount,
                    progress: `${o.progress}%`, currentStep: o.currentStep
                  })), 'tracking_short')}>
                  ⬇ CSV
                </button>
                <button className="btn btn-ghost btn-sm" onClick={printReport}>
                  🖨️ {t('reports.printReport') as string}
                </button>
              </div>
              <table className="rpt-table">
                <thead>
                  <tr>
                    <th>{t('orders.orderNumber') as string}</th>
                    <th>{t('orders.client') as string}</th>
                    <th>{t('orders.status') as string}</th>
                    <th>{t('orders.dueDate') as string}</th>
                    <th style={{ textAlign: 'center' }}>{t('reports.daysRemaining', 'Days Remaining') as string}</th>
                    <th>{t('orders.items') as string}</th>
                    <th>{t('reports.currentStep', 'Current Phase') as string}</th>
                    <th>{t('reports.progress', 'Progress') as string}</th>
                  </tr>
                </thead>
                <tbody>
                  {data.map((o: any) => (
                    <tr key={o.orderId}>
                      <td className="font-mono font-semibold">{o.orderNumber}</td>
                      <td>{o.clientName}</td>
                      <td>{t(`orders.statuses.${o.status}`, o.status.replace(/_/g, ' ')) as string}</td>
                      <td>{new Date(o.dueDate).toLocaleDateString()}</td>
                      <td style={{ textAlign: 'center' }}>
                        <DaysRemainingBadge dueDate={o.dueDate} isOriginalDueDate={o.isOriginalDueDate} t={t} />
                      </td>
                      <td>{o.itemCount}</td>
                      <td>{o.currentStep}</td>
                      <td>
                        <div className="rpt-bar">
                          <div className="rpt-bar-fill bg-success" style={{ width: `${o.progress}%` }} />
                          <span>{o.progress}%</span>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </>
          )}

          {/* -- Production Tracking (Detailed) ------------ */}
          {tab === 'trackingDetailed' && Array.isArray(data) && (
            <>
              <div className="rpt-table-header">
                <h3>{t('reports.productionTrackingDetailed', 'Detailed Production Tracking') as string}</h3>
                <button className="btn btn-ghost btn-sm"
                  onClick={() => {
                    const rows = data.flatMap((o: any) => o.items.map((i: any) => ({
                      orderNumber: o.orderNumber, client: o.clientName, orderStatus: o.status,
                      product: i.productName, qty: i.quantity, itemProgress: `${i.progress}%`,
                      currentStep: i.currentStep
                    })));
                    exportCSV(rows, 'tracking_detailed');
                  }}>
                  ⬇ CSV
                </button>
                <button className="btn btn-ghost btn-sm" onClick={printReport}>
                  🖨️ {t('reports.printReport') as string}
                </button>
              </div>
              
              <div className="rpt-card-list">
                {data.map((o: any) => (
                  <div key={o.orderId} className="glass-card rpt-tracking-card">
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                      <div>
                        <h4 style={{ margin: 0 }}>
                          {o.orderNumber} - {o.clientName}
                        </h4>
                        <div className="text-sm text-muted mt-1" style={{ display: 'flex', alignItems: 'center', gap: '10px', flexWrap: 'wrap' }}>
                          <span>{t(`orders.statuses.${o.status}`, o.status) as string}</span>
                          <span>•</span>
                          <span>{t('orders.dueDate') as string}: {new Date(o.dueDate).toLocaleDateString()}</span>
                          <DaysRemainingBadge dueDate={o.dueDate} isOriginalDueDate={o.isOriginalDueDate} t={t} />
                        </div>
                      </div>
                      <div style={{ width: '150px' }}>
                        <div className="rpt-bar text-sm">
                          <div className="rpt-bar-fill bg-primary" style={{ width: `${o.progress}%` }} />
                          <span>{o.progress}%</span>
                        </div>
                      </div>
                    </div>
                    
                    <div style={{ marginTop: '1rem', borderTop: '1px solid var(--border)', paddingTop: '1rem' }}>
                      <table className="rpt-table" style={{ margin: 0 }}>
                        <thead>
                          <tr>
                            <th>{t('reports.product', 'Product') as string}</th>
                            <th>{t('itemForm.quantity') as string}</th>
                            <th>{t('reports.currentStep', 'Current Phase') as string}</th>
                            <th>{t('reports.progress', 'Progress') as string}</th>
                          </tr>
                        </thead>
                        <tbody>
                          {o.items.map((i: any) => (
                            <tr key={i.itemId}>
                              <td className="font-semibold">{i.productName}</td>
                              <td>{i.quantity}</td>
                              <td>{i.currentStep}</td>
                              <td style={{ width: '200px' }}>
                                <div className="rpt-bar text-sm">
                                  <div className="rpt-bar-fill bg-info" style={{ width: `${i.progress}%` }} />
                                  <span>{i.progress}%</span>
                                </div>
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </div>
                ))}
              </div>
            </>
          )}
        </div>
      )}
    </div>
  );
}
