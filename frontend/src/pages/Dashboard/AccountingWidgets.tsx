import { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { accountingApi } from '../../api/accounting';

interface DashboardSummary {
  cashPosition: number;
  arTotal: number;
  apTotal: number;
  stockValue: number;
  monthlyExpenses: number;
  cashAccounts: { name: string; type: string; balance: number }[];
}

function formatSAR(amount: number): string {
  return new Intl.NumberFormat('en-SA', { style: 'currency', currency: 'SAR', maximumFractionDigits: 0 }).format(amount);
}

export function AccountingWidgets() {
  const navigate = useNavigate();
  const [data, setData] = useState<DashboardSummary | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    accountingApi.dashboardSummary()
      .then(setData)
      .catch(() => {})
      .finally(() => setLoading(false));
  }, []);

  if (loading || !data) return null;

  const cards = [
    { label: 'Cash Position', value: formatSAR(data.cashPosition), color: 'var(--success)', icon: '💰', route: '/financials/cash-accounts' },
    { label: 'AR Outstanding', value: formatSAR(data.arTotal), color: 'var(--info)', icon: '📥', route: '/financials/ar-aging' },
    { label: 'AP Outstanding', value: formatSAR(data.apTotal), color: 'var(--warning)', icon: '📤', route: '/financials/ap-aging' },
    { label: 'Stock Value', value: formatSAR(data.stockValue), color: 'var(--accent-primary)', icon: '📦', route: '/inventory/stock-levels' },
    { label: 'Monthly Expenses', value: formatSAR(data.monthlyExpenses), color: 'var(--danger)', icon: '💸', route: '/financials/expenses' },
  ];

  return (
    <div className="dashboard-section">
      <div className="section-header">
        <h2>Financial Overview</h2>
        <button className="btn btn-ghost btn-sm" onClick={() => navigate('/accounting/trial-balance')}>
          View Reports
        </button>
      </div>
      <div className="grid-stats">
        {cards.map((card) => (
          <div
            key={card.label}
            className="kpi-card glass-card"
            onClick={() => navigate(card.route)}
            style={{ cursor: 'pointer' }}
          >
            <div className="kpi-icon">{card.icon}</div>
            <div className="kpi-content">
              <div className="kpi-value" style={{ color: card.color, fontSize: '1.1rem' }}>{card.value}</div>
              <div className="kpi-label">{card.label}</div>
            </div>
          </div>
        ))}
      </div>

      {data.cashAccounts.length > 0 && (
        <div className="glass-card" style={{ marginTop: '1rem', padding: '1rem' }}>
          <div style={{ fontSize: '0.85rem', fontWeight: 600, marginBottom: '0.5rem', color: 'var(--text-secondary)' }}>
            Cash Accounts
          </div>
          <div style={{ display: 'flex', gap: '1rem', flexWrap: 'wrap' }}>
            {data.cashAccounts.map((acc, idx) => (
              <div key={idx} style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', fontSize: '0.85rem' }}>
                <span style={{ color: 'var(--text-muted)' }}>{acc.type === 'BANK' ? '🏦' : '💵'}</span>
                <span>{acc.name}</span>
                <span style={{ fontWeight: 600, color: acc.balance >= 0 ? 'var(--success)' : 'var(--danger)' }}>
                  {formatSAR(acc.balance)}
                </span>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
