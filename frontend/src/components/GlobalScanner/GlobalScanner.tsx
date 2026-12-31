import { useState } from 'react';
import { Scanner } from '@yudiel/react-qr-scanner';
import { HiOutlineCamera, HiOutlineX, HiOutlineArrowRight } from 'react-icons/hi';
import api from '../../api/client';
import toast from 'react-hot-toast';
import './GlobalScanner.css';

export default function GlobalScanner() {
  const [isOpen, setIsOpen] = useState(false);
  const [scannedData, setScannedData] = useState<any>(null);
  const [loading, setLoading] = useState(false);

  const handleScan = async (text: string) => {
    if (!text) return;
    setLoading(true);
    try {
      // Hit the scan endpoint
      const res = await api.get(`/workflows/scan/${encodeURIComponent(text.trim())}`);
      setScannedData(res.data);
    } catch (err: any) {
      toast.error(err.response?.data?.message || 'Barcode not found');
      // Briefly pause scanning or let them try again
      setTimeout(() => setLoading(false), 2000);
      return;
    }
    setLoading(false);
  };

  const close = () => {
    setIsOpen(false);
    setScannedData(null);
    setLoading(false);
  };

  return (
    <>
      {/* Scanner Button tightly coupled to Topbar */}
      <button 
        className="btn btn-ghost btn-sm" 
        onClick={() => setIsOpen(true)}
        title="Open QR Scanner"
        style={{ position: 'relative' }}
      >
        <HiOutlineCamera size={20} />
      </button>

      {isOpen && (
        <div className="modal-overlay" onClick={close}>
          <div className="modal-content scanner-modal" onClick={e => e.stopPropagation()}>
            <div className="scanner-header">
              <h2>Scan Routing Ticket</h2>
              <button className="btn btn-ghost" onClick={close}>
                <HiOutlineX size={20} />
              </button>
            </div>

            <div className="scanner-body">
              {!scannedData ? (
                <>
                  <div className="scanner-viewfinder">
                    {loading ? (
                      <div className="text-center text-muted p-8 animate-pulse">Resolving scan...</div>
                    ) : (
                      <Scanner
                        onScan={(result) => handleScan(result[0].rawValue)}
                        onError={(error) => console.log('Scanner error:', error)}
                        formats={['qr_code', 'code_128', 'code_39']} 
                      />
                    )}
                  </div>
                  <p className="text-center text-muted text-sm mt-4">
                    Point camera at a PMS item QR, order QR, or legacy routing label.
                  </p>
                </>
              ) : (
                <div className="scanned-result animate-fade-in">
                  <div className="glass-card p-4">
                    <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                      <span className="font-mono text-sm">{scannedData.order.orderNumber}</span>
                      <span className="badge badge-primary">{scannedData.activeSteps?.[0]?.status?.replace(/_/g, ' ') || 'Completed'}</span>
                    </div>
                    <h3 className="mt-2 text-lg font-bold">{scannedData.item.productName}</h3>
                    <div className="text-muted text-sm mt-1 mb-3">
                      Qty: {scannedData.item.quantity} | {scannedData.item.material}
                    </div>

                    {scannedData.item.managerNotes && (
                      <div className="manager-notes-alert mb-4" style={{ backgroundColor: '#fffbe1', border: '1px solid #fde047', borderRadius: '4px', padding: '12px', color: '#854d0e', fontSize: '0.9rem' }}>
                        <div style={{ fontWeight: 600, display: 'flex', alignItems: 'center', marginBottom: '4px' }}>
                          <span style={{ marginRight: '6px' }}>⚠️</span> Manager Instructions:
                        </div>
                        <div style={{ whiteSpace: 'pre-wrap' }}>{scannedData.item.managerNotes}</div>
                      </div>
                    )}

                    {scannedData.activeSteps?.length > 0 ? (
                      <div className="mt-4 border-t pt-4">
                        <h4 className="text-sm font-semibold mb-2">Active Routing Queue:</h4>
                        {scannedData.activeSteps.map((step: any) => (
                          <div key={step.id} className="p-3 bg-gray-50 rounded mb-2 border text-sm">
                            <div className="flex justify-between font-medium">
                              <span>{step.workflowStep.name}</span>
                              <span className={step.status === 'DELAYED' ? 'text-danger' : 'text-primary'}>
                                {step.status}
                              </span>
                            </div>
                            <div className="text-xs text-muted mt-1">
                              Dept: {step.workflowStep.department?.name || 'Any'} 
                              {step.assignedMachine && ` - ${step.assignedMachine.name}`}
                            </div>

                            {/* History Timeline */}
                            {step.statusHistory?.length > 0 && (
                               <div className="mt-3 pl-3 border-l-2 border-primary" style={{ display: 'flex', flexDirection: 'column', gap: '0.5rem' }}>
                                  <div className="text-xs font-semibold text-muted mb-1">Status Log:</div>
                                  {step.statusHistory.map((h: any) => (
                                     <div key={h.id} className="text-xs bg-white p-2 rounded shadow-sm border">
                                        <div className="flex justify-between text-muted mb-1">
                                           <span>{new Date(h.createdAt).toLocaleString([], { dateStyle: 'short', timeStyle: 'short' })}</span>
                                           <span>{h.createdBy?.name || 'System'}</span>
                                        </div>
                                        <div>
                                           <strong className={h.customStatus === 'HOLD' || h.customStatus === 'ON_HOLD' ? 'text-warning' : 'text-primary'}>
                                             {h.customStatus?.replace(/_/g, ' ') || h.status.replace(/_/g, ' ')}
                                           </strong>
                                           {h.notes && (
                                              <div className="mt-1 text-danger italic opacity-90">
                                                Note: {h.notes}
                                              </div>
                                           )}
                                        </div>
                                     </div>
                                  ))}
                               </div>
                            )}
                          </div>
                        ))}
                      </div>
                    ) : (
                      <div className="mt-4 p-3 bg-green-50 text-green-700 rounded border border-green-200 text-sm">
                        This item has zero active steps queue. It is completed or unassigned.
                      </div>
                    )}
                  </div>
                  
                  <div className="mt-4 flex gap-2">
                    <button className="btn btn-secondary flex-1" onClick={() => setScannedData(null)}>
                      Scan Another
                    </button>
                    <button className="btn btn-primary flex-1" onClick={close}>
                      Done
                    </button>
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </>
  );
}
