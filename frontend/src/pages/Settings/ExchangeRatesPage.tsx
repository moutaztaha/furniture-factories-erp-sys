import { useState, useEffect } from 'react';
import { currencyApi, ExchangeRate, ConversionResult } from '../../api/currency';
import toast from 'react-hot-toast';

export function ExchangeRatesPage() {
  const [rates, setRates] = useState<ExchangeRate[]>([]);
  const [loading, setLoading] = useState(true);
  const [showAdd, setShowAdd] = useState(false);
  const [saving, setSaving] = useState(false);
  const [filterCurrency, setFilterCurrency] = useState('');

  // Add form
  const [form, setForm] = useState({
    fromCurrency: 'USD',
    toCurrency: 'SAR',
    rate: '',
    effectiveDate: new Date().toISOString().slice(0, 10),
  });

  // Converter
  const [convertForm, setConvertForm] = useState({ from: 'USD', to: 'SAR', amount: '1000', date: '' });
  const [convResult, setConvResult] = useState<ConversionResult | null>(null);

  useEffect(() => { loadRates(); }, [filterCurrency]);

  const loadRates = async () => {
    try {
      const data = await currencyApi.getRates(filterCurrency || undefined);
      setRates(data);
    } catch { toast.error('Failed to load rates'); }
    setLoading(false);
  };

  const handleAdd = async () => {
    if (!form.rate || !form.fromCurrency) { toast.error('Fill all fields'); return; }
    setSaving(true);
    try {
      await currencyApi.createRate({
        fromCurrency: form.fromCurrency,
        toCurrency: form.toCurrency,
        rate: parseFloat(form.rate),
        effectiveDate: form.effectiveDate,
      });
      toast.success('Rate added');
      setShowAdd(false);
      setForm({ fromCurrency: 'USD', toCurrency: 'SAR', rate: '', effectiveDate: new Date().toISOString().slice(0, 10) });
      loadRates();
    } catch (e: any) { toast.error(e?.response?.data?.message || 'Failed'); }
    setSaving(false);
  };

  const handleDelete = async (id: string) => {
    if (!confirm('Delete this rate?')) return;
    try {
      await currencyApi.deleteRate(id);
      toast.success('Deleted');
      loadRates();
    } catch { toast.error('Failed to delete'); }
  };

  const handleConvert = async () => {
    try {
      const result = await currencyApi.convert(
        convertForm.from,
        convertForm.to,
        parseFloat(convertForm.amount),
        convertForm.date || undefined,
      );
      setConvResult(result);
    } catch (e: any) { toast.error(e?.response?.data?.message || 'Conversion failed'); }
  };

  if (loading) return <div className="page-loader">Loading...</div>;

  return (
    <div className="page-container">
      <div className="page-header">
        <h1>Exchange Rates</h1>
        <button className="btn btn-primary" onClick={() => setShowAdd(true)}>+ Add Rate</button>
      </div>

      {/* Currency Converter Widget */}
      <div className="glass-card" style={{ padding: '1.5rem', marginBottom: '1.5rem' }}>
        <h3 style={{ marginTop: 0 }}>Currency Converter</h3>
        <div style={{ display: 'flex', gap: '0.75rem', flexWrap: 'wrap', alignItems: 'flex-end' }}>
          <div>
            <label style={{ fontSize: '0.8rem', color: 'var(--text-muted)' }}>From</label>
            <input className="input" value={convertForm.from} onChange={e => setConvertForm({ ...convertForm, from: e.target.value })} style={{ width: '80px' }} />
          </div>
          <div>
            <label style={{ fontSize: '0.8rem', color: 'var(--text-muted)' }}>To</label>
            <input className="input" value={convertForm.to} onChange={e => setConvertForm({ ...convertForm, to: e.target.value })} style={{ width: '80px' }} />
          </div>
          <div>
            <label style={{ fontSize: '0.8rem', color: 'var(--text-muted)' }}>Amount</label>
            <input className="input" type="number" value={convertForm.amount} onChange={e => setConvertForm({ ...convertForm, amount: e.target.value })} style={{ width: '120px' }} />
          </div>
          <div>
            <label style={{ fontSize: '0.8rem', color: 'var(--text-muted)' }}>Date (optional)</label>
            <input className="input" type="date" value={convertForm.date} onChange={e => setConvertForm({ ...convertForm, date: e.target.value })} />
          </div>
          <button className="btn btn-primary" onClick={handleConvert}>Convert</button>
        </div>
        {convResult && (
          <div style={{ marginTop: '1rem', padding: '1rem', background: 'rgba(34,197,94,0.1)', borderRadius: '8px' }}>
            <strong>{convResult.amount.toLocaleString()} {convResult.from}</strong> = <strong>{convResult.converted.toLocaleString()} {convResult.to}</strong>
            <span style={{ marginLeft: '1rem', color: 'var(--text-muted)', fontSize: '0.85rem' }}>Rate: {convResult.rate} (as of {convResult.date})</span>
          </div>
        )}
      </div>

      {/* Filter */}
      <div style={{ marginBottom: '1rem', display: 'flex', gap: '0.5rem', alignItems: 'center' }}>
        <label style={{ fontSize: '0.85rem' }}>Filter by currency:</label>
        <input className="input" placeholder="e.g. USD" value={filterCurrency} onChange={e => setFilterCurrency(e.target.value.toUpperCase())} style={{ width: '100px' }} />
      </div>

      {/* Rates Table */}
      <div className="glass-card" style={{ overflowX: 'auto' }}>
        <table className="data-table">
          <thead>
            <tr>
              <th>From</th>
              <th>To</th>
              <th>Rate</th>
              <th>Effective Date</th>
              <th>Source</th>
              <th>Actions</th>
            </tr>
          </thead>
          <tbody>
            {rates.map(r => (
              <tr key={r.id}>
                <td>{r.fromCurrency}</td>
                <td>{r.toCurrency}</td>
                <td>{r.rate}</td>
                <td>{new Date(r.effectiveDate).toLocaleDateString()}</td>
                <td>{r.source}</td>
                <td>
                  <button className="btn btn-sm" style={{ color: '#ef4444' }} onClick={() => handleDelete(r.id)}>Delete</button>
                </td>
              </tr>
            ))}
            {rates.length === 0 && <tr><td colSpan={6} style={{ textAlign: 'center', color: 'var(--text-muted)' }}>No rates found</td></tr>}
          </tbody>
        </table>
      </div>

      {/* Add Modal */}
      {showAdd && (
        <div className="modal-overlay" onClick={() => setShowAdd(false)}>
          <div className="modal-content" onClick={e => e.stopPropagation()} style={{ maxWidth: '400px' }}>
            <h2>Add Exchange Rate</h2>
            <div style={{ display: 'flex', flexDirection: 'column', gap: '0.75rem' }}>
              <div>
                <label style={{ fontSize: '0.85rem' }}>From Currency</label>
                <input className="input" value={form.fromCurrency} onChange={e => setForm({ ...form, fromCurrency: e.target.value.toUpperCase() })} placeholder="USD" />
              </div>
              <div>
                <label style={{ fontSize: '0.85rem' }}>To Currency</label>
                <input className="input" value={form.toCurrency} onChange={e => setForm({ ...form, toCurrency: e.target.value.toUpperCase() })} placeholder="SAR" />
              </div>
              <div>
                <label style={{ fontSize: '0.85rem' }}>Rate</label>
                <input className="input" type="number" step="0.0001" value={form.rate} onChange={e => setForm({ ...form, rate: e.target.value })} placeholder="3.75" />
              </div>
              <div>
                <label style={{ fontSize: '0.85rem' }}>Effective Date</label>
                <input className="input" type="date" value={form.effectiveDate} onChange={e => setForm({ ...form, effectiveDate: e.target.value })} />
              </div>
            </div>
            <div style={{ display: 'flex', gap: '1rem', marginTop: '1.5rem', justifyContent: 'flex-end' }}>
              <button className="btn" onClick={() => setShowAdd(false)}>Cancel</button>
              <button className="btn btn-primary" onClick={handleAdd} disabled={saving}>{saving ? 'Saving...' : 'Add'}</button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
