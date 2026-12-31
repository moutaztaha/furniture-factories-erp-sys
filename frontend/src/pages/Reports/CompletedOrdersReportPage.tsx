import React, { useState, useEffect, useCallback } from 'react';
import { useTranslation } from 'react-i18next';
import {
  HiOutlineClipboardCheck,
  HiOutlinePrinter,
  HiOutlineDownload,
  HiOutlineSearch,
  HiOutlineCalendar,
  HiOutlineClock,
  HiOutlineCheckCircle,
  HiOutlineExclamationCircle,
} from 'react-icons/hi';
import toast from 'react-hot-toast';
import api from '../../api/client';
import { SkeletonCard } from '../../components/Skeleton';
import './CompletedOrdersReportPage.css';

type PeriodPreset = 'week' | 'month' | 'quarter' | 'halfYear' | 'year' | 'custom';
type StatusFilter = 'all' | 'on_time' | 'delayed';

export default function CompletedOrdersReportPage() {
  const { t, i18n } = useTranslation();
  const isRtl = i18n.language === 'ar';

  const [activePreset, setActivePreset] = useState<PeriodPreset>('month');
  const [from, setFrom] = useState(() => {
    const d = new Date();
    d.setDate(d.getDate() - 30);
    return d.toISOString().slice(0, 10);
  });
  const [to, setTo] = useState(() => new Date().toISOString().slice(0, 10));
  const [dateBasis, setDateBasis] = useState<'completed_date' | 'due_date'>('completed_date');
  const [clientSearch, setClientSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('all');

  const [data, setData] = useState<any>(null);
  const [loading, setLoading] = useState(false);

  // Format date according to current selected language
  const formatDate = useCallback(
    (dateVal?: string | Date) => {
      if (!dateVal) return '-';
      return new Date(dateVal).toLocaleDateString(isRtl ? 'ar-EG' : 'en-US');
    },
    [isRtl],
  );

  // Apply preset dates
  const handlePresetSelect = (preset: PeriodPreset) => {
    setActivePreset(preset);
    const today = new Date();
    const todayStr = today.toISOString().slice(0, 10);
    setTo(todayStr);

    let days = 30;
    if (preset === 'week') days = 7;
    else if (preset === 'month') days = 30;
    else if (preset === 'quarter') days = 90;
    else if (preset === 'halfYear') days = 180;
    else if (preset === 'year') days = 365;
    else if (preset === 'custom') return;

    const startDate = new Date();
    startDate.setDate(startDate.getDate() - days);
    setFrom(startDate.toISOString().slice(0, 10));
  };

  const loadReport = useCallback(async () => {
    setLoading(true);
    try {
      const params: Record<string, string> = {};
      if (from) params.from = from;
      if (to) params.to = to;
      params.dateBasis = dateBasis;
      if (clientSearch.trim()) params.client = clientSearch.trim();
      if (statusFilter !== 'all') params.statusFilter = statusFilter;

      const res = await api.get('/reports/completed-orders', { params });
      setData(res.data);
    } catch {
      toast.error(t('common.error', 'Failed to load report'));
    } finally {
      setLoading(false);
    }
  }, [from, to, dateBasis, clientSearch, statusFilter, t]);

  useEffect(() => {
    loadReport();
  }, [loadReport]);

  const kpis = data?.kpis || {
    totalCompleted: 0,
    onTimeCount: 0,
    earlyCount: 0,
    exactlyOnTimeCount: 0,
    delayedCount: 0,
    onTimeRate: 0,
    delayRate: 0,
    avgDelayDays: 0,
    maxDelayDays: 0,
  };

  const delayBrackets = data?.delayBrackets || {
    onTimeOrEarly: 0,
    mild_1_3: 0,
    moderate_4_7: 0,
    high_8_14: 0,
    severe_15_plus: 0,
  };

  const orders: any[] = data?.orders || [];

  // Export to CSV with UTF-8 BOM for full Arabic & English support in Excel
  const handleExportCSV = () => {
    if (!orders.length) {
      toast.error(t('reports.noData', 'No data to export'));
      return;
    }

    const headers = isRtl
      ? [
          'رقم أمر الشغل',
          'العميل',
          'الأولوية',
          'تاريخ الاستلام',
          'تاريخ التسليم المطلوب (الفعلي للعميل)',
          'تاريخ النظام الداخلي',
          'تاريخ الانتهاء الفعلي',
          'فارق الأيام',
          'حالة التسليم',
          'قسم التأخير',
          'سبب التأخير',
          'عدد الأصناف',
          'إجمالي القطع',
        ]
      : [
          'Order Number',
          'Client',
          'Priority',
          'Order Date',
          'Target Due Date (Client)',
          'Internal System Date',
          'Actual Completion Date',
          'Days Variance',
          'Delivery Status',
          'Delay Department',
          'Delay Reason',
          'Items Count',
          'Total Quantity',
        ];

    const rows = orders.map((o) => [
      `"${o.orderNumber || ''}"`,
      `"${(o.clientName || '').replace(/"/g, '""')}"`,
      `"${o.priority || ''}"`,
      `"${formatDate(o.orderDate)}"`,
      `"${formatDate(o.effectiveDueDate || o.dueDate)}"`,
      `"${formatDate(o.dueDate)}"`,
      `"${formatDate(o.completedAt)}"`,
      o.delayDays,
      o.deliveryStatus === 'EARLY'
        ? (isRtl ? 'مبكر' : 'Early')
        : o.deliveryStatus === 'ON_TIME'
        ? (isRtl ? 'في الموعد' : 'On Time')
        : (isRtl ? 'متأخر' : 'Delayed'),
      `"${(o.delayDepartment || '').replace(/"/g, '""')}"`,
      `"${(o.delayReason || '').replace(/"/g, '""')}"`,
      o.itemCount,
      o.totalQuantity,
    ]);

    const csvContent = '\uFEFF' + [headers.join(','), ...rows.map((r) => r.join(','))].join('\r\n');
    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `completed-orders-delay-analysis-${dateBasis}-${from}-to-${to}.csv`;
    a.click();
    URL.revokeObjectURL(url);
    toast.success(isRtl ? 'تم تصدير ملف CSV بنجاح' : 'CSV file exported successfully');
  };

  // Dedicated Print to PDF formatting (Bilingual)
  const handlePrintPDF = () => {
    if (!orders.length) {
      toast.error(t('reports.noData', 'No data to print'));
      return;
    }

    const printWin = window.open('', '_blank', 'width=1100,height=800');
    if (!printWin) return;

    const printDate = new Date().toLocaleString(isRtl ? 'ar-EG' : 'en-US');

    const html = `<!DOCTYPE html>
<html lang="${isRtl ? 'ar' : 'en'}" dir="${isRtl ? 'rtl' : 'ltr'}">
<head>
  <meta charset="UTF-8" />
  <title>${isRtl ? 'تقرير أوامر الإنتاج المنتهية وتحليل التأخير' : 'Completed Production Orders & Delay Analysis Report'}</title>
  <style>
    * { margin: 0; padding: 0; box-sizing: border-box; font-family: 'Segoe UI', Tahoma, Geneva, Verdana, sans-serif; }
    body { padding: 24px; color: #1e293b; background: #fff; font-size: 13px; line-height: 1.5; }
    
    /* Header */
    .header { display: flex; justify-content: space-between; align-items: center; border-bottom: 2px solid #0f172a; padding-bottom: 12px; margin-bottom: 18px; }
    .header-logo h2 { font-size: 20px; font-weight: 800; color: #0f172a; margin-bottom: 2px; }
    .header-logo p { font-size: 12px; color: #64748b; }
    .header-meta { text-align: ${isRtl ? 'left' : 'right'}; font-size: 11px; color: #475569; }
    .header-meta strong { color: #0f172a; }

    /* Title */
    .title-banner { background: #f8fafc; border: 1px solid #e2e8f0; border-radius: 6px; padding: 10px 14px; margin-bottom: 16px; display: flex; justify-content: space-between; align-items: center; }
    .title-banner h3 { font-size: 15px; color: #0f172a; }
    .period-badge { font-size: 12px; font-weight: 600; color: #4f46e5; background: #eef2ff; padding: 4px 10px; border-radius: 4px; }

    /* KPIs Grid */
    .kpi-container { display: grid; grid-template-columns: repeat(5, 1fr); gap: 10px; margin-bottom: 18px; }
    .kpi-box { border: 1px solid #cbd5e1; border-radius: 6px; padding: 10px; text-align: center; background: #fff; }
    .kpi-box.ontime { border-color: #86efac; background: #f0fdf4; }
    .kpi-box.delayed { border-color: #fca5a5; background: #fef2f2; }
    .kpi-label { font-size: 11px; font-weight: 600; color: #64748b; text-transform: uppercase; margin-bottom: 4px; }
    .kpi-val { font-size: 20px; font-weight: 800; color: #0f172a; }
    .kpi-val.green { color: #16a34a; }
    .kpi-val.red { color: #dc2626; }
    .kpi-val.amber { color: #d97706; }

    /* Table */
    table { width: 100%; border-collapse: collapse; margin-bottom: 24px; font-size: 11.5px; }
    th { background: #0f172a; color: #fff; padding: 8px 10px; text-align: ${isRtl ? 'right' : 'left'}; font-weight: 600; font-size: 11px; }
    td { padding: 8px 10px; border-bottom: 1px solid #e2e8f0; color: #334155; }
    tr:nth-child(even) td { background: #f8fafc; }

    .badge { display: inline-block; padding: 2px 7px; border-radius: 10px; font-size: 10.5px; font-weight: 700; }
    .badge.early { background: #dcfce7; color: #15803d; }
    .badge.ontime { background: #d1fae5; color: #065f46; }
    .badge.delayed { background: #fee2e2; color: #b91c1c; }

    /* Footer */
    .footer { margin-top: 30px; display: flex; justify-content: space-between; font-size: 11px; color: #64748b; border-top: 1px solid #e2e8f0; padding-top: 12px; }
    .signature { text-align: center; width: 180px; border-top: 1px dashed #94a3b8; padding-top: 6px; margin-top: 30px; }

    @media print {
      body { padding: 0; }
      .no-print { display: none; }
      @page { size: A4 landscape; margin: 15mm; }
    }
  </style>
</head>
<body>
  <div class="header">
    <div class="header-logo">
      <h2>${isRtl ? 'نظام إدارة ومتابعة الإنتاج (PMS)' : 'Production Management System (PMS)'}</h2>
      <p>Majestic Office Furniture Production Management</p>
    </div>
    <div class="header-meta">
      <div><strong>${isRtl ? 'تاريخ الاستخراج:' : 'Generated At:'}</strong> ${printDate}</div>
      <div><strong>${isRtl ? 'إجمالي السجلات:' : 'Total Records:'}</strong> ${orders.length} ${isRtl ? 'أمر شغل' : 'orders'}</div>
    </div>
  </div>

  <div class="title-banner">
    <h3>${isRtl ? 'تقرير أوامر الإنتاج المنتهية ومقارنة تاريخ التسليم وتحليل التأخير' : 'Completed Production Orders & Delivery Delay Analysis'}</h3>
    <span class="period-badge">${isRtl ? 'الفترة:' : 'Period:'} ${from || '-'} → ${to || '-'} (${dateBasis === 'due_date' ? (isRtl ? 'حسب تاريخ التسليم المطلوب' : 'By Target Due Date') : (isRtl ? 'حسب تاريخ الانتهاء الفعلي' : 'By Completion Date')})</span>
  </div>

  <div class="kpi-container">
    <div class="kpi-box">
      <div class="kpi-label">${isRtl ? 'إجمالي الأوامر المنتهية' : 'Total Completed Orders'}</div>
      <div class="kpi-val">${kpis.totalCompleted}</div>
    </div>
    <div class="kpi-box ontime">
      <div class="kpi-label">${isRtl ? 'التسليم في الموعد ومبكر' : 'On-Time & Early'}</div>
      <div class="kpi-val green">${kpis.onTimeCount} (${kpis.onTimeRate}%)</div>
    </div>
    <div class="kpi-box delayed">
      <div class="kpi-label">${isRtl ? 'الأوامر المتأخرة' : 'Delayed Orders'}</div>
      <div class="kpi-val red">${kpis.delayedCount} (${kpis.delayRate}%)</div>
    </div>
    <div class="kpi-box">
      <div class="kpi-label">${isRtl ? 'متوسط أيام التأخير' : 'Avg Delay (Days)'}</div>
      <div class="kpi-val amber">${kpis.avgDelayDays} ${isRtl ? 'يوم' : 'days'}</div>
    </div>
    <div class="kpi-box">
      <div class="kpi-label">${isRtl ? 'أقصى تأخير مسجل' : 'Max Delay Recorded'}</div>
      <div class="kpi-val red">${kpis.maxDelayDays} ${isRtl ? 'يوم' : 'days'}</div>
    </div>
  </div>

  <table>
    <thead>
      <tr>
        <th style="width: 40px;">#</th>
        <th>${isRtl ? 'رقم الأمر' : 'Order #'}</th>
        <th>${isRtl ? 'العميل' : 'Client'}</th>
        <th>${isRtl ? 'الأولوية' : 'Priority'}</th>
        <th>${isRtl ? 'تاريخ البدء' : 'Order Date'}</th>
        <th>${isRtl ? 'التاريخ المطلوب (العميل)' : 'Target Due Date'}</th>
        <th>${isRtl ? 'الانتهاء الفعلي' : 'Actual Completed'}</th>
        <th>${isRtl ? 'فارق الأيام' : 'Variance'}</th>
        <th>${isRtl ? 'حالة التسليم' : 'Status'}</th>
        <th>${isRtl ? 'قسم التأخير' : 'Delay Dept'}</th>
        <th>${isRtl ? 'سبب التأخير' : 'Delay Reason'}</th>
        <th style="width: 50px;">${isRtl ? 'القطع' : 'Qty'}</th>
      </tr>
    </thead>
    <tbody>
      ${orders
        .map(
          (o, idx) => `
        <tr>
          <td>${idx + 1}</td>
          <td><strong>${o.orderNumber || ''}</strong></td>
          <td>${o.clientName || ''}</td>
          <td>${o.priority || ''}</td>
          <td>${formatDate(o.orderDate)}</td>
          <td>
            <strong>${formatDate(o.effectiveDueDate || o.dueDate)}</strong>
            ${!o.isOriginalDueDate ? `<div style="font-size: 9.5px; color: #0284c7; font-weight: 600;">${isRtl ? '(+2 يوم إضافي)' : '(+2 days buffer)'}</div>` : ''}
          </td>
          <td><strong>${formatDate(o.completedAt)}</strong></td>
          <td>${
            o.delayDays > 0
              ? `<span style="color: #dc2626; font-weight: 700;">+${o.delayDays} ${isRtl ? 'يوم' : 'days'}</span>`
              : o.delayDays < 0
              ? `<span style="color: #16a34a; font-weight: 700;">${o.delayDays} ${isRtl ? 'يوم' : 'days'}</span>`
              : `<span style="color: #059669; font-weight: 700;">0 ${isRtl ? 'يوم' : 'days'}</span>`
          }</td>
          <td>
            <span class="badge ${o.deliveryStatus.toLowerCase()}">
              ${
                o.deliveryStatus === 'EARLY'
                  ? (isRtl ? 'مبكر' : 'Early')
                  : o.deliveryStatus === 'ON_TIME'
                  ? (isRtl ? 'في الموعد' : 'On Time')
                  : (isRtl ? 'متأخر' : 'Delayed')
              }
            </span>
          </td>
          <td>${o.delayDepartment || '-'}</td>
          <td>${o.delayReason || '-'}</td>
          <td>${o.totalQuantity || o.itemCount}</td>
        </tr>
      `,
        )
        .join('')}
    </tbody>
  </table>

  <div class="footer">
    <div>${isRtl ? 'نظام PMS لإدارة مصانع الأثاث — تم إنشاء هذا التقرير آلياً' : 'PMS Furniture Production Management — Automated Report'}</div>
    <div class="signature">${isRtl ? 'اعتماد مدير الإنتاج / العمليات' : 'Production Manager Approval'}</div>
  </div>

  <script>
    window.onload = function() {
      setTimeout(function() {
        window.print();
      }, 500);
    };
  </script>
</body>
</html>`;

    printWin.document.open();
    printWin.document.write(html);
    printWin.document.close();
  };

  return (
    <div className="completed-report-page">
      {/* Header */}
      <div className="completed-report-header">
        <div className="completed-report-title">
          <h1>
            <HiOutlineClipboardCheck style={{ color: '#6366f1' }} />
            {t('reports.completedOrdersTitle', 'Completed Production Orders & Delay Analysis')}
          </h1>
          <p>
            {t(
              'reports.completedOrdersSubtitle',
              'Compare actual completion dates with target due dates and analyze delivery performance',
            )}
          </p>
        </div>

        <div className="completed-report-actions">
          <button className="btn-action btn-secondary" onClick={handleExportCSV}>
            <HiOutlineDownload />
            {t('reports.exportCSV', 'Export Excel / CSV')}
          </button>
          <button className="btn-action btn-primary" onClick={handlePrintPDF}>
            <HiOutlinePrinter />
            {t('reports.printPDF', 'Print / Export PDF')}
          </button>
        </div>
      </div>

      {/* Presets & Filter Bar */}
      <div className="presets-container">
        <div className="presets-row">
          <span className="presets-label">
            <HiOutlineCalendar style={{ display: 'inline', verticalAlign: 'middle', marginInlineEnd: '4px' }} />
            {t('reports.quickPeriod', 'Quick Periods:')}
          </span>
          <button
            className={`preset-btn ${activePreset === 'week' ? 'active' : ''}`}
            onClick={() => handlePresetSelect('week')}
          >
            {t('reports.presetWeek', 'Weekly (7 days)')}
          </button>
          <button
            className={`preset-btn ${activePreset === 'month' ? 'active' : ''}`}
            onClick={() => handlePresetSelect('month')}
          >
            {t('reports.presetMonth', 'Monthly (30 days)')}
          </button>
          <button
            className={`preset-btn ${activePreset === 'quarter' ? 'active' : ''}`}
            onClick={() => handlePresetSelect('quarter')}
          >
            {t('reports.presetQuarter', '3 Months (90 days)')}
          </button>
          <button
            className={`preset-btn ${activePreset === 'halfYear' ? 'active' : ''}`}
            onClick={() => handlePresetSelect('halfYear')}
          >
            {t('reports.presetHalfYear', '6 Months (180 days)')}
          </button>
          <button
            className={`preset-btn ${activePreset === 'year' ? 'active' : ''}`}
            onClick={() => handlePresetSelect('year')}
          >
            {t('reports.presetYear', '1 Year (365 days)')}
          </button>
          <button
            className={`preset-btn ${activePreset === 'custom' ? 'active' : ''}`}
            onClick={() => setActivePreset('custom')}
          >
            {t('reports.presetCustom', 'Custom')}
          </button>
        </div>

        <div className="filter-controls-row">
          <div className="filter-group">
            <label>{t('reports.from', 'From:')}</label>
            <input
              type="date"
              className="filter-input"
              value={from}
              onChange={(e) => {
                setFrom(e.target.value);
                setActivePreset('custom');
              }}
            />
          </div>

          <div className="filter-group">
            <label>{t('reports.to', 'To:')}</label>
            <input
              type="date"
              className="filter-input"
              value={to}
              onChange={(e) => {
                setTo(e.target.value);
                setActivePreset('custom');
              }}
            />
          </div>

          <div className="filter-group">
            <label>{t('reports.dateBasis', 'Date Basis:')}</label>
            <select
              className="filter-input"
              value={dateBasis}
              onChange={(e) => setDateBasis(e.target.value as 'completed_date' | 'due_date')}
            >
              <option value="completed_date">{t('reports.basisCompletedDate', 'Completion Date')}</option>
              <option value="due_date">{t('reports.basisDueDate', 'Target Due Date')}</option>
            </select>
          </div>

          <div className="filter-group" style={{ flex: '1', minWidth: '180px' }}>
            <label>{t('reports.customer', 'Client:')}</label>
            <div style={{ position: 'relative', width: '100%' }}>
              <input
                type="text"
                className="filter-input"
                style={{ width: '100%', paddingInlineStart: '28px' }}
                placeholder={t('reports.searchClientPlaceholder', 'Search by client name...')}
                value={clientSearch}
                onChange={(e) => setClientSearch(e.target.value)}
              />
              <HiOutlineSearch
                style={{
                  position: 'absolute',
                  insetInlineStart: '8px',
                  top: '50%',
                  transform: 'translateY(-50%)',
                  color: '#94a3b8',
                }}
              />
            </div>
          </div>

          <div className="filter-group">
            <label>{t('reports.statusFilter', 'Delivery Status:')}</label>
            <select
              className="filter-input"
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value as StatusFilter)}
            >
              <option value="all">{t('reports.filterAll', 'All (All Completed Orders)')}</option>
              <option value="on_time">{t('reports.filterOnTime', 'On Time & Early Only')}</option>
              <option value="delayed">{t('reports.filterDelayed', 'Delayed Only')}</option>
            </select>
          </div>
        </div>
      </div>

      {loading && <SkeletonCard />}

      {!loading && (
        <>
          {/* KPI Summary Cards */}
          <div className="kpi-grid">
            <div className="kpi-card">
              <div className="kpi-card-header">
                <span className="kpi-title">{t('reports.totalCompleted', 'Completed Orders')}</span>
                <HiOutlineClipboardCheck className="kpi-icon" style={{ color: '#6366f1' }} />
              </div>
              <div className="kpi-value">{kpis.totalCompleted}</div>
              <div className="kpi-subtext">
                {t('reports.totalCompletedDesc', 'production orders completed in period')}
              </div>
            </div>

            <div className="kpi-card kpi-ontime">
              <div className="kpi-card-header">
                <span className="kpi-title">{t('reports.onTimeRate', 'On-Time Delivery Rate')}</span>
                <HiOutlineCheckCircle className="kpi-icon" style={{ color: '#22c55e' }} />
              </div>
              <div className="kpi-value">{kpis.onTimeRate}%</div>
              <div className="kpi-subtext">
                {t('reports.onTimeRateDesc', {
                  count: kpis.onTimeCount,
                  early: kpis.earlyCount,
                  onTime: kpis.exactlyOnTimeCount,
                  defaultValue: `${kpis.onTimeCount} on time (${kpis.earlyCount} early + ${kpis.exactlyOnTimeCount} same day)`,
                })}
              </div>
              <div className="kpi-progress">
                <div className="kpi-progress-bar" style={{ width: `${kpis.onTimeRate}%` }} />
              </div>
            </div>

            <div className="kpi-card kpi-delayed">
              <div className="kpi-card-header">
                <span className="kpi-title">{t('reports.delayedRate', 'Delayed Orders Rate')}</span>
                <HiOutlineExclamationCircle className="kpi-icon" style={{ color: '#ef4444' }} />
              </div>
              <div className="kpi-value">{kpis.delayRate}%</div>
              <div className="kpi-subtext">
                {t('reports.delayedRateDesc', {
                  count: kpis.delayedCount,
                  defaultValue: `${kpis.delayedCount} orders past due date`,
                })}
              </div>
              <div className="kpi-progress">
                <div className="kpi-progress-bar" style={{ width: `${kpis.delayRate}%` }} />
              </div>
            </div>

            <div className="kpi-card kpi-avg">
              <div className="kpi-card-header">
                <span className="kpi-title">{t('reports.avgDelay', 'Avg Delay Days')}</span>
                <HiOutlineClock className="kpi-icon" style={{ color: '#f59e0b' }} />
              </div>
              <div className="kpi-value">
                {kpis.avgDelayDays}{' '}
                <span style={{ fontSize: '1rem', fontWeight: 600 }}>{t('reports.day', 'day')}</span>
              </div>
              <div className="kpi-subtext">
                {t('reports.avgDelayDesc', 'average delay for delayed orders')}
              </div>
            </div>

            <div className="kpi-card kpi-max">
              <div className="kpi-card-header">
                <span className="kpi-title">{t('reports.maxDelay', 'Max Delay Recorded')}</span>
                <HiOutlineExclamationCircle className="kpi-icon" style={{ color: '#ec4899' }} />
              </div>
              <div className="kpi-value">
                {kpis.maxDelayDays}{' '}
                <span style={{ fontSize: '1rem', fontWeight: 600 }}>{t('reports.day', 'day')}</span>
              </div>
              <div className="kpi-subtext">
                {t('reports.maxDelayDesc', 'longest order delay in period')}
              </div>
            </div>
          </div>

          {/* Delay Brackets Breakdown Visual */}
          {kpis.totalCompleted > 0 && (
            <div className="brackets-card">
              <div className="brackets-title">
                <span>📊 {t('reports.delayDistribution', 'Delay Brackets & Distribution')}</span>
                <span style={{ fontSize: '0.8rem', color: '#94a3b8', fontWeight: 500 }}>
                  {t('reports.totalOrdersCount', {
                    count: kpis.totalCompleted,
                    defaultValue: `Total ${kpis.totalCompleted} orders`,
                  })}
                </span>
              </div>

              <div className="brackets-bar">
                {delayBrackets.onTimeOrEarly > 0 && (
                  <div
                    className="bracket-segment bracket-on-time"
                    style={{ width: `${(delayBrackets.onTimeOrEarly / kpis.totalCompleted) * 100}%` }}
                    title={`${t('reports.bracketOnTimeOrEarly', 'On Time / Early')}: ${delayBrackets.onTimeOrEarly}`}
                  >
                    {delayBrackets.onTimeOrEarly > 0
                      ? `${Math.round((delayBrackets.onTimeOrEarly / kpis.totalCompleted) * 100)}%`
                      : ''}
                  </div>
                )}
                {delayBrackets.mild_1_3 > 0 && (
                  <div
                    className="bracket-segment bracket-mild"
                    style={{ width: `${(delayBrackets.mild_1_3 / kpis.totalCompleted) * 100}%` }}
                    title={`${t('reports.bracketMild', 'Mild Delay 1-3 Days')}: ${delayBrackets.mild_1_3}`}
                  >
                    {delayBrackets.mild_1_3 > 0
                      ? `${Math.round((delayBrackets.mild_1_3 / kpis.totalCompleted) * 100)}%`
                      : ''}
                  </div>
                )}
                {delayBrackets.moderate_4_7 > 0 && (
                  <div
                    className="bracket-segment bracket-moderate"
                    style={{ width: `${(delayBrackets.moderate_4_7 / kpis.totalCompleted) * 100}%` }}
                    title={`${t('reports.bracketModerate', 'Moderate Delay 4-7 Days')}: ${delayBrackets.moderate_4_7}`}
                  >
                    {delayBrackets.moderate_4_7 > 0
                      ? `${Math.round((delayBrackets.moderate_4_7 / kpis.totalCompleted) * 100)}%`
                      : ''}
                  </div>
                )}
                {delayBrackets.high_8_14 > 0 && (
                  <div
                    className="bracket-segment bracket-high"
                    style={{ width: `${(delayBrackets.high_8_14 / kpis.totalCompleted) * 100}%` }}
                    title={`${t('reports.bracketHigh', 'High Delay 8-14 Days')}: ${delayBrackets.high_8_14}`}
                  >
                    {delayBrackets.high_8_14 > 0
                      ? `${Math.round((delayBrackets.high_8_14 / kpis.totalCompleted) * 100)}%`
                      : ''}
                  </div>
                )}
                {delayBrackets.severe_15_plus > 0 && (
                  <div
                    className="bracket-segment bracket-severe"
                    style={{ width: `${(delayBrackets.severe_15_plus / kpis.totalCompleted) * 100}%` }}
                    title={`${t('reports.bracketSevere', 'Severe Delay 15+ Days')}: ${delayBrackets.severe_15_plus}`}
                  >
                    {delayBrackets.severe_15_plus > 0
                      ? `${Math.round((delayBrackets.severe_15_plus / kpis.totalCompleted) * 100)}%`
                      : ''}
                  </div>
                )}
              </div>

              <div className="brackets-legend">
                <div className="legend-item">
                  <span className="legend-dot" style={{ background: '#22c55e' }} />
                  <span>
                    {t('reports.bracketOnTimeOrEarly', 'On Time / Early')} ({delayBrackets.onTimeOrEarly})
                  </span>
                </div>
                <div className="legend-item">
                  <span className="legend-dot" style={{ background: '#eab308' }} />
                  <span>
                    {t('reports.bracketMild', 'Mild Delay 1-3 Days')} ({delayBrackets.mild_1_3})
                  </span>
                </div>
                <div className="legend-item">
                  <span className="legend-dot" style={{ background: '#f97316' }} />
                  <span>
                    {t('reports.bracketModerate', 'Moderate Delay 4-7 Days')} ({delayBrackets.moderate_4_7})
                  </span>
                </div>
                <div className="legend-item">
                  <span className="legend-dot" style={{ background: '#ef4444' }} />
                  <span>
                    {t('reports.bracketHigh', 'High Delay 8-14 Days')} ({delayBrackets.high_8_14})
                  </span>
                </div>
                <div className="legend-item">
                  <span className="legend-dot" style={{ background: '#991b1b' }} />
                  <span>
                    {t('reports.bracketSevere', 'Severe Delay 15+ Days')} ({delayBrackets.severe_15_plus})
                  </span>
                </div>
              </div>
            </div>
          )}

          {/* Detailed Orders Table */}
          <div className="orders-table-container">
            <div className="orders-table-header">
              <div className="table-title">
                📋 {t('reports.completedOrdersTable', 'Completed Production Orders & Due Date Comparison')}
                <span
                  style={{
                    fontSize: '0.8rem',
                    color: '#94a3b8',
                    fontWeight: 500,
                    marginInlineStart: '0.5rem',
                  }}
                >
                  ({orders.length} {isRtl ? 'أمر' : 'orders'})
                </span>
              </div>
            </div>

            <div className="table-wrapper">
              <table className="completed-table">
                <thead>
                  <tr>
                    <th>{t('orders.orderNumber', 'Order #')}</th>
                    <th>{t('orders.client', 'Client')}</th>
                    <th>{t('reports.orderDate', 'Order Date')}</th>
                    <th>{t('reports.targetDueDate', 'Target Due Date (Client)')}</th>
                    <th>{t('reports.actualCompletedAt', 'Actual Completion Date')}</th>
                    <th>{t('reports.delayVariance', 'Days Variance')}</th>
                    <th>{t('orders.status', 'Delivery Status')}</th>
                    <th>{t('reports.delayDeptAndReason', 'Delay Dept & Reason')}</th>
                    <th>{t('orders.items', 'Items & Quantity')}</th>
                  </tr>
                </thead>
                <tbody>
                  {orders.map((o) => {
                    const isEarly = o.deliveryStatus === 'EARLY';
                    const isOnTime = o.deliveryStatus === 'ON_TIME';
                    const isDelayed = o.deliveryStatus === 'DELAYED';

                    return (
                      <tr key={o.id}>
                        <td>
                          <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                            <span style={{ fontWeight: 700, color: '#fff' }}>{o.orderNumber}</span>
                            <span className={`priority-badge ${o.priority}`}>{o.priority}</span>
                          </div>
                        </td>
                        <td>
                          <span style={{ fontWeight: 600 }}>{o.clientName}</span>
                        </td>
                        <td style={{ color: '#94a3b8' }}>{formatDate(o.orderDate)}</td>
                        <td>
                          <div>
                            <span style={{ fontWeight: 700, color: '#e2e8f0' }}>
                              {formatDate(o.effectiveDueDate || o.dueDate)}
                            </span>
                            {!o.isOriginalDueDate && (
                              <div style={{ fontSize: '0.72rem', color: '#38bdf8', fontWeight: 600 }}>
                                {t('reports.extraBufferNote', '(+2 days buffer)')}
                              </div>
                            )}
                          </div>
                        </td>
                        <td>
                          <strong style={{ color: '#fff' }}>{formatDate(o.completedAt)}</strong>
                        </td>
                        <td>
                          {isDelayed && (
                            <span style={{ color: '#ef4444', fontWeight: 700 }}>
                              +{o.delayDays} {t('reports.days', 'days')}
                            </span>
                          )}
                          {isEarly && (
                            <span style={{ color: '#22c55e', fontWeight: 700 }}>
                              {o.delayDays} {t('reports.days', 'days')}
                            </span>
                          )}
                          {isOnTime && (
                            <span style={{ color: '#10b981', fontWeight: 700 }}>
                              0 {t('reports.days', 'days')} ({t('reports.onTimeBadge', 'On Time')})
                            </span>
                          )}
                        </td>
                        <td>
                          {isEarly && (
                            <span className="status-badge early">
                              ✓ {t('reports.earlyBadge', 'Early')} ({Math.abs(o.delayDays)}{' '}
                              {t('reports.days', 'days')})
                            </span>
                          )}
                          {isOnTime && (
                            <span className="status-badge ontime">
                              ✓ {t('reports.onTimeBadge', 'On Time')}
                            </span>
                          )}
                          {isDelayed && (
                            <span className="status-badge delayed">
                              ⚠ {t('reports.delayedBadge', 'Delayed')} ({o.delayDays}{' '}
                              {t('reports.days', 'days')})
                            </span>
                          )}
                        </td>
                        <td style={{ maxWidth: '220px' }}>
                          {o.delayDepartment || o.delayReason ? (
                            <div style={{ fontSize: '0.8rem' }}>
                              {o.delayDepartment && (
                                <span
                                  style={{
                                    display: 'inline-block',
                                    background: 'rgba(239, 68, 68, 0.1)',
                                    color: '#f87171',
                                    padding: '1px 6px',
                                    borderRadius: '4px',
                                    fontWeight: 600,
                                    marginInlineEnd: '4px',
                                  }}
                                >
                                  {o.delayDepartment}
                                </span>
                              )}
                              <span style={{ color: '#cbd5e1' }}>{o.delayReason}</span>
                            </div>
                          ) : (
                            <span style={{ color: '#64748b' }}>-</span>
                          )}
                        </td>
                        <td>
                          <span style={{ color: '#94a3b8' }}>
                            {o.itemCount} {isRtl ? 'صنف' : 'items'} ({o.totalQuantity} {isRtl ? 'قطعة' : 'units'})
                          </span>
                        </td>
                      </tr>
                    );
                  })}
                  {orders.length === 0 && (
                    <tr>
                      <td colSpan={9} className="empty-state">
                        {t('reports.noCompletedOrders', 'No completed production orders found in this period')}
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </>
      )}
    </div>
  );
}
