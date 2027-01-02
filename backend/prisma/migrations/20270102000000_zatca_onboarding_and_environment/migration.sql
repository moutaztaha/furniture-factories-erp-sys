-- Keep the key and credentials of an onboarding in progress apart from those in use,
-- and record the ZATCA environment of each e-invoice. Every e-invoice is signed now.
ALTER TABLE "zatca_config"
  ADD COLUMN IF NOT EXISTS "pendingEnvironment" TEXT,
  ADD COLUMN IF NOT EXISTS "pendingPrivateKeyPem" TEXT,
  ADD COLUMN IF NOT EXISTS "complianceToken" TEXT,
  ADD COLUMN IF NOT EXISTS "complianceSecret" TEXT;

ALTER TABLE "zatca_invoices"
  ADD COLUMN IF NOT EXISTS "environment" TEXT NOT NULL DEFAULT 'NON_PRODUCTION',
  DROP COLUMN IF EXISTS "isSigned";
