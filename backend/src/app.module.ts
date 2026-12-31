// ============================================================
// App Module - root module wiring all features
// ============================================================

import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { ScheduleModule } from '@nestjs/schedule';
import { APP_INTERCEPTOR, APP_FILTER } from '@nestjs/core';

// Core
import { PrismaModule } from './prisma/prisma.module';
import { CommonModule } from './common/common.module';

// Feature Modules
import { AuthModule } from './auth/auth.module';
import { UsersModule } from './users/users.module';
import { DepartmentsModule } from './departments/departments.module';
import { MachinesModule } from './machines/machines.module';
import { OrdersModule } from './orders/orders.module';
import { ItemsModule } from './items/items.module';
import { WorkflowsModule } from './workflows/workflows.module';
import { TrackingModule } from './tracking/tracking.module';
import { DashboardModule } from './dashboard/dashboard.module';
import { CapacityModule } from './capacity/capacity.module';
import { AlertsModule } from './alerts/alerts.module';
import { ImportModule } from './import/import.module';
import { ReportsModule } from './reports/reports.module';
import { AuditModule } from './audit/audit.module';
import { ChatModule } from './chat/chat.module';
import { PushModule } from './push/push.module';
import { HealthModule } from './health/health.module';
import { validateEnv } from './config/env.validation';
import { SettingsModule } from './settings/settings.module';
import { BackupModule } from './backup/backup.module';
import { SuggestionsModule } from './suggestions/suggestions.module';
import { ProductConfigModule } from './product-config/product-config.module';
import { BomModule } from './bom/bom.module';
import { CuttingModule } from './cutting/cutting.module';
import { InventoryModule } from './inventory/inventory.module';
import { PreCalculatedOrdersModule } from './precalculated-orders/precalculated-orders.module';
import { LogisticsModule } from './logistics/logistics.module';
import { AccountingModule } from './accounting/accounting.module';
import { FinancialsModule } from './financials/financials.module';
import { HrModule } from './hr/hr.module';
import { SalesModule } from './sales/sales.module';
import { AmendmentsModule } from './amendments/amendments.module';
import { PolyBoardModule } from './imports/polyboard/polyboard.module';
import { BomRulesModule } from './bom-rules/bom-rules.module';
import { DemandModule } from './demand/demand.module';
import { PaymentsModule } from './payments/payments.module';
import { ExpensesModule } from './expenses/expenses.module';
import { ZatcaModule } from './zatca/zatca.module';
import { BankReconModule } from './bank-recon/bank-recon.module';
import { FixedAssetsModule } from './fixed-assets/fixed-assets.module';
import { BudgetsModule } from './budgets/budgets.module';
import { CurrencyModule } from './currency/currency.module';

// Common
import { AuditInterceptor } from './common/interceptors/audit.interceptor';
import { GlobalExceptionFilter } from './common/filters/http-exception.filter';

@Module({
  imports: [
    // Config - loads .env from project root
    ConfigModule.forRoot({
      isGlobal: true,
      envFilePath: ['.env', '../.env'],
      validate: validateEnv,
    }),

    // Scheduler for cron jobs (auto-PO, scheduled backups)
    ScheduleModule.forRoot(),

    // Database
    PrismaModule,
    CommonModule,

    // Features
    AuthModule,
    UsersModule,
    DepartmentsModule,
    MachinesModule,
    OrdersModule,
    ItemsModule,
    WorkflowsModule,
    TrackingModule,
    DashboardModule,
    ReportsModule,
    AuditModule,
    CapacityModule,
    AlertsModule,
    ImportModule,
    ChatModule,
    PushModule,
    HealthModule,
    SettingsModule,
    BackupModule,
    SuggestionsModule,
    ProductConfigModule,
    BomModule,
    CuttingModule,
    InventoryModule,
    PreCalculatedOrdersModule,
    LogisticsModule,
    AccountingModule,
    FinancialsModule,
    HrModule,
    SalesModule,
    AmendmentsModule,
    PolyBoardModule,
    BomRulesModule,
    DemandModule,
    PaymentsModule,
    ExpensesModule,
    ZatcaModule,
    BankReconModule,
    FixedAssetsModule,
    BudgetsModule,
    CurrencyModule,
  ],
  providers: [
    // Global audit logging for all mutations
    {
      provide: APP_INTERCEPTOR,
      useClass: AuditInterceptor,
    },
    // Global exception filter
    {
      provide: APP_FILTER,
      useClass: GlobalExceptionFilter,
    },
  ],
})
export class AppModule {}
