-- Catch-up script: ensures all dev columns/tables exist after restoring a live backup
-- Safe to run multiple times (all IF NOT EXISTS / IF EXISTS checks)

-- Pre-accounting columns (branding, quotation defaults, BOM versioning)
ALTER TABLE "app_settings" ADD COLUMN IF NOT EXISTS "branding" JSONB;
ALTER TABLE "app_settings" ADD COLUMN IF NOT EXISTS "quoteDefaults" JSONB;
ALTER TABLE "purchase_orders" ADD COLUMN IF NOT EXISTS "orderNumber" TEXT;
ALTER TABLE "bom_templates" ADD COLUMN IF NOT EXISTS "familyId" TEXT;
UPDATE "bom_templates" SET "familyId" = id WHERE "familyId" IS NULL;
ALTER TABLE "bom_templates" ADD COLUMN IF NOT EXISTS "version" INTEGER NOT NULL DEFAULT 1;
ALTER TABLE "bom_templates" ADD COLUMN IF NOT EXISTS "previousVersionId" TEXT;
ALTER TABLE "bom_templates" ADD COLUMN IF NOT EXISTS "isArchived" BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE "bom_templates" ADD COLUMN IF NOT EXISTS "sourceSystem" TEXT;
ALTER TABLE "bom_templates" ADD COLUMN IF NOT EXISTS "sourceSignature" TEXT;
ALTER TABLE "bom_templates" ADD COLUMN IF NOT EXISTS "referenceDims" JSONB;
ALTER TABLE "bom_templates" ADD COLUMN IF NOT EXISTS "parameterizationStatus" TEXT NOT NULL DEFAULT 'DRAFT';
ALTER TABLE "bom_templates" ADD COLUMN IF NOT EXISTS "samples" JSONB;
ALTER TABLE "sales_invoices" ADD COLUMN IF NOT EXISTS "actualMaterialCost" DOUBLE PRECISION DEFAULT 0;
ALTER TABLE "sales_invoices" ADD COLUMN IF NOT EXISTS "costVariance" DOUBLE PRECISION DEFAULT 0;
ALTER TABLE "sales_invoices" ADD COLUMN IF NOT EXISTS "variancePct" DOUBLE PRECISION DEFAULT 0;
ALTER TABLE "sales_invoices" ADD COLUMN IF NOT EXISTS "revenueJeId" TEXT;
ALTER TABLE "sales_invoices" ADD COLUMN IF NOT EXISTS "cogsJeId" TEXT;

-- Stage 1: GL Settings + production order field
ALTER TABLE "production_orders" ADD COLUMN IF NOT EXISTS "cogsJournalEntryId" TEXT;
ALTER TABLE "sales_invoices" ADD COLUMN IF NOT EXISTS "varianceJeId" TEXT;
ALTER TABLE "sales_invoices" ADD COLUMN IF NOT EXISTS "amountPaid" DOUBLE PRECISION NOT NULL DEFAULT 0;
ALTER TABLE "sales_invoices" ADD COLUMN IF NOT EXISTS "balanceDue" DOUBLE PRECISION NOT NULL DEFAULT 0;

-- Stage 2: Payments
CREATE TABLE IF NOT EXISTS "payments" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL DEFAULT 'default-tenant',
    "paymentNumber" TEXT NOT NULL,
    "direction" TEXT NOT NULL,
    "paymentDate" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "method" TEXT NOT NULL,
    "cashAccountId" TEXT,
    "bankReference" TEXT,
    "partyType" TEXT NOT NULL,
    "partyId" TEXT NOT NULL,
    "partyName" TEXT NOT NULL,
    "amount" DOUBLE PRECISION NOT NULL,
    "currency" TEXT NOT NULL DEFAULT 'SAR',
    "notes" TEXT,
    "journalEntryId" TEXT,
    "status" TEXT NOT NULL DEFAULT 'POSTED',
    "createdById" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "payments_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX IF NOT EXISTS "payments_tenantId_paymentNumber_key" ON "payments"("tenantId", "paymentNumber");
CREATE INDEX IF NOT EXISTS "payments_tenantId_direction_idx" ON "payments"("tenantId", "direction");
CREATE INDEX IF NOT EXISTS "payments_tenantId_partyType_partyId_idx" ON "payments"("tenantId", "partyType", "partyId");

CREATE TABLE IF NOT EXISTS "payment_allocations" (
    "id" TEXT NOT NULL,
    "paymentId" TEXT NOT NULL,
    "docType" TEXT NOT NULL,
    "docId" TEXT NOT NULL,
    "amount" DOUBLE PRECISION NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "payment_allocations_pkey" PRIMARY KEY ("id")
);
CREATE INDEX IF NOT EXISTS "payment_allocations_docType_docId_idx" ON "payment_allocations"("docType", "docId");
DO $$ BEGIN
  ALTER TABLE "payment_allocations" ADD CONSTRAINT "payment_allocations_paymentId_fkey" FOREIGN KEY ("paymentId") REFERENCES "payments"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

-- Stage 4: Expenses + Cash Accounts
CREATE TABLE IF NOT EXISTS "cash_accounts" (
    "id" TEXT NOT NULL, "tenantId" TEXT NOT NULL DEFAULT 'default-tenant', "name" TEXT NOT NULL, "type" TEXT NOT NULL, "glAccountId" TEXT NOT NULL, "openingBalance" DOUBLE PRECISION NOT NULL DEFAULT 0, "currentBalance" DOUBLE PRECISION NOT NULL DEFAULT 0, "isActive" BOOLEAN NOT NULL DEFAULT true, "custodianId" TEXT, "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP, "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "cash_accounts_pkey" PRIMARY KEY ("id")
);
CREATE INDEX IF NOT EXISTS "cash_accounts_tenantId_type_idx" ON "cash_accounts"("tenantId", "type");

CREATE TABLE IF NOT EXISTS "cash_transfers" (
    "id" TEXT NOT NULL, "tenantId" TEXT NOT NULL DEFAULT 'default-tenant', "transferNumber" TEXT NOT NULL, "fromAccountId" TEXT NOT NULL, "toAccountId" TEXT NOT NULL, "amount" DOUBLE PRECISION NOT NULL, "transferDate" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP, "notes" TEXT, "journalEntryId" TEXT, "createdById" TEXT NOT NULL, "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "cash_transfers_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX IF NOT EXISTS "cash_transfers_tenantId_transferNumber_key" ON "cash_transfers"("tenantId", "transferNumber");

CREATE TABLE IF NOT EXISTS "expense_categories" (
    "id" TEXT NOT NULL, "tenantId" TEXT NOT NULL DEFAULT 'default-tenant', "name" TEXT NOT NULL, "nameAr" TEXT, "glAccountId" TEXT NOT NULL, "vatDefault" DOUBLE PRECISION, "approvalThreshold" DOUBLE PRECISION, "isActive" BOOLEAN NOT NULL DEFAULT true, "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP, "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "expense_categories_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX IF NOT EXISTS "expense_categories_tenantId_name_key" ON "expense_categories"("tenantId", "name");

CREATE TABLE IF NOT EXISTS "expenses" (
    "id" TEXT NOT NULL, "tenantId" TEXT NOT NULL DEFAULT 'default-tenant', "expenseNumber" TEXT NOT NULL, "expenseDate" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP, "categoryId" TEXT NOT NULL, "description" TEXT NOT NULL, "vendorName" TEXT, "paymentMethod" TEXT NOT NULL, "cashAccountId" TEXT, "creditorName" TEXT, "amount" DOUBLE PRECISION NOT NULL, "vatRate" DOUBLE PRECISION NOT NULL DEFAULT 0, "vatAmount" DOUBLE PRECISION NOT NULL DEFAULT 0, "totalAmount" DOUBLE PRECISION NOT NULL, "currency" TEXT NOT NULL DEFAULT 'SAR', "costCentreId" TEXT, "receiptPath" TEXT, "status" TEXT NOT NULL DEFAULT 'PENDING', "approvalRequired" BOOLEAN NOT NULL DEFAULT false, "approvedById" TEXT, "approvedAt" TIMESTAMP(3), "rejectedReason" TEXT, "journalEntryId" TEXT, "createdById" TEXT NOT NULL, "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP, "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "expenses_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX IF NOT EXISTS "expenses_tenantId_expenseNumber_key" ON "expenses"("tenantId", "expenseNumber");
CREATE INDEX IF NOT EXISTS "expenses_tenantId_status_idx" ON "expenses"("tenantId", "status");
CREATE INDEX IF NOT EXISTS "expenses_tenantId_expenseDate_idx" ON "expenses"("tenantId", "expenseDate");

-- Stage 5: PO payment fields
ALTER TABLE "purchase_orders" ADD COLUMN IF NOT EXISTS "amountPaid" DOUBLE PRECISION NOT NULL DEFAULT 0;
ALTER TABLE "purchase_orders" ADD COLUMN IF NOT EXISTS "balanceDue" DOUBLE PRECISION NOT NULL DEFAULT 0;

-- Stage 6: Payroll V2
ALTER TABLE "hr_employees" ADD COLUMN IF NOT EXISTS "nationalId" TEXT;
ALTER TABLE "hr_employees" ADD COLUMN IF NOT EXISTS "nationality" TEXT;
ALTER TABLE "hr_employees" ADD COLUMN IF NOT EXISTS "isSaudi" BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE "hr_employees" ADD COLUMN IF NOT EXISTS "joinDate" TIMESTAMP(3);
ALTER TABLE "hr_employees" ADD COLUMN IF NOT EXISTS "exitDate" TIMESTAMP(3);
ALTER TABLE "hr_employees" ADD COLUMN IF NOT EXISTS "payCycle" TEXT NOT NULL DEFAULT 'MONTHLY';
ALTER TABLE "hr_employees" ADD COLUMN IF NOT EXISTS "bankName" TEXT;
ALTER TABLE "hr_employees" ADD COLUMN IF NOT EXISTS "iban" TEXT;
ALTER TABLE "hr_employees" ADD COLUMN IF NOT EXISTS "eosbBalance" DOUBLE PRECISION NOT NULL DEFAULT 0;
ALTER TABLE "hr_employees" ADD COLUMN IF NOT EXISTS "email" TEXT;
ALTER TABLE "hr_payroll_runs" ADD COLUMN IF NOT EXISTS "periodFrom" TIMESTAMP(3);
ALTER TABLE "hr_payroll_runs" ADD COLUMN IF NOT EXISTS "periodTo" TIMESTAMP(3);
ALTER TABLE "hr_payroll_items" ADD COLUMN IF NOT EXISTS "earnings" DOUBLE PRECISION NOT NULL DEFAULT 0;
ALTER TABLE "hr_payroll_items" ADD COLUMN IF NOT EXISTS "deductions" DOUBLE PRECISION NOT NULL DEFAULT 0;
ALTER TABLE "hr_payroll_items" ADD COLUMN IF NOT EXISTS "employerCost" DOUBLE PRECISION NOT NULL DEFAULT 0;
ALTER TABLE "hr_payroll_items" ADD COLUMN IF NOT EXISTS "workedDays" INTEGER NOT NULL DEFAULT 0;
ALTER TABLE "hr_payroll_items" ADD COLUMN IF NOT EXISTS "absentDays" INTEGER NOT NULL DEFAULT 0;
ALTER TABLE "hr_payroll_items" ADD COLUMN IF NOT EXISTS "overtimeHours" DOUBLE PRECISION NOT NULL DEFAULT 0;

CREATE TABLE IF NOT EXISTS "hr_salary_structures" ("id" TEXT NOT NULL, "tenantId" TEXT NOT NULL DEFAULT 'default-tenant', "employeeId" TEXT NOT NULL, "basic" DOUBLE PRECISION NOT NULL DEFAULT 0, "housing" DOUBLE PRECISION NOT NULL DEFAULT 0, "transport" DOUBLE PRECISION NOT NULL DEFAULT 0, "food" DOUBLE PRECISION NOT NULL DEFAULT 0, "otherAllowances" JSONB, "effectiveFrom" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP, "effectiveTo" TIMESTAMP(3), "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP, "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP, CONSTRAINT "hr_salary_structures_pkey" PRIMARY KEY ("id"));
CREATE UNIQUE INDEX IF NOT EXISTS "hr_salary_structures_employeeId_key" ON "hr_salary_structures"("employeeId");
DO $$ BEGIN ALTER TABLE "hr_salary_structures" ADD CONSTRAINT "hr_salary_structures_employeeId_fkey" FOREIGN KEY ("employeeId") REFERENCES "hr_employees"("id") ON DELETE CASCADE ON UPDATE CASCADE; EXCEPTION WHEN duplicate_object THEN NULL; END $$;

CREATE TABLE IF NOT EXISTS "hr_employee_loans" ("id" TEXT NOT NULL, "tenantId" TEXT NOT NULL DEFAULT 'default-tenant', "employeeId" TEXT NOT NULL, "loanNumber" TEXT NOT NULL, "type" TEXT NOT NULL DEFAULT 'LOAN', "totalAmount" DOUBLE PRECISION NOT NULL, "monthlyDeduction" DOUBLE PRECISION NOT NULL, "outstandingBalance" DOUBLE PRECISION NOT NULL, "startDate" TIMESTAMP(3) NOT NULL, "endDate" TIMESTAMP(3), "status" TEXT NOT NULL DEFAULT 'ACTIVE', "notes" TEXT, "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP, "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP, CONSTRAINT "hr_employee_loans_pkey" PRIMARY KEY ("id"));
CREATE INDEX IF NOT EXISTS "hr_employee_loans_tenantId_employeeId_idx" ON "hr_employee_loans"("tenantId", "employeeId");
DO $$ BEGIN ALTER TABLE "hr_employee_loans" ADD CONSTRAINT "hr_employee_loans_employeeId_fkey" FOREIGN KEY ("employeeId") REFERENCES "hr_employees"("id") ON DELETE CASCADE ON UPDATE CASCADE; EXCEPTION WHEN duplicate_object THEN NULL; END $$;

CREATE TABLE IF NOT EXISTS "hr_employee_deductions" ("id" TEXT NOT NULL, "tenantId" TEXT NOT NULL DEFAULT 'default-tenant', "employeeId" TEXT NOT NULL, "type" TEXT NOT NULL, "description" TEXT NOT NULL, "amount" DOUBLE PRECISION NOT NULL, "isRecurring" BOOLEAN NOT NULL DEFAULT false, "appliedFrom" TIMESTAMP(3) NOT NULL, "appliedTo" TIMESTAMP(3), "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP, CONSTRAINT "hr_employee_deductions_pkey" PRIMARY KEY ("id"));
CREATE INDEX IF NOT EXISTS "hr_employee_deductions_tenantId_employeeId_idx" ON "hr_employee_deductions"("tenantId", "employeeId");
DO $$ BEGIN ALTER TABLE "hr_employee_deductions" ADD CONSTRAINT "hr_employee_deductions_employeeId_fkey" FOREIGN KEY ("employeeId") REFERENCES "hr_employees"("id") ON DELETE CASCADE ON UPDATE CASCADE; EXCEPTION WHEN duplicate_object THEN NULL; END $$;

CREATE TABLE IF NOT EXISTS "hr_payroll_lines" ("id" TEXT NOT NULL, "runId" TEXT NOT NULL, "employeeId" TEXT NOT NULL, "component" TEXT NOT NULL, "type" TEXT NOT NULL, "label" TEXT NOT NULL, "labelAr" TEXT, "amount" DOUBLE PRECISION NOT NULL, "notes" TEXT, "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP, CONSTRAINT "hr_payroll_lines_pkey" PRIMARY KEY ("id"));
CREATE INDEX IF NOT EXISTS "hr_payroll_lines_runId_employeeId_idx" ON "hr_payroll_lines"("runId", "employeeId");
DO $$ BEGIN ALTER TABLE "hr_payroll_lines" ADD CONSTRAINT "hr_payroll_lines_runId_fkey" FOREIGN KEY ("runId") REFERENCES "hr_payroll_runs"("id") ON DELETE CASCADE ON UPDATE CASCADE; EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN ALTER TABLE "hr_payroll_lines" ADD CONSTRAINT "hr_payroll_lines_employeeId_fkey" FOREIGN KEY ("employeeId") REFERENCES "hr_employees"("id") ON DELETE SET NULL ON UPDATE CASCADE; EXCEPTION WHEN duplicate_object THEN NULL; END $$;

-- Stage 7: Cost Centres + Polish
CREATE TABLE IF NOT EXISTS "cost_centres" ("id" TEXT NOT NULL, "tenantId" TEXT NOT NULL DEFAULT 'default-tenant', "code" TEXT NOT NULL, "name" TEXT NOT NULL, "nameAr" TEXT, "parentId" TEXT, "isActive" BOOLEAN NOT NULL DEFAULT true, "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP, "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP, CONSTRAINT "cost_centres_pkey" PRIMARY KEY ("id"));
CREATE UNIQUE INDEX IF NOT EXISTS "cost_centres_tenantId_code_key" ON "cost_centres"("tenantId", "code");
CREATE INDEX IF NOT EXISTS "cost_centres_tenantId_idx" ON "cost_centres"("tenantId");

-- ZATCA
CREATE TABLE IF NOT EXISTS "zatca_config" ("id" TEXT NOT NULL, "tenantId" TEXT NOT NULL, "sellerName" TEXT NOT NULL DEFAULT '', "sellerNameAr" TEXT NOT NULL DEFAULT '', "vatNumber" TEXT NOT NULL DEFAULT '', "crNumber" TEXT NOT NULL DEFAULT '', "streetAddress" TEXT, "buildingNumber" TEXT, "city" TEXT, "postalCode" TEXT, "district" TEXT, "countryCode" TEXT NOT NULL DEFAULT 'SA', "invoiceCounter" INTEGER NOT NULL DEFAULT 0, "previousHash" TEXT NOT NULL DEFAULT 'NWZlY2ViNjZmZmM4NmYzOGQ5NTI3ODZjNmQ2OTZjNzljMmRiYzIzOWRkNGU5MWI0NjcyOWQ3M2EyN2ZiNTdlOQ==', "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP, "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP, CONSTRAINT "zatca_config_pkey" PRIMARY KEY ("id"));
CREATE UNIQUE INDEX IF NOT EXISTS "zatca_config_tenantId_key" ON "zatca_config"("tenantId");

CREATE TABLE IF NOT EXISTS "zatca_invoices" ("id" TEXT NOT NULL, "tenantId" TEXT NOT NULL DEFAULT 'default-tenant', "salesInvoiceId" TEXT NOT NULL, "uuid" TEXT NOT NULL, "invoiceHash" TEXT NOT NULL, "previousHash" TEXT NOT NULL, "qrCode" TEXT NOT NULL, "xmlContent" TEXT NOT NULL, "status" TEXT NOT NULL DEFAULT 'PENDING', "zatcaResponse" JSONB, "submittedAt" TIMESTAMP(3), "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP, CONSTRAINT "zatca_invoices_pkey" PRIMARY KEY ("id"));
CREATE UNIQUE INDEX IF NOT EXISTS "zatca_invoices_uuid_key" ON "zatca_invoices"("uuid");
CREATE INDEX IF NOT EXISTS "zatca_invoices_tenantId_status_idx" ON "zatca_invoices"("tenantId", "status");

-- Bank Reconciliation
CREATE TABLE IF NOT EXISTS "bank_statements" ("id" TEXT NOT NULL, "tenantId" TEXT NOT NULL DEFAULT 'default-tenant', "cashAccountId" TEXT NOT NULL, "statementDate" TIMESTAMP(3) NOT NULL, "fileName" TEXT, "importedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP, CONSTRAINT "bank_statements_pkey" PRIMARY KEY ("id"));
CREATE INDEX IF NOT EXISTS "bank_statements_tenantId_cashAccountId_idx" ON "bank_statements"("tenantId", "cashAccountId");

CREATE TABLE IF NOT EXISTS "bank_statement_entries" ("id" TEXT NOT NULL, "statementId" TEXT NOT NULL, "transactionDate" TIMESTAMP(3) NOT NULL, "valueDate" TIMESTAMP(3), "reference" TEXT, "description" TEXT NOT NULL, "debit" DOUBLE PRECISION NOT NULL DEFAULT 0, "credit" DOUBLE PRECISION NOT NULL DEFAULT 0, "balance" DOUBLE PRECISION, "matchedPaymentId" TEXT, "matchedExpenseId" TEXT, "matchStatus" TEXT NOT NULL DEFAULT 'UNMATCHED', "notes" TEXT, "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP, CONSTRAINT "bank_statement_entries_pkey" PRIMARY KEY ("id"));
CREATE INDEX IF NOT EXISTS "bank_statement_entries_statementId_idx" ON "bank_statement_entries"("statementId");
DO $$ BEGIN ALTER TABLE "bank_statement_entries" ADD CONSTRAINT "bank_statement_entries_statementId_fkey" FOREIGN KEY ("statementId") REFERENCES "bank_statements"("id") ON DELETE CASCADE ON UPDATE CASCADE; EXCEPTION WHEN duplicate_object THEN NULL; END $$;

-- Fixed Assets
CREATE TABLE IF NOT EXISTS "fixed_assets" ("id" TEXT NOT NULL, "tenantId" TEXT NOT NULL DEFAULT 'default-tenant', "assetCode" TEXT NOT NULL, "name" TEXT NOT NULL, "nameAr" TEXT, "category" TEXT NOT NULL, "acquisitionDate" TIMESTAMP(3) NOT NULL, "acquisitionCost" DOUBLE PRECISION NOT NULL, "residualValue" DOUBLE PRECISION NOT NULL DEFAULT 0, "usefulLifeMonths" INTEGER NOT NULL, "depreciationMethod" TEXT NOT NULL DEFAULT 'STRAIGHT_LINE', "glAssetAccountId" TEXT NOT NULL, "glDepExpAccountId" TEXT NOT NULL, "glAccumDepAccountId" TEXT NOT NULL, "status" TEXT NOT NULL DEFAULT 'ACTIVE', "accumulatedDep" DOUBLE PRECISION NOT NULL DEFAULT 0, "netBookValue" DOUBLE PRECISION NOT NULL DEFAULT 0, "lastDepDate" TIMESTAMP(3), "disposalDate" TIMESTAMP(3), "disposalAmount" DOUBLE PRECISION, "disposalJeId" TEXT, "notes" TEXT, "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP, "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP, CONSTRAINT "fixed_assets_pkey" PRIMARY KEY ("id"));
CREATE UNIQUE INDEX IF NOT EXISTS "fixed_assets_tenantId_assetCode_key" ON "fixed_assets"("tenantId", "assetCode");
CREATE INDEX IF NOT EXISTS "fixed_assets_tenantId_category_idx" ON "fixed_assets"("tenantId", "category");

CREATE TABLE IF NOT EXISTS "depreciation_runs" ("id" TEXT NOT NULL, "tenantId" TEXT NOT NULL DEFAULT 'default-tenant', "runDate" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP, "month" TEXT NOT NULL, "totalAmount" DOUBLE PRECISION NOT NULL DEFAULT 0, "assetCount" INTEGER NOT NULL DEFAULT 0, "jeId" TEXT, "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP, CONSTRAINT "depreciation_runs_pkey" PRIMARY KEY ("id"));
CREATE INDEX IF NOT EXISTS "depreciation_runs_tenantId_month_idx" ON "depreciation_runs"("tenantId", "month");

-- Budgets
CREATE TABLE IF NOT EXISTS "budgets" ("id" TEXT NOT NULL, "tenantId" TEXT NOT NULL DEFAULT 'default-tenant', "name" TEXT NOT NULL, "fiscalYear" INTEGER NOT NULL, "status" TEXT NOT NULL DEFAULT 'DRAFT', "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP, "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP, CONSTRAINT "budgets_pkey" PRIMARY KEY ("id"));
CREATE UNIQUE INDEX IF NOT EXISTS "budgets_tenantId_name_fiscalYear_key" ON "budgets"("tenantId", "name", "fiscalYear");
CREATE INDEX IF NOT EXISTS "budgets_tenantId_fiscalYear_idx" ON "budgets"("tenantId", "fiscalYear");

CREATE TABLE IF NOT EXISTS "budget_lines" ("id" TEXT NOT NULL, "budgetId" TEXT NOT NULL, "accountId" TEXT NOT NULL, "costCentreId" TEXT, "month" INTEGER NOT NULL, "amount" DOUBLE PRECISION NOT NULL DEFAULT 0, CONSTRAINT "budget_lines_pkey" PRIMARY KEY ("id"));
CREATE INDEX IF NOT EXISTS "budget_lines_budgetId_accountId_idx" ON "budget_lines"("budgetId", "accountId");
DO $$ BEGIN ALTER TABLE "budget_lines" ADD CONSTRAINT "budget_lines_budgetId_fkey" FOREIGN KEY ("budgetId") REFERENCES "budgets"("id") ON DELETE CASCADE ON UPDATE CASCADE; EXCEPTION WHEN duplicate_object THEN NULL; END $$;

-- Exchange Rates
CREATE TABLE IF NOT EXISTS "exchange_rates" ("id" TEXT NOT NULL, "tenantId" TEXT NOT NULL DEFAULT 'default-tenant', "fromCurrency" TEXT NOT NULL, "toCurrency" TEXT NOT NULL DEFAULT 'SAR', "rate" DOUBLE PRECISION NOT NULL, "effectiveDate" TIMESTAMP(3) NOT NULL, "source" TEXT NOT NULL DEFAULT 'MANUAL', "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP, CONSTRAINT "exchange_rates_pkey" PRIMARY KEY ("id"));
CREATE INDEX IF NOT EXISTS "exchange_rates_tenantId_fromCurrency_effectiveDate_idx" ON "exchange_rates"("tenantId", "fromCurrency", "effectiveDate");

-- Production Order Due Date and Delay Tracking
ALTER TABLE "production_orders" ADD COLUMN IF NOT EXISTS "isOriginalDueDate" BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE "production_orders" ADD COLUMN IF NOT EXISTS "completedAt" TIMESTAMP(3);
ALTER TABLE "production_orders" ADD COLUMN IF NOT EXISTS "delayReason" TEXT;
ALTER TABLE "production_orders" ADD COLUMN IF NOT EXISTS "delayDepartment" TEXT;

