import { useState, useEffect, useCallback } from 'react';
import api from '../../api/client';
import toast from 'react-hot-toast';
import { HiOutlineCog } from 'react-icons/hi';
import './Machines.css'; // Relies on shared CSS

export default function MachineLoadBoard() {
  const [machines, setMachines] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);

  const load = useCallback(async () => {
    try {
      const res = await api.get('/reports/machine-load');
      setMachines(res.data || []);
    } catch {
      toast.error('Failed to load machine tasks');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { load(); }, [load]);

  if (loading) return <div className="text-center text-muted mt-4 animate-pulse">Loading load board...</div>;

  return (
    <div className="machine-load-board animate-fade-in" style={{
        display: 'flex', gap: '1rem', overflowX: 'auto', paddingBottom: '1rem', minHeight: '600px',
        alignItems: 'flex-start'
    }}>
      {machines.map(m => (
        <div key={m.machineId} className="machine-column glass-card" style={{
            minWidth: '320px', maxWidth: '320px', display: 'flex', flexDirection: 'column',
            backgroundColor: 'var(--surface-color)', padding: '1rem', borderRadius: '12px'
        }}>
          {/* Column Header */}
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '1rem' }}>
            <div>
              <h3 style={{ margin: 0, fontSize: '1rem', display: 'flex', alignItems: 'center', gap: '6px' }}>
                <HiOutlineCog /> {m.machineName}
              </h3>
              <span className="text-muted text-xs">{m.departmentName}</span>
            </div>
            <div style={{ textAlign: 'right' }}>
              <span className="badge badge-sm" style={{ 
                  backgroundColor: m.status === 'ACTIVE' ? '#10b98120' : '#ef444420',
                  color: m.status === 'ACTIVE' ? '#10b981' : '#ef4444' 
              }}>
                {m.status}
              </span>
              <div className="text-xs text-muted mt-1">{m.activeTasks.length} queued</div>
            </div>
          </div>

          {/* Task Cards */}
          <div className="machine-tasks" style={{ display: 'flex', flexDirection: 'column', gap: '0.75rem', overflowY: 'auto' }}>
            {m.activeTasks.length === 0 ? (
              <div className="text-center text-muted text-sm" style={{ padding: '2rem 0' }}>No tasks assigned</div>
            ) : m.activeTasks.map((t: any) => (
              <div key={t.stepId} className="task-card" style={{
                backgroundColor: 'var(--bg-color)', padding: '0.75rem', borderRadius: '8px', 
                borderLeft: `4px solid ${t.status === 'IN_PROGRESS' ? '#6366f1' : t.status === 'DELAYED' ? '#ef4444' : '#f59e0b'}`,
                boxShadow: '0 2px 4px rgba(0,0,0,0.05)'
              }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: '4px' }}>
                  <span className="font-mono text-xs">{t.orderNumber}</span>
                  <span className="badge badge-xs badge-outline">{t.priority}</span>
                </div>
                <div style={{ fontWeight: 500, fontSize: '0.9rem', marginBottom: '2px' }}>{t.productName}</div>
                <div className="text-xs text-muted" style={{ display: 'flex', justifyContent: 'space-between' }}>
                  <span>{t.stepName}</span>
                  <span>Qty: {t.quantity}</span>
                </div>
                <div className="text-xs mt-2" style={{ display: 'flex', justifyContent: 'space-between' }}>
                  <span style={{ color: t.status === 'IN_PROGRESS' ? '#6366f1' : t.status === 'DELAYED' ? '#ef4444' : 'inherit' }}>
                    {t.status.replace(/_/g, ' ')}
                  </span>
                  <span className={new Date(t.dueDate).getTime() < Date.now() ? 'text-danger' : 'text-muted'}>
                    Due: {new Date(t.dueDate).toLocaleDateString()}
                  </span>
                </div>
              </div>
            ))}
          </div>
        </div>
      ))}
    </div>
  );
}
