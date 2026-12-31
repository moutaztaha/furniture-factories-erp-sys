import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { accountingApi } from '../../api/accounting';
import toast from 'react-hot-toast';

interface CheckItem {
  label: string;
  passed: boolean;
  detail: string | null;
}

interface MonthCloseData {
  month: string;
  checks: CheckItem[];
  canClose: boolean;
}

export function MonthClosePage() {
  const navigate = useNavigate();
  const [month, setMonth] = useState(() => {
    const now = new Date();
    return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
  });
  const [data, setData] = useState<MonthCloseData | null>(null);
  const [loading, setLoading] = useState(false);
  const [closing, setClosing] = useState(false);

  const runChecks = async () => {
    setLoading(true);
    try {
      const result = await accountingApi.monthCloseStatus(month);
      setData(result);
    } catch (err: any) {
      toast.error(err?.response?.data?.message || 'Failed to load month close status');
    } finally {
      setLoading(false);
    }
  };

  const handleClose = async () => {
    if (!data?.canClose) return;
    setClosing(true);
    try {
      // Create a period for this month and close it
      const startDate = `${month}-01`;
      const endDate = new Date(
        parseInt(month.split('-')[0]),
        parseInt(month.split('-')[1]),
        0,
      ).toISOString().slice(0, 10);

      const period = await accountingApi.createPeriod({
        name: `Period ${month}`,
        startDate,
        endDate,
      });
      await accountingApi.closePeriod(period.id);
      toast.success(`Period ${month} closed successfully`);
      setData(null);
    } catch (err: any) {
      toast.error(err?.response?.data?.message || 'Failed to close period');
    } finally {
      setClosing(false);
    }
  };

  const linkForCheck = (label: string): string | null => {
    if (label.includes('POs')) return '/purchasing/purchase-orders';
    if (label.includes('invoices')) return '/financials/sales-invoices';
    if (label.includes('Payroll')) return '/hr/payroll';
    if (label.includes('expenses')) return '/financials/expenses';
    if (label.includes('Trial balance')) return '/accounting/trial-balance';
    return null;
  };

  return (
    <div className="animate-fade-in" style={{ padding: '1.5rem' }}>
      <div className="page-header" style={{ marginBottom: '1.5rem' }}>
        <h1>Month Close Checklist</h1>
      </div>

      <div className="glass-card" style={{ padding: '1.5rem', marginBottom: '1.5rem' }}>
        <div style={{ display: 'flex', gap: '1rem', alignItems: 'flex-end', flexWrap: 'wrap' }}>
          <div>
            <label style={{ display: 'block', marginBottom: '0.25rem', fontSize: '0.875rem', color: 'var(--text-secondary)' }}>
              Month
            </label>
            <input
              type="month"
              value={month}
              onChange={(e) => setMonth(e.target.value)}
              className="input"
              style={{ minWidth: '180px' }}
            />
          </div>
          <button className="btn btn-primary" onClick={runChecks} disabled={loading}>
            {loading ? 'Checking...' : 'Run Checks'}
          </button>
        </div>
      </div>

      {data && (
        <div className="glass-card" style={{ padding: '1.5rem' }}>
          <h2 style={{ marginBottom: '1rem' }}>Results for {data.month}</h2>

          <div style={{ display: 'flex', flexDirection: 'column', gap: '0.75rem', marginBottom: '1.5rem' }}>
            {data.checks.map((check, idx) => {
              const link = linkForCheck(check.label);
              return (
                <div
                  key={idx}
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    gap: '0.75rem',
                    padding: '0.75rem 1rem',
                    borderRadius: 'var(--radius-md)',
                    background: check.passed ? 'rgba(34,197,94,0.08)' : 'rgba(239,68,68,0.08)',
                    border: `1px solid ${check.passed ? 'rgba(34,197,94,0.3)' : 'rgba(239,68,68,0.3)'}`,
                  }}
                >
                  <span style={{ fontSize: '1.25rem' }}>{check.passed ? '✅' : '❌'}</span>
                  <div style={{ flex: 1 }}>
                    <div style={{ fontWeight: 500 }}>{check.label}</div>
                    {check.detail && (
                      <div style={{ fontSize: '0.8rem', color: 'var(--text-muted)', marginTop: '0.125rem' }}>
                        {check.detail}
                      </div>
                    )}
                  </div>
                  {!check.passed && link && (
                    <button
                      className="btn btn-ghost btn-sm"
                      onClick={() => navigate(link)}
                      style={{ fontSize: '0.75rem' }}
                    >
                      Fix →
                    </button>
                  )}
                </div>
              );
            })}
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: '1rem' }}>
            <button
              className="btn btn-primary"
              disabled={!data.canClose || closing}
              onClick={handleClose}
            >
              {closing ? 'Closing...' : 'Close Period'}
            </button>
            {!data.canClose && (
              <span style={{ fontSize: '0.85rem', color: 'var(--danger)' }}>
                Resolve all issues before closing the period
              </span>
            )}
            {data.canClose && (
              <span style={{ fontSize: '0.85rem', color: 'var(--success)' }}>
                All checks passed — ready to close
              </span>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
