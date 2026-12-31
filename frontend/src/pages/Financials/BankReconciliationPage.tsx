import React, { useEffect, useState, useRef } from 'react';
import toast from 'react-hot-toast';
import { FiUpload, FiRefreshCw, FiCheck, FiX } from 'react-icons/fi';
import { bankReconApi, BankStatement, BankStatementEntry, ReconSummary } from '../../api/bankRecon';
import { expensesApi, CashAccount } from '../../api/expenses';

export const BankReconciliationPage: React.FC = () => {
  const [accounts, setAccounts] = useState<CashAccount[]>([]);
  const [selectedAccountId, setSelectedAccountId] = useState<string>('');
  const [statements, setStatements] = useState<BankStatement[]>([]);
  const [selectedStatement, setSelectedStatement] = useState<BankStatement | null>(null);
  const [summary, setSummary] = useState<ReconSummary | null>(null);
  const [loading, setLoading] = useState(true);
  const [importing, setImporting] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);

  // Load bank accounts
  useEffect(() => {
    const loadAccounts = async () => {
      try {
        const data = await expensesApi.getCashAccounts();
        const bankAccounts = data.filter((a: CashAccount) => a.type === 'BANK');
        setAccounts(bankAccounts);
        if (bankAccounts.length > 0) {
          setSelectedAccountId(bankAccounts[0].id);
        }
      } catch (err: any) {
        toast.error('Failed to load bank accounts');
      }
    };
    loadAccounts();
  }, []);

  // Load statements when account changes
  useEffect(() => {
    if (selectedAccountId) {
      loadStatements();
    }
  }, [selectedAccountId]);

  const loadStatements = async () => {
    setLoading(true);
    try {
      const data = await bankReconApi.findAll(selectedAccountId || undefined);
      setStatements(data);
    } catch (err: any) {
      toast.error('Failed to load statements');
    } finally {
      setLoading(false);
    }
  };

  const handleImport = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file || !selectedAccountId) return;

    setImporting(true);
    try {
      const result = await bankReconApi.import(selectedAccountId, file);
      toast.success(`Imported ${result.totalEntries} entries. ${result.matched} auto-matched.`);
      loadStatements();
    } catch (err: any) {
      toast.error(err.response?.data?.message || 'Import failed');
    } finally {
      setImporting(false);
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  const viewStatement = async (stmt: BankStatement) => {
    try {
      const full = await bankReconApi.findOne(stmt.id);
      setSelectedStatement(full);
      const sum = await bankReconApi.summary(stmt.id);
      setSummary(sum);
    } catch (err: any) {
      toast.error('Failed to load statement details');
    }
  };

  const handleUnmatch = async (entryId: string) => {
    try {
      await bankReconApi.unmatch(entryId);
      toast.success('Entry unmatched');
      if (selectedStatement) viewStatement(selectedStatement);
    } catch (err: any) {
      toast.error('Failed to unmatch');
    }
  };

  const handleRerunAutoMatch = async () => {
    if (!selectedStatement) return;
    try {
      const result = await bankReconApi.rerunAutoMatch(selectedStatement.id);
      toast.success(`Auto-match complete: ${result.matched} matched, ${result.unmatched} remaining`);
      viewStatement(selectedStatement);
    } catch (err: any) {
      toast.error('Auto-match failed');
    }
  };

  const getStatusColor = (status: string) => {
    switch (status) {
      case 'MATCHED': return '#16a34a';
      case 'MANUAL': return '#ca8a04';
      case 'UNMATCHED': return '#dc2626';
      default: return undefined;
    }
  };

  const getStatusBg = (status: string) => {
    switch (status) {
      case 'MATCHED': return 'rgba(22, 163, 98, 0.1)';
      case 'MANUAL': return 'rgba(202, 138, 4, 0.1)';
      case 'UNMATCHED': return 'rgba(220, 38, 38, 0.05)';
      default: return undefined;
    }
  };

  return (
    <div className="expenses-page">
      <div className="page-header">
        <h1>Bank Reconciliation</h1>
        <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
          <select
            value={selectedAccountId}
            onChange={(e) => { setSelectedAccountId(e.target.value); setSelectedStatement(null); setSummary(null); }}
            style={{ padding: '6px 12px', borderRadius: 6, border: '1px solid var(--border-color)', background: 'var(--bg-secondary)', color: 'var(--text-primary)' }}
          >
            <option value="">All Bank Accounts</option>
            {accounts.map((a) => (
              <option key={a.id} value={a.id}>{a.name}</option>
            ))}
          </select>
          <input
            ref={fileInputRef}
            type="file"
            accept=".csv"
            style={{ display: 'none' }}
            onChange={handleImport}
          />
          <button
            className="btn-primary"
            onClick={() => fileInputRef.current?.click()}
            disabled={!selectedAccountId || importing}
          >
            <FiUpload /> {importing ? 'Importing...' : 'Import CSV'}
          </button>
        </div>
      </div>

      {/* Summary Cards */}
      {summary && (
        <div className="balance-cards" style={{ marginBottom: 16 }}>
          <div className="balance-card">
            <h3>Total Entries</h3>
            <div className="amount">{summary.total}</div>
          </div>
          <div className="balance-card">
            <h3>Matched</h3>
            <div className="amount" style={{ color: '#16a34a' }}>{summary.matched}</div>
          </div>
          <div className="balance-card">
            <h3>Unmatched</h3>
            <div className="amount" style={{ color: '#dc2626' }}>{summary.unmatched}</div>
          </div>
          <div className="balance-card">
            <h3>Status</h3>
            <div className="amount" style={{ color: summary.reconciled ? '#16a34a' : '#ca8a04', fontSize: 16 }}>
              {summary.reconciled ? '✓ Reconciled' : 'Pending'}
            </div>
          </div>
        </div>
      )}

      {loading ? (
        <div className="empty-state">Loading...</div>
      ) : !selectedStatement ? (
        /* Statements List */
        statements.length === 0 ? (
          <div className="empty-state">
            No bank statements imported yet. Select a bank account and import a CSV file.
          </div>
        ) : (
          <div className="table-container">
            <table className="data-table">
              <thead>
                <tr>
                  <th>File Name</th>
                  <th>Statement Date</th>
                  <th>Imported At</th>
                  <th>Entries</th>
                  <th>Matched</th>
                  <th>Unmatched</th>
                  <th>Actions</th>
                </tr>
              </thead>
              <tbody>
                {statements.map((stmt) => {
                  const matched = stmt.entries.filter(e => e.matchStatus === 'MATCHED' || e.matchStatus === 'MANUAL').length;
                  const unmatched = stmt.entries.length - matched;
                  return (
                    <tr key={stmt.id}>
                      <td>{stmt.fileName || '—'}</td>
                      <td>{new Date(stmt.statementDate).toLocaleDateString()}</td>
                      <td>{new Date(stmt.importedAt).toLocaleString()}</td>
                      <td>{stmt.entries.length}</td>
                      <td style={{ color: '#16a34a' }}>{matched}</td>
                      <td style={{ color: unmatched > 0 ? '#dc2626' : '#16a34a' }}>{unmatched}</td>
                      <td>
                        <button className="btn-sm" onClick={() => viewStatement(stmt)}>View</button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )
      ) : (
        /* Statement Detail */
        <div>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 }}>
            <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
              <button className="btn-sm" onClick={() => { setSelectedStatement(null); setSummary(null); }}>← Back</button>
              <strong>{selectedStatement.fileName || 'Statement'}</strong>
              <span style={{ color: 'var(--text-muted)', fontSize: 13 }}>
                ({new Date(selectedStatement.statementDate).toLocaleDateString()})
              </span>
            </div>
            <button className="btn-sm" onClick={handleRerunAutoMatch}>
              <FiRefreshCw /> Re-run Auto Match
            </button>
          </div>

          <div className="table-container">
            <table className="data-table">
              <thead>
                <tr>
                  <th>Date</th>
                  <th>Reference</th>
                  <th>Description</th>
                  <th>Debit (SAR)</th>
                  <th>Credit (SAR)</th>
                  <th>Balance</th>
                  <th>Status</th>
                  <th>Actions</th>
                </tr>
              </thead>
              <tbody>
                {selectedStatement.entries.map((entry) => (
                  <tr key={entry.id} style={{ backgroundColor: getStatusBg(entry.matchStatus) }}>
                    <td>{new Date(entry.transactionDate).toLocaleDateString()}</td>
                    <td>{entry.reference || '—'}</td>
                    <td>{entry.description}</td>
                    <td style={{ color: entry.debit > 0 ? '#dc2626' : undefined }}>
                      {entry.debit > 0 ? entry.debit.toFixed(2) : '—'}
                    </td>
                    <td style={{ color: entry.credit > 0 ? '#16a34a' : undefined }}>
                      {entry.credit > 0 ? entry.credit.toFixed(2) : '—'}
                    </td>
                    <td>{entry.balance != null ? entry.balance.toFixed(2) : '—'}</td>
                    <td>
                      <span style={{
                        color: getStatusColor(entry.matchStatus),
                        fontWeight: 600,
                        fontSize: 12,
                        padding: '2px 8px',
                        borderRadius: 4,
                        background: getStatusBg(entry.matchStatus),
                      }}>
                        {entry.matchStatus}
                      </span>
                    </td>
                    <td>
                      {(entry.matchStatus === 'MATCHED' || entry.matchStatus === 'MANUAL') && (
                        <button
                          className="btn-sm"
                          onClick={() => handleUnmatch(entry.id)}
                          title="Unmatch"
                          style={{ color: '#dc2626', padding: '2px 6px' }}
                        >
                          <FiX />
                        </button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
};

export default BankReconciliationPage;
