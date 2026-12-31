// ============================================================
// Dashboard Layout - Sidebar + Topbar + Content + Language Switcher
// ============================================================

import { useState, useEffect, useCallback, useMemo, useRef } from 'react';
import { NavLink, Outlet, useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { useAuthStore } from '../../store/authStore';
import { usePermissions } from '../../hooks/usePermissions';
import { LANGUAGES } from '../../i18n';
import api from '../../api/client';
import {
  HiOutlineViewGrid,
  HiOutlineClipboardList,
  HiOutlineCog,
  HiOutlineTruck,
  HiOutlineUsers,
  HiOutlineCube,
  HiOutlineChartBar,
  HiOutlineBell,
  HiOutlineLogout,
  HiOutlineTemplate,
  HiOutlineTranslate,
  HiOutlineOfficeBuilding,
  HiOutlineClipboardCheck,
  HiOutlineChatAlt2,
  HiOutlineQuestionMarkCircle,
  HiOutlineMenu,
  HiOutlineDownload,
  HiOutlineVolumeUp,
  HiOutlineVolumeOff,
  HiOutlineAdjustments,
  HiOutlineDatabase,
  HiOutlineSun,
  HiOutlineMoon,
  HiOutlineCollection,
  HiOutlinePuzzle,
  HiOutlineColorSwatch,
  HiOutlineDocumentDuplicate,
  HiOutlineArchive,
  HiOutlineShoppingCart,
  HiOutlineExclamationCircle,
  HiOutlineScissors,
  HiOutlineCalculator,
  HiOutlineShare,
  HiOutlineX,
  HiOutlineClipboard,
  HiOutlineCurrencyDollar,
  HiOutlineSearch,
  HiOutlineChevronDown,
  HiOutlineChevronLeft,
  HiOutlineChevronRight,
} from 'react-icons/hi';
import { useSocket } from '../../hooks/useSocket';
import { usePushNotifications } from '../../hooks/usePushNotifications';
import { useRuntimeSettings } from '../../hooks/useRuntimeSettings';
import UnreadBanner from '../../components/UnreadBanner';
import AmendmentBanner from '../../components/AmendmentBanner/AmendmentBanner';
import GlobalScanner from '../../components/GlobalScanner/GlobalScanner';
import { ProfileModal } from '../../components/ProfileModal/ProfileModal';
import './DashboardLayout.css';

// --- Share Access Modal -----------------------------------------
function ShareAccessModal({ onClose }: { onClose: () => void }) {
  const [networkInfo, setNetworkInfo] = useState<{ hostname: string; network: { name: string; ip: string }[] } | null>(null);
  const [copied, setCopied] = useState('');

  useEffect(() => {
    api.get('/health').then(r => setNetworkInfo({ hostname: r.data.hostname, network: r.data.network || [] })).catch(() => {});
  }, []);

  const accessUrl = networkInfo?.network?.[0]
    ? `http://${networkInfo.network[0].ip}:5173`
    : `http://${window.location.hostname}:5173`;

  const qrUrl = `https://api.qrserver.com/v1/create-qr-code/?size=200x200&data=${encodeURIComponent(accessUrl)}`;

  const copyToClipboard = (text: string) => {
    navigator.clipboard.writeText(text).then(() => {
      setCopied(text);
      setTimeout(() => setCopied(''), 2000);
    });
  };

  return (
    <div style={{ position: 'fixed', inset: 0, zIndex: 9999, display: 'flex', alignItems: 'center', justifyContent: 'center', background: 'rgba(0,0,0,0.6)', backdropFilter: 'blur(4px)' }} onClick={onClose}>
      <div onClick={e => e.stopPropagation()} style={{
        background: 'var(--bg-secondary)', border: '1px solid var(--border-color)',
        borderRadius: '20px', padding: '2rem', maxWidth: '400px', width: '90%',
        display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '1rem',
        position: 'relative',
      }}>
        <button onClick={onClose} style={{ position: 'absolute', top: '12px', right: '12px', background: 'none', border: 'none', color: 'var(--text-muted)', cursor: 'pointer' }}>
          <HiOutlineX size={20} />
        </button>

        <h2 style={{ margin: 0, fontSize: '1.25rem' }}>📱 Share Access</h2>
        <p style={{ margin: 0, color: 'var(--text-muted)', fontSize: '0.85rem', textAlign: 'center' }}>
          Scan this QR code from any device on the same Wi-Fi network
        </p>

        <div style={{ background: '#fff', borderRadius: '12px', padding: '12px' }}>
          <img src={qrUrl} alt="QR Code" width={180} height={180} style={{ display: 'block' }} />
        </div>

        <div style={{ width: '100%', display: 'flex', flexDirection: 'column', gap: '0.5rem' }}>
          {(networkInfo?.network || []).map(n => {
            const url = `http://${n.ip}:5173`;
            return (
              <button key={n.ip} onClick={() => copyToClipboard(url)} style={{
                display: 'flex', alignItems: 'center', justifyContent: 'space-between',
                background: 'rgba(255,255,255,0.05)', border: '1px solid var(--border-color)',
                borderRadius: '10px', padding: '0.65rem 0.85rem', cursor: 'pointer',
                color: 'var(--text-primary)', width: '100%', textAlign: 'left',
              }}>
                <div>
                  <div style={{ fontSize: '0.9rem', fontWeight: 600 }}>{url}</div>
                  <div style={{ fontSize: '0.7rem', color: 'var(--text-muted)' }}>{n.name} ({networkInfo?.hostname})</div>
                </div>
                <span style={{ fontSize: '0.7rem', color: copied === url ? '#22c55e' : 'var(--accent-primary)', fontWeight: 600, whiteSpace: 'nowrap' }}>
                  {copied === url ? '✓ Copied' : <HiOutlineClipboard size={18} />}
                </span>
              </button>
            );
          })}
        </div>

        <p style={{ margin: 0, color: 'var(--text-muted)', fontSize: '0.7rem', textAlign: 'center' }}>
          Hostname: <strong>{networkInfo?.hostname || '...'}</strong> — IP updates automatically
        </p>
      </div>
    </div>
  );
}

// --- Collapsible Section Component --------------------------------
function SidebarSection({
  label,
  children,
  defaultOpen = true,
  isCollapsed,
}: {
  label: string;
  children: React.ReactNode;
  defaultOpen?: boolean;
  isCollapsed: boolean;
}) {
  const [open, setOpen] = useState(defaultOpen);
  const contentRef = useRef<HTMLDivElement>(null);
  const [maxHeight, setMaxHeight] = useState<string | undefined>(undefined);

  useEffect(() => {
    if (contentRef.current) {
      setMaxHeight(open ? `${contentRef.current.scrollHeight}px` : '0px');
    }
  }, [open, children]);

  // When sidebar is collapsed, skip the section header
  if (isCollapsed) {
    return <>{children}</>;
  }

  return (
    <div className="sidebar-section">
      <div
        className="sidebar-section-header"
        onClick={() => setOpen(!open)}
        role="button"
        tabIndex={0}
        onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); setOpen(!open); } }}
      >
        <span className="sidebar-section-label">{label}</span>
        <span className={`sidebar-section-chevron ${open ? 'rotated' : ''}`}>
          <HiOutlineChevronDown size={12} />
        </span>
      </div>
      <div
        ref={contentRef}
        className={`sidebar-section-items ${open ? 'expanded-section' : 'collapsed-section'}`}
        style={{ maxHeight: maxHeight }}
      >
        {children}
      </div>
    </div>
  );
}

// --- Dashboard Layout -------------------------------------------
export default function DashboardLayout() {
  const { t, i18n } = useTranslation();
  const { user, logout } = useAuthStore();
  const { hasPermission } = usePermissions();
  const { settings } = useRuntimeSettings();
  const navigate = useNavigate();
  const [alertCount, setAlertCount] = useState(0);
  const [chatUnread, setChatUnread] = useState(0);
  const [langMenuOpen, setLangMenuOpen] = useState(false);
  const [isProfileModalOpen, setIsProfileModalOpen] = useState(false);
  const [isShareModalOpen, setIsShareModalOpen] = useState(false);
  const [sidebarOpen, setSidebarOpen] = useState(false); // Mobile
  const [sidebarCollapsed, setSidebarCollapsed] = useState(() => {
    return localStorage.getItem('pms-sidebar-collapsed') === 'true';
  }); // Desktop
  const [searchQuery, setSearchQuery] = useState('');
  const searchInputRef = useRef<HTMLInputElement>(null);
  const [deferredPrompt, setDeferredPrompt] = useState<any>(null);
  const [soundEnabled, setSoundEnabled] = useState(() => {
    return localStorage.getItem('pms-sound') !== 'off';
  });
  const [isDarkMode, setIsDarkMode] = useState(() => {
    return localStorage.getItem('pms-theme') !== 'light';
  });

  // Apply theme to document root
  useEffect(() => {
    document.documentElement.setAttribute('data-theme', isDarkMode ? 'dark' : 'light');
    localStorage.setItem('pms-theme', isDarkMode ? 'dark' : 'light');
  }, [isDarkMode]);

  // Persist sidebar collapsed state
  useEffect(() => {
    localStorage.setItem('pms-sidebar-collapsed', String(sidebarCollapsed));
  }, [sidebarCollapsed]);

  const toggleTheme = () => setIsDarkMode(prev => !prev);

  const ALL_ROLES = ['ADMIN', 'PRODUCTION_MANAGER', 'SUPERVISOR', 'OPERATOR'];
  const MGMT = ['ADMIN', 'PRODUCTION_MANAGER'];
  const MGMT_SUP = ['ADMIN', 'PRODUCTION_MANAGER', 'SUPERVISOR'];

  const NAV_SECTIONS = [
    {
      label: t('nav.dashboard'),
      items: [
        { to: '/', icon: HiOutlineViewGrid, label: t('nav.dashboard'), roles: ALL_ROLES },
        { to: '/orders', icon: HiOutlineClipboardList, label: t('nav.orders'), roles: MGMT_SUP, permission: 'ORDERS_VIEW' },
        { to: '/precalculated-orders', icon: HiOutlineCalculator, label: t('modules.pco'), roles: MGMT_SUP, permission: 'ORDERS_VIEW' },
        { to: '/tracking', icon: HiOutlineTruck, label: t('nav.tracking'), roles: ALL_ROLES, permission: 'TRACKING_VIEW' },
        { to: '/work-center', icon: HiOutlineOfficeBuilding, label: t('nav.workCenter'), roles: MGMT_SUP, permission: 'WORKCENTER_VIEW' },
        { to: '/alerts', icon: HiOutlineBell, label: t('nav.alerts'), roles: ALL_ROLES, permission: 'ALERTS_VIEW' },
        { to: '/chat', icon: HiOutlineChatAlt2, label: t('nav.chat'), roles: ALL_ROLES, permission: 'COMM_CHAT', enabled: settings.notifications.chatEnabled },
      ],
    },
    {
      label: t('modules.productConfig'),
      items: [
        { to: '/product-config/models', icon: HiOutlineCollection, label: t('modules.models'), roles: MGMT_SUP, permission: 'ORDERS_VIEW' },
        { to: '/product-config/groups', icon: HiOutlinePuzzle, label: t('modules.groups'), roles: MGMT_SUP, permission: 'ORDERS_VIEW' },
        { to: '/product-config/options', icon: HiOutlineColorSwatch, label: t('modules.options'), roles: MGMT_SUP, permission: 'ORDERS_VIEW' },
        { to: '/product-config/bom-templates', icon: HiOutlineTemplate, label: t('modules.bomTemplates'), roles: MGMT_SUP, permission: 'ORDERS_VIEW' },
        { to: '/product-config/construction-methods', icon: HiOutlineAdjustments, label: 'Construction Methods', roles: MGMT_SUP, permission: 'ORDERS_VIEW' },
        { to: '/product-config/configured-items', icon: HiOutlineArchive, label: t('modules.configuredItems'), roles: MGMT_SUP, permission: 'ORDERS_VIEW' },
        { to: '/product-config/bom-rules', icon: HiOutlineAdjustments, label: 'BOM Rules', roles: MGMT_SUP, permission: 'ORDERS_VIEW' },
      ],
    },
    {
      label: t('modules.planning'),
      items: [
        { to: '/cutting/optimization', icon: HiOutlineScissors, label: t('modules.cutting'), roles: MGMT_SUP, permission: 'ORDERS_VIEW' },
        { to: '/workflows', icon: HiOutlineTemplate, label: t('nav.workflows'), roles: MGMT, permission: 'WORKFLOWS_VIEW' },
        { to: '/machines', icon: HiOutlineCog, label: t('nav.machines'), roles: MGMT, permission: 'MACHINES_VIEW' },
        { to: '/capacity', icon: HiOutlineChartBar, label: t('nav.capacity'), roles: MGMT, permission: 'CAPACITY_VIEW' },
        { to: '/reports', icon: HiOutlineChartBar, label: t('nav.reports'), roles: MGMT, permission: 'REPORTS_VIEW' },
        { to: '/reports/cost-report', icon: HiOutlineCurrencyDollar, label: 'Cost Report', roles: MGMT, permission: 'REPORTS_VIEW' },
        { to: '/reports/item-demand', icon: HiOutlineChartBar, label: 'Item Demand', roles: MGMT, permission: 'REPORTS_VIEW' },
        { to: '/reports/completed-orders', icon: HiOutlineClipboardCheck, label: t('nav.completedOrders', 'Completed Orders & Delays'), roles: MGMT, permission: 'REPORTS_VIEW' },
      ],
    },
    {
      label: 'Supply Chain',
      items: [
        { to: '/inventory/materials', icon: HiOutlineCube, label: t('modules.materials') || 'Materials', roles: MGMT_SUP, permission: 'ORDERS_VIEW' },
        { to: '/inventory/stock-levels', icon: HiOutlineArchive, label: t('modules.stockLevels') || 'Stock Levels', roles: MGMT_SUP, permission: 'ORDERS_VIEW' },
        { to: '/inventory/sheet-reservations', icon: HiOutlineDocumentDuplicate, label: 'Sheet Reservations', roles: MGMT_SUP, permission: 'ORDERS_VIEW' },
        { to: '/inventory/edge-band-plan', icon: HiOutlineScissors, label: 'Edge Band Plan', roles: MGMT_SUP, permission: 'ORDERS_VIEW' },
        { to: '/inventory/stock-control', icon: HiOutlineArchive, label: 'Stock Control', roles: MGMT_SUP, permission: 'ORDERS_VIEW' },
        { to: '/inventory/material-requisitions', icon: HiOutlineClipboardCheck, label: 'Material Reqs', roles: MGMT_SUP, permission: 'ORDERS_VIEW' },
        { to: '/inventory/requisitions', icon: HiOutlineClipboardList, label: 'General Reqs', roles: MGMT_SUP, permission: 'ORDERS_VIEW' },
        { to: '/inventory/suppliers', icon: HiOutlineTruck, label: 'Suppliers', roles: MGMT_SUP, permission: 'ORDERS_VIEW' },
        { to: '/purchasing/purchase-orders', icon: HiOutlineShoppingCart, label: 'Purchase Orders', roles: MGMT_SUP, permission: 'ORDERS_VIEW' },
        { to: '/availability/material-requirements', icon: HiOutlineClipboardCheck, label: t('modules.materialRequirements') || 'Mat. Requirements', roles: MGMT_SUP, permission: 'ORDERS_VIEW' },
        { to: '/availability/shortages', icon: HiOutlineExclamationCircle, label: t('modules.shortageAlerts') || 'Shortages', roles: MGMT_SUP, permission: 'ORDERS_VIEW' },
        { to: '/logistics/delivery-notes', icon: HiOutlineTruck, label: 'Delivery Notes', roles: MGMT_SUP, permission: 'ORDERS_VIEW' },
      ],
    },
    {
      label: 'Sales',
      items: [
        { to: '/sales/customers', icon: HiOutlineUsers, label: 'Customers', roles: MGMT_SUP, permission: 'ORDERS_VIEW' },
        { to: '/sales/quotations', icon: HiOutlineClipboardList, label: 'Quotations', roles: MGMT_SUP, permission: 'ORDERS_VIEW' },
        { to: '/financials/sales-invoices', icon: HiOutlineDocumentDuplicate, label: 'Sales Invoices', roles: MGMT_SUP, permission: 'ORDERS_VIEW' },
        { to: '/financials/zatca', icon: HiOutlineDocumentDuplicate, label: 'ZATCA E-Invoicing', roles: MGMT_SUP, permission: 'ORDERS_VIEW' },
      ],
    },
    {
      label: 'Finance',
      items: [
        { to: '/financials/payments', icon: HiOutlineCurrencyDollar, label: 'Payments', roles: MGMT_SUP, permission: 'ORDERS_VIEW' },
        { to: '/financials/expenses', icon: HiOutlineClipboardList, label: 'Expenses', roles: MGMT_SUP, permission: 'ORDERS_VIEW' },
        { to: '/financials/cash-accounts', icon: HiOutlineCurrencyDollar, label: 'Cash Accounts', roles: MGMT_SUP, permission: 'ORDERS_VIEW' },
        { to: '/financials/bank-recon', icon: HiOutlineDatabase, label: 'Bank Reconciliation', roles: MGMT, permission: 'ORDERS_VIEW' },
        { to: '/financials/ar-aging', icon: HiOutlineChartBar, label: 'AR Aging', roles: MGMT_SUP, permission: 'ORDERS_VIEW' },
        { to: '/financials/ap-aging', icon: HiOutlineChartBar, label: 'AP Aging', roles: MGMT_SUP, permission: 'ORDERS_VIEW' },
        { to: '/financials/cost-variance', icon: HiOutlineChartBar, label: 'Cost Variance', roles: MGMT_SUP, permission: 'ORDERS_VIEW' },
      ],
    },
    {
      label: 'Accounting',
      items: [
        { to: '/accounting/chart-of-accounts', icon: HiOutlineCollection, label: 'Chart of Accounts', roles: MGMT_SUP, permission: 'ORDERS_VIEW' },
        { to: '/accounting/journal-entries', icon: HiOutlineClipboardCheck, label: 'Journal Entries', roles: MGMT_SUP, permission: 'ORDERS_VIEW' },
        { to: '/accounting/trial-balance', icon: HiOutlineChartBar, label: 'Trial Balance', roles: MGMT_SUP, permission: 'ORDERS_VIEW' },
        { to: '/accounting/profit-loss', icon: HiOutlineCurrencyDollar, label: 'Profit & Loss', roles: MGMT_SUP, permission: 'ORDERS_VIEW' },
        { to: '/accounting/balance-sheet', icon: HiOutlineDocumentDuplicate, label: 'Balance Sheet', roles: MGMT_SUP, permission: 'ORDERS_VIEW' },
        { to: '/accounting/vat-return', icon: HiOutlineDocumentDuplicate, label: 'VAT Return', roles: MGMT, permission: 'ORDERS_VIEW' },
        { to: '/accounting/budgets', icon: HiOutlineChartBar, label: 'Budgets', roles: MGMT, permission: 'ORDERS_VIEW' },
        { to: '/accounting/fixed-assets', icon: HiOutlineCube, label: 'Fixed Assets', roles: MGMT, permission: 'ORDERS_VIEW' },
        { to: '/accounting/cost-centres', icon: HiOutlineOfficeBuilding, label: 'Cost Centres', roles: MGMT },
        { to: '/accounting/periods', icon: HiOutlineArchive, label: 'Fiscal Periods', roles: MGMT, permission: 'ORDERS_VIEW' },
        { to: '/accounting/month-close', icon: HiOutlineClipboardCheck, label: 'Month Close', roles: MGMT },
        { to: '/accounting/gl-settings', icon: HiOutlineAdjustments, label: 'GL Settings', roles: MGMT },
      ],
    },
    {
      label: 'HR & Payroll',
      items: [
        { to: '/hr/my-portal', icon: HiOutlineUsers, label: 'My Portal', roles: ALL_ROLES },
        { to: '/hr/employees', icon: HiOutlineUsers, label: 'Employees', roles: MGMT_SUP, permission: 'ORDERS_VIEW' },
        { to: '/hr/salary-structure', icon: HiOutlineCurrencyDollar, label: 'Salary Structure', roles: MGMT_SUP, permission: 'ORDERS_VIEW' },
        { to: '/hr/payroll', icon: HiOutlineCurrencyDollar, label: 'Payroll Runs', roles: MGMT_SUP, permission: 'ORDERS_VIEW' },
        { to: '/hr/attendance', icon: HiOutlineClipboardCheck, label: 'Attendance', roles: MGMT_SUP, permission: 'ORDERS_VIEW' },
        { to: '/hr/loans', icon: HiOutlineCurrencyDollar, label: 'Loans', roles: MGMT_SUP, permission: 'ORDERS_VIEW' },
      ],
    },
    {
      label: 'Admin',
      items: [
        { to: '/settings/operations', icon: HiOutlineAdjustments, label: t('nav.operationsSettings'), roles: MGMT },
        { to: '/settings/zatca', icon: HiOutlineAdjustments, label: 'ZATCA Config', roles: MGMT },
        { to: '/settings/exchange-rates', icon: HiOutlineCurrencyDollar, label: 'Exchange Rates', roles: MGMT },
        { to: '/financials/expense-categories', icon: HiOutlineCollection, label: 'Expense Categories', roles: MGMT, permission: 'ORDERS_VIEW' },
        { to: '/users', icon: HiOutlineUsers, label: t('nav.users'), roles: ['ADMIN'], permission: 'USERS_VIEW' },
        { to: '/audit-log', icon: HiOutlineClipboardCheck, label: t('nav.auditLog'), roles: ['ADMIN'], permission: 'AUDIT_LOG_VIEW' },
        { to: '/backup', icon: HiOutlineDatabase, label: t('nav.backup'), roles: ['ADMIN'] },
        { to: '/notifications-help', icon: HiOutlineQuestionMarkCircle, label: t('nav.notificationHelp'), roles: ALL_ROLES },
      ],
    },
  ].map((section) => ({
    ...section,
    items: section.items.filter((item) => {
      if (!user?.role) return false;
      if (item.enabled === false) return false;
      if (item.permission) return hasPermission(item.permission);
      return item.roles.includes(user.role);
    }),
  })).filter((section) => section.items.length > 0);

  // Filter sections based on search query
  const filteredSections = useMemo(() => {
    if (!searchQuery.trim()) return NAV_SECTIONS;
    const q = searchQuery.toLowerCase();
    return NAV_SECTIONS
      .map((section) => ({
        ...section,
        items: section.items.filter(
          (item) =>
            item.label.toLowerCase().includes(q) ||
            section.label.toLowerCase().includes(q)
        ),
      }))
      .filter((section) => section.items.length > 0);
  }, [searchQuery, NAV_SECTIONS]);

  useEffect(() => {
    const loadCount = () => api.get('/alerts/count').then(r => setAlertCount(r.data.count)).catch(() => {});
    loadCount();
    const interval = setInterval(loadCount, 30000);
    return () => clearInterval(interval);
  }, []);

  // Poll unread chat count
  useEffect(() => {
    const loadChatUnread = () => api.get('/chat/unread').then(r => setChatUnread(r.data.totalUnread ?? 0)).catch(() => {});
    loadChatUnread();
    const interval = setInterval(loadChatUnread, 15000);
    return () => clearInterval(interval);
  }, []);

  // Capture PWA install prompt
  useEffect(() => {
    const handler = (e: any) => {
      e.preventDefault();
      setDeferredPrompt(e);
    };
    window.addEventListener('beforeinstallprompt', handler);
    return () => window.removeEventListener('beforeinstallprompt', handler);
  }, []);

  const handleInstallClick = async () => {
    if (!deferredPrompt) return;
    deferredPrompt.prompt();
    const { outcome } = await deferredPrompt.userChoice;
    if (outcome === 'accepted') {
      setDeferredPrompt(null);
    }
  };

  // Keyboard shortcut: Ctrl+K to focus search
  useEffect(() => {
    const handler = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key === 'k') {
        e.preventDefault();
        if (sidebarCollapsed) {
          setSidebarCollapsed(false);
        }
        setTimeout(() => searchInputRef.current?.focus(), 100);
      }
    };
    window.addEventListener('keydown', handler);
    return () => window.removeEventListener('keydown', handler);
  }, [sidebarCollapsed]);

  // WebSocket - live production updates shown as toasts
  useSocket({
    showToasts: soundEnabled,
    onNewAlert: () => setAlertCount(c => c + 1),
    onChatMessage: () => setChatUnread(c => c + 1),
  });

  // Push notifications - auto-subscribe on login
  usePushNotifications();

  const handleLogout = () => {
    logout();
    navigate('/login');
  };

  const changeLang = (code: string) => {
    i18n.changeLanguage(code);
    setLangMenuOpen(false);
  };

  const currentLang = LANGUAGES.find(l => l.code === i18n.language) || LANGUAGES[0];

  return (
    <div className="dashboard-layout">
      {/* -- Mobile Overlay --------------------------------------- */}
      {sidebarOpen && (
        <div className="sidebar-overlay" onClick={() => setSidebarOpen(false)} />
      )}

      {/* -- Sidebar -------------------------------------------- */}
      <aside className={`sidebar ${sidebarOpen ? 'open' : ''} ${sidebarCollapsed ? 'collapsed' : ''}`} id="sidebar">
        <div className="sidebar-header">
          <div className="sidebar-logo">
            <img src="/logo.png" alt="Majestic Logo" style={{ width: '40px', height: 'auto', flexShrink: 0, filter: 'invert(1) brightness(1.5)', mixBlendMode: 'screen' }} />
            <span className="sidebar-title" style={{ fontSize: '1rem', whiteSpace: 'nowrap' }}>{t('app.title')}</span>
          </div>
          <button
            className="sidebar-collapse-btn"
            onClick={() => setSidebarCollapsed(!sidebarCollapsed)}
            title={sidebarCollapsed ? 'Expand sidebar' : 'Collapse sidebar'}
          >
            {sidebarCollapsed ? <HiOutlineChevronRight size={14} /> : <HiOutlineChevronLeft size={14} />}
          </button>
        </div>

        {/* -- Search ------------------------------------------ */}
        {!sidebarCollapsed && (
          <div className="sidebar-search-wrap">
            <div className="sidebar-nav-search">
              <HiOutlineSearch size={16} />
              <input
                ref={searchInputRef}
                type="text"
                placeholder={`Search... (Ctrl+K)`}
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
              />
              {searchQuery && (
                <button
                  className="sidebar-search-clear"
                  onClick={() => setSearchQuery('')}
                  title="Clear search"
                >
                  ✕
                </button>
              )}
            </div>
          </div>
        )}

        <nav className="sidebar-nav">
          {filteredSections.length === 0 && searchQuery && (
            <div className="sidebar-no-results">
              No matching pages found
            </div>
          )}
          {filteredSections.map((section) => (
            <SidebarSection
              key={section.label}
              label={section.label}
              defaultOpen={!searchQuery ? true : true}
              isCollapsed={sidebarCollapsed}
            >
              {section.items.map((item) => {
                const badge =
                  item.to === '/alerts' && alertCount > 0 ? alertCount :
                  item.to === '/chat' && chatUnread > 0 ? chatUnread :
                  null;
                return (
                  <NavLink
                    key={item.to}
                    to={item.to}
                    end={item.to === '/'}
                    className={({ isActive }) =>
                      `sidebar-link ${isActive ? 'sidebar-link-active' : ''}`
                    }
                    data-tooltip={item.label}
                    onClick={() => {
                      setSidebarOpen(false);
                      if (item.to === '/chat') setChatUnread(0);
                      if (item.to === '/alerts') setAlertCount(0);
                    }}
                  >
                    <item.icon size={20} />
                    <span>{item.label}</span>
                    {badge !== null && (
                      <span className="nav-badge">{badge > 99 ? '99+' : badge}</span>
                    )}
                  </NavLink>
                );
              })}
            </SidebarSection>
          ))}
        </nav>

        <div className="sidebar-footer">
          <div className="sidebar-user" onClick={() => setIsProfileModalOpen(true)} style={{ cursor: 'pointer' }} role="button" tabIndex={0}>
            <div className="sidebar-avatar" style={user?.avatarUrl ? { padding: 0 } : {}}>
              {user?.avatarUrl ? (
                <img src={user.avatarUrl} alt="Avatar" style={{ width: '100%', height: '100%', borderRadius: '50%', objectFit: 'cover', objectPosition: 'center 15%' }} />
              ) : (
                user?.name?.charAt(0)?.toUpperCase() || 'U'
              )}
            </div>
            <div className="sidebar-user-info">
              <span className="sidebar-user-name truncate">{user?.name}</span>
              <span className="sidebar-user-role">{t(`users.roles.${user?.role}`, { defaultValue: user?.role?.replace('_', ' ') }) as string}</span>
            </div>
          </div>
          <div className="sidebar-footer-actions">
            <button className="btn btn-ghost btn-sm" onClick={handleLogout} title={t('common.logout')} id="logout-btn">
              <HiOutlineLogout size={18} />
            </button>
            <button
              className="btn btn-ghost btn-sm"
              onClick={() => {
                const next = !soundEnabled;
                setSoundEnabled(next);
                localStorage.setItem('pms-sound', next ? 'on' : 'off');
              }}
              title={soundEnabled ? t('nav.muteNotifications') : t('nav.unmuteNotifications')}
            >
              {soundEnabled ? <HiOutlineVolumeUp size={18} /> : <HiOutlineVolumeOff size={18} style={{ opacity: 0.5 }} />}
            </button>
          </div>
        </div>
      </aside>

      {/* -- Main Content --------------------------------------- */}
      <main className={`main-content ${sidebarCollapsed ? 'sidebar-collapsed' : ''}`}>
        <UnreadBanner />
        <AmendmentBanner />
        <div className="topbar">
          <div className="topbar-left">
            <button 
              className="btn btn-ghost btn-sm menu-toggle-btn" 
              onClick={() => {
                if (window.innerWidth < 768) {
                  setSidebarOpen(!sidebarOpen);
                } else {
                  setSidebarCollapsed(!sidebarCollapsed);
                }
              }}
            >
              <HiOutlineMenu size={24} />
            </button>
          </div>
          <div className="topbar-right">
            {/* -- Install App Button ------------------------------ */}
            {deferredPrompt && (
              <button 
                className="btn btn-primary btn-sm" 
                onClick={handleInstallClick}
                style={{ display: 'flex', alignItems: 'center', gap: '6px', marginRight: '8px' }}
              >
                <HiOutlineDownload size={16} />
                <span className="hide-on-mobile">{t('nav.install')}</span>
              </button>
            )}

            {/* -- Language Switcher ------------------------------- */}
            <div className="lang-switcher" style={{ position: 'relative' }}>
              <button
                className="btn btn-ghost btn-sm lang-trigger"
                onClick={() => setLangMenuOpen(!langMenuOpen)}
                title={t('nav.language')}
              >
                <HiOutlineTranslate size={18} />
                <span className="lang-code">{currentLang.code.toUpperCase()}</span>
              </button>
              {langMenuOpen && (
                <div className="lang-dropdown">
                  {LANGUAGES.map(lang => (
                    <button
                      key={lang.code}
                      className={`lang-option ${lang.code === i18n.language ? 'lang-active' : ''}`}
                      onClick={() => changeLang(lang.code)}
                    >
                      <span className="lang-label">{lang.label}</span>
                      <span className="lang-code-sm">{lang.code.toUpperCase()}</span>
                    </button>
                  ))}
                </div>
              )}
            </div>

            {/* -- Theme Toggle ------------------------------------ */}
            <button
              className="btn btn-ghost btn-sm"
              onClick={toggleTheme}
              title={isDarkMode ? 'Switch to Light Mode' : 'Switch to Dark Mode'}
              id="theme-toggle-btn"
            >
              {isDarkMode ? <HiOutlineSun size={20} /> : <HiOutlineMoon size={20} />}
            </button>

            {/* -- Share Access ------------------------------------ */}
            <button
              className="btn btn-ghost btn-sm"
              onClick={() => setIsShareModalOpen(true)}
              title="Share Network Access"
              id="share-access-btn"
            >
              <HiOutlineShare size={20} />
            </button>

            {/* -- Global QR Scanner ---------------------------------- */}
            <GlobalScanner />

            <button className="btn btn-ghost btn-sm" id="alerts-btn" onClick={() => navigate('/alerts')} style={{ position: 'relative' }}>
              <HiOutlineBell size={20} />
              {alertCount > 0 && <span className="alert-badge">{alertCount}</span>}
            </button>
          </div>
        </div>

        <div className="page-content">
          <Outlet />
        </div>
      </main>

      {isProfileModalOpen && <ProfileModal onClose={() => setIsProfileModalOpen(false)} />}
      {isShareModalOpen && <ShareAccessModal onClose={() => setIsShareModalOpen(false)} />}
    </div>
  );
}
