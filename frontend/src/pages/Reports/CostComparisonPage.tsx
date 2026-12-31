import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import toast from 'react-hot-toast';
import api from '../../api/client';
import { planningApi } from '../../api/planning';
import { SkeletonTable } from '../../components/Skeleton';
import '../../components/Skeleton.css';
import '../ProductConfig/ProductConfig.css';

export default function CostComparisonPage() {
  const { t } = useTranslation();
  const [orders, setOrders] = useState<any[]>([]);
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [comparison, setComparison] = useState<any>(null);
  const [loading, setLoading] = useState(false);
  const [ordersLoading, setOrdersLoading] = useState(true);

  useEffect(() => {
    setOrdersLoading(true);
    api.get('/orders').then(res => {
      const data = res.data?.data || res.data || [];
      setOrders(data);
    }).catch(() => toast.error('Failed to load orders'))
      .finally(() => setOrdersLoading(false));
  }, []);

  const toggleOrder = (id: string) => {
    setSelectedIds(prev =>
      prev.includes(id) ? prev.filter(x => x !== id) : [...prev, id]
    );
  };

  const runComparison = async () => {
    if (selectedIds.length < 2) return toast.error('Select at least 2 orders to compare');
    setLoading(true);
    try {
      const { data } = await planningApi.compareCosts(selectedIds);
      setComparison(data);
    } catch (err: any) {
      toast.error(err.response?.data?.message || 'Comparison failed');
    } finally {
      setLoading(false);
    }
  };

  const maxCost = comparison?.orders?.length
    ? Math.max(...comparison.orders.map((o: any) => o.totalCost))
    : 0;

  return (
    <div className="pc-page">
      <div className="pc-header">
        <div>
          <h1>📊 {t('reports.costComparison', 'Material Cost Comparison')}</h1>
          <p className="text-muted">{t('reports.costComparisonDesc', 'Compare material costs across multiple orders')}</p>
        </div>
        <button
          className="btn btn-primary"
          onClick={runComparison}
          disabled={selectedIds.length < 2 || loading}
        >
          {loading ? '⏳ Comparing...' : `📊 Compare (${selectedIds.length} orders)`}
        </button>
      </div>

      <div className="pc-grid">
        {/* Order selection */}
        <div className="pc-card">
          <h3>{t('reports.selectOrders', 'Select Orders')} <span className="text-muted text-sm">({selectedIds.length} selected)</span></h3>
          {ordersLoading ? <SkeletonTable rows={5} cols={3} /> : (
            <div className="pc-list" style={{ maxHeight: '400px', overflow: 'auto' }}>
              {orders.map(o => (
                <label
                  key={o.id}
                  className={`pc-list-item ${selectedIds.includes(o.id) ? 'pc-list-item--active' : ''}`}
                  style={{ display: 'flex', gap: '10px', alignItems: 'center', cursor: 'pointer' }}
                >
                  <input
                    type="checkbox"
                    checked={selectedIds.includes(o.id)}
                    onChange={() => toggleOrder(o.id)}
                  />
                  <div>
                    <div style={{ fontWeight: 700 }}>{o.orderNumber}</div>
                    <div className="text-muted text-sm">{o.clientName} • {o.status}</div>
                  </div>
                </label>
              ))}
            </div>
          )}
        </div>

        {/* Results */}
        <div className="pc-card">
          <h3>{t('reports.comparisonResults', 'Comparison Results')}</h3>
          {loading && <SkeletonTable rows={4} cols={6} />}
          {!loading && !comparison && (
            <div className="text-muted" style={{ padding: '24px', textAlign: 'center' }}>
              Select 2+ orders and click "Compare" to see cost breakdown
            </div>
          )}
          {!loading && comparison && (
            <>
              {/* Summary cards */}
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(130px, 1fr))', gap: '10px', marginBottom: '16px' }}>
                <div style={{ padding: '12px', borderRadius: '8px', background: 'rgba(99,102,241,0.08)', textAlign: 'center' }}>
                  <div className="text-muted text-sm">Avg Cost</div>
                  <div style={{ fontSize: '1.3rem', fontWeight: 700 }}>{comparison.summary.avgCostPerOrder.toFixed(0)} SAR</div>
                </div>
                <div style={{ padding: '12px', borderRadius: '8px', background: 'rgba(16,185,129,0.08)', textAlign: 'center' }}>
                  <div className="text-muted text-sm">Min</div>
                  <div style={{ fontSize: '1.3rem', fontWeight: 700, color: '#10b981' }}>{comparison.summary.minCost.toFixed(0)} SAR</div>
                </div>
                <div style={{ padding: '12px', borderRadius: '8px', background: 'rgba(255,107,107,0.08)', textAlign: 'center' }}>
                  <div className="text-muted text-sm">Max</div>
                  <div style={{ fontSize: '1.3rem', fontWeight: 700, color: '#ff6b6b' }}>{comparison.summary.maxCost.toFixed(0)} SAR</div>
                </div>
              </div>

              {/* Comparison table */}
              <div className="pc-table-wrap">
                <table className="pc-table" style={{ fontSize: '0.82rem' }}>
                  <thead>
                    <tr>
                      <th>Order</th>
                      <th>Client</th>
                      <th>Items</th>
                      <th>Panel</th>
                      <th>Edge Band</th>
                      <th>Accessories</th>
                      <th>Metal</th>
                      <th>Total</th>
                      <th></th>
                    </tr>
                  </thead>
                  <tbody>
                    {comparison.orders.map((o: any) => (
                      <tr key={o.orderId}>
                        <td style={{ fontWeight: 700, fontFamily: 'monospace' }}>{o.orderNumber}</td>
                        <td>{o.clientName}</td>
                        <td className="font-mono">{o.itemCount}</td>
                        <td className="font-mono">{o.panelCost.toFixed(0)}</td>
                        <td className="font-mono">{o.edgeBandCost.toFixed(0)}</td>
                        <td className="font-mono">{o.accessoryCost.toFixed(0)}</td>
                        <td className="font-mono">{o.metalCost.toFixed(0)}</td>
                        <td style={{ fontWeight: 700 }}>{o.totalCost.toFixed(0)} SAR</td>
                        <td style={{ width: '120px' }}>
                          <div style={{
                            height: '8px', borderRadius: '4px', background: 'rgba(99,102,241,0.15)',
                            overflow: 'hidden',
                          }}>
                            <div style={{
                              height: '100%', borderRadius: '4px',
                              background: '#6366f1',
                              width: maxCost > 0 ? `${(o.totalCost / maxCost) * 100}%` : '0%',
                            }} />
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
