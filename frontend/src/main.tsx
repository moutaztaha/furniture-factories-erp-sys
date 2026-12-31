import React from 'react';
import ReactDOM from 'react-dom/client';
import { BrowserRouter } from 'react-router-dom';
import App from './App';
import { AppErrorBoundary } from './components/AppErrorBoundary';
import { AppStartupGate } from './components/AppStartupGate';
import './i18n';
import './styles/index.css';

// Suppress i18next Locize advertisement in development console
const originalLog = console.log;
console.log = (...args) => {
  if (typeof args[0] === 'string' && args[0].includes('i18next is made possible by')) return;
  originalLog(...args);
};

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <AppErrorBoundary>
      <AppStartupGate>
        <BrowserRouter future={{ v7_startTransition: true, v7_relativeSplatPath: true }}>
          <App />
        </BrowserRouter>
      </AppStartupGate>
    </AppErrorBoundary>
  </React.StrictMode>,
);
