import React, { useEffect, useState } from 'react';
import toast from 'react-hot-toast';
import QRCode from 'react-qr-code';
import { zatcaApi, ZatcaConfig, ZatcaInvoice } from '../../api/zatca';
import { financialsApi, SalesInvoice } from '../../api/financials';
import './FinancialStyles.css';

const STATUS_COLORS: Record<string, string> = {
  PENDING: '#f59e0b',
  REPORTED: '#22c55e',
  CLEARED: '#3b82f6',
  REJECTED: '#ef4444',
};

export const ZatcaInvoicesPage: React.FC = () => {
  const [zatcaInvoices, setZatcaInvoices] = useState<ZatcaInvoice[]>([]);
  const [salesInvoices, setSalesInvoices] = useState<SalesInvoice[]>([]);
  const [config, setConfig] = useState<ZatcaConfig | null>(null);
  const [loading, setLoading] = useState(true);
  const [generating, setGenerating] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState<string | null>(null);
  const [selectedInvoice, setSelectedInvoice] = useState<ZatcaInvoice | null>(null);
  const [filterStatus, setFilterStatus] = useState<string>('');

  const fetchData = async () => {
    try {
      const [zatca, sales, zatcaConfig] = await Promise.all([
        zatcaApi.findAll(filterStatus || undefined),
        financialsApi.getInvoices(),
        zatcaApi.getConfig(),
      ]);
      setConfig(zatcaConfig);
      setZatcaInvoices(zatca);
      setSalesInvoices(sales);
    } catch (err) {
      console.error(err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchData();
  }, [filterStatus]);

  const handleGenerate = async (salesInvoiceId: string) => {
    setGenerating(salesInvoiceId);
    try {
      await zatcaApi.generate(salesInvoiceId);
      toast.success('ZATCA e-invoice generated');
      fetchData();
    } catch (err: any) {
      toast.error(err.response?.data?.message || 'Generation failed');
    } finally {
      setGenerating(null);
    }
  };

  const handleSubmit = async (zatcaInvoiceId: string) => {
    setSubmitting(zatcaInvoiceId);
    try {
      const submitted = await zatcaApi.submit(zatcaInvoiceId);
      if (submitted.status === 'REJECTED') {
        toast.error('ZATCA rejected the e-invoice. See its details, correct the data and generate a new one.');
      } else if (submitted.status === 'CLEARED' && !submitted.clearedXml) {
        toast.error('ZATCA cleared the e-invoice, but did not return it. Submit it again to get it.');
      } else {
        toast.success(submitted.status === 'CLEARED' ? 'Cleared by ZATCA' : 'Reported to ZATCA');
      }
    } catch (err: any) {
      toast.error(err.response?.data?.message || 'Submission failed');
    } finally {
      fetchData(); // a failed attempt is stored too
      setSubmitting(null);
    }
  };

  // Posted invoices without an issued e-invoice. A rejected one is replaced by a new one.
  const postedWithoutZatca = salesInvoices.filter(
    (si) =>
      si.status !== 'DRAFT' &&
      si.status !== 'VOID' &&
      !zatcaInvoices.find(
        (z) =>
          z.salesInvoiceId === si.id &&
          z.status !== 'REJECTED' &&
          z.environment === config?.environment,
      ),
  );

  if (loading) {
    return (
      <div className="fin-page">
        <div className="fin-card">Loading…</div>
      </div>
    );
  }

  return (
    <div className="fin-page">
      <div className="fin-header">
        <div>
          <h1>🇸🇦 ZATCA E-Invoicing</h1>
          <p className="text-muted">
            Generate and submit ZATCA Phase 2 compliant e-invoices. Each invoice gets a UUID, SHA-256 hash, and TLV QR code.
          </p>
        </div>
      </div>

      {/* Pending generation section */}
      {postedWithoutZatca.length > 0 && (
        <div className="fin-card" style={{ marginBottom: 16 }}>
          <h3 style={{ marginTop: 0 }}>⚡ Invoices Pending ZATCA Generation</h3>
          <table className="fin-table">
            <thead>
              <tr>
                <th>Invoice #</th>
                <th>Customer</th>
                <th>Total (SAR)</th>
                <th>Status</th>
                <th>Action</th>
              </tr>
            </thead>
            <tbody>
              {postedWithoutZatca.map((si) => (
                <tr key={si.id}>
                  <td>{si.invoiceNo}</td>
                  <td>{si.customerName || '—'}</td>
                  <td>{si.totalAmount?.toFixed(2)}</td>
                  <td>
                    <span className="fin-badge" style={{ background: '#3b82f6' }}>
                      {si.status}
                    </span>
                  </td>
                  <td>
                    <button
                      className="btn btn-primary btn-sm"
                      onClick={() => handleGenerate(si.id)}
                      disabled={generating === si.id}
                    >
                      {generating === si.id ? 'Generating…' : 'Generate E-Invoice'}
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {/* ZATCA Invoices list */}
      <div className="fin-card">
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 }}>
          <h3 style={{ margin: 0 }}>Generated E-Invoices</h3>
          <select
            className="input"
            style={{ width: 160 }}
            value={filterStatus}
            onChange={(e) => setFilterStatus(e.target.value)}
          >
            <option value="">All Statuses</option>
            <option value="PENDING">Pending</option>
            <option value="REPORTED">Reported</option>
            <option value="CLEARED">Cleared</option>
            <option value="REJECTED">Rejected</option>
          </select>
        </div>

        {zatcaInvoices.length === 0 ? (
          <p className="text-muted">No ZATCA e-invoices generated yet.</p>
        ) : (
          <table className="fin-table">
            <thead>
              <tr>
                <th>UUID</th>
                <th>Invoice Hash</th>
                <th>Status</th>
                <th>Created</th>
                <th>Actions</th>
              </tr>
            </thead>
            <tbody>
              {zatcaInvoices.map((zi) => (
                <tr key={zi.id}>
                  <td style={{ fontFamily: 'monospace', fontSize: '0.75rem' }}>
                    {zi.uuid.slice(0, 8)}…
                  </td>
                  <td style={{ fontFamily: 'monospace', fontSize: '0.75rem' }}>
                    {zi.invoiceHash.slice(0, 16)}…
                  </td>
                  <td>
                    <span
                      className="fin-badge"
                      style={{ background: STATUS_COLORS[zi.status] || '#6b7280' }}
                    >
                      {zi.status}
                    </span>
                  </td>
                  <td>{new Date(zi.createdAt).toLocaleDateString()}</td>
                  <td style={{ display: 'flex', gap: 6 }}>
                    {(zi.status === 'PENDING' || (zi.status === 'CLEARED' && !zi.clearedXml)) && (
                      <button
                        className="btn btn-outline btn-sm"
                        onClick={() => handleSubmit(zi.id)}
                        disabled={submitting === zi.id}
                      >
                        {submitting === zi.id ? 'Submitting…' : 'Submit'}
                      </button>
                    )}
                    <button
                      className="btn btn-ghost btn-sm"
                      onClick={() => setSelectedInvoice(zi)}
                    >
                      View
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>

      {/* Detail Modal */}
      {selectedInvoice && (
        <div
          style={{
            position: 'fixed',
            inset: 0,
            zIndex: 9999,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            background: 'rgba(0,0,0,0.6)',
            backdropFilter: 'blur(4px)',
          }}
          onClick={() => setSelectedInvoice(null)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            style={{
              background: 'var(--bg-secondary)',
              border: '1px solid var(--border-color)',
              borderRadius: '16px',
              padding: '1.5rem',
              maxWidth: '700px',
              width: '90%',
              maxHeight: '80vh',
              overflow: 'auto',
            }}
          >
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <h2 style={{ margin: 0 }}>E-Invoice Details</h2>
              <button
                className="btn btn-ghost btn-sm"
                onClick={() => setSelectedInvoice(null)}
              >
                ✕
              </button>
            </div>

            <div style={{ marginTop: 16, display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
              <DetailField label="UUID" value={selectedInvoice.uuid} mono />
              <DetailField label="Status" value={selectedInvoice.status} />
              <DetailField label="Invoice Hash" value={selectedInvoice.invoiceHash} mono />
              <DetailField label="Previous Hash" value={selectedInvoice.previousHash} mono />
              <DetailField
                label="Created"
                value={new Date(selectedInvoice.createdAt).toLocaleString()}
              />
              {selectedInvoice.submittedAt && (
                <DetailField
                  label="Submitted"
                  value={new Date(selectedInvoice.submittedAt).toLocaleString()}
                />
              )}
            </div>

            <div style={{ marginTop: 16 }}>
              <label style={{ fontWeight: 600, fontSize: '0.8rem', color: 'var(--text-muted)' }}>
                QR Code (Base64 TLV)
              </label>
              <div
                style={{
                  marginTop: 8,
                  display: 'flex',
                  alignItems: 'center',
                  gap: 16,
                }}
              >
                {/* Drawn here: the code holds invoice data. The signed ones are long, so keep it large. */}
                <div style={{ background: '#fff', padding: 12, borderRadius: 8, flexShrink: 0 }}>
                  <QRCode value={selectedInvoice.qrCode} size={220} title="ZATCA QR Code" />
                </div>
                <code
                  style={{
                    fontSize: '0.65rem',
                    wordBreak: 'break-all',
                    background: 'var(--bg-secondary)',
                    padding: 8,
                    borderRadius: 6,
                    flex: 1,
                    maxHeight: 100,
                    overflow: 'auto',
                  }}
                >
                  {selectedInvoice.qrCode}
                </code>
              </div>
            </div>

            {selectedInvoice.zatcaResponse && (
              <div style={{ marginTop: 16 }}>
                <label style={{ fontWeight: 600, fontSize: '0.8rem', color: 'var(--text-muted)' }}>
                  ZATCA Response
                </label>
                <pre
                  style={{
                    fontSize: '0.7rem',
                    background: 'var(--bg-secondary)',
                    padding: 10,
                    borderRadius: 6,
                    overflow: 'auto',
                    maxHeight: 150,
                  }}
                >
                  {JSON.stringify(selectedInvoice.zatcaResponse, null, 2)}
                </pre>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
};

function DetailField({ label, value, mono }: { label: string; value: string; mono?: boolean }) {
  return (
    <div>
      <label style={{ display: 'block', fontWeight: 600, fontSize: '0.7rem', color: 'var(--text-muted)', marginBottom: 2 }}>
        {label}
      </label>
      <div
        style={{
          fontSize: '0.8rem',
          fontFamily: mono ? 'monospace' : 'inherit',
          wordBreak: 'break-all',
          background: 'var(--bg-hover)',
          padding: '4px 8px',
          borderRadius: 4,
        }}
      >
        {value}
      </div>
    </div>
  );
}

export default ZatcaInvoicesPage;
