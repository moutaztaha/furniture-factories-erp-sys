import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import toast from 'react-hot-toast';
import { planningApi } from '../../api/planning';
import '../ProductConfig/ProductConfig.css';

export default function MaterialRequirementsPage() {
  const { t } = useTranslation();
  const [requirements, setRequirements] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    planningApi.listMaterialRequirements()
      .then(({ data }) => { setRequirements(data); setLoading(false); })
      .catch(() => { toast.error(t('common.loadError')); setLoading(false); });
  }, []);

  // Group by order
  const grouped = requirements.reduce((acc: any, req: any) => {
    const orderNum = req.configuredItem?.order?.orderNumber || 'Unknown';
    if (!acc[orderNum]) acc[orderNum] = [];
    acc[orderNum].push(req);
    return acc;
  }, {});

  return (
    <div className="pc-page">
      <div className="pc-header">
        <div>
          <h1>{t('mr.title')}</h1>
          <p className="text-muted">{t('mr.desc')}</p>
        </div>
      </div>

      <div className="pc-card">
        {loading ? <div className="text-muted">{t('common.loading')}</div> : requirements.length === 0 ? (
          <div className="text-muted">{t('mr.noRequirements')}</div>
        ) : (
          Object.entries(grouped).map(([orderNum, reqs]: any) => (
            <div key={orderNum} style={{ marginBottom: '1.5rem' }}>
              <h3 style={{ marginBottom: '0.5rem' }}>{t('mr.order')}: {orderNum}</h3>
              <div className="pc-list">
                {reqs.map((req: any) => (
                  <div key={req.id} className="pc-list-item">
                    <div className="pc-row" style={{ justifyContent: 'space-between' }}>
                      <div>
                        <div style={{ fontWeight: 700 }}>{req.material?.name || '—'}</div>
                        <div className="text-muted text-sm">{req.material?.code} • {req.configuredItem?.model?.name}</div>
                      </div>
                      <div style={{ textAlign: 'end' }}>
                        <div style={{ fontWeight: 700 }}>{req.requiredQuantity.toFixed(2)}</div>
                        <div className="text-muted text-sm">{t('mr.required')}</div>
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          ))
        )}
      </div>
    </div>
  );
}
