// ============================================================
// App - Root component with routing + role-based access control
// ============================================================

import { lazy, Suspense } from 'react';
import { Routes, Route, Navigate } from 'react-router-dom';
import { Toaster } from 'react-hot-toast';
import { useAuthStore } from './store/authStore';
import { usePermissions } from './hooks/usePermissions';

// Layouts
import DashboardLayout from './layouts/DashboardLayout/DashboardLayout';

// Pages - lazy loaded
const LoginPage = lazy(() => import('./pages/Login/Login'));
const DashboardPage = lazy(() => import('./pages/Dashboard/Dashboard'));
const OrdersPage = lazy(() => import('./pages/Orders/Orders'));
const OrderDetailPage = lazy(() => import('./pages/Orders/OrderDetail'));
const TrackingPage = lazy(() => import('./pages/Tracking/Tracking'));
const WorkflowsPage = lazy(() => import('./pages/Workflows/Workflows'));
const MachinesPage = lazy(() => import('./pages/Machines/Machines'));
const UsersPage = lazy(() => import('./pages/Users/Users'));
const CapacityPage = lazy(() => import('./pages/Capacity/Capacity'));
const AlertsPage = lazy(() => import('./pages/Alerts/Alerts'));
const ImportPage = lazy(() => import('./pages/ImportAI/ImportAI'));
const WorkCenterPage = lazy(() => import('./pages/WorkCenter/WorkCenter'));
const ReportsPage = lazy(() => import('./pages/Reports/Reports'));
const AuditLogPage = lazy(() => import('./pages/AuditLog/AuditLog'));
const ChatPage = lazy(() => import('./pages/Chat/Chat'));
const NotificationHelpPage = lazy(() => import('./pages/Help/NotificationHelp'));
const OperationsSettingsPage = lazy(() => import('./pages/Settings/OperationsSettings'));
const BrandingSettingsPage = lazy(() => import('./pages/Settings/BrandingSettingsPage'));
const BackupPage = lazy(() => import('./pages/Backup/Backup'));
const ModelsPage = lazy(() => import('./pages/ProductConfig/ModelsPage'));
const ConfigurationGroupsPage = lazy(() => import('./pages/ProductConfig/ConfigurationGroupsPage'));
const OptionsPage = lazy(() => import('./pages/ProductConfig/OptionsPage'));
const BomTemplatesPage = lazy(() => import('./pages/ProductConfig/BomTemplatesPage'));
const ConstructionMethodsPage = lazy(() => import('./pages/ProductConfig/ConstructionMethodsPage'));
const ConfiguredItemsPage = lazy(() => import('./pages/ProductConfig/ConfiguredItemsPage'));
const MaterialsPage = lazy(() => import('./pages/Inventory/MaterialsPage'));
const StockLevelsPage = lazy(() => import('./pages/Inventory/StockLevelsPage'));
const SheetReservationsPage = lazy(() => import('./pages/Inventory/SheetReservationsPage'));
const EdgeBandPlanPage = lazy(() => import('./pages/Inventory/EdgeBandPlanPage'));
const StockControlPage = lazy(() => import('./pages/Inventory/StockControlPage'));
const MaterialRequisitionsPage = lazy(() => import('./pages/Inventory/MaterialRequisitionsPage'));
const RequisitionsPage = lazy(() => import('./pages/Inventory/RequisitionsPage'));
const SuppliersPage = lazy(() => import('./pages/Inventory/SuppliersPage'));
const PurchaseOrdersPage = lazy(() => import('./pages/Inventory/PurchaseOrdersPage'));
const MaterialRequirementsPage = lazy(() => import('./pages/Inventory/MaterialRequirementsPage'));
const ShortageAlertsPage = lazy(() => import('./pages/Inventory/ShortageAlertsPage'));
const DemandPage = lazy(() => import('./pages/Inventory/DemandPage'));
const CuttingOptimizationPage = lazy(() => import('./pages/Cutting/CuttingOptimizationPage'));
const PreCalculatedOrdersPage = lazy(() => import('./pages/PreCalculatedOrders/PreCalculatedOrders'));
const CostComparisonPage = lazy(() => import('./pages/Reports/CostComparisonPage'));
const CostReportPage = lazy(() => import('./pages/Reports/CostReportPage'));
const ThroughputPage = lazy(() => import('./pages/Reports/ThroughputPage'));
const ItemDemandPage = lazy(() => import('./pages/Reports/ItemDemandPage'));
const CompletedOrdersReportPage = lazy(() => import('./pages/Reports/CompletedOrdersReportPage'));

// New Modules
const DeliveryNotesPage = lazy(() => import('./pages/Logistics/DeliveryNotesPage').then(m => ({ default: m.DeliveryNotesPage })));
const ChartOfAccountsPage = lazy(() => import('./pages/Accounting/ChartOfAccountsPage').then(m => ({ default: m.ChartOfAccountsPage })));
const JournalEntriesPage = lazy(() => import('./pages/Accounting/JournalEntriesPage').then(m => ({ default: m.JournalEntriesPage })));
const TrialBalancePage = lazy(() => import('./pages/Accounting/TrialBalancePage').then(m => ({ default: m.TrialBalancePage })));
const ProfitLossPage = lazy(() => import('./pages/Accounting/ProfitLossPage').then(m => ({ default: m.ProfitLossPage })));
const BalanceSheetPage = lazy(() => import('./pages/Accounting/BalanceSheetPage').then(m => ({ default: m.BalanceSheetPage })));
const PeriodsPage = lazy(() => import('./pages/Accounting/PeriodsPage').then(m => ({ default: m.PeriodsPage })));
const GLSettingsPage = lazy(() => import('./pages/Accounting/GLSettingsPage').then(m => ({ default: m.GLSettingsPage })));
const SalesInvoicesPage = lazy(() => import('./pages/Financials/SalesInvoicesPage').then(m => ({ default: m.SalesInvoicesPage })));
const CostVarianceReportPage = lazy(() => import('./pages/Financials/CostVarianceReportPage').then(m => ({ default: m.CostVarianceReportPage })));
const PaymentsPage = lazy(() => import('./pages/Financials/PaymentsPage').then(m => ({ default: m.PaymentsPage })));
const ARAgingPage = lazy(() => import('./pages/Financials/ARAgingPage').then(m => ({ default: m.ARAgingPage })));
const APAgingPage = lazy(() => import('./pages/Financials/APAgingPage').then(m => ({ default: m.APAgingPage })));
const ExpensesPage = lazy(() => import('./pages/Expenses/ExpensesPage').then(m => ({ default: m.ExpensesPage })));
const CashAccountsPage = lazy(() => import('./pages/Expenses/CashAccountsPage').then(m => ({ default: m.CashAccountsPage })));
const ExpenseCategoriesPage = lazy(() => import('./pages/Expenses/ExpenseCategoriesPage').then(m => ({ default: m.ExpenseCategoriesPage })));
const EmployeesPage = lazy(() => import('./pages/HR/EmployeesPage').then(m => ({ default: m.EmployeesPage })));
const PayrollPage = lazy(() => import('./pages/HR/PayrollPage').then(m => ({ default: m.PayrollPage })));
const CustomersPage = lazy(() => import('./pages/Sales/CustomersPage').then(m => ({ default: m.CustomersPage })));
const QuotationsPage = lazy(() => import('./pages/Sales/QuotationsPage').then(m => ({ default: m.QuotationsPage })));
const AttendancePage = lazy(() => import('./pages/HR/AttendancePage').then(m => ({ default: m.AttendancePage })));
const SalaryStructurePage = lazy(() => import('./pages/HR/SalaryStructurePage').then(m => ({ default: m.SalaryStructurePage })));
const MonthClosePage = lazy(() => import('./pages/Accounting/MonthClosePage').then(m => ({ default: m.MonthClosePage })));
const CostCentresPage = lazy(() => import('./pages/Accounting/CostCentresPage').then(m => ({ default: m.CostCentresPage })));
const LoansPage = lazy(() => import('./pages/HR/LoansPage').then(m => ({ default: m.LoansPage })));
const ZatcaSettingsPage = lazy(() => import('./pages/Settings/ZatcaSettingsPage').then(m => ({ default: m.ZatcaSettingsPage })));
const ZatcaInvoicesPage = lazy(() => import('./pages/Financials/ZatcaInvoicesPage').then(m => ({ default: m.ZatcaInvoicesPage })));
const BankReconciliationPage = lazy(() => import('./pages/Financials/BankReconciliationPage').then(m => ({ default: m.BankReconciliationPage })));
const FixedAssetsPage = lazy(() => import('./pages/Accounting/FixedAssetsPage').then(m => ({ default: m.FixedAssetsPage })));
const BudgetsPage = lazy(() => import('./pages/Accounting/BudgetsPage').then(m => ({ default: m.BudgetsPage })));
const VatReturnPage = lazy(() => import('./pages/Accounting/VatReturnPage').then(m => ({ default: m.VatReturnPage })));
const ExchangeRatesPage = lazy(() => import('./pages/Settings/ExchangeRatesPage').then(m => ({ default: m.ExchangeRatesPage })));
const MyPortalPage = lazy(() => import('./pages/HR/MyPortalPage').then(m => ({ default: m.MyPortalPage })));
const BomRulesPage = lazy(() => import('./pages/ProductConfig/BomRulesPlaceholderPage'));
const BomRulesSettingsPage = lazy(() => import('./pages/ProductConfig/BomRulesSettingsPage'));
const LaborRatesPage = lazy(() => import('./pages/ProductConfig/LaborRatesPage'));
const PolyBoardImportPage = lazy(() => import('./pages/ProductConfig/PolyBoardImportPage'));

// Protected route wrapper
function ProtectedRoute({ children }: { children: React.ReactNode }) {
  const { isAuthenticated } = useAuthStore();
  if (!isAuthenticated) return <Navigate to="/login" replace />;
  return <>{children}</>;
}

// Role-based route guard
function RoleRoute({ children, roles }: { children: React.ReactNode; roles: string[] }) {
  const { user } = useAuthStore();
  if (!user?.role || !roles.includes(user.role)) {
    return <Navigate to="/" replace />;
  }
  return <>{children}</>;
}

// Granular permission-based route guard
function PermissionRoute({ children, reqPerm }: { children: React.ReactNode; reqPerm: string }) {
  const { hasPermission, user } = usePermissions();
  if (!user) return <Navigate to="/" replace />;
  if (!hasPermission(reqPerm)) {
    // Redirect to a safe zone (Dashboard)
    return <Navigate to="/" replace />;
  }
  return <>{children}</>;
}

// Loading fallback
const PageLoader = () => (
  <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', height: '60vh' }}>
    <div className="animate-pulse" style={{ color: 'var(--text-muted)' }}>Loading...</div>
  </div>
);

const MGMT = ['ADMIN', 'PRODUCTION_MANAGER'];
const MGMT_SUP = ['ADMIN', 'PRODUCTION_MANAGER', 'SUPERVISOR'];

export default function App() {
  return (
    <>
      <Toaster
        position="top-right"
        toastOptions={{
          style: {
            background: 'var(--bg-secondary)',
            color: 'var(--text-primary)',
            border: '1px solid var(--border-color)',
            borderRadius: 'var(--radius-md)',
          },
        }}
      />

      <Suspense fallback={<PageLoader />}>
        <Routes>
          {/* Public */}
          <Route path="/login" element={<LoginPage />} />

          {/* Protected - Dashboard Layout */}
          <Route
            element={
              <ProtectedRoute>
                <DashboardLayout />
              </ProtectedRoute>
            }
          >
            {/* All roles */}
            <Route index element={<DashboardPage />} />
            <Route path="tracking" element={<PermissionRoute reqPerm="TRACKING_VIEW"><TrackingPage /></PermissionRoute>} />
            <Route path="alerts" element={<PermissionRoute reqPerm="ALERTS_VIEW"><AlertsPage /></PermissionRoute>} />
            <Route path="chat" element={<PermissionRoute reqPerm="COMM_CHAT"><ChatPage /></PermissionRoute>} />
            <Route path="notifications-help" element={<NotificationHelpPage />} />

            {/* Granular Module Access */}
            <Route path="orders" element={<PermissionRoute reqPerm="ORDERS_VIEW"><OrdersPage /></PermissionRoute>} />
            <Route path="orders/:id" element={<PermissionRoute reqPerm="ORDERS_VIEW"><OrderDetailPage /></PermissionRoute>} />
            <Route path="work-center" element={<PermissionRoute reqPerm="WORKCENTER_VIEW"><WorkCenterPage /></PermissionRoute>} />

            <Route path="workflows" element={<PermissionRoute reqPerm="WORKFLOWS_VIEW"><WorkflowsPage /></PermissionRoute>} />
            <Route path="machines" element={<PermissionRoute reqPerm="MACHINES_VIEW"><MachinesPage /></PermissionRoute>} />
            <Route path="capacity" element={<PermissionRoute reqPerm="CAPACITY_VIEW"><CapacityPage /></PermissionRoute>} />
            <Route path="reports" element={<PermissionRoute reqPerm="REPORTS_VIEW"><ReportsPage /></PermissionRoute>} />
            <Route path="import" element={<PermissionRoute reqPerm="ORDERS_IMPORT"><ImportPage /></PermissionRoute>} />
            <Route path="settings/operations" element={<RoleRoute roles={MGMT}><OperationsSettingsPage /></RoleRoute>} />
            <Route path="settings/branding" element={<RoleRoute roles={MGMT}><BrandingSettingsPage /></RoleRoute>} />
            <Route path="settings/zatca" element={<RoleRoute roles={MGMT}><ZatcaSettingsPage /></RoleRoute>} />
            <Route path="settings/exchange-rates" element={<RoleRoute roles={MGMT}><ExchangeRatesPage /></RoleRoute>} />

            <Route path="users" element={<PermissionRoute reqPerm="USERS_VIEW"><UsersPage /></PermissionRoute>} />
            <Route path="audit-log" element={<PermissionRoute reqPerm="AUDIT_LOG_VIEW"><AuditLogPage /></PermissionRoute>} />
            <Route path="backup" element={<RoleRoute roles={['ADMIN']}><BackupPage /></RoleRoute>} />
            <Route path="product-config/models" element={<PermissionRoute reqPerm="ORDERS_VIEW"><ModelsPage /></PermissionRoute>} />
            <Route path="product-config/groups" element={<PermissionRoute reqPerm="ORDERS_VIEW"><ConfigurationGroupsPage /></PermissionRoute>} />
            <Route path="product-config/options" element={<PermissionRoute reqPerm="ORDERS_VIEW"><OptionsPage /></PermissionRoute>} />
            <Route path="product-config/bom-templates" element={<PermissionRoute reqPerm="ORDERS_VIEW"><BomTemplatesPage /></PermissionRoute>} />
            <Route path="product-config/import-polyboard" element={<PermissionRoute reqPerm="ORDERS_EDIT"><PolyBoardImportPage /></PermissionRoute>} />
            <Route path="product-config/construction-methods" element={<PermissionRoute reqPerm="ORDERS_VIEW"><ConstructionMethodsPage /></PermissionRoute>} />
            <Route path="product-config/configured-items" element={<PermissionRoute reqPerm="ORDERS_VIEW"><ConfiguredItemsPage /></PermissionRoute>} />
            <Route path="inventory/materials" element={<PermissionRoute reqPerm="ORDERS_VIEW"><MaterialsPage /></PermissionRoute>} />
            <Route path="inventory/stock-levels" element={<PermissionRoute reqPerm="ORDERS_VIEW"><StockLevelsPage /></PermissionRoute>} />
            <Route path="inventory/sheet-reservations" element={<PermissionRoute reqPerm="ORDERS_VIEW"><SheetReservationsPage /></PermissionRoute>} />
            <Route path="inventory/edge-band-plan" element={<PermissionRoute reqPerm="ORDERS_VIEW"><EdgeBandPlanPage /></PermissionRoute>} />
            <Route path="inventory/stock-control" element={<PermissionRoute reqPerm="ORDERS_VIEW"><StockControlPage /></PermissionRoute>} />
            <Route path="inventory/material-requisitions" element={<PermissionRoute reqPerm="ORDERS_VIEW"><MaterialRequisitionsPage /></PermissionRoute>} />
            <Route path="inventory/requisitions" element={<PermissionRoute reqPerm="ORDERS_VIEW"><RequisitionsPage /></PermissionRoute>} />
            <Route path="inventory/suppliers" element={<PermissionRoute reqPerm="ORDERS_VIEW"><SuppliersPage /></PermissionRoute>} />
            <Route path="inventory/demand" element={<PermissionRoute reqPerm="ORDERS_VIEW"><DemandPage /></PermissionRoute>} />
            <Route path="purchasing/purchase-orders" element={<PermissionRoute reqPerm="ORDERS_VIEW"><PurchaseOrdersPage /></PermissionRoute>} />
            <Route path="availability/material-requirements" element={<PermissionRoute reqPerm="ORDERS_VIEW"><MaterialRequirementsPage /></PermissionRoute>} />
            <Route path="availability/shortages" element={<PermissionRoute reqPerm="ORDERS_VIEW"><ShortageAlertsPage /></PermissionRoute>} />
            <Route path="cutting/optimization" element={<PermissionRoute reqPerm="ORDERS_VIEW"><CuttingOptimizationPage /></PermissionRoute>} />
            <Route path="precalculated-orders" element={<PermissionRoute reqPerm="ORDERS_VIEW"><PreCalculatedOrdersPage /></PermissionRoute>} />
            <Route path="reports/cost-comparison" element={<PermissionRoute reqPerm="REPORTS_VIEW"><CostComparisonPage /></PermissionRoute>} />
            <Route path="reports/cost-report" element={<PermissionRoute reqPerm="REPORTS_VIEW"><CostReportPage /></PermissionRoute>} />
            <Route path="reports/throughput" element={<PermissionRoute reqPerm="REPORTS_VIEW"><ThroughputPage /></PermissionRoute>} />
            <Route path="reports/item-demand" element={<PermissionRoute reqPerm="REPORTS_VIEW"><ItemDemandPage /></PermissionRoute>} />
            <Route path="reports/completed-orders" element={<PermissionRoute reqPerm="REPORTS_VIEW"><CompletedOrdersReportPage /></PermissionRoute>} />

            {/* Logistics & Logistics */}
            <Route path="logistics/delivery-notes" element={<PermissionRoute reqPerm="ORDERS_VIEW"><DeliveryNotesPage /></PermissionRoute>} />

            {/* Accounting */}
            <Route path="accounting/chart-of-accounts" element={<PermissionRoute reqPerm="ORDERS_VIEW"><ChartOfAccountsPage /></PermissionRoute>} />
            <Route path="accounting/journal-entries" element={<PermissionRoute reqPerm="ORDERS_VIEW"><JournalEntriesPage /></PermissionRoute>} />
            <Route path="accounting/trial-balance" element={<PermissionRoute reqPerm="ORDERS_VIEW"><TrialBalancePage /></PermissionRoute>} />
            <Route path="accounting/profit-loss" element={<PermissionRoute reqPerm="ORDERS_VIEW"><ProfitLossPage /></PermissionRoute>} />
            <Route path="accounting/balance-sheet" element={<PermissionRoute reqPerm="ORDERS_VIEW"><BalanceSheetPage /></PermissionRoute>} />
            <Route path="accounting/periods" element={<PermissionRoute reqPerm="ORDERS_VIEW"><PeriodsPage /></PermissionRoute>} />
            <Route path="accounting/gl-settings" element={<RoleRoute roles={MGMT}><GLSettingsPage /></RoleRoute>} />
            <Route path="accounting/cost-centres" element={<RoleRoute roles={MGMT}><CostCentresPage /></RoleRoute>} />
            <Route path="accounting/month-close" element={<RoleRoute roles={MGMT}><MonthClosePage /></RoleRoute>} />
            <Route path="accounting/fixed-assets" element={<PermissionRoute reqPerm="ORDERS_VIEW"><FixedAssetsPage /></PermissionRoute>} />
            <Route path="accounting/budgets" element={<PermissionRoute reqPerm="ORDERS_VIEW"><BudgetsPage /></PermissionRoute>} />
            <Route path="accounting/vat-return" element={<PermissionRoute reqPerm="ORDERS_VIEW"><VatReturnPage /></PermissionRoute>} />

            {/* Financials */}
            <Route path="financials/sales-invoices" element={<PermissionRoute reqPerm="ORDERS_VIEW"><SalesInvoicesPage /></PermissionRoute>} />
            <Route path="financials/cost-variance" element={<PermissionRoute reqPerm="ORDERS_VIEW"><CostVarianceReportPage /></PermissionRoute>} />
            <Route path="financials/payments" element={<PermissionRoute reqPerm="ORDERS_VIEW"><PaymentsPage /></PermissionRoute>} />
            <Route path="financials/ar-aging" element={<PermissionRoute reqPerm="ORDERS_VIEW"><ARAgingPage /></PermissionRoute>} />
            <Route path="financials/zatca" element={<PermissionRoute reqPerm="ORDERS_VIEW"><ZatcaInvoicesPage /></PermissionRoute>} />
            <Route path="financials/ap-aging" element={<PermissionRoute reqPerm="ORDERS_VIEW"><APAgingPage /></PermissionRoute>} />
            <Route path="financials/expenses" element={<PermissionRoute reqPerm="ORDERS_VIEW"><ExpensesPage /></PermissionRoute>} />
            <Route path="financials/cash-accounts" element={<PermissionRoute reqPerm="ORDERS_VIEW"><CashAccountsPage /></PermissionRoute>} />
            <Route path="financials/expense-categories" element={<RoleRoute roles={MGMT}><ExpenseCategoriesPage /></RoleRoute>} />
            <Route path="financials/bank-recon" element={<PermissionRoute reqPerm="ORDERS_VIEW"><BankReconciliationPage /></PermissionRoute>} />

            {/* HR */}
            <Route path="hr/employees" element={<PermissionRoute reqPerm="ORDERS_VIEW"><EmployeesPage /></PermissionRoute>} />
            <Route path="hr/payroll" element={<PermissionRoute reqPerm="ORDERS_VIEW"><PayrollPage /></PermissionRoute>} />
            <Route path="hr/attendance" element={<PermissionRoute reqPerm="ORDERS_VIEW"><AttendancePage /></PermissionRoute>} />
            <Route path="hr/salary-structure" element={<PermissionRoute reqPerm="ORDERS_VIEW"><SalaryStructurePage /></PermissionRoute>} />
            <Route path="hr/loans" element={<PermissionRoute reqPerm="ORDERS_VIEW"><LoansPage /></PermissionRoute>} />
            <Route path="hr/my-portal" element={<MyPortalPage />} />

            {/* BOM Rules */}
            <Route path="product-config/bom-rules" element={<PermissionRoute reqPerm="ORDERS_VIEW"><BomRulesPage /></PermissionRoute>} />
            <Route path="product-config/bom-rules-settings" element={<PermissionRoute reqPerm="ORDERS_EDIT"><BomRulesSettingsPage /></PermissionRoute>} />
            <Route path="product-config/labor-rates" element={<PermissionRoute reqPerm="ORDERS_VIEW"><LaborRatesPage /></PermissionRoute>} />

            {/* Sales & CRM */}
            <Route path="sales/customers" element={<PermissionRoute reqPerm="ORDERS_VIEW"><CustomersPage /></PermissionRoute>} />
            <Route path="sales/quotations" element={<PermissionRoute reqPerm="ORDERS_VIEW"><QuotationsPage /></PermissionRoute>} />
          </Route>

          {/* Catch-all */}
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </Suspense>
    </>
  );
}
