import { useEffect, useState } from 'react';
import toast from 'react-hot-toast';
import { brandingApi, BrandingPayload, QuoteDefaultsPayload } from '../../api/branding';
import '../ProductConfig/ProductConfig.css';

export default function BrandingSettingsPage() {
  const [branding, setBranding] = useState<BrandingPayload>({});
  const [quoteDefaults, setQuoteDefaults] = useState<QuoteDefaultsPayload>({ taxPct: 15, terms: [] });
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);

  const load = async () => {
    setLoading(true);
    try {
      const { data } = await brandingApi.get();
      setBranding(data.branding || {});
      setQuoteDefaults(data.quoteDefaults || { taxPct: 15, terms: [] });
    } catch {
      toast.error('Failed to load branding');
    } finally {
      setLoading(false);
    }
  };
  useEffect(() => { load(); }, []);

  const save = async () => {
    setSaving(true);
    try {
      await brandingApi.update({ branding, quoteDefaults });
      toast.success('Saved');
    } catch (err: any) {
      toast.error(err.response?.data?.message || 'Save failed');
    } finally {
      setSaving(false);
    }
  };

  const addTerm = () =>
    setQuoteDefaults({ ...quoteDefaults, terms: [...(quoteDefaults.terms || []), { en: '', ar: '' }] });
  const removeTerm = (idx: number) =>
    setQuoteDefaults({ ...quoteDefaults, terms: (quoteDefaults.terms || []).filter((_, i) => i !== idx) });
  const setTerm = (idx: number, key: 'en' | 'ar', value: string) => {
    const terms = [...(quoteDefaults.terms || [])];
    terms[idx] = { ...terms[idx], [key]: value };
    setQuoteDefaults({ ...quoteDefaults, terms });
  };

  if (loading) return <div className="pc-page"><div className="pc-card">Loading…</div></div>;

  return (
    <div className="pc-page">
      <div className="pc-header">
        <div>
          <h1>🏷️ Branding &amp; Quote Defaults</h1>
          <p className="text-muted">Controls the company header, logo, VAT number, and default terms printed on quotations.</p>
        </div>
        <button className="btn btn-primary" onClick={save} disabled={saving}>
          {saving ? 'Saving…' : 'Save'}
        </button>
      </div>

      <div className="pc-card" style={{ padding: '16px', maxWidth: 900 }}>
        <h3 style={{ marginTop: 0 }}>Company header</h3>
        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
          <Field label="Company name (English)">
            <input className="input" value={branding.companyNameEn || ''} onChange={(e) => setBranding({ ...branding, companyNameEn: e.target.value })} />
          </Field>
          <Field label="اسم الشركة (عربي)">
            <input className="input" value={branding.companyNameAr || ''} onChange={(e) => setBranding({ ...branding, companyNameAr: e.target.value })} dir="rtl" />
          </Field>
          <Field label="Subtitle (English)">
            <input className="input" value={branding.subtitleEn || ''} onChange={(e) => setBranding({ ...branding, subtitleEn: e.target.value })} />
          </Field>
          <Field label="سطر فرعي (عربي)">
            <input className="input" value={branding.subtitleAr || ''} onChange={(e) => setBranding({ ...branding, subtitleAr: e.target.value })} dir="rtl" />
          </Field>
          <Field label="VAT number">
            <input className="input" value={branding.vatNumber || ''} onChange={(e) => setBranding({ ...branding, vatNumber: e.target.value })} />
          </Field>
          <Field label="Logo path (public URL or /uploads/... path)">
            <input className="input" value={branding.logoPath || ''} onChange={(e) => setBranding({ ...branding, logoPath: e.target.value })} placeholder="/uploads/branding/logo.png" />
          </Field>
          <Field label="Footer (English)">
            <textarea className="input" rows={2} value={branding.footerEn || ''} onChange={(e) => setBranding({ ...branding, footerEn: e.target.value })} />
          </Field>
          <Field label="تذييل (عربي)">
            <textarea className="input" rows={2} value={branding.footerAr || ''} onChange={(e) => setBranding({ ...branding, footerAr: e.target.value })} dir="rtl" />
          </Field>
        </div>
      </div>

      <div className="pc-card" style={{ padding: '16px', maxWidth: 900, marginTop: 12 }}>
        <h3 style={{ marginTop: 0 }}>Quote defaults</h3>
        <div style={{ display: 'grid', gridTemplateColumns: '120px 1fr 1fr', gap: 12, alignItems: 'end' }}>
          <Field label="Tax %">
            <input className="input" type="number" step="0.1" min={0} max={100} value={quoteDefaults.taxPct ?? 15} onChange={(e) => setQuoteDefaults({ ...quoteDefaults, taxPct: Number(e.target.value) })} />
          </Field>
          <Field label="Delivery (English)">
            <input className="input" value={quoteDefaults.deliveryTermsEn || ''} onChange={(e) => setQuoteDefaults({ ...quoteDefaults, deliveryTermsEn: e.target.value })} />
          </Field>
          <Field label="التوصيل (عربي)">
            <input className="input" value={quoteDefaults.deliveryTermsAr || ''} onChange={(e) => setQuoteDefaults({ ...quoteDefaults, deliveryTermsAr: e.target.value })} dir="rtl" />
          </Field>
          <div />
          <Field label="Payment (English)">
            <input className="input" value={quoteDefaults.paymentTermsEn || ''} onChange={(e) => setQuoteDefaults({ ...quoteDefaults, paymentTermsEn: e.target.value })} />
          </Field>
          <Field label="طريقة الدفع (عربي)">
            <input className="input" value={quoteDefaults.paymentTermsAr || ''} onChange={(e) => setQuoteDefaults({ ...quoteDefaults, paymentTermsAr: e.target.value })} dir="rtl" />
          </Field>
          <div />
          <Field label="Warranty (English)">
            <input className="input" value={quoteDefaults.warrantyEn || ''} onChange={(e) => setQuoteDefaults({ ...quoteDefaults, warrantyEn: e.target.value })} />
          </Field>
          <Field label="الضمان (عربي)">
            <input className="input" value={quoteDefaults.warrantyAr || ''} onChange={(e) => setQuoteDefaults({ ...quoteDefaults, warrantyAr: e.target.value })} dir="rtl" />
          </Field>
          <div />
          <Field label="Offer validity (English)">
            <input className="input" value={quoteDefaults.offerValidityEn || ''} onChange={(e) => setQuoteDefaults({ ...quoteDefaults, offerValidityEn: e.target.value })} />
          </Field>
          <Field label="صلاحية العرض (عربي)">
            <input className="input" value={quoteDefaults.offerValidityAr || ''} onChange={(e) => setQuoteDefaults({ ...quoteDefaults, offerValidityAr: e.target.value })} dir="rtl" />
          </Field>
        </div>

        <div style={{ marginTop: 14 }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 6 }}>
            <strong>Numbered terms (printed at the bottom)</strong>
            <button type="button" className="btn btn-outline btn-sm" onClick={addTerm}>+ Add term</button>
          </div>
          {(quoteDefaults.terms || []).map((t, i) => (
            <div key={i} style={{ display: 'grid', gridTemplateColumns: '40px 1fr 1fr 40px', gap: 8, alignItems: 'center', marginBottom: 6 }}>
              <div className="text-muted" style={{ textAlign: 'center', fontWeight: 700 }}>/{i + 1}</div>
              <input className="input" placeholder="English" value={t.en || ''} onChange={(e) => setTerm(i, 'en', e.target.value)} />
              <input className="input" placeholder="عربي" value={t.ar || ''} onChange={(e) => setTerm(i, 'ar', e.target.value)} dir="rtl" />
              <button type="button" className="btn btn-ghost btn-sm" onClick={() => removeTerm(i)}>🗑️</button>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div>
      <label style={{ display: 'block', fontWeight: 600, fontSize: '0.75rem', color: 'var(--text-muted)', marginBottom: 3 }}>{label}</label>
      {children}
    </div>
  );
}
