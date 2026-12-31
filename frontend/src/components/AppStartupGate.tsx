import { ReactNode, useEffect, useState } from 'react';

type HealthState = 'checking' | 'ready' | 'offline';

export function AppStartupGate({ children }: { children: ReactNode }) {
  const [status, setStatus] = useState<HealthState>('checking');
  const [detail, setDetail] = useState('Checking backend health...');

  const runHealthCheck = async () => {
    setStatus('checking');
    setDetail('Checking backend health...');

    try {
      const response = await fetch('/api/v1/health', {
        headers: { Accept: 'application/json' },
      });

      if (!response.ok) {
        throw new Error(`Health check returned ${response.status}`);
      }

      setStatus('ready');
      setDetail('');
    } catch (error: any) {
      setStatus('offline');
      setDetail(error?.message || 'Unable to reach backend');
    }
  };

  useEffect(() => {
    runHealthCheck();
  }, []);

  if (status === 'ready') {
    return <>{children}</>;
  }

  return (
    <div className="app-fallback-screen">
      <div className="glass-card app-fallback-card">
        <div className="app-fallback-eyebrow">
          {status === 'checking' ? 'Startup Check' : 'Backend Unavailable'}
        </div>
        <h1>{status === 'checking' ? 'Starting PMS...' : 'Backend is not reachable'}</h1>
        <p className="text-muted">
          {status === 'checking'
            ? 'The app is waiting for the API and database health check to pass before loading the workspace.'
            : 'The frontend is up, but the backend did not respond. Start the backend, then retry.'}
        </p>
        <div className="app-fallback-detail">{detail}</div>
        {status === 'offline' && (
          <div className="app-fallback-actions">
            <button className="btn btn-primary" onClick={runHealthCheck}>Retry Connection</button>
          </div>
        )}
      </div>
    </div>
  );
}
