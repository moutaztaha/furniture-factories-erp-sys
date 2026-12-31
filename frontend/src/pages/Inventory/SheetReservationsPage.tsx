import { useEffect, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import toast from 'react-hot-toast';
import { planningApi } from '../../api/planning';
import { SkeletonTable } from '../../components/Skeleton';
import '../../components/Skeleton.css';

interface SheetReservation {
  id: string;
  materialId: string;
  materialName: string;
  materialCode: string;
  thickness: number;
  widthCm: number;
  heightCm: number;
  label: string;
  groupLabel: string;
  stockQty: number;
  reservedQty: number;
  availableQty: number;
  batchCount: number;
  costPerSheet: number;
}

export default function SheetReservationsPage() {
  const { t } = useTranslation();
  const [rows, setRows] = useState<SheetReservation[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [filterStock, setFilterStock] = useState<'all' | 'shortage' | 'reserved'>('all');

  const load = async () => {
    setLoading(true);
    try {
      const { data } = await planningApi.listSheetReservations();
      setRows(data || []);
    } catch (err: any) {
      toast.error(err.response?.data?.message || t('common.loadError'));
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => { load(); }, []);

  const filtered = useMemo(() => {
    return rows.filter((r) => {
      const matchesSearch = !search ||
        r.materialName?.toLowerCase().includes(search.toLowerCase()) ||
        r.materialCode?.toLowerCase().includes(search.toLowerCase()) ||
        r.label?.toLowerCase().includes(search.toLowerCase());
      const matchesFilter = filterStock === 'all' ||
        (filterStock === 'shortage' && r.availableQty <= 0 && r.stockQty > 0) ||
        (filterStock === 'reserved' && r.reservedQty > 0);
      return matchesSearch && matchesFilter;
    });
  }, [rows, search, filterStock]);

  const totals = useMemo(() => {
    return filtered.reduce(
      (acc, r) => {
        acc.stock += r.stockQty;
        acc.reserved += r.reservedQty;
        acc.available += r.availableQty;
        acc.value += r.reservedQty * r.costPerSheet;
        return acc;
      },
      { stock: 0, reserved: 0, available: 0, value: 0 },
    );
  }, [filtered]);

  return (
    <div className="pc-page">
      <div className="pc-header">
        <div>
          <h1>📦 {t('inventory.sheetReservations', 'Sheet Reservations')}</h1>
          <p className="text-muted">{t('inventory.sheetReservationsDesc', 'Stock vs reserved sheets across all materials')}</p>
        </div>
      </div>

      <div className="pc-card" style={{ marginBottom: '12px', padding: '12px' }}>
        <div style={{ display: 'flex', gap: '10px', flexWrap: 'wrap', alignItems: 'center' }}>
          <input
            className="input"
            placeholder={t('common.search', 'Search...')}
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            style={{ flex: 1, minWidth: '200px' }}
          />
          <select className="select" value={filterStock} onChange={(e) => setFilterStock(e.target.value as any)} style={{ minWidth: '160px' }}>
            <option value="all">{t('inventory.allSheets', 'All sheets')}</option>
            <option value="reserved">{t('inventory.withReservations', 'With reservations')}</option>
            <option value="shortage">{t('inventory.shortageOnly', 'Shortage only')}</option>
          </select>
          <button className="btn btn-outline btn-sm" onClick={load}>⟲ {t('common.refresh', 'Refresh')}</button>
        </div>
      </div>

      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(140px, 1fr))', gap: '12px', marginBottom: '16px' }}>
        <div className="pc-card" style={{ padding: '14px', textAlign: 'center' }}>
          <div className="text-muted text-sm">{t('inventory.totalStock', 'Total Stock')}</div>
          <div style={{ fontSize: '1.6rem', fontWeight: 700 }}>{totals.stock}</div>
        </div>
        <div className="pc-card" style={{ padding: '14px', textAlign: 'center' }}>
          <div className="text-muted text-sm">{t('inventory.totalReserved', 'Reserved')}</div>
          <div style={{ fontSize: '1.6rem', fontWeight: 700, color: '#f59e0b' }}>{totals.reserved}</div>
        </div>
        <div className="pc-card" style={{ padding: '14px', textAlign: 'center' }}>
          <div className="text-muted text-sm">{t('inventory.totalAvailable', 'Available')}</div>
          <div style={{ fontSize: '1.6rem', fontWeight: 700, color: '#10b981' }}>{totals.available}</div>
        </div>
        <div className="pc-card" style={{ padding: '14px', textAlign: 'center' }}>
          <div className="text-muted text-sm">{t('inventory.reservedValue', 'Reserved Value')}</div>
          <div style={{ fontSize: '1.6rem', fontWeight: 700 }}>{totals.value.toFixed(2)}</div>
        </div>
      </div>

      {loading ? <SkeletonTable /> : (
        <div className="pc-card" style={{ padding: '12px' }}>
          <div className="pc-table-wrap">
            <table className="pc-table" style={{ fontSize: '0.85rem' }}>
              <thead>
                <tr>
                  <th>{t('inventory.material', 'Material')}</th>
                  <th>{t('inventory.thickness', 'Thickness')}</th>
                  <th>{t('inventory.sheetSize', 'Sheet Size')}</th>
                  <th>{t('inventory.group', 'Group')}</th>
                  <th>{t('inventory.stockQty', 'Stock')}</th>
                  <th>{t('inventory.reservedQty', 'Reserved')}</th>
                  <th>{t('inventory.availableQty', 'Available')}</th>
                  <th>{t('inventory.batches', 'Batches')}</th>
                  <th>{t('inventory.costPerSheet', 'Cost/Sheet')}</th>
                </tr>
              </thead>
              <tbody>
                {filtered.map((r) => (
                  <tr key={r.id}>
                    <td>
                      <div style={{ fontWeight: 600 }}>{r.materialName}</div>
                      <div className="text-muted text-sm">{r.materialCode}</div>
                    </td>
                    <td>{r.thickness ? `${r.thickness} mm` : '—'}</td>
                    <td className="font-mono">{r.label || `${r.widthCm}×${r.heightCm}`}</td>
                    <td>{r.groupLabel || '—'}</td>
                    <td className="font-mono">{r.stockQty}</td>
                    <td className="font-mono" style={{ color: r.reservedQty > 0 ? '#f59e0b' : undefined }}>{r.reservedQty}</td>
                    <td className="font-mono" style={{ color: r.availableQty <= 0 ? '#ef4444' : '#10b981' }}>{r.availableQty}</td>
                    <td className="font-mono">{r.batchCount}</td>
                    <td className="font-mono">{r.costPerSheet.toFixed(2)}</td>
                  </tr>
                ))}
                {filtered.length === 0 && (
                  <tr><td colSpan={9} className="text-muted">{t('inventory.noSheetReservations', 'No sheet reservations found.')}</td></tr>
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}
