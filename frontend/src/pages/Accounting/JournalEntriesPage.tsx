import React, { useEffect, useState } from 'react';
import { accountingApi, JournalEntry, AccountingAccount } from '../../api/accounting';
import { FiPlus, FiFileText } from 'react-icons/fi';
import { useRuntimeSettingsStore } from '../../store/runtimeSettingsStore';
import './AccountingStyles.css';

export const JournalEntriesPage: React.FC = () => {
  const [entries, setEntries] = useState<JournalEntry[]>([]);
  const [loading, setLoading] = useState(true);
  const [showModal, setShowModal] = useState(false);
  const [accounts, setAccounts] = useState<AccountingAccount[]>([]);
  const { settings } = useRuntimeSettingsStore();
  const currency = settings.regional.currency;
  const [formData, setFormData] = useState({
    reference: '',
    postingDate: new Date().toISOString().split('T')[0],
    description: '',
    sourceType: 'MANUAL',
    lines: [
      { accountId: '', debit: 0, credit: 0 },
      { accountId: '', debit: 0, credit: 0 }
    ]
  });

  const fetchEntries = async () => {
    try {
      const data = await accountingApi.getJournalEntries();
      setEntries(data);
    } catch (err) {
      console.error(err);
    } finally {
      setLoading(false);
    }
  };

  const loadAccounts = async () => {
    try {
      const data = await accountingApi.getAccounts();
      setAccounts(data.filter((a: any) => a.isActive));
    } catch (err) {
      console.error(err);
    }
  };

  useEffect(() => {
    fetchEntries();
    loadAccounts();
  }, []);

  const handleAddLine = () => {
    setFormData({
      ...formData,
      lines: [...formData.lines, { accountId: '', debit: 0, credit: 0 }]
    });
  };

  const handleLineChange = (index: number, field: string, value: string | number) => {
    const newLines = [...formData.lines];
    newLines[index] = { ...newLines[index], [field]: value };
    // Auto-clear opposite field to prevent both debit and credit on same line
    if (field === 'debit' && Number(value) > 0) newLines[index].credit = 0;
    if (field === 'credit' && Number(value) > 0) newLines[index].debit = 0;
    setFormData({ ...formData, lines: newLines });
  };

  const handleRemoveLine = (index: number) => {
    const newLines = formData.lines.filter((_, i) => i !== index);
    setFormData({ ...formData, lines: newLines });
  };

  const totalDebits = formData.lines.reduce((sum, line) => sum + Number(line.debit || 0), 0);
  const totalCredits = formData.lines.reduce((sum, line) => sum + Number(line.credit || 0), 0);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (Math.abs(totalDebits - totalCredits) > 0.001) {
      alert('Debits must equal Credits');
      return;
    }
    try {
      await accountingApi.createJournalEntry({
        ...formData,
        postingDate: new Date(formData.postingDate).toISOString(),
        lines: formData.lines.filter(l => l.accountId && (Number(l.debit) > 0 || Number(l.credit) > 0)).map(l => ({
          accountId: l.accountId,
          debit: Number(l.debit),
          credit: Number(l.credit)
        }))
      });
      setShowModal(false);
      fetchEntries();
      setFormData({
        reference: '', postingDate: new Date().toISOString().split('T')[0],
        description: '', sourceType: 'MANUAL',
        lines: [{ accountId: '', debit: 0, credit: 0 }, { accountId: '', debit: 0, credit: 0 }]
      });
    } catch (err) {
      alert('Failed to save manual journal');
    }
  };

  if (loading) return <div className="loading-state">Loading journals...</div>;

  return (
    <div className="accounting-page glass-panel">
      <div className="page-header">
        <div>
          <h1 className="page-title">Journal Entries</h1>
          <p className="page-subtitle">Double-entry accounting records</p>
        </div>
        <button className="btn btn-primary" onClick={() => setShowModal(true)}><FiPlus /> New Manual Journal</button>
      </div>

      <div className="journal-list">
        {entries.map(je => (
          <div key={je.id} className="journal-card">
            <div className="je-header">
              <div className="je-title-group">
                <FiFileText className="je-icon" />
                <div>
                  <h4>{je.reference || `JE-${je.id.substring(0,8)}`}</h4>
                  <span className="je-date">{new Date(je.postingDate).toLocaleDateString()}</span>
                </div>
              </div>
              <div className="je-status">
                <span className="badge badge-neutral">{je.sourceType}</span>
                <span className={`badge ${je.status === 'POSTED' ? 'badge-success' : 'badge-error'}`}>{je.status}</span>
              </div>
            </div>
            
            {je.description && <p className="je-desc">{je.description}</p>}
            
            <table className="je-lines-table">
              <thead>
                <tr>
                  <th>Account</th>
                  <th className="text-right">Debit ({currency})</th>
                  <th className="text-right">Credit ({currency})</th>
                </tr>
              </thead>
              <tbody>
                {je.lines.map(line => (
                  <tr key={line.id}>
                    <td>
                      <span className="font-mono text-sm">{line.account?.code}</span> {line.account?.name}
                    </td>
                    <td className="text-right font-mono">{line.debit > 0 ? line.debit.toFixed(2) : '-'}</td>
                    <td className="text-right font-mono">{line.credit > 0 ? line.credit.toFixed(2) : '-'}</td>
                  </tr>
                ))}
              </tbody>
              <tfoot>
                <tr>
                  <td className="text-right font-bold">Total</td>
                  <td className="text-right font-bold font-mono">
                    {je.lines.reduce((sum, l) => sum + l.debit, 0).toFixed(2)}
                  </td>
                  <td className="text-right font-bold font-mono">
                    {je.lines.reduce((sum, l) => sum + l.credit, 0).toFixed(2)}
                  </td>
                </tr>
              </tfoot>
            </table>
          </div>
        ))}
        {entries.length === 0 && (
          <div className="empty-state">No journal entries found.</div>
        )}
      </div>

      {showModal && (
        <div className="modal-overlay" onClick={() => setShowModal(false)}>
          <div className="modal-content" onClick={e => e.stopPropagation()} style={{ maxWidth: '800px' }}>
            <div className="modal-header">
              <h2>New Manual Journal</h2>
              <button className="icon-btn" onClick={() => setShowModal(false)}>✕</button>
            </div>
            <form onSubmit={handleSubmit} className="modal-form">
              <div className="form-row">
                <div className="form-group">
                  <label>Reference</label>
                  <input type="text" className="form-control" value={formData.reference} onChange={e => setFormData({...formData, reference: e.target.value})} placeholder="e.g. ADJ-001" />
                </div>
                <div className="form-group">
                  <label>Posting Date</label>
                  <input type="date" className="form-control" required value={formData.postingDate} onChange={e => setFormData({...formData, postingDate: e.target.value})} />
                </div>
              </div>
              <div className="form-group">
                <label>Description</label>
                <input type="text" className="form-control" value={formData.description} onChange={e => setFormData({...formData, description: e.target.value})} placeholder="Reason for manual journal" />
              </div>

              <div className="je-lines-editor" style={{ marginTop: '24px' }}>
                <h3 style={{ marginBottom: '12px', fontSize: '1rem' }}>Journal Lines</h3>
                <table className="je-lines-table" style={{ width: '100%', marginBottom: '16px' }}>
                  <thead>
                    <tr>
                      <th>Account</th>
                      <th>Debit ({currency})</th>
                      <th>Credit ({currency})</th>
                      <th></th>
                    </tr>
                  </thead>
                  <tbody>
                    {formData.lines.map((line, idx) => (
                      <tr key={idx}>
                        <td>
                          <select className="form-control" value={line.accountId} onChange={e => handleLineChange(idx, 'accountId', e.target.value)} required>
                            <option value="">Select Account...</option>
                            {accounts.map(acc => (
                              <option key={acc.id} value={acc.id}>{acc.code} - {acc.name}</option>
                            ))}
                          </select>
                        </td>
                        <td>
                          <input type="number" min="0" step="0.01" className="form-control text-right" value={line.debit || ''} onChange={e => handleLineChange(idx, 'debit', e.target.value)} placeholder="0.00" disabled={Number(line.credit) > 0} />
                        </td>
                        <td>
                          <input type="number" min="0" step="0.01" className="form-control text-right" value={line.credit || ''} onChange={e => handleLineChange(idx, 'credit', e.target.value)} placeholder="0.00" disabled={Number(line.debit) > 0} />
                        </td>
                        <td>
                          <button type="button" className="btn-ghost text-danger" onClick={() => handleRemoveLine(idx)}>✕</button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                  <tfoot>
                    <tr>
                      <td className="text-right font-bold" style={{ padding: '12px' }}>Totals:</td>
                      <td className={`text-right font-bold font-mono ${Math.abs(totalDebits - totalCredits) > 0.001 ? 'text-danger' : 'text-success'}`} style={{ padding: '12px' }}>
                        {totalDebits.toFixed(2)}
                      </td>
                      <td className={`text-right font-bold font-mono ${Math.abs(totalDebits - totalCredits) > 0.001 ? 'text-danger' : 'text-success'}`} style={{ padding: '12px' }}>
                        {totalCredits.toFixed(2)}
                      </td>
                      <td></td>
                    </tr>
                  </tfoot>
                </table>
                <button type="button" className="btn btn-outline btn-sm" onClick={handleAddLine}><FiPlus /> Add Line</button>
              </div>

              <div className="modal-footer" style={{ marginTop: '32px' }}>
                <button type="button" className="btn btn-outline" onClick={() => setShowModal(false)}>Cancel</button>
                <button type="submit" className="btn btn-primary" disabled={Math.abs(totalDebits - totalCredits) > 0.001 || totalDebits === 0}>Post Journal Entry</button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
