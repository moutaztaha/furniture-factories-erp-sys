import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import toast from 'react-hot-toast';
import { planningApi } from '../../api/planning';
import api from '../../api/client';
import { SkeletonTable } from '../../components/Skeleton';
import '../../components/Skeleton.css';

interface EdgeBandItem {
  configuredItemCode: string;
  modelName: string;
  quantity: number;
  linearMeters: number;
  lineCost: number;
}

interface EdgeBandMaterial {
  materialId: string;
  materialName: string;
  materialCode: string;
  unit: string;
  unitCost: number;
  totalLinearMeters: number;
  lineCost: number;
  items: EdgeBandItem[];
}

interface EdgeBandPlan {
  orderId: string;
  materials: EdgeBandMaterial[];
  grandTotal: number;
}

export default function EdgeBandPlanPage() {
  const { t } = useTranslation();
  const [orders, setOrders] = useState<any[]>([]);
  const [orderId, setOrderId] = useState('');
  const [plan, setPlan] = useState<EdgeBandPlan | null>(null);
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

  const loadPlan = async () => {
    if (!orderId) return;
    setLoading(true);
    try {
      const { data } = await planningApi.getEdgeBandPlan(orderId);
      setPlan(data);
    } catch (err: any) {
      toast.error(err.response?.data?.message || t('common.loadError'));
      setPlan(null);
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="pc-page">
      <div className="pc-header">
        <div>
          <h1>📏 {t('inventory.edgeBandPlan', 'Edge Band Plan')}</h1>
          <p className="text-muted">{t('inventory.edgeBandPlanDesc', 'Linear meters of edge-banding material required per order')}</p>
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
        <button className="btn btn-primary" onClick={loadPlan} disabled={!orderId || loading} style={{ height: '42px', minWidth: '160px' }}>
          {loading ? '⏳ ' + t('common.loading') : '📏 ' + t('inventory.planEdgeBand', 'Plan Edge Band')}
        </button>
      </div>

      {loadingOrders && <SkeletonTable />}

      {plan && !loading && (
        <>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(160px, 1fr))', gap: '12px', marginBottom: '16px' }}>
            <div className="pc-card" style={{ padding: '16px', textAlign: 'center' }}>
              <div className="text-muted text-sm">{t('inventory.edgeBandMaterials', 'EB Materials')}</div>
              <div style={{ fontSize: '1.8rem', fontWeight: 700 }}>{plan.materials.length}</div>
            </div>
            <div className="pc-card" style={{ padding: '16px', textAlign: 'center' }}>
              <div className="text-muted text-sm">{t('inventory.grandTotal', 'Grand Total')}</div>
              <div style={{ fontSize: '1.8rem', fontWeight: 700 }}>{plan.grandTotal.toFixed(2)}</div>
            </div>
          </div>

          {plan.materials.map((mat) => (
            <div className="pc-card" key={mat.materialId} style={{ marginBottom: '12px', padding: '14px' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '10px', flexWrap: 'wrap', gap: '8px' }}>
                <div>
                  <div style={{ fontWeight: 700, fontSize: '1.05rem' }}>{mat.materialName}</div>
                  <div className="text-muted text-sm">{mat.materialCode} · {mat.unitCost.toFixed(2)} / {mat.unit}</div>
                </div>
                <div style={{ textAlign: 'right' }}>
                  <div style={{ fontSize: '1.2rem', fontWeight: 700 }}>{mat.lineCost.toFixed(2)}</div>
                  <div className="text-muted text-sm">{mat.totalLinearMeters.toFixed(3)} {mat.unit}</div>
                </div>
              </div>
              <div className="pc-table-wrap">
                <table className="pc-table" style={{ fontSize: '0.82rem' }}>
                  <thead>
                    <tr>
                      <th>{t('inventory.item', 'Item')}</th>
                      <th>{t('inventory.model', 'Model')}</th>
                      <th>{t('inventory.quantity', 'Qty')}</th>
                      <th>{t('inventory.linearMeters', 'Linear Meters')}</th>
                      <th>{t('inventory.lineCost', 'Line Cost')}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {mat.items.map((it, idx) => (
                      <tr key={idx}>
                        <td style={{ fontWeight: 600 }}>{it.configuredItemCode}</td>
                        <td>{it.modelName}</td>
                        <td className="font-mono">{it.quantity}</td>
                        <td className="font-mono">{it.linearMeters.toFixed(3)}</td>
                        <td className="font-mono">{it.lineCost.toFixed(2)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          ))}

          {plan.materials.length === 0 && (
            <div className="pc-card text-muted" style={{ padding: '24px', textAlign: 'center' }}>
              {t('inventory.noEdgeBandRequired', 'No edge-banding required for this order.')}
            </div>
          )}
        </>
      )}
    </div>
  );
}
