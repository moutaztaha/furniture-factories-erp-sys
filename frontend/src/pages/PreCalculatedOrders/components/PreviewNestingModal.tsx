import React, { useState, useEffect } from 'react';
import { SheetLayoutViewer } from '../../../components/Cutting/SheetLayoutViewer';
import '../PCOStyles.css';

interface PreviewNestingModalProps {
  orderId: string;
  onClose: () => void;
  onLoad: () => Promise<{ layouts: any[]; materialPools: any[]; summary: { totalSheets: number; totalParts: number; totalCost: number; avgWastePct: number } }>;
  onPin: () => Promise<void>;
  loading: boolean;
  data: { layouts: any[]; materialPools: any[]; summary: { totalSheets: number; totalParts: number; totalCost: number; avgWastePct: number } } | null;
  pinning: boolean;
}

export function PreviewNestingModal({
  orderId,
  onClose,
  onLoad,
  onPin,
  loading,
  data,
  pinning
}: PreviewNestingModalProps) {
  const [colorBy, setColorBy] = useState<'partCategory' | 'configuredItemCode' | 'partId'>('partCategory');
  const [snapshot, setSnapshot] = useState<typeof data | null>(null);

  useEffect(() => {
    if (!data && !loading) {
      onLoad();
    }
  }, [data, loading, onLoad]);

  const handleSnapshot = () => {
    if (data) {
      setSnapshot(data);
    }
  };

  const handleClearSnapshot = () => {
    setSnapshot(null);
  };

  const formatDiff = (current: number, snap: number, reverseColors = false) => {
    const diff = current - snap;
    if (diff === 0) return null;
    const isBetter = diff < 0;
    const colorClass = reverseColors ? 
      (isBetter ? 'var(--danger)' : 'var(--success)') : 
      (isBetter ? 'var(--success)' : 'var(--danger)');
    return (
      <span style={{ color: colorClass, marginLeft: '4px', fontSize: '0.9em', fontWeight: 'bold' }}>
        ({diff > 0 ? '+' : ''}{typeof diff === 'number' && diff % 1 !== 0 ? diff.toFixed(2) : diff})
      </span>
    );
  };

  return (
    <div className="pco-modal-backdrop" style={{ 
      position: 'fixed', top: 0, left: 0, right: 0, bottom: 0, 
      backgroundColor: 'rgba(0,0,0,0.5)', backdropFilter: 'blur(4px)',
      display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 1000 
    }}>
      <div className="pco-modal-container glass-card" style={{ 
        width: '95vw', maxHeight: '92vh', display: 'flex', flexDirection: 'column',
        backgroundColor: 'var(--bg-card)', borderRadius: '8px', overflow: 'hidden'
      }}>
        <div className="pco-modal-header" style={{
          padding: '16px', borderBottom: '1px solid var(--border-color)',
          display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '16px'
        }}>
          <h2 style={{ margin: 0, fontSize: '1.25rem', color: 'var(--text-primary)' }}>Sheet Layout Preview</h2>
          
          {data && (
            <div style={{ display: 'flex', gap: '16px', fontSize: '0.9rem', color: 'var(--text-secondary)' }}>
              <div>
                Sheets: <strong>{data.summary.totalSheets}</strong>
                {snapshot && formatDiff(data.summary.totalSheets, snapshot.summary.totalSheets)}
              </div>
              <div>
                Parts: <strong>{data.summary.totalParts}</strong>
                {snapshot && formatDiff(data.summary.totalParts, snapshot.summary.totalParts, true)}
              </div>
              <div>
                Cost: <strong>${data.summary.totalCost.toFixed(2)}</strong>
                {snapshot && formatDiff(data.summary.totalCost, snapshot.summary.totalCost)}
              </div>
              <div>
                Waste: <strong>{data.summary.avgWastePct.toFixed(1)}%</strong>
                {snapshot && formatDiff(data.summary.avgWastePct, snapshot.summary.avgWastePct)}
              </div>
            </div>
          )}

          <div style={{ display: 'flex', gap: '8px', alignItems: 'center' }}>
            <select 
              className="select btn-sm" 
              value={colorBy} 
              onChange={e => setColorBy(e.target.value as any)}
            >
              <option value="partCategory">By Category</option>
              <option value="configuredItemCode">By Cabinet</option>
              <option value="partId">By Part</option>
            </select>

            <button className="btn btn-ghost btn-sm" onClick={handleSnapshot} title="Take Snapshot">
              📷
            </button>
            {snapshot && (
              <button className="btn btn-ghost btn-sm" onClick={handleClearSnapshot} title="Clear Snapshot">
                🗑️
              </button>
            )}
            <button className="btn btn-ghost btn-sm" onClick={onLoad} disabled={loading} title="Refresh">
              🔄
            </button>
            <button className="btn btn-ghost btn-sm" onClick={onClose} title="Close">
              ✕
            </button>
          </div>
        </div>

        <div className="pco-modal-body" style={{ flex: 1, overflow: 'auto', padding: '16px', position: 'relative' }}>
          {loading && !data ? (
            <div style={{ display: 'flex', justifyContent: 'center', alignItems: 'center', height: '100%', color: 'var(--text-secondary)' }}>
              <span>Loading layout data...</span>
            </div>
          ) : data ? (
            <SheetLayoutViewer layouts={data.layouts} colorBy={colorBy} />
          ) : (
            <div style={{ display: 'flex', justifyContent: 'center', alignItems: 'center', height: '100%', color: 'var(--text-muted)' }}>
              <span>No data available.</span>
            </div>
          )}
          {loading && data && (
            <div style={{ position: 'absolute', top: 16, right: 16 }}>
              <span className="badge">Updating...</span>
            </div>
          )}
        </div>

        <div className="pco-modal-footer" style={{
          padding: '16px', borderTop: '1px solid var(--border-color)',
          display: 'flex', justifyContent: 'flex-end', gap: '8px'
        }}>
          <button className="btn btn-ghost" onClick={onClose}>
            Close
          </button>
          <button 
            className="btn btn-primary" 
            onClick={onPin} 
            disabled={pinning || !data || loading}
          >
            {pinning ? 'Pinning...' : '✅ Use this nesting in cost'}
          </button>
        </div>
      </div>
    </div>
  );
}
