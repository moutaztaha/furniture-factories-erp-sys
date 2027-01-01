import { useEffect, useState } from 'react';
import toast from 'react-hot-toast';
import { zatcaApi, ZatcaConfig } from '../../api/zatca';
import '../ProductConfig/ProductConfig.css';

export function ZatcaSettingsPage() {
  const [config, setConfig] = useState<Partial<ZatcaConfig>>({
    sellerName: '',
    sellerNameAr: '',
    vatNumber: '301016279700003',
    crNumber: '',
    streetAddress: '',
    buildingNumber: '',
    city: '',
    postalCode: '',
    district: '',
    countryCode: 'SA',
  });
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    (async () => {
      try {
        const data = await zatcaApi.getConfig();
        if (data) setConfig(data);
      } catch {
        // No config yet — use defaults
      } finally {
        setLoading(false);
      }
    })();
  }, []);

  const save = async () => {
    setSaving(true);
    try {
      // Only the fields of this form. The rest of the config belongs to the server.
      const saved = await zatcaApi.saveConfig({
        sellerName: config.sellerName || '',
        sellerNameAr: config.sellerNameAr || '',
        vatNumber: config.vatNumber || '',
        crNumber: config.crNumber || '',
        streetAddress: config.streetAddress,
        buildingNumber: config.buildingNumber,
        city: config.city,
        postalCode: config.postalCode,
        district: config.district,
        countryCode: config.countryCode || 'SA',
      });
      setConfig(saved);
      toast.success('ZATCA configuration saved');
    } catch (err: any) {
      toast.error(err.response?.data?.message || 'Save failed');
    } finally {
      setSaving(false);
    }
  };

  if (loading) return <div className="pc-page"><div className="pc-card">Loading…</div></div>;

  return (
    <div className="pc-page">
      <div className="pc-header">
        <div>
          <h1>🇸🇦 ZATCA E-Invoicing Configuration</h1>
          <p className="text-muted">
            Configure your seller information for ZATCA Phase 2 compliance. This data is embedded in every e-invoice XML.
          </p>
        </div>
        <button className="btn btn-primary" onClick={save} disabled={saving}>
          {saving ? 'Saving…' : 'Save Configuration'}
        </button>
      </div>

      <div className="pc-card" style={{ padding: '16px', maxWidth: 900 }}>
        <h3 style={{ marginTop: 0 }}>Seller Information</h3>
        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
          <Field label="Seller Name (English)">
            <input
              className="input"
              value={config.sellerName || ''}
              onChange={(e) => setConfig({ ...config, sellerName: e.target.value })}
              placeholder="Majestic Furniture Factory"
            />
          </Field>
          <Field label="اسم البائع (عربي)">
            <input
              className="input"
              value={config.sellerNameAr || ''}
              onChange={(e) => setConfig({ ...config, sellerNameAr: e.target.value })}
              dir="rtl"
              placeholder="مصنع ماجستيك للأثاث"
            />
          </Field>
          <Field label="VAT Registration Number">
            <input
              className="input"
              value={config.vatNumber || ''}
              onChange={(e) => setConfig({ ...config, vatNumber: e.target.value })}
              placeholder="301016279700003"
            />
          </Field>
          <Field label="Commercial Registration (CR) Number">
            <input
              className="input"
              value={config.crNumber || ''}
              onChange={(e) => setConfig({ ...config, crNumber: e.target.value })}
              placeholder="1010XXXXXX"
            />
          </Field>
        </div>
      </div>

      <div className="pc-card" style={{ padding: '16px', maxWidth: 900, marginTop: 12 }}>
        <h3 style={{ marginTop: 0 }}>Address</h3>
        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
          <Field label="Street Name">
            <input
              className="input"
              value={config.streetAddress || ''}
              onChange={(e) => setConfig({ ...config, streetAddress: e.target.value })}
            />
          </Field>
          <Field label="Building Number">
            <input
              className="input"
              value={config.buildingNumber || ''}
              onChange={(e) => setConfig({ ...config, buildingNumber: e.target.value })}
            />
          </Field>
          <Field label="City">
            <input
              className="input"
              value={config.city || ''}
              onChange={(e) => setConfig({ ...config, city: e.target.value })}
              placeholder="Riyadh"
            />
          </Field>
          <Field label="Postal Code">
            <input
              className="input"
              value={config.postalCode || ''}
              onChange={(e) => setConfig({ ...config, postalCode: e.target.value })}
            />
          </Field>
          <Field label="District">
            <input
              className="input"
              value={config.district || ''}
              onChange={(e) => setConfig({ ...config, district: e.target.value })}
            />
          </Field>
          <Field label="Country Code">
            <input
              className="input"
              value={config.countryCode || 'SA'}
              onChange={(e) => setConfig({ ...config, countryCode: e.target.value })}
              disabled
            />
          </Field>
        </div>
      </div>

      {config.invoiceCounter !== undefined && (
        <div className="pc-card" style={{ padding: '16px', maxWidth: 900, marginTop: 12 }}>
          <h3 style={{ marginTop: 0 }}>Status</h3>
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
            <Field label="Invoice Counter (ICV)">
              <input className="input" value={config.invoiceCounter} disabled />
            </Field>
            <Field label="Hash Chain Active">
              <input className="input" value="✓ Active" disabled />
            </Field>
          </div>
          <p className="text-muted" style={{ fontSize: '0.75rem', marginTop: 8 }}>
            The invoice counter increments with each generated e-invoice. The hash chain links each invoice to the previous one.
          </p>
        </div>
      )}
    </div>
  );
}

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div>
      <label style={{ display: 'block', fontWeight: 600, fontSize: '0.75rem', color: 'var(--text-muted)', marginBottom: 3 }}>
        {label}
      </label>
      {children}
    </div>
  );
}

export default ZatcaSettingsPage;
