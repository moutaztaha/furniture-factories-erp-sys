import { useEffect, useState } from 'react';
import toast from 'react-hot-toast';
import { demandApi, DemandRow } from '../../api/demand';
import { planningApi } from '../../api/planning';
import './StockControl.css';

export default function DemandPage() {
  const [rows, setRows] = useState<DemandRow[]>([]);
  const [loading, setLoading] = useState(false);
  const [suppliers, setSuppliers] = useState<any[]>([]);
  const [selectedSupplier, setSelectedSupplier] = useState('');
  const [picked, setPicked] = useState<Set<string>>(new Set());

  const load = async () => {
    setLoading(true);
    try {
      const [{ data }, { data: sups }] = await Promise.all([demandApi.aggregate(), planningApi.listSuppliers()]);
      setRows(data);
      setSuppliers(sups);
    } catch {
      toast.error('Failed to load demand');
    } finally {
      setLoading(false);
    }
  };
  useEffect(() => { load(); }, []);

  const togglePick = (id: string) => {
    setPicked((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id); else next.add(id);
      return next;
    });
  };

  const toggleAllShortages = () => {
    const allIds = rows.filter((r) => r.shortage > 0).map((r) => r.materialId);
    if (picked.size === allIds.length) setPicked(new Set());
    else setPicked(new Set(allIds));
  };

  const generatePo = async () => {
    if (!selectedSupplier) return toast.error('Pick a supplier first');
    const materialIds = Array.from(picked);
    if (!materialIds.length) return toast.error('Pick at least one material');
    try {
      const { data } = await demandApi.generatePo({ supplierId: selectedSupplier, materialIds });
      toast.success(`PO created with ${data.items?.length || 0} lines`);
      setPicked(new Set());
      load();
    } catch (err: any) {
      toast.error(err.response?.data?.message || 'PO generation failed');
    }
  };

  return (
    <div className="pc-page">
      <div className="pc-header">
        <div>
          <h1>📊 Demand Aggregation</h1>
          <p className="text-muted">Material demand across active PCOs and orders vs on-hand and on-order stock.</p>
        </div>
      </div>

      <div className="pc-card" style={{ padding: '14px' }}>
        <div style={{ display: 'flex', gap: '12px', alignItems: 'center', marginBottom: '12px', flexWrap: 'wrap' }}>
          <select className="select" value={selectedSupplier} onChange={(e) => setSelectedSupplier(e.target.value)} style={{ minWidth: '220px' }}>
            <option value="">— Pick a supplier —</option>
            {suppliers.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
          </select>
          <button className="btn btn-outline btn-sm" onClick={toggleAllShortages}>Toggle all shortages</button>
          <button className="btn btn-primary" onClick={generatePo} disabled={!selectedSupplier || picked.size === 0}>
            Generate PO ({picked.size})
          </button>
        </div>

        <div className="pc-table-wrap">
          <table className="pc-table" style={{ fontSize: '0.82rem' }}>
            <thead>
              <tr>
                <th style={{ width: 40 }}></th>
                <th>Material</th>
                <th>On hand</th>
                <th>On order</th>
                <th>Required (orders)</th>
                <th>Required (PCOs)</th>
                <th>Total required</th>
                <th>Shortage</th>
              </tr>
            </thead>
            <tbody>
              {loading && <tr><td colSpan={8}>Loading…</td></tr>}
              {!loading && rows.length === 0 && <tr><td colSpan={8} className="text-muted">No demand signal.</td></tr>}
              {rows.map((r) => (
                <tr key={r.materialId} style={{ background: r.shortage > 0 ? 'rgba(239,68,68,0.06)' : undefined }}>
                  <td>
                    <input type="checkbox" checked={picked.has(r.materialId)} disabled={r.shortage <= 0} onChange={() => togglePick(r.materialId)} />
                  </td>
                  <td>
                    <div style={{ fontWeight: 600 }}>{r.name}</div>
                    <div className="text-muted" style={{ fontSize: '0.68rem' }}>{r.code} · {r.category}</div>
                  </td>
                  <td className="font-mono">{r.onHand.toFixed(1)} {r.unit}</td>
                  <td className="font-mono">{r.onOrder.toFixed(1)}</td>
                  <td className="font-mono">{r.requiredFromOrders.toFixed(1)}</td>
                  <td className="font-mono">{r.requiredFromPcoDrafts.toFixed(1)}</td>
                  <td className="font-mono">{r.totalRequired.toFixed(1)}</td>
                  <td className="font-mono" style={{ color: r.shortage > 0 ? '#ef4444' : '#10b981', fontWeight: 700 }}>
                    {r.shortage.toFixed(1)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
