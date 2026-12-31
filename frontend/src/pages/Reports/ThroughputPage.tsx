import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import toast from 'react-hot-toast';
import api from '../../api/client';
import { SkeletonCard } from '../../components/Skeleton';
import '../../components/Skeleton.css';
import '../ProductConfig/ProductConfig.css';

export default function ThroughputPage() {
  const { t } = useTranslation();
  const [data, setData] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [from, setFrom] = useState(() => {
    const d = new Date();
    d.setDate(d.getDate() - 30);
    return d.toISOString().slice(0, 10);
  });
  const [to, setTo] = useState(() => new Date().toISOString().slice(0, 10));

  const load = async () => {
    setLoading(true);
    try {
      const { data: result } = await api.get('/reports/production-throughput', { params: { from, to } });
      setData(result);
    } catch {
      toast.error('Failed to load throughput data');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => { load(); }, [from, to]);

  const maxDaily = data?.dailySeries?.length
    ? Math.max(...data.dailySeries.map((d: any) => Math.max(d.created, d.completed)), 1)
    : 1;

  return (
    <div className="pc-page">
      <div className="pc-header">
        <div>
          <h1>📈 {t('reports.throughput', 'Production Throughput')}</h1>
          <p className="text-muted">{t('reports.throughputDesc', 'Orders created vs completed per day, lead time trends')}</p>
        </div>
        <div style={{ display: 'flex', gap: '8px', alignItems: 'center' }}>
          <input className="input" type="date" value={from} onChange={e => setFrom(e.target.value)} style={{ width: '140px' }} />
          <span className="text-muted">→</span>
          <input className="input" type="date" value={to} onChange={e => setTo(e.target.value)} style={{ width: '140px' }} />
        </div>
      </div>

      {loading && <SkeletonCard />}

      {!loading && data && (
        <>
          {/* Summary KPIs */}
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(160px, 1fr))', gap: '12px', marginBottom: '20px' }}>
            <div className="pc-card" style={{ padding: '16px', textAlign: 'center' }}>
              <div className="text-muted text-sm">{t('reports.totalCreated', 'Orders Created')}</div>
              <div style={{ fontSize: '1.8rem', fontWeight: 700 }}>{data.summary.totalCreated}</div>
            </div>
            <div className="pc-card" style={{ padding: '16px', textAlign: 'center' }}>
              <div className="text-muted text-sm">{t('reports.totalCompleted', 'Orders Completed')}</div>
              <div style={{ fontSize: '1.8rem', fontWeight: 700, color: '#10b981' }}>{data.summary.totalCompleted}</div>
            </div>
            <div className="pc-card" style={{ padding: '16px', textAlign: 'center' }}>
              <div className="text-muted text-sm">{t('reports.avgPerDay', 'Avg Completed/Day')}</div>
              <div style={{ fontSize: '1.8rem', fontWeight: 700 }}>{data.summary.avgPerDay}</div>
            </div>
            <div className="pc-card" style={{ padding: '16px', textAlign: 'center' }}>
              <div className="text-muted text-sm">{t('reports.avgLeadTime', 'Avg Lead Time')}</div>
              <div style={{ fontSize: '1.8rem', fontWeight: 700 }}>{data.summary.avgLeadTimeDays} {t('reports.days', 'days')}</div>
            </div>
            <div className="pc-card" style={{ padding: '16px', textAlign: 'center' }}>
              <div className="text-muted text-sm">{t('reports.currentWip', 'Current WIP')}</div>
              <div style={{ fontSize: '1.8rem', fontWeight: 700, color: '#f59e0b' }}>{data.summary.currentWip}</div>
            </div>
          </div>

          {/* Daily chart (bar chart using CSS) */}
          <div className="pc-card" style={{ padding: '16px' }}>
            <h3 style={{ marginBottom: '16px' }}>📊 {t('reports.dailyTrend', 'Daily Trend')}</h3>
            <div style={{ display: 'flex', gap: '2px', alignItems: 'flex-end', height: '200px', overflow: 'auto' }}>
              {data.dailySeries.map((day: any) => (
                <div key={day.date} style={{ flex: '1 0 20px', minWidth: '20px', display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '2px' }}>
                  {/* Completed bar */}
                  <div
                    title={`${day.date}: ${day.completed} completed`}
                    style={{
                      width: '8px', borderRadius: '2px 2px 0 0',
                      background: '#10b981',
                      height: `${(day.completed / maxDaily) * 160}px`,
                      minHeight: day.completed > 0 ? '4px' : '0',
                    }}
                  />
                  {/* Created bar */}
                  <div
                    title={`${day.date}: ${day.created} created`}
                    style={{
                      width: '8px', borderRadius: '2px 2px 0 0',
                      background: '#6366f1',
                      height: `${(day.created / maxDaily) * 160}px`,
                      minHeight: day.created > 0 ? '4px' : '0',
                    }}
                  />
                  {/* Date label (show every 5th) */}
                  {data.dailySeries.indexOf(day) % 5 === 0 && (
                    <div style={{ fontSize: '0.55rem', color: 'var(--text-muted)', transform: 'rotate(-45deg)', whiteSpace: 'nowrap', marginTop: '4px' }}>
                      {day.date.slice(5)}
                    </div>
                  )}
                </div>
              ))}
            </div>
            <div style={{ display: 'flex', gap: '16px', marginTop: '12px', fontSize: '0.78rem' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                <div style={{ width: '12px', height: '12px', borderRadius: '2px', background: '#6366f1' }} />
                <span>{t('reports.created', 'Created')}</span>
              </div>
              <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                <div style={{ width: '12px', height: '12px', borderRadius: '2px', background: '#10b981' }} />
                <span>{t('reports.completed', 'Completed')}</span>
              </div>
            </div>
          </div>
        </>
      )}
    </div>
  );
}
