import React from 'react';
import '../PCOStyles.css';

interface ItemBreakdownModalProps {
  item: any;
  onClose: () => void;
}

export function ItemBreakdownModal({ item, onClose }: ItemBreakdownModalProps) {
  const costing = item.costingJson || {};
  const lines = costing.materialLines || [];
  
  const fmtMoney = (v: any) => {
    if (typeof v === 'number') return `$${v.toFixed(2)}`;
    return '-';
  };

  const fmtNum = (v: any) => {
    if (typeof v === 'number') return v.toFixed(2);
    return '-';
  };

  const qty = item.quantity || 1;

  // Categories
  const woodLines = lines.filter((l: any) => ['BOARD', 'PANEL', 'WOOD'].includes(l.category?.toUpperCase()) || l.partType === 'WOOD');
  const edgeLines = lines.filter((l: any) => ['EDGE_BAND', 'EDGE BANDING', 'EDGE'].includes(l.category?.toUpperCase()));
  const metalLines = lines.filter((l: any) => l.partType === 'METAL');
  const glassLines = lines.filter((l: any) => l.category?.toUpperCase() === 'GLASS');
  const accessoryLines = lines.filter((l: any) => ['ACCESSORY', 'HARDWARE'].includes(l.category?.toUpperCase()));

  const subtotal = (catLines: any[]) => catLines.reduce((sum, l) => sum + (l.lineCost || 0), 0);

  const Section = ({ title, catLines, columns, renderRow }: any) => {
    if (!catLines || catLines.length === 0) return null;
    const total = subtotal(catLines);
    return (
      <div className="mb-4">
        <h4 className="text-md font-semibold mb-2">{title}</h4>
        <div className="overflow-x-auto">
          <table className="min-w-full text-sm text-left">
            <thead className="text-xs uppercase bg-gray-50 text-gray-700">
              <tr>
                {columns.map((c: string, i: number) => <th key={i} className="px-4 py-2">{c}</th>)}
                <th className="px-4 py-2 text-right">Cost</th>
              </tr>
            </thead>
            <tbody>
              {catLines.map((l: any, i: number) => renderRow(l, i))}
            </tbody>
            <tfoot>
              <tr className="font-semibold text-gray-900 bg-gray-50">
                <td colSpan={columns.length} className="px-4 py-2 text-right">Subtotal:</td>
                <td className="px-4 py-2 text-right">{fmtMoney(total)}</td>
              </tr>
            </tfoot>
          </table>
        </div>
      </div>
    );
  };

  return (
    <div className="pco-modal-backdrop flex items-center justify-center fixed inset-0 z-50 bg-black bg-opacity-50 backdrop-blur-sm">
      <div className="pco-modal-container bg-white rounded-lg shadow-lg w-full max-w-[700px] max-h-[90vh] flex flex-col">
        
        <div className="pco-modal-header p-4 border-b flex justify-between items-center">
          <div>
            <h2 className="text-lg font-bold">{item.model} Breakdown</h2>
            <span className="badge bg-blue-100 text-blue-800 px-2 py-1 rounded text-xs">Qty: {qty}</span>
          </div>
          <button onClick={onClose} className="text-gray-500 hover:text-gray-700">
            <svg className="w-6 h-6" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M6 18L18 6M6 6l12 12"></path></svg>
          </button>
        </div>

        <div className="pco-modal-body p-4 overflow-y-auto flex-1">
          <Section 
            title="🪵 Wood Sheets" 
            catLines={woodLines}
            columns={['Part', 'Material', 'Dimensions', 'Qty']}
            renderRow={(l: any, i: number) => (
              <tr key={i} className="border-b">
                <td className="px-4 py-2">{l.partName}</td>
                <td className="px-4 py-2">{l.materialName}</td>
                <td className="px-4 py-2">{l.widthMm}x{l.heightMm}x{l.thicknessMm}</td>
                <td className="px-4 py-2">{l.quantity}</td>
                <td className="px-4 py-2 text-right">{fmtMoney(l.lineCost)}</td>
              </tr>
            )}
          />

          <Section 
            title="📏 Edge Banding" 
            catLines={edgeLines}
            columns={['Part', 'Material', 'Meters']}
            renderRow={(l: any, i: number) => (
              <tr key={i} className="border-b">
                <td className="px-4 py-2">{l.partName}</td>
                <td className="px-4 py-2">{l.materialName}</td>
                <td className="px-4 py-2">{fmtNum(l.lengthM || (l.quantity * ((l.widthMm||0) + (l.heightMm||0))*2 / 1000))}</td>
                <td className="px-4 py-2 text-right">{fmtMoney(l.lineCost)}</td>
              </tr>
            )}
          />

          <Section 
            title="⚙️ Metal Parts" 
            catLines={metalLines}
            columns={['Part', 'Material', 'Qty']}
            renderRow={(l: any, i: number) => (
              <tr key={i} className="border-b">
                <td className="px-4 py-2">{l.partName}</td>
                <td className="px-4 py-2">{l.materialName}</td>
                <td className="px-4 py-2">{l.quantity}</td>
                <td className="px-4 py-2 text-right">{fmtMoney(l.lineCost)}</td>
              </tr>
            )}
          />

          <Section 
            title="🪟 Glass" 
            catLines={glassLines}
            columns={['Part', 'Material', 'Dimensions', 'Qty']}
            renderRow={(l: any, i: number) => (
              <tr key={i} className="border-b">
                <td className="px-4 py-2">{l.partName}</td>
                <td className="px-4 py-2">{l.materialName}</td>
                <td className="px-4 py-2">{l.widthMm}x{l.heightMm}</td>
                <td className="px-4 py-2">{l.quantity}</td>
                <td className="px-4 py-2 text-right">{fmtMoney(l.lineCost)}</td>
              </tr>
            )}
          />

          <Section 
            title="🔧 Accessories" 
            catLines={accessoryLines}
            columns={['Part', 'Material', 'Qty']}
            renderRow={(l: any, i: number) => (
              <tr key={i} className="border-b">
                <td className="px-4 py-2">{l.partName}</td>
                <td className="px-4 py-2">{l.materialName}</td>
                <td className="px-4 py-2">{l.quantity}</td>
                <td className="px-4 py-2 text-right">{fmtMoney(l.lineCost)}</td>
              </tr>
            )}
          />

          <div className="mt-6 border-t pt-4">
            <h4 className="text-md font-semibold mb-2">Summary (Per Unit)</h4>
            <div className="space-y-2 text-sm">
              <div className="flex justify-between">
                <span className="text-gray-600">🛠️ Labor</span>
                <span>{fmtMoney(costing.laborCost)}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-gray-600">📋 Overhead</span>
                <span>{fmtMoney(costing.overheadCost)}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-gray-600">💰 Profit ({costing.profitPct || 0}%)</span>
                <span>{fmtMoney(costing.profitAmount)}</span>
              </div>
              <div className="flex justify-between font-semibold border-t pt-2">
                <span>Unit Cost</span>
                <span>{fmtMoney(costing.estimatedUnitCost)}</span>
              </div>
            </div>
          </div>
          
          <div className="mt-4 bg-gray-50 p-4 rounded-lg flex justify-between items-center">
            <div>
              <div className="text-gray-600 text-sm">💵 Selling Price (Unit)</div>
              <div className="text-lg font-bold text-[var(--accent-primary)]">{fmtMoney(costing.sellingPrice)}</div>
            </div>
            <div className="text-right">
              <div className="text-gray-600 text-sm">Total ({qty} units)</div>
              <div className="text-xl font-bold text-[var(--accent-primary)]">{fmtMoney((costing.sellingPrice || 0) * qty)}</div>
            </div>
          </div>

        </div>

        <div className="pco-modal-footer p-4 border-t flex justify-end">
          <button onClick={onClose} className="btn btn-secondary px-4 py-2 border rounded hover:bg-gray-100">
            Close
          </button>
        </div>
      </div>
    </div>
  );
}
