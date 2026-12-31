import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import toast from 'react-hot-toast';
import { planningApi } from '../../api/planning';
import '../ProductConfig/ProductConfig.css';

export default function ShortageAlertsPage() {
  const { t } = useTranslation();
  const [orderId, setOrderId] = useState('');
  const [result, setResult] = useState<any>(null);
  const [loading, setLoading] = useState(false);

  const check = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      setLoading(true);
      const { data } = await planningApi.checkAvailability(orderId);
      setResult(data);
    } catch (error: any) {
      toast.error(error.response?.data?.message || t('common.loadError'));
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="pc-page">
      <div className="pc-header">
        <div>
          <h1>{t('sa.title')}</h1>
          <p className="text-muted">{t('sa.desc')}</p>
        </div>
      </div>

      <div className="pc-card">
        <form onSubmit={check} className="pc-row" style={{ gap: '0.5rem' }}>
          <input className="input" placeholder={t('cut.selectOrder')} value={orderId} onChange={(e) => setOrderId(e.target.value)} required style={{ flex: 1 }} />
          <button className="btn btn-primary" type="submit" disabled={loading}>{t('sa.checkOrder')}</button>
        </form>
      </div>

      {result && (
        <div className="pc-card" style={{ marginTop: '1rem' }}>
          {result.status === 'OK' ? (
            <div style={{ textAlign: 'center', padding: '2rem', color: '#22c55e', fontWeight: 700, fontSize: '1.1rem' }}>
              ✅ {t('sa.noShortages')}
            </div>
          ) : (
            <div className="pc-list">
              {result.shortages.map((s: any) => (
                <div key={s.materialId} className="pc-list-item">
                  <div style={{ display: 'flex', justifyContent: 'space-between', flexWrap: 'wrap', gap: '0.5rem' }}>
                    <div>
                      <div style={{ fontWeight: 700 }}>{s.material?.name}</div>
                      <div className="text-muted text-sm">{s.material?.code}</div>
                    </div>
                    <div style={{ textAlign: 'end', fontSize: '0.85rem' }}>
                      <div style={{ color: '#ef4444' }}>⚠ {t('sa.shortage')}: {s.shortage.toFixed(2)}</div>
                      <div>{t('inv.available')}: {s.available.toFixed(2)} / {t('mr.required')}: {s.required.toFixed(2)}</div>
                      <div style={{ color: '#6366f1' }}>{t('sa.suggestedPurchase')}: {s.suggestedPurchaseQuantity.toFixed(2)}</div>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
