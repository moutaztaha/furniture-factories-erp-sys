import React, { useEffect, useState } from 'react';
import { financialsApi, SalesInvoice } from '../../api/financials';
import { FiTrendingUp, FiTrendingDown } from 'react-icons/fi';
import './FinancialStyles.css';

export const CostVarianceReportPage: React.FC = () => {
  const [invoices, setInvoices] = useState<SalesInvoice[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    financialsApi.getInvoices().then(setInvoices).finally(() => setLoading(false));
  }, []);

  if (loading) return <div className="loading-state">Loading report...</div>;

  return (
    <div className="financials-page glass-panel">
      <div className="page-header">
        <div>
          <h1 className="page-title">Cost Variance Report</h1>
          <p className="page-subtitle">Estimated vs Actual Production Costs</p>
        </div>
      </div>

      <div className="dashboard-grid">
        {invoices.map(inv => {
          const actual = inv.actualMaterialCost || 0;
          const est = inv.totalCost;
          const variance = actual - est;
          const pct = est > 0 ? (variance / est) * 100 : 0;
          const isOverrun = variance > 0;

          return (
            <div key={inv.id} className="variance-card">
              <div className="card-header">
                <h4>Invoice {inv.invoiceNo}</h4>
              </div>
              <div className="variance-stats">
                <div className="stat-box">
                  <span className="label">Est. Cost</span>
                  <span className="value">{est.toFixed(2)}</span>
                </div>
                <div className="stat-box">
                  <span className="label">Actual Cost</span>
                  <span className="value">{actual.toFixed(2)}</span>
                </div>
                <div className={`stat-box ${isOverrun ? 'text-error' : 'text-success'}`}>
                  <span className="label">Variance</span>
                  <div className="variance-value">
                    {isOverrun ? <FiTrendingUp /> : <FiTrendingDown />}
                    <span className="value">{Math.abs(variance).toFixed(2)} ({Math.abs(pct).toFixed(1)}%)</span>
                  </div>
                </div>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
};
