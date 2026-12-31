import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import toast from 'react-hot-toast';
import { bomRulesApi, BomRulesSettings } from '../../api/bomRules';
import { laborRatesApi, LaborRate } from '../../api/laborRates';
import './ProductConfig.css';

const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v));

export default function BomRulesSettingsPage() {
  const { t } = useTranslation();
  const [settings, setSettings] = useState<BomRulesSettings | null>(null);
  const [rates, setRates] = useState<LaborRate[]>([]);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    bomRulesApi
      .getSettings()
      .then(({ data }) => setSettings(data))
      .catch(() => toast.error(t('bomRulesSettings.loadError')));
    laborRatesApi
      .list()
      .then(({ data }) => setRates(data))
      .catch(() => setRates([]));
  }, []);

  const update = <K extends keyof BomRulesSettings>(key: K, value: BomRulesSettings[K]) => {
    setSettings((prev) => (prev ? { ...prev, [key]: value } : prev));
  };

  const save = async () => {
    if (!settings) return;
    const payload = {
      thicknessToleranceMm: clamp(settings.thicknessToleranceMm, 0, 10),
      maxLayers: clamp(Math.round(settings.maxLayers), 1, 4),
      trimAllowanceMm: clamp(settings.trimAllowanceMm, 0, 100),
      defaultLaborRateCode: settings.defaultLaborRateCode || null,
      autoReserveOnPost: !!settings.autoReserveOnPost,
      autoInvoiceOnPost: settings.autoInvoiceOnPost !== false,
    };
    setSaving(true);
    try {
      const { data } = await bomRulesApi.updateSettings(payload);
      setSettings(data);
      toast.success(t('common.saved', 'Saved'));
    } catch (err: any) {
      toast.error(err.response?.data?.message || t('bomRulesSettings.saveFailed'));
    } finally {
      setSaving(false);
    }
  };

  if (!settings) {
    return <div className="pc-page"><div className="pc-card">{t('common.loading')}…</div></div>;
  }

  return (
    <div className="pc-page">
      <div className="pc-header">
        <div>
          <h1>⚙ {t('bomRulesSettings.title')}</h1>
          <p className="text-muted">
            {t('bomRulesSettings.desc')}
          </p>
        </div>
      </div>

      <div className="pc-card" style={{ padding: '20px', maxWidth: '640px' }}>
        <div style={{ display: 'grid', gap: '14px' }}>
          <div>
            <label style={{ display: 'block', fontWeight: 600, fontSize: '0.85rem', marginBottom: '4px' }}>
              {t('bomRulesSettings.trimAllowance')}
            </label>
            <input
              className="input"
              type="number"
              min={0}
              max={100}
              step={1}
              value={settings.trimAllowanceMm}
              onChange={(e) => update('trimAllowanceMm', Number(e.target.value))}
            />
            <div className="text-muted" style={{ fontSize: '0.72rem', marginTop: '2px' }}>
              {t('bomRulesSettings.trimAllowanceHint')}
            </div>
          </div>
          <div>
            <label style={{ display: 'block', fontWeight: 600, fontSize: '0.85rem', marginBottom: '4px' }}>
              {t('bomRulesSettings.thicknessTolerance')}
            </label>
            <input
              className="input"
              type="number"
              min={0}
              max={10}
              step={0.5}
              value={settings.thicknessToleranceMm}
              onChange={(e) => update('thicknessToleranceMm', Number(e.target.value))}
            />
            <div className="text-muted" style={{ fontSize: '0.72rem', marginTop: '2px' }}>
              {t('bomRulesSettings.thicknessToleranceHint')}
            </div>
          </div>
          <div>
            <label style={{ display: 'block', fontWeight: 600, fontSize: '0.85rem', marginBottom: '4px' }}>
              {t('bomRulesSettings.maxLayers')}
            </label>
            <input
              className="input"
              type="number"
              min={1}
              max={4}
              step={1}
              value={settings.maxLayers}
              onChange={(e) => update('maxLayers', Number(e.target.value))}
            />
            <div className="text-muted" style={{ fontSize: '0.72rem', marginTop: '2px' }}>
              {t('bomRulesSettings.maxLayersHint')}
            </div>
          </div>
          <div>
            <label style={{ display: 'block', fontWeight: 600, fontSize: '0.85rem', marginBottom: '4px' }}>
              {t('bomRulesSettings.defaultLaborRate')}
            </label>
            <select
              className="select"
              value={settings.defaultLaborRateCode || ''}
              onChange={(e) => update('defaultLaborRateCode', (e.target.value || null) as any)}
            >
              <option value="">{t('bomRulesSettings.noneRate')}</option>
              {rates.filter((r) => r.isActive).map((r) => (
                <option key={r.id} value={r.code}>
                  {r.code} · {r.name} ({r.costPerHour.toFixed(2)}/hr)
                </option>
              ))}
            </select>
            <div className="text-muted" style={{ fontSize: '0.72rem', marginTop: '2px' }}>
              {t('bomRulesSettings.defaultLaborRateHint')}
            </div>
          </div>

          <div style={{ borderTop: '1px solid var(--border, #eee)', paddingTop: '14px', marginTop: '4px' }}>
            <div style={{ fontWeight: 600, fontSize: '0.85rem', marginBottom: '8px' }}>{t('bomRulesSettings.postAutomation')}</div>
            <label style={{ display: 'flex', alignItems: 'center', gap: '8px', marginBottom: '6px' }}>
              <input
                type="checkbox"
                checked={!!settings.autoReserveOnPost}
                onChange={(e) => update('autoReserveOnPost', e.target.checked as any)}
              />
              <span>{t('bomRulesSettings.autoReserve')}</span>
            </label>
            <div className="text-muted" style={{ fontSize: '0.72rem', marginLeft: '24px', marginBottom: '10px' }}>
              {t('bomRulesSettings.autoReserveHint')}
            </div>
            <label style={{ display: 'flex', alignItems: 'center', gap: '8px', marginBottom: '6px' }}>
              <input
                type="checkbox"
                checked={settings.autoInvoiceOnPost !== false}
                onChange={(e) => update('autoInvoiceOnPost', e.target.checked as any)}
              />
              <span>{t('bomRulesSettings.autoInvoice')}</span>
            </label>
            <div className="text-muted" style={{ fontSize: '0.72rem', marginLeft: '24px' }}>
              {t('bomRulesSettings.autoInvoiceHint')}
            </div>
          </div>
        </div>

        <div style={{ marginTop: '18px', display: 'flex', justifyContent: 'flex-end' }}>
          <button className="btn btn-primary" onClick={save} disabled={saving}>
            {saving ? t('bomRulesSettings.saving') : t('bomRulesSettings.save')}
          </button>
        </div>
      </div>
    </div>
  );
}
