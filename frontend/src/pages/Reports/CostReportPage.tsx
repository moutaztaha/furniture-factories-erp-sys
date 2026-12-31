import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import toast from 'react-hot-toast';
import { planningApi } from '../../api/planning';
import api from '../../api/client';
import { SkeletonTable } from '../../components/Skeleton';
import '../../components/Skeleton.css';

interface CostMaterial {
  materialId: string;
  materialName: string;
  materialCode: string;
  category: string;
  required: number;
  unit: string;
  unitCost: number;
  lineCost: number;
}

interface CostItem {
  configuredItemCode: string;
  modelName: string;
  quantity: number;
  materials: CostMaterial[];
  totalCost: number;
}

interface CostReport {
  items: CostItem[];
  grandTotal: number;
}

export default function CostReportPage() {
  const { t } = useTranslation();
  const [orders, setOrders] = useState<any[]>([]);
  const [orderId, setOrderId] = useState('');
  const [report, setReport] = useState<CostReport | null>(null);
  const [loading, setLoading] = useState(false);
  const [loadingOrders, setLoadingOrders] = useState(true);

  useEffect(() => {
    api.get('/orders')
      .then((res) => {
        const data = res.data?.data || res.data || [];
        setOrders(data);
      })
      .catch((err) => toast.error(err.response?.data?.message || t('common.loadError')))
      .finally(() => setLoadingOrders(false));
  }, []);

  const loadReport = async () => {
    if (!orderId) return;
    setLoading(true);
    try {
      const { data } = await planningApi.getCostReport(orderId);
      setReport(data);
    } catch (err: any) {
      toast.error(err.response?.data?.message || t('common.loadError'));
      setReport(null);
    } finally {
      setLoading(false);
    }
  };

  const categoryColor = (category: string) => {
    if (category === 'PANEL') return '#4f8cff';
    if (category === 'EDGE_BAND') return '#ffd43b';
    if (category === 'ACCESSORY') return '#cc5de8';
    if (category === 'METAL') return '#3bc9db';
    return '#94a3b8';
  };

  return (
    <div className="pc-page">
      <div className="pc-header">
        <div>
          <h1>💰 {t('reports.costReport', 'Cost Roll-up Report')}</h1>
          <p className="text-muted">{t('reports.costReportDesc', 'Per-order material cost breakdown by configured item')}</p>
        </div>
      </div>

      <div className="pc-card" style={{ display: 'flex', gap: '12px', alignItems: 'flex-end', flexWrap: 'wrap', marginBottom: '16px' }}>
        <div style={{ flex: 1, minWidth: '280px' }}>
          <label style={{ display: 'block', fontSize: '0.72rem', fontWeight: 600, marginBottom: '4px', color: 'var(--text-muted)' }}>{t('orders.selectOrder', 'Select Order')}</label>
          <select className="select" value={orderId} onChange={(e) => setOrderId(e.target.value)} style={{ width: '100%' }}>
            <option value="">-- {t('orders.chooseOrder', 'Choose an order')} --</option>
            {orders.map((o: any) => (
              <option key={o.id} value={o.id}>{o.orderNumber} — {o.clientName}</option>
            ))}
          </select>
        </div>
        <button className="btn btn-primary" onClick={loadReport} disabled={!orderId || loading} style={{ height: '42px', minWidth: '160px' }}>
          {loading ? '⏳ ' + t('common.loading') : '📊 ' + t('reports.generate', 'Generate')}
        </button>
      </div>

      {loadingOrders && <SkeletonTable />}

      {report && !loading && (
        <>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(160px, 1fr))', gap: '12px', marginBottom: '16px' }}>
            <div className="pc-card" style={{ padding: '16px', textAlign: 'center' }}>
              <div className="text-muted text-sm">{t('reports.items', 'Items')}</div>
              <div style={{ fontSize: '1.8rem', fontWeight: 700 }}>{report.items.length}</div>
            </div>
            <div className="pc-card" style={{ padding: '16px', textAlign: 'center' }}>
              <div className="text-muted text-sm">{t('reports.grandTotal', 'Grand Total')}</div>
              <div style={{ fontSize: '1.8rem', fontWeight: 700 }}>{report.grandTotal.toFixed(2)}</div>
            </div>
          </div>

          {report.items.map((item) => (
            <div className="pc-card" key={item.configuredItemCode} style={{ marginBottom: '12px', padding: '14px' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '10px', flexWrap: 'wrap', gap: '8px' }}>
                <div>
                  <div style={{ fontWeight: 700, fontSize: '1.05rem' }}>{item.configuredItemCode} — {item.modelName}</div>
                  <div className="text-muted text-sm">Qty: {item.quantity}</div>
                </div>
                <div style={{ fontSize: '1.2rem', fontWeight: 700 }}>{item.totalCost.toFixed(2)}</div>
              </div>
              <div className="pc-table-wrap">
                <table className="pc-table" style={{ fontSize: '0.82rem' }}>
                  <thead>
                    <tr>
                      <th>{t('reports.material', 'Material')}</th>
                      <th>{t('reports.category', 'Category')}</th>
                      <th>{t('reports.required', 'Required')}</th>
                      <th>{t('reports.unit', 'Unit')}</th>
                      <th>{t('reports.unitCost', 'Unit Cost')}</th>
                      <th>{t('reports.lineCost', 'Line Cost')}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {item.materials.map((m) => (
                      <tr key={m.materialId}>
                        <td>
                          <div style={{ fontWeight: 600 }}>{m.materialName}</div>
                          <div className="text-muted text-sm">{m.materialCode}</div>
                        </td>
                        <td>
                          <span style={{
                            padding: '2px 8px', borderRadius: '4px', fontSize: '0.7rem', fontWeight: 700,
                            background: `${categoryColor(m.category)}22`, color: categoryColor(m.category),
                          }}>
                            {m.category}
                          </span>
                        </td>
                        <td className="font-mono">{m.required.toFixed(3)}</td>
                        <td>{m.unit}</td>
                        <td className="font-mono">{m.unitCost.toFixed(2)}</td>
                        <td className="font-mono" style={{ fontWeight: 700 }}>{m.lineCost.toFixed(2)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          ))}
        </>
      )}
    </div>
  );
}
