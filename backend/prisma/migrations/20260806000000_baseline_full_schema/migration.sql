-- CreateEnum
CREATE TYPE "Role" AS ENUM ('ADMIN', 'PRODUCTION_MANAGER', 'SUPERVISOR', 'OPERATOR');

-- CreateEnum
CREATE TYPE "DepartmentType" AS ENUM ('WOOD_PANELS', 'CARPENTRY', 'UPHOLSTERY', 'METAL_FABRICATION', 'METAL_PAINTING', 'WOOD_PAINTING', 'WAREHOUSE', 'FINISHED_PRODUCT', 'PURCHASING');

-- CreateEnum
CREATE TYPE "MachineStatus" AS ENUM ('ACTIVE', 'MAINTENANCE', 'INACTIVE');

-- CreateEnum
CREATE TYPE "OrderStatus" AS ENUM ('DRAFT', 'CONFIRMED', 'IN_PROGRESS', 'COMPLETED', 'ON_HOLD', 'CANCELLED');

-- CreateEnum
CREATE TYPE "Priority" AS ENUM ('LOW', 'MEDIUM', 'HIGH', 'URGENT');

-- CreateEnum
CREATE TYPE "ItemType" AS ENUM ('STANDARD', 'CUSTOM');

-- CreateEnum
CREATE TYPE "ConfigurationGroupType" AS ENUM ('REQUIRED', 'OPTIONAL');

-- CreateEnum
CREATE TYPE "ConfigurationInputKind" AS ENUM ('OPTION', 'NUMBER', 'TEXT', 'BOOLEAN');

-- CreateEnum
CREATE TYPE "MaterialType" AS ENUM ('WOOD', 'METAL', 'UPHOLSTERY', 'ACCESSORIES', 'MIXED', 'WAREHOUSE', 'PAINTING', 'PURCHASING');

-- CreateEnum
CREATE TYPE "BomConditionAction" AS ENUM ('INCLUDE', 'EXCLUDE');

-- CreateEnum
CREATE TYPE "StockMovementType" AS ENUM ('IN', 'OUT', 'TRANSFER', 'RESERVED', 'RELEASED');

-- CreateEnum
CREATE TYPE "PurchaseOrderStatus" AS ENUM ('DRAFT', 'ORDERED', 'RECEIVED', 'CANCELLED');

-- CreateEnum
CREATE TYPE "StepStatus" AS ENUM ('PENDING', 'WAIT_TO_PROCESS', 'ACKNOWLEDGED', 'QUEUED', 'IN_PROGRESS', 'COMPLETED', 'DELAYED', 'SKIPPED', 'BLOCKED');

-- CreateEnum
CREATE TYPE "ProductionRoute" AS ENUM ('WOOD', 'METAL', 'UPHOLSTERY', 'PAINTING', 'WAREHOUSE', 'PURCHASING');

-- CreateEnum
CREATE TYPE "StepType" AS ENUM ('RAW_MATERIAL_ISSUE', 'CUTTING', 'CNC_PROCESSING', 'EDGE_BANDING', 'DRILLING', 'FIRST_QC', 'ACCESSORIES_ISSUE', 'ASSEMBLY', 'FINAL_QA_PACKING', 'METAL_FABRICATION', 'METAL_PAINTING', 'UPHOLSTERY_CARPENTRY', 'UPHOLSTERY_FINISHING', 'QUALITY_CONTROL', 'PACKAGING', 'CUSTOM');

-- CreateEnum
CREATE TYPE "SubProcessStatus" AS ENUM ('PENDING', 'IN_PROGRESS', 'COMPLETED', 'ON_HOLD');

-- CreateEnum
CREATE TYPE "AlertType" AS ENUM ('DELAY_RISK', 'BOTTLENECK', 'IDLE_STAGE', 'DEADLINE_RISK', 'MACHINE_DOWN', 'QUALITY_ISSUE', 'WORKFLOW_ASSIGNED', 'ORDER_AMENDMENT', 'LOW_STOCK', 'MISSING_PRICE');

-- CreateEnum
CREATE TYPE "AlertSeverity" AS ENUM ('INFO', 'WARNING', 'CRITICAL');

-- CreateEnum
CREATE TYPE "ImportFileType" AS ENUM ('PDF', 'EXCEL');

-- CreateEnum
CREATE TYPE "ImportStatus" AS ENUM ('UPLOADING', 'PARSING', 'REVIEW', 'IMPORTING', 'COMPLETED', 'FAILED');

-- CreateEnum
CREATE TYPE "AuditAction" AS ENUM ('CREATE', 'UPDATE', 'DELETE', 'LOGIN', 'LOGOUT', 'STATUS_CHANGE', 'STEP_START', 'STEP_COMPLETE', 'STEP_ACKNOWLEDGE', 'QUALITY_ISSUE', 'IMPORT');

-- CreateTable
CREATE TABLE "users" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL DEFAULT 'default-tenant',
    "email" TEXT NOT NULL,
    "password" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "role" "Role" NOT NULL DEFAULT 'OPERATOR',
    "departmentId" TEXT,
    "language" TEXT NOT NULL DEFAULT 'en',
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "permissions" JSONB DEFAULT '[]',
    "avatarUrl" TEXT,
    "phone" TEXT,

    CONSTRAINT "users_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "departments" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL DEFAULT 'default-tenant',
    "name" TEXT NOT NULL,
    "nameAr" TEXT NOT NULL DEFAULT '',
    "nameHi" TEXT NOT NULL DEFAULT '',
    "type" "DepartmentType" NOT NULL,
    "description" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "departments_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "machines" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL DEFAULT 'default-tenant',
    "name" TEXT NOT NULL,
    "code" TEXT NOT NULL,
    "departmentId" TEXT NOT NULL,
    "type" TEXT NOT NULL,
    "capacityPerHour" INTEGER NOT NULL DEFAULT 0,
    "capacityPerDay" INTEGER NOT NULL DEFAULT 0,
    "status" "MachineStatus" NOT NULL DEFAULT 'ACTIVE',
    "metadata" JSONB,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "machines_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "production_orders" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL DEFAULT 'default-tenant',
    "orderNumber" TEXT NOT NULL,
    "clientName" TEXT NOT NULL,
    "salesRep" TEXT,
    "quoteNumber" TEXT,
    "orderDate" TIMESTAMP(3) NOT NULL,
    "dueDate" TIMESTAMP(3) NOT NULL,
    "priority" "Priority" NOT NULL DEFAULT 'MEDIUM',
    "status" "OrderStatus" NOT NULL DEFAULT 'DRAFT',
    "notes" TEXT,
    "locationUrl" TEXT,
    "city" TEXT,
    "createdById" TEXT NOT NULL,
    "woodPanelSupervisorId" TEXT,
    "cogsJournalEntryId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "production_orders_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "order_attachments" (
    "id" TEXT NOT NULL,
    "orderId" TEXT NOT NULL,
    "fileName" TEXT NOT NULL,
    "filePath" TEXT NOT NULL,
    "fileSize" INTEGER NOT NULL,
    "mimeType" TEXT NOT NULL,
    "uploadedBy" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "order_attachments_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "items" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL DEFAULT 'default-tenant',
    "orderId" TEXT NOT NULL,
    "importSessionId" TEXT,
    "itemLibraryId" TEXT,
    "productName" TEXT NOT NULL,
    "normalizedName" TEXT,
    "rawImportText" TEXT,
    "type" "ItemType" NOT NULL DEFAULT 'STANDARD',
    "quantity" INTEGER NOT NULL DEFAULT 1,
    "length" DOUBLE PRECISION,
    "width" DOUBLE PRECISION,
    "thickness" DOUBLE PRECISION,
    "color" TEXT,
    "material" "MaterialType" NOT NULL DEFAULT 'WOOD',
    "requiredRoutes" JSONB,
    "notes" TEXT,
    "currentStepId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "managerNotes" JSONB,
    "height" DOUBLE PRECISION,
    "parentItemId" TEXT,
    "rootItemId" TEXT,
    "isMerged" BOOLEAN NOT NULL DEFAULT false,
    "mergedIntoId" TEXT,
    "sortOrder" DOUBLE PRECISION,
    "sortLabel" TEXT,

    CONSTRAINT "items_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "item_attachments" (
    "id" TEXT NOT NULL,
    "itemId" TEXT NOT NULL,
    "fileName" TEXT NOT NULL,
    "filePath" TEXT NOT NULL,
    "fileSize" INTEGER NOT NULL,
    "mimeType" TEXT NOT NULL,
    "uploadedBy" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "item_attachments_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "item_sub_processes" (
    "id" TEXT NOT NULL,
    "itemId" TEXT NOT NULL,
    "name" TEXT,
    "route" "ProductionRoute" NOT NULL,
    "status" "SubProcessStatus" NOT NULL DEFAULT 'PENDING',
    "startedAt" TIMESTAMP(3),
    "completedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "item_sub_processes_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "workflows" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL DEFAULT 'default-tenant',
    "name" TEXT NOT NULL,
    "description" TEXT,
    "isTemplate" BOOLEAN NOT NULL DEFAULT false,
    "materialType" "MaterialType",
    "route" "ProductionRoute",
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "familyId" TEXT NOT NULL,
    "version" INTEGER NOT NULL DEFAULT 1,
    "previousVersionId" TEXT,
    "isArchived" BOOLEAN NOT NULL DEFAULT false,

    CONSTRAINT "workflows_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "workflow_steps" (
    "id" TEXT NOT NULL,
    "workflowId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "nameAr" TEXT NOT NULL DEFAULT '',
    "nameHi" TEXT NOT NULL DEFAULT '',
    "stepType" "StepType" NOT NULL,
    "departmentId" TEXT NOT NULL,
    "machineId" TEXT,
    "sequenceOrder" INTEGER NOT NULL,
    "estimatedDurationMinutes" INTEGER NOT NULL DEFAULT 30,
    "validStatuses" JSONB,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "workflow_steps_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "item_workflow_steps" (
    "id" TEXT NOT NULL,
    "itemId" TEXT NOT NULL,
    "subProcessId" TEXT,
    "workflowStepId" TEXT NOT NULL,
    "stepType" "StepType" NOT NULL,
    "status" "StepStatus" NOT NULL DEFAULT 'PENDING',
    "customStatus" TEXT,
    "sequenceOrder" INTEGER NOT NULL,
    "acknowledgedAt" TIMESTAMP(3),
    "acknowledgedById" TEXT,
    "operatorId" TEXT,
    "assignedMachineId" TEXT,
    "startTime" TIMESTAMP(3),
    "endTime" TIMESTAMP(3),
    "actualDurationMinutes" INTEGER,
    "qualityImages" JSONB,
    "qualityNotes" TEXT,
    "notes" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "completedQty" INTEGER NOT NULL DEFAULT 0,
    "totalQty" INTEGER NOT NULL DEFAULT 0,
    "isConsolidated" BOOLEAN NOT NULL DEFAULT false,

    CONSTRAINT "item_workflow_steps_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "quantity_handoffs" (
    "id" TEXT NOT NULL,
    "stepId" TEXT NOT NULL,
    "quantity" INTEGER NOT NULL,
    "type" TEXT NOT NULL DEFAULT 'PRODUCED',
    "handedOffById" TEXT,
    "receivedById" TEXT,
    "receivedAt" TIMESTAMP(3),
    "notes" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "quantity_handoffs_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "step_status_history" (
    "id" TEXT NOT NULL,
    "stepId" TEXT NOT NULL,
    "status" "StepStatus" NOT NULL,
    "customStatus" TEXT,
    "notes" TEXT,
    "createdById" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "step_status_history_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "step_dependencies" (
    "id" TEXT NOT NULL,
    "stepId" TEXT NOT NULL,
    "dependsOnSubProcessId" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "step_dependencies_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "machine_capacities" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL DEFAULT 'default-tenant',
    "machineId" TEXT NOT NULL,
    "date" DATE NOT NULL,
    "shiftStart" TEXT NOT NULL DEFAULT '08:00',
    "shiftEnd" TEXT NOT NULL DEFAULT '17:00',
    "availableMinutes" INTEGER NOT NULL DEFAULT 480,
    "bookedMinutes" INTEGER NOT NULL DEFAULT 0,
    "efficiencyFactor" DOUBLE PRECISION NOT NULL DEFAULT 0.85,
    "downtimeMinutes" INTEGER NOT NULL DEFAULT 0,
    "laborCount" INTEGER NOT NULL DEFAULT 1,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "machine_capacities_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "alerts" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL DEFAULT 'default-tenant',
    "type" "AlertType" NOT NULL,
    "severity" "AlertSeverity" NOT NULL DEFAULT 'WARNING',
    "title" TEXT NOT NULL,
    "message" TEXT NOT NULL,
    "orderId" TEXT,
    "itemId" TEXT,
    "machineId" TEXT,
    "isRead" BOOLEAN NOT NULL DEFAULT false,
    "resolvedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "departmentId" TEXT,

    CONSTRAINT "alerts_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "audit_logs" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL DEFAULT 'default-tenant',
    "userId" TEXT,
    "action" "AuditAction" NOT NULL,
    "entity" TEXT NOT NULL,
    "entityId" TEXT,
    "oldValue" JSONB,
    "newValue" JSONB,
    "ipAddress" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "orderId" TEXT,

    CONSTRAINT "audit_logs_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "import_sessions" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL DEFAULT 'default-tenant',
    "fileName" TEXT NOT NULL,
    "fileType" "ImportFileType" NOT NULL,
    "status" "ImportStatus" NOT NULL DEFAULT 'UPLOADING',
    "rawData" TEXT,
    "parsedData" JSONB,
    "errors" JSONB,
    "createdById" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "import_sessions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "item_library_sequences" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "nextValue" INTEGER NOT NULL DEFAULT 1,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "item_library_sequences_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "item_library" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL DEFAULT 'default-tenant',
    "itemCode" TEXT NOT NULL,
    "normalizedName" TEXT NOT NULL,
    "normalizedNameAr" TEXT,
    "productType" TEXT NOT NULL,
    "category" TEXT NOT NULL,
    "baseAttributes" JSONB,
    "comparisonKey" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "item_library_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "item_library_variants" (
    "id" TEXT NOT NULL,
    "libraryItemId" TEXT NOT NULL,
    "color" TEXT NOT NULL,
    "variantKey" TEXT NOT NULL,
    "attributes" JSONB,
    "usageCount" INTEGER NOT NULL DEFAULT 0,
    "firstSeenAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "lastSeenAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "item_library_variants_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ai_request_logs" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL DEFAULT 'default-tenant',
    "importSessionId" TEXT,
    "provider" TEXT NOT NULL DEFAULT 'LM_STUDIO',
    "baseUrl" TEXT NOT NULL,
    "model" TEXT NOT NULL,
    "purpose" TEXT NOT NULL,
    "prompt" TEXT NOT NULL,
    "response" TEXT,
    "status" TEXT NOT NULL,
    "durationMs" INTEGER,
    "errorMessage" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ai_request_logs_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "chat_rooms" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL DEFAULT 'default-tenant',
    "name" TEXT,
    "isGroup" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "chat_rooms_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "chat_room_members" (
    "id" TEXT NOT NULL,
    "roomId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "lastReadAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "joinedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "chat_room_members_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "chat_messages" (
    "id" TEXT NOT NULL,
    "roomId" TEXT NOT NULL,
    "senderId" TEXT NOT NULL,
    "text" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "orderNumber" TEXT NOT NULL DEFAULT '',

    CONSTRAINT "chat_messages_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "chat_attachments" (
    "id" TEXT NOT NULL,
    "messageId" TEXT NOT NULL,
    "fileName" TEXT NOT NULL,
    "filePath" TEXT NOT NULL,
    "fileSize" INTEGER NOT NULL,
    "mimeType" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "chat_attachments_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "push_subscriptions" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "endpoint" TEXT NOT NULL,
    "p256dh" TEXT NOT NULL,
    "auth" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "push_subscriptions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "app_settings" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "operations" JSONB NOT NULL,
    "notifications" JSONB NOT NULL,
    "regional" JSONB,
    "branding" JSONB,
    "quoteDefaults" JSONB,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "app_settings_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "product_models" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL DEFAULT 'default-tenant',
    "code" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "nameAr" TEXT,
    "category" TEXT NOT NULL,
    "categoryAr" TEXT,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "imagesJson" JSONB,
    "defaultConstructionMethodId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "product_models_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "configuration_groups" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL DEFAULT 'default-tenant',
    "modelId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "type" "ConfigurationGroupType" NOT NULL DEFAULT 'REQUIRED',
    "inputKind" "ConfigurationInputKind" NOT NULL DEFAULT 'OPTION',
    "parameterKey" TEXT,
    "validationJson" JSONB,
    "displayOrder" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "configuration_groups_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "configuration_options" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL DEFAULT 'default-tenant',
    "groupId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "optionCode" TEXT,
    "value" JSONB,
    "priceModifier" DOUBLE PRECISION DEFAULT 0,
    "displayOrder" INTEGER NOT NULL DEFAULT 0,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "configuration_options_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "model_rules" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL DEFAULT 'default-tenant',
    "modelId" TEXT NOT NULL,
    "name" TEXT,
    "conditionJson" JSONB NOT NULL,
    "actionJson" JSONB NOT NULL,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "model_rules_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "configured_items" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL DEFAULT 'default-tenant',
    "orderId" TEXT,
    "itemId" TEXT,
    "modelId" TEXT NOT NULL,
    "bomTemplateId" TEXT,
    "parametersJson" JSONB NOT NULL DEFAULT '{}',
    "optionsJson" JSONB NOT NULL DEFAULT '{}',
    "summaryJson" JSONB,
    "estimatedUnitCost" DOUBLE PRECISION DEFAULT 0,
    "sellingPrice" DOUBLE PRECISION DEFAULT 0,
    "lineCost" DOUBLE PRECISION DEFAULT 0,
    "lineTotal" DOUBLE PRECISION DEFAULT 0,
    "marginPct" DOUBLE PRECISION DEFAULT 0,
    "costingJson" JSONB,
    "generatedCode" TEXT NOT NULL,
    "quantity" INTEGER NOT NULL DEFAULT 1,
    "createdBy" TEXT,
    "bomSnapshotJson" JSONB,
    "bomTemplateVersionId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "configured_items_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "construction_methods" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL DEFAULT 'default-tenant',
    "name" TEXT NOT NULL,
    "code" TEXT NOT NULL,
    "category" TEXT NOT NULL DEFAULT 'CARCASS',
    "description" TEXT,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "construction_methods_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "formula_presets" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL DEFAULT 'default-tenant',
    "constructionMethodId" TEXT NOT NULL,
    "dimension" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "formula" TEXT NOT NULL,
    "partCategory" TEXT,
    "description" TEXT,
    "displayOrder" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "formula_presets_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "bom_templates" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL DEFAULT 'default-tenant',
    "modelId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "version" INTEGER NOT NULL DEFAULT 1,
    "familyId" TEXT NOT NULL,
    "previousVersionId" TEXT,
    "isArchived" BOOLEAN NOT NULL DEFAULT false,
    "sourceSystem" TEXT,
    "sourceSignature" TEXT,
    "referenceDims" JSONB,
    "parameterizationStatus" TEXT NOT NULL DEFAULT 'DRAFT',
    "samples" JSONB,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "bom_templates_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "bom_parts" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL DEFAULT 'default-tenant',
    "bomTemplateId" TEXT NOT NULL,
    "partName" TEXT NOT NULL,
    "materialId" TEXT,
    "widthFormula" TEXT NOT NULL,
    "heightFormula" TEXT NOT NULL,
    "quantityFormula" TEXT NOT NULL,
    "thickness" DOUBLE PRECISION,
    "edgeBand" TEXT,
    "notes" TEXT,
    "partCategory" TEXT,
    "grainDirection" TEXT DEFAULT 'NONE',
    "depthFormula" TEXT,
    "edgeBandMaterialId" TEXT,
    "edgeBandThickness" DOUBLE PRECISION,
    "edgeBandSides" TEXT,
    "constructionMethodId" TEXT,
    "constructionNote" TEXT,
    "gapTop" DOUBLE PRECISION DEFAULT 0,
    "gapBottom" DOUBLE PRECISION DEFAULT 0,
    "gapLeft" DOUBLE PRECISION DEFAULT 0,
    "gapRight" DOUBLE PRECISION DEFAULT 0,
    "gapBetween" DOUBLE PRECISION DEFAULT 0,
    "placement" TEXT,
    "displayOrder" INTEGER NOT NULL DEFAULT 0,
    "partType" TEXT DEFAULT 'WOOD',
    "sourcingStrategy" TEXT DEFAULT 'FABRICATE_ONLY',
    "defaultColor" TEXT,
    "fabricationNotes" TEXT,
    "sheetRuleMaxWidth" DOUBLE PRECISION,
    "sheetRuleGroupBelow" TEXT,
    "sheetRuleGroupAbove" TEXT,
    "laborMinutesPerUnit" DOUBLE PRECISION,
    "laborEdgeBandMinutesPerMeter" DOUBLE PRECISION,
    "laborAssemblyMinutesPerUnit" DOUBLE PRECISION,
    "formulaOrigin" TEXT,
    "formulaConfidence" DOUBLE PRECISION,
    "inferredSamples" JSONB,
    "bomTemplateVersionId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "bom_parts_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "bom_accessories" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL DEFAULT 'default-tenant',
    "bomTemplateId" TEXT NOT NULL,
    "materialId" TEXT NOT NULL,
    "quantityFormula" TEXT NOT NULL DEFAULT '1',
    "notes" TEXT,
    "conditionKey" TEXT,
    "conditionValue" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "bom_accessories_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "bom_conditions" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL DEFAULT 'default-tenant',
    "bomPartId" TEXT NOT NULL,
    "conditionJson" JSONB NOT NULL,
    "action" "BomConditionAction" NOT NULL DEFAULT 'INCLUDE',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "bom_conditions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "materials" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL DEFAULT 'default-tenant',
    "code" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "category" TEXT NOT NULL,
    "subCategory" TEXT,
    "unit" TEXT NOT NULL,
    "thickness" DOUBLE PRECISION,
    "defaultCost" DOUBLE PRECISION DEFAULT 0,
    "defaultSheetWidth" DOUBLE PRECISION,
    "defaultSheetHeight" DOUBLE PRECISION,
    "grainDirection" TEXT DEFAULT 'NONE',
    "brand" TEXT,
    "description" TEXT,
    "currentCost" DOUBLE PRECISION DEFAULT 0,
    "purchaseUnit" TEXT DEFAULT 'pcs',
    "stockUnit" TEXT DEFAULT 'pcs',
    "issueUnit" TEXT DEFAULT 'pcs',
    "bomUnit" TEXT DEFAULT 'pcs',
    "purchaseToStock" DOUBLE PRECISION DEFAULT 1,
    "issueToStock" DOUBLE PRECISION DEFAULT 1,
    "bomToStock" DOUBLE PRECISION DEFAULT 1,
    "purchasePackSize" DOUBLE PRECISION DEFAULT 1,
    "unitCategory" TEXT DEFAULT 'COUNT',
    "imagePath" TEXT,
    "materialType" TEXT DEFAULT 'PRODUCTION',
    "colorVariantGroup" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "materials_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "material_price_history" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL DEFAULT 'default-tenant',
    "materialId" TEXT NOT NULL,
    "price" DOUBLE PRECISION NOT NULL,
    "notes" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "material_price_history_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "material_sheet_sizes" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL DEFAULT 'default-tenant',
    "materialId" TEXT NOT NULL,
    "widthCm" DOUBLE PRECISION NOT NULL,
    "heightCm" DOUBLE PRECISION NOT NULL,
    "label" TEXT,
    "groupLabel" TEXT NOT NULL DEFAULT 'A',
    "priority" INTEGER NOT NULL DEFAULT 0,
    "maxPartWidthCm" DOUBLE PRECISION,
    "stockQty" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "reservedQty" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "minStock" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "costPerSheet" DOUBLE PRECISION,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "material_sheet_sizes_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "cutting_parts" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL DEFAULT 'default-tenant',
    "orderId" TEXT NOT NULL,
    "configuredItemId" TEXT,
    "materialId" TEXT NOT NULL,
    "partName" TEXT NOT NULL,
    "width" DOUBLE PRECISION NOT NULL,
    "height" DOUBLE PRECISION NOT NULL,
    "quantity" INTEGER NOT NULL,
    "thickness" DOUBLE PRECISION,
    "labelJson" JSONB,
    "grainDirection" TEXT DEFAULT 'NONE',
    "partType" TEXT DEFAULT 'WOOD',
    "sourcingStrategy" TEXT DEFAULT 'FABRICATE_ONLY',
    "defaultColor" TEXT,
    "fabricationNotes" TEXT,
    "sheetRuleMaxWidth" DOUBLE PRECISION,
    "sheetRuleGroupBelow" TEXT,
    "sheetRuleGroupAbove" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "cutting_parts_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "cutting_batches" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL DEFAULT 'default-tenant',
    "orderId" TEXT,
    "materialId" TEXT NOT NULL,
    "sheetSizeId" TEXT,
    "sheetWidth" DOUBLE PRECISION NOT NULL,
    "sheetHeight" DOUBLE PRECISION NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'draft',
    "metricsJson" JSONB,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "cutting_batches_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "cutting_layouts" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL DEFAULT 'default-tenant',
    "batchId" TEXT NOT NULL,
    "partId" TEXT NOT NULL,
    "x" DOUBLE PRECISION NOT NULL,
    "y" DOUBLE PRECISION NOT NULL,
    "width" DOUBLE PRECISION,
    "height" DOUBLE PRECISION,
    "sheetIndex" INTEGER NOT NULL DEFAULT 0,
    "rotated" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "cutting_layouts_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "stock_levels" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL DEFAULT 'default-tenant',
    "materialId" TEXT NOT NULL,
    "quantityAvailable" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "quantityReserved" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "quantityOnOrder" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "locationId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "stock_levels_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "stock_movements" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL DEFAULT 'default-tenant',
    "materialId" TEXT NOT NULL,
    "type" "StockMovementType" NOT NULL,
    "quantity" DOUBLE PRECISION NOT NULL,
    "referenceType" TEXT,
    "referenceId" TEXT,
    "locationId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "stock_movements_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "stock_locations" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL DEFAULT 'default-tenant',
    "name" TEXT NOT NULL,
    "description" TEXT,
    "isDefault" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "stock_locations_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "suppliers" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL DEFAULT 'default-tenant',
    "name" TEXT NOT NULL,
    "contactInfo" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "suppliers_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "purchase_orders" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL DEFAULT 'default-tenant',
    "orderNumber" TEXT,
    "orderId" TEXT,
    "supplierId" TEXT NOT NULL,
    "status" "PurchaseOrderStatus" NOT NULL DEFAULT 'DRAFT',
    "expectedDate" TIMESTAMP(3),
    "amountPaid" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "balanceDue" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "purchase_orders_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "purchase_order_items" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL DEFAULT 'default-tenant',
    "purchaseOrderId" TEXT NOT NULL,
    "materialId" TEXT NOT NULL,
    "quantity" DOUBLE PRECISION NOT NULL,
    "unitPrice" DOUBLE PRECISION DEFAULT 0,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "purchase_order_items_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "material_requirements" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL DEFAULT 'default-tenant',
    "configuredItemId" TEXT NOT NULL,
    "materialId" TEXT NOT NULL,
    "requiredQuantity" DOUBLE PRECISION NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "material_requirements_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "pre_calculated_orders" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL DEFAULT 'default-tenant',
    "orderNumber" TEXT NOT NULL,
    "customerId" TEXT,
    "clientName" TEXT NOT NULL,
    "salesRep" TEXT,
    "quoteNumber" TEXT,
    "sourceQuotationId" TEXT,
    "orderDate" TIMESTAMP(3) NOT NULL,
    "dueDate" TIMESTAMP(3) NOT NULL,
    "priority" "Priority" NOT NULL DEFAULT 'MEDIUM',
    "status" TEXT NOT NULL DEFAULT 'DRAFT',
    "notes" TEXT,
    "clientMobile" TEXT,
    "clientAddress" TEXT,
    "salesRepMobile" TEXT,
    "salesRepEmail" TEXT,
    "createdById" TEXT NOT NULL,
    "postedOrderId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "pre_calculated_orders_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "pre_calculated_order_items" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL DEFAULT 'default-tenant',
    "preCalculatedOrderId" TEXT NOT NULL,
    "modelId" TEXT NOT NULL,
    "quantity" INTEGER NOT NULL DEFAULT 1,
    "parametersJson" JSONB NOT NULL DEFAULT '{}',
    "optionsJson" JSONB NOT NULL DEFAULT '{}',
    "summaryJson" JSONB,
    "estimatedUnitCost" DOUBLE PRECISION DEFAULT 0,
    "sellingPrice" DOUBLE PRECISION DEFAULT 0,
    "lineCost" DOUBLE PRECISION DEFAULT 0,
    "lineTotal" DOUBLE PRECISION DEFAULT 0,
    "marginPct" DOUBLE PRECISION DEFAULT 0,
    "laborUnitCost" DOUBLE PRECISION DEFAULT 0,
    "costingJson" JSONB,
    "bomTemplateVersionId" TEXT,
    "substitutionsJson" JSONB,
    "nestingHash" TEXT,
    "nestingResult" JSONB,
    "nestingComputedAt" TIMESTAMP(3),
    "descriptionAr" TEXT,
    "itemCode" TEXT,
    "colorLabel" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "pre_calculated_order_items_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "suggestions" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL DEFAULT 'default-tenant',
    "type" TEXT NOT NULL,
    "value" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "suggestions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "translation_overrides" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL DEFAULT 'default-tenant',
    "sourceText" TEXT NOT NULL,
    "sourceKey" TEXT NOT NULL,
    "englishText" TEXT NOT NULL,
    "createdById" TEXT,
    "updatedById" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "translation_overrides_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "material_aliases" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL DEFAULT 'default-tenant',
    "source" TEXT NOT NULL,
    "alias" TEXT NOT NULL,
    "materialId" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "material_aliases_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "bom_rules_settings" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL DEFAULT 'default-tenant',
    "thicknessToleranceMm" DOUBLE PRECISION NOT NULL DEFAULT 2,
    "maxLayers" INTEGER NOT NULL DEFAULT 2,
    "trimAllowanceMm" DOUBLE PRECISION NOT NULL DEFAULT 10,
    "defaultLaborRateCode" TEXT,
    "autoReserveOnPost" BOOLEAN NOT NULL DEFAULT false,
    "autoInvoiceOnPost" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "bom_rules_settings_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "bom_rules" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL DEFAULT 'default-tenant',
    "name" TEXT NOT NULL,
    "type" TEXT NOT NULL,
    "priority" INTEGER NOT NULL DEFAULT 10,
    "conditionKey" TEXT,
    "conditionOperator" TEXT,
    "conditionValue" TEXT,
    "action" TEXT,
    "actionValue" TEXT,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "bom_rules_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "labor_rates" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL DEFAULT 'default-tenant',
    "code" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "costPerHour" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "labor_rates_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "polyboard_imports" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL DEFAULT 'default-tenant',
    "sourceFile" TEXT NOT NULL,
    "projectName" TEXT,
    "status" TEXT NOT NULL DEFAULT 'PENDING',
    "rowCount" INTEGER NOT NULL DEFAULT 0,
    "matchedCount" INTEGER NOT NULL DEFAULT 0,
    "unmatchedCount" INTEGER NOT NULL DEFAULT 0,
    "cabinetCount" INTEGER NOT NULL DEFAULT 0,
    "previewJson" JSONB,
    "committedAs" TEXT,
    "committedId" TEXT,
    "errorJson" JSONB,
    "createdById" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "polyboard_imports_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "material_categories" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL DEFAULT 'default-tenant',
    "name" TEXT NOT NULL,
    "systemType" TEXT,
    "description" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "material_categories_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "material_subcategories" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL DEFAULT 'default-tenant',
    "categoryId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "description" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "material_subcategories_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "material_types" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL DEFAULT 'default-tenant',
    "name" TEXT NOT NULL,
    "description" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "material_types_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "requisitions" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL DEFAULT 'default-tenant',
    "requestNo" TEXT NOT NULL,
    "requesterId" TEXT,
    "department" TEXT,
    "status" TEXT NOT NULL DEFAULT 'DRAFT',
    "notes" TEXT,
    "approvedBy" TEXT,
    "issuedBy" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "requisitions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "requisition_items" (
    "id" TEXT NOT NULL,
    "requisitionId" TEXT NOT NULL,
    "materialId" TEXT NOT NULL,
    "requestedQty" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "approvedQty" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "issuedQty" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "unit" TEXT,
    "itemStatus" TEXT NOT NULL DEFAULT 'PENDING',
    "remarks" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "requisition_items_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "material_requisitions" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL DEFAULT 'default-tenant',
    "requisitionNo" TEXT NOT NULL,
    "requestedBy" TEXT,
    "department" TEXT,
    "status" TEXT NOT NULL DEFAULT 'DRAFT',
    "workOrderId" TEXT,
    "notes" TEXT,
    "approvedBy" TEXT,
    "issuedBy" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "material_requisitions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "material_requisition_items" (
    "id" TEXT NOT NULL,
    "requisitionId" TEXT NOT NULL,
    "materialId" TEXT NOT NULL,
    "salesOrderId" TEXT,
    "salesInvoiceId" TEXT,
    "workOrderId" TEXT,
    "bomModelId" TEXT,
    "requestedQty" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "approvedQty" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "issuedQty" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "unit" TEXT,
    "unitCostAtIssue" DOUBLE PRECISION,
    "bomEstimatedCost" DOUBLE PRECISION,
    "lineCost" DOUBLE PRECISION,
    "status" TEXT NOT NULL DEFAULT 'PENDING',
    "notes" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "material_requisition_items_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "delivery_notes" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL DEFAULT 'default-tenant',
    "deliveryNumber" TEXT NOT NULL,
    "orderId" TEXT,
    "customerName" TEXT,
    "deliveryDate" TIMESTAMP(3),
    "driverName" TEXT,
    "vehicleInfo" TEXT,
    "deliveryAddress" TEXT,
    "contactPhone" TEXT,
    "totalItems" INTEGER NOT NULL DEFAULT 0,
    "notes" TEXT,
    "status" TEXT NOT NULL DEFAULT 'PENDING',
    "deliveredAt" TIMESTAMP(3),
    "createdBy" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "delivery_notes_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "accounting_accounts" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL DEFAULT 'default-tenant',
    "code" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "type" TEXT NOT NULL,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "accounting_accounts_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "accounting_journal_entries" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL DEFAULT 'default-tenant',
    "reference" TEXT,
    "sourceType" TEXT NOT NULL DEFAULT 'MANUAL',
    "sourceId" TEXT,
    "partyId" TEXT,
    "description" TEXT,
    "currency" TEXT NOT NULL DEFAULT 'EGP',
    "status" TEXT NOT NULL DEFAULT 'POSTED',
    "postingDate" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "voidedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "accounting_journal_entries_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "accounting_journal_lines" (
    "id" TEXT NOT NULL,
    "entryId" TEXT NOT NULL,
    "accountId" TEXT NOT NULL,
    "debit" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "credit" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "description" TEXT,
    "materialId" TEXT,
    "qty" DOUBLE PRECISION,
    "unit" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "accounting_journal_lines_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "accounting_periods" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL DEFAULT 'default-tenant',
    "name" TEXT NOT NULL,
    "startDate" TIMESTAMP(3) NOT NULL,
    "endDate" TIMESTAMP(3) NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'OPEN',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "accounting_periods_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "accounting_settings" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL DEFAULT 'default-tenant',
    "key" TEXT NOT NULL,
    "value" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "accounting_settings_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "general_ledger_settings" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "wipMode" TEXT NOT NULL DEFAULT 'WIP',
    "defaultVatRate" DOUBLE PRECISION NOT NULL DEFAULT 15,
    "expenseApprovalThreshold" DOUBLE PRECISION NOT NULL DEFAULT 1000,
    "arAccountCode" TEXT,
    "apAccountCode" TEXT,
    "cashAccountCode" TEXT,
    "bankAccountCode" TEXT,
    "inventoryAccountCode" TEXT,
    "wipAccountCode" TEXT,
    "cogsAccountCode" TEXT,
    "salesRevenueCode" TEXT,
    "outputVatCode" TEXT,
    "inputVatCode" TEXT,
    "inventoryVarianceCode" TEXT,
    "openingBalanceEquityCode" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "general_ledger_settings_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "sales_invoices" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL DEFAULT 'default-tenant',
    "invoiceNo" TEXT NOT NULL,
    "orderId" TEXT,
    "customerId" TEXT,
    "customerName" TEXT,
    "invoiceDate" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "dueDate" TIMESTAMP(3),
    "currency" TEXT NOT NULL DEFAULT 'EGP',
    "subtotal" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "taxRate" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "taxAmount" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "discountAmount" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "totalAmount" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "totalCost" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "grossProfit" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "status" TEXT NOT NULL DEFAULT 'DRAFT',
    "notes" TEXT,
    "amountPaid" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "balanceDue" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "revenueJeId" TEXT,
    "cogsJeId" TEXT,
    "varianceJeId" TEXT,
    "actualMaterialCost" DOUBLE PRECISION DEFAULT 0,
    "costVariance" DOUBLE PRECISION DEFAULT 0,
    "variancePct" DOUBLE PRECISION DEFAULT 0,
    "createdBy" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "sales_invoices_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "sales_invoice_items" (
    "id" TEXT NOT NULL,
    "salesInvoiceId" TEXT NOT NULL,
    "orderItemId" TEXT,
    "bomModelId" TEXT,
    "description" TEXT,
    "quantity" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "unitCost" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "sellingPrice" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "discountPct" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "lineTotal" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "lineCost" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "sales_invoice_items_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "cost_variances" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL DEFAULT 'default-tenant',
    "entityType" TEXT NOT NULL,
    "entityId" TEXT NOT NULL,
    "estimatedCost" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "actualCost" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "variance" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "variancePct" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "breakdown" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "cost_variances_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "hr_employees" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL DEFAULT 'default-tenant',
    "fullName" TEXT NOT NULL,
    "email" TEXT,
    "employeeCode" TEXT,
    "department" TEXT,
    "role" TEXT,
    "baseSalary" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "taxRate" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "deductionsRate" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "nationalId" TEXT,
    "nationality" TEXT,
    "isSaudi" BOOLEAN NOT NULL DEFAULT false,
    "joinDate" TIMESTAMP(3),
    "exitDate" TIMESTAMP(3),
    "payCycle" TEXT NOT NULL DEFAULT 'MONTHLY',
    "bankName" TEXT,
    "iban" TEXT,
    "eosbBalance" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "hr_employees_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "hr_attendance" (
    "id" TEXT NOT NULL,
    "employeeId" TEXT NOT NULL,
    "attendanceDate" TIMESTAMP(3) NOT NULL,
    "checkIn" TEXT,
    "checkOut" TEXT,
    "hours" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "source" TEXT NOT NULL DEFAULT 'MANUAL',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "hr_attendance_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "hr_time_rules" (
    "id" TEXT NOT NULL,
    "employeeId" TEXT NOT NULL,
    "dailyHours" DOUBLE PRECISION NOT NULL DEFAULT 8,
    "workStart" TEXT,
    "workEnd" TEXT,
    "graceMinutes" INTEGER NOT NULL DEFAULT 0,
    "overtimeRate" DOUBLE PRECISION NOT NULL DEFAULT 1.5,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "hr_time_rules_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "hr_leave_requests" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL DEFAULT 'default-tenant',
    "employeeId" TEXT NOT NULL,
    "type" TEXT NOT NULL,
    "startDate" TIMESTAMP(3) NOT NULL,
    "endDate" TIMESTAMP(3) NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'PENDING',
    "reason" TEXT,
    "attachmentUrl" TEXT,
    "approvalStage" TEXT NOT NULL DEFAULT 'MANAGER',
    "approvalHistory" TEXT,
    "approverRole" TEXT,
    "approvedBy" TEXT,
    "approvalNote" TEXT,
    "approvedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "hr_leave_requests_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "hr_payroll_runs" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL DEFAULT 'default-tenant',
    "runDate" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "currency" TEXT NOT NULL DEFAULT 'SAR',
    "description" TEXT,
    "taxRate" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "deductionsRate" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "status" TEXT NOT NULL DEFAULT 'DRAFT',
    "postedEntryId" TEXT,
    "periodFrom" TIMESTAMP(3),
    "periodTo" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "hr_payroll_runs_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "hr_payroll_items" (
    "id" TEXT NOT NULL,
    "runId" TEXT NOT NULL,
    "employeeId" TEXT NOT NULL,
    "grossAmount" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "taxAmount" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "deductionsAmount" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "netAmount" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "earnings" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "deductions" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "employerCost" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "workedDays" INTEGER NOT NULL DEFAULT 0,
    "absentDays" INTEGER NOT NULL DEFAULT 0,
    "overtimeHours" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "hr_payroll_items_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "hr_salary_structures" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL DEFAULT 'default-tenant',
    "employeeId" TEXT NOT NULL,
    "basic" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "housing" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "transport" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "food" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "otherAllowances" JSONB,
    "effectiveFrom" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "effectiveTo" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "hr_salary_structures_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "hr_employee_loans" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL DEFAULT 'default-tenant',
    "employeeId" TEXT NOT NULL,
    "loanNumber" TEXT NOT NULL,
    "type" TEXT NOT NULL DEFAULT 'LOAN',
    "totalAmount" DOUBLE PRECISION NOT NULL,
    "monthlyDeduction" DOUBLE PRECISION NOT NULL,
    "outstandingBalance" DOUBLE PRECISION NOT NULL,
    "startDate" TIMESTAMP(3) NOT NULL,
    "endDate" TIMESTAMP(3),
    "status" TEXT NOT NULL DEFAULT 'ACTIVE',
    "notes" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "hr_employee_loans_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "hr_employee_deductions" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL DEFAULT 'default-tenant',
    "employeeId" TEXT NOT NULL,
    "type" TEXT NOT NULL,
    "description" TEXT NOT NULL,
    "amount" DOUBLE PRECISION NOT NULL,
    "isRecurring" BOOLEAN NOT NULL DEFAULT false,
    "appliedFrom" TIMESTAMP(3) NOT NULL,
    "appliedTo" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "hr_employee_deductions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "hr_payroll_lines" (
    "id" TEXT NOT NULL,
    "runId" TEXT NOT NULL,
    "employeeId" TEXT NOT NULL,
    "component" TEXT NOT NULL,
    "type" TEXT NOT NULL,
    "label" TEXT NOT NULL,
    "labelAr" TEXT,
    "amount" DOUBLE PRECISION NOT NULL,
    "notes" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "hr_payroll_lines_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "hr_holidays" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL DEFAULT 'default-tenant',
    "holidayDate" TIMESTAMP(3) NOT NULL,
    "name" TEXT NOT NULL,
    "isPaid" BOOLEAN NOT NULL DEFAULT true,
    "region" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "hr_holidays_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "hr_insurance" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL DEFAULT 'default-tenant',
    "employeeId" TEXT NOT NULL,
    "provider" TEXT,
    "policyNo" TEXT,
    "startDate" TIMESTAMP(3),
    "endDate" TIMESTAMP(3),
    "premiumAmount" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "companyContribution" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "employeeContribution" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "renewalReminderDate" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "hr_insurance_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "hr_allowances" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL DEFAULT 'default-tenant',
    "employeeId" TEXT NOT NULL,
    "type" TEXT NOT NULL,
    "amount" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "recurringType" TEXT NOT NULL DEFAULT 'MONTHLY',
    "effectiveStartDate" TIMESTAMP(3),
    "effectiveEndDate" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "hr_allowances_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "sales_customers" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL DEFAULT 'default-tenant',
    "name" TEXT NOT NULL,
    "contactPerson" TEXT,
    "email" TEXT,
    "phone" TEXT,
    "address" TEXT,
    "taxId" TEXT,
    "paymentTerms" TEXT,
    "creditLimit" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "currency" TEXT DEFAULT 'USD',
    "notes" TEXT,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "sales_customers_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "sales_quotations" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL DEFAULT 'default-tenant',
    "quoteNumber" TEXT NOT NULL,
    "customerId" TEXT,
    "customerName" TEXT NOT NULL,
    "validUntil" TIMESTAMP(3),
    "subtotal" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "taxRate" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "taxAmount" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "discountPct" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "discountAmount" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "totalAmount" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "totalCost" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "marginPct" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "status" TEXT NOT NULL DEFAULT 'DRAFT',
    "notes" TEXT,
    "convertedOrderId" TEXT,
    "convertedPcoId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "sales_quotations_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "sales_quotation_items" (
    "id" TEXT NOT NULL,
    "quotationId" TEXT NOT NULL,
    "description" TEXT NOT NULL,
    "quantity" INTEGER NOT NULL DEFAULT 1,
    "unitCost" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "sellingPrice" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "lineTotal" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "lineCost" DOUBLE PRECISION NOT NULL DEFAULT 0,

    CONSTRAINT "sales_quotation_items_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "order_sequences" (
    "id" TEXT NOT NULL DEFAULT 'singleton',
    "tenantId" TEXT NOT NULL,
    "nextValue" INTEGER NOT NULL DEFAULT 1,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "order_sequences_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "document_sequences" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL DEFAULT 'default-tenant',
    "scope" TEXT NOT NULL,
    "prefix" TEXT NOT NULL,
    "padding" INTEGER NOT NULL DEFAULT 5,
    "nextValue" INTEGER NOT NULL DEFAULT 1,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "document_sequences_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "order_amendments" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL DEFAULT 'default-tenant',
    "orderId" TEXT NOT NULL,
    "amendmentNumber" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'PENDING',
    "reason" TEXT NOT NULL,
    "impactLevel" TEXT NOT NULL DEFAULT 'LOW',
    "changesJson" JSONB NOT NULL,
    "costImpactJson" JSONB,
    "requestedById" TEXT NOT NULL,
    "approvedById" TEXT,
    "rejectionReason" TEXT,
    "appliedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "order_amendments_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "payments" (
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
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "payments_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "payment_allocations" (
    "id" TEXT NOT NULL,
    "paymentId" TEXT NOT NULL,
    "docType" TEXT NOT NULL,
    "docId" TEXT NOT NULL,
    "amount" DOUBLE PRECISION NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "payment_allocations_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "cash_accounts" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL DEFAULT 'default-tenant',
    "name" TEXT NOT NULL,
    "type" TEXT NOT NULL,
    "glAccountId" TEXT NOT NULL,
    "openingBalance" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "currentBalance" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "custodianId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "cash_accounts_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "cash_transfers" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL DEFAULT 'default-tenant',
    "transferNumber" TEXT NOT NULL,
    "fromAccountId" TEXT NOT NULL,
    "toAccountId" TEXT NOT NULL,
    "amount" DOUBLE PRECISION NOT NULL,
    "transferDate" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "notes" TEXT,
    "journalEntryId" TEXT,
    "createdById" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "cash_transfers_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "expense_categories" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL DEFAULT 'default-tenant',
    "name" TEXT NOT NULL,
    "nameAr" TEXT,
    "glAccountId" TEXT NOT NULL,
    "vatDefault" DOUBLE PRECISION,
    "approvalThreshold" DOUBLE PRECISION,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "expense_categories_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "expenses" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL DEFAULT 'default-tenant',
    "expenseNumber" TEXT NOT NULL,
    "expenseDate" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "categoryId" TEXT NOT NULL,
    "description" TEXT NOT NULL,
    "vendorName" TEXT,
    "paymentMethod" TEXT NOT NULL,
    "cashAccountId" TEXT,
    "creditorName" TEXT,
    "amount" DOUBLE PRECISION NOT NULL,
    "vatRate" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "vatAmount" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "totalAmount" DOUBLE PRECISION NOT NULL,
    "currency" TEXT NOT NULL DEFAULT 'SAR',
    "costCentreId" TEXT,
    "receiptPath" TEXT,
    "status" TEXT NOT NULL DEFAULT 'PENDING',
    "approvalRequired" BOOLEAN NOT NULL DEFAULT false,
    "approvedById" TEXT,
    "approvedAt" TIMESTAMP(3),
    "rejectedReason" TEXT,
    "journalEntryId" TEXT,
    "createdById" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "expenses_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "cost_centres" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL DEFAULT 'default-tenant',
    "code" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "nameAr" TEXT,
    "parentId" TEXT,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "cost_centres_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "zatca_config" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "sellerName" TEXT NOT NULL,
    "sellerNameAr" TEXT NOT NULL,
    "vatNumber" TEXT NOT NULL,
    "crNumber" TEXT NOT NULL,
    "streetAddress" TEXT,
    "buildingNumber" TEXT,
    "city" TEXT,
    "postalCode" TEXT,
    "district" TEXT,
    "countryCode" TEXT NOT NULL DEFAULT 'SA',
    "invoiceCounter" INTEGER NOT NULL DEFAULT 0,
    "previousHash" TEXT NOT NULL DEFAULT 'NWZlY2ViNjZmZmM4NmYzOGQ5NTI3ODZjNmQ2OTZjNzljMmRiYzIzOWRkNGU5MWI0NjcyOWQ3M2EyN2ZiNTdlOQ==',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "zatca_config_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "zatca_invoices" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL DEFAULT 'default-tenant',
    "salesInvoiceId" TEXT NOT NULL,
    "uuid" TEXT NOT NULL,
    "invoiceHash" TEXT NOT NULL,
    "previousHash" TEXT NOT NULL,
    "qrCode" TEXT NOT NULL,
    "xmlContent" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'PENDING',
    "zatcaResponse" JSONB,
    "submittedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "zatca_invoices_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "bank_statements" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL DEFAULT 'default-tenant',
    "cashAccountId" TEXT NOT NULL,
    "statementDate" TIMESTAMP(3) NOT NULL,
    "fileName" TEXT,
    "importedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "bank_statements_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "bank_statement_entries" (
    "id" TEXT NOT NULL,
    "statementId" TEXT NOT NULL,
    "transactionDate" TIMESTAMP(3) NOT NULL,
    "valueDate" TIMESTAMP(3),
    "reference" TEXT,
    "description" TEXT NOT NULL,
    "debit" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "credit" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "balance" DOUBLE PRECISION,
    "matchedPaymentId" TEXT,
    "matchedExpenseId" TEXT,
    "matchStatus" TEXT NOT NULL DEFAULT 'UNMATCHED',
    "notes" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "bank_statement_entries_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "fixed_assets" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL DEFAULT 'default-tenant',
    "assetCode" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "nameAr" TEXT,
    "category" TEXT NOT NULL,
    "acquisitionDate" TIMESTAMP(3) NOT NULL,
    "acquisitionCost" DOUBLE PRECISION NOT NULL,
    "residualValue" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "usefulLifeMonths" INTEGER NOT NULL,
    "depreciationMethod" TEXT NOT NULL DEFAULT 'STRAIGHT_LINE',
    "glAssetAccountId" TEXT NOT NULL,
    "glDepExpAccountId" TEXT NOT NULL,
    "glAccumDepAccountId" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'ACTIVE',
    "accumulatedDep" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "netBookValue" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "lastDepDate" TIMESTAMP(3),
    "disposalDate" TIMESTAMP(3),
    "disposalAmount" DOUBLE PRECISION,
    "disposalJeId" TEXT,
    "notes" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "fixed_assets_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "depreciation_runs" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL DEFAULT 'default-tenant',
    "runDate" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "month" TEXT NOT NULL,
    "totalAmount" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "assetCount" INTEGER NOT NULL DEFAULT 0,
    "jeId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "depreciation_runs_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "budgets" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL DEFAULT 'default-tenant',
    "name" TEXT NOT NULL,
    "fiscalYear" INTEGER NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'DRAFT',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "budgets_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "budget_lines" (
    "id" TEXT NOT NULL,
    "budgetId" TEXT NOT NULL,
    "accountId" TEXT NOT NULL,
    "costCentreId" TEXT,
    "month" INTEGER NOT NULL,
    "amount" DOUBLE PRECISION NOT NULL DEFAULT 0,

    CONSTRAINT "budget_lines_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "exchange_rates" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL DEFAULT 'default-tenant',
    "fromCurrency" TEXT NOT NULL,
    "toCurrency" TEXT NOT NULL DEFAULT 'SAR',
    "rate" DOUBLE PRECISION NOT NULL,
    "effectiveDate" TIMESTAMP(3) NOT NULL,
    "source" TEXT NOT NULL DEFAULT 'MANUAL',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "exchange_rates_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "users_tenantId_idx" ON "users"("tenantId");

-- CreateIndex
CREATE INDEX "users_role_idx" ON "users"("role");

-- CreateIndex
CREATE INDEX "users_departmentId_idx" ON "users"("departmentId");

-- CreateIndex
CREATE UNIQUE INDEX "users_tenantId_email_key" ON "users"("tenantId", "email");

-- CreateIndex
CREATE INDEX "departments_tenantId_idx" ON "departments"("tenantId");

-- CreateIndex
CREATE INDEX "departments_type_idx" ON "departments"("type");

-- CreateIndex
CREATE UNIQUE INDEX "departments_tenantId_name_key" ON "departments"("tenantId", "name");

-- CreateIndex
CREATE INDEX "machines_tenantId_idx" ON "machines"("tenantId");

-- CreateIndex
CREATE INDEX "machines_departmentId_idx" ON "machines"("departmentId");

-- CreateIndex
CREATE INDEX "machines_status_idx" ON "machines"("status");

-- CreateIndex
CREATE UNIQUE INDEX "machines_tenantId_code_key" ON "machines"("tenantId", "code");

-- CreateIndex
CREATE INDEX "production_orders_tenantId_idx" ON "production_orders"("tenantId");

-- CreateIndex
CREATE INDEX "production_orders_status_idx" ON "production_orders"("status");

-- CreateIndex
CREATE INDEX "production_orders_dueDate_idx" ON "production_orders"("dueDate");

-- CreateIndex
CREATE INDEX "production_orders_priority_idx" ON "production_orders"("priority");

-- CreateIndex
CREATE INDEX "production_orders_clientName_idx" ON "production_orders"("clientName");

-- CreateIndex
CREATE INDEX "production_orders_woodPanelSupervisorId_idx" ON "production_orders"("woodPanelSupervisorId");

-- CreateIndex
CREATE UNIQUE INDEX "production_orders_tenantId_orderNumber_key" ON "production_orders"("tenantId", "orderNumber");

-- CreateIndex
CREATE INDEX "order_attachments_orderId_idx" ON "order_attachments"("orderId");

-- CreateIndex
CREATE UNIQUE INDEX "items_currentStepId_key" ON "items"("currentStepId");

-- CreateIndex
CREATE INDEX "items_tenantId_idx" ON "items"("tenantId");

-- CreateIndex
CREATE INDEX "items_orderId_idx" ON "items"("orderId");

-- CreateIndex
CREATE INDEX "items_material_idx" ON "items"("material");

-- CreateIndex
CREATE INDEX "items_itemLibraryId_idx" ON "items"("itemLibraryId");

-- CreateIndex
CREATE INDEX "items_importSessionId_idx" ON "items"("importSessionId");

-- CreateIndex
CREATE INDEX "item_attachments_itemId_idx" ON "item_attachments"("itemId");

-- CreateIndex
CREATE INDEX "item_sub_processes_itemId_idx" ON "item_sub_processes"("itemId");

-- CreateIndex
CREATE INDEX "item_sub_processes_status_idx" ON "item_sub_processes"("status");

-- CreateIndex
CREATE INDEX "workflows_tenantId_idx" ON "workflows"("tenantId");

-- CreateIndex
CREATE INDEX "workflows_isTemplate_idx" ON "workflows"("isTemplate");

-- CreateIndex
CREATE INDEX "workflows_familyId_idx" ON "workflows"("familyId");

-- CreateIndex
CREATE INDEX "workflows_previousVersionId_idx" ON "workflows"("previousVersionId");

-- CreateIndex
CREATE INDEX "workflows_isArchived_idx" ON "workflows"("isArchived");

-- CreateIndex
CREATE INDEX "workflows_materialType_idx" ON "workflows"("materialType");

-- CreateIndex
CREATE INDEX "workflows_route_idx" ON "workflows"("route");

-- CreateIndex
CREATE UNIQUE INDEX "workflows_tenantId_familyId_version_key" ON "workflows"("tenantId", "familyId", "version");

-- CreateIndex
CREATE INDEX "workflow_steps_departmentId_idx" ON "workflow_steps"("departmentId");

-- CreateIndex
CREATE INDEX "workflow_steps_machineId_idx" ON "workflow_steps"("machineId");

-- CreateIndex
CREATE INDEX "workflow_steps_stepType_idx" ON "workflow_steps"("stepType");

-- CreateIndex
CREATE UNIQUE INDEX "workflow_steps_workflowId_sequenceOrder_key" ON "workflow_steps"("workflowId", "sequenceOrder");

-- CreateIndex
CREATE INDEX "item_workflow_steps_itemId_idx" ON "item_workflow_steps"("itemId");

-- CreateIndex
CREATE INDEX "item_workflow_steps_subProcessId_idx" ON "item_workflow_steps"("subProcessId");

-- CreateIndex
CREATE INDEX "item_workflow_steps_status_idx" ON "item_workflow_steps"("status");

-- CreateIndex
CREATE INDEX "item_workflow_steps_stepType_idx" ON "item_workflow_steps"("stepType");

-- CreateIndex
CREATE INDEX "item_workflow_steps_operatorId_idx" ON "item_workflow_steps"("operatorId");

-- CreateIndex
CREATE INDEX "item_workflow_steps_itemId_status_idx" ON "item_workflow_steps"("itemId", "status");

-- CreateIndex
CREATE INDEX "item_workflow_steps_assignedMachineId_idx" ON "item_workflow_steps"("assignedMachineId");

-- CreateIndex
CREATE UNIQUE INDEX "item_workflow_steps_itemId_workflowStepId_key" ON "item_workflow_steps"("itemId", "workflowStepId");

-- CreateIndex
CREATE INDEX "quantity_handoffs_stepId_idx" ON "quantity_handoffs"("stepId");

-- CreateIndex
CREATE INDEX "quantity_handoffs_type_idx" ON "quantity_handoffs"("type");

-- CreateIndex
CREATE INDEX "step_status_history_stepId_idx" ON "step_status_history"("stepId");

-- CreateIndex
CREATE INDEX "step_dependencies_stepId_idx" ON "step_dependencies"("stepId");

-- CreateIndex
CREATE INDEX "step_dependencies_dependsOnSubProcessId_idx" ON "step_dependencies"("dependsOnSubProcessId");

-- CreateIndex
CREATE UNIQUE INDEX "step_dependencies_stepId_dependsOnSubProcessId_key" ON "step_dependencies"("stepId", "dependsOnSubProcessId");

-- CreateIndex
CREATE INDEX "machine_capacities_tenantId_idx" ON "machine_capacities"("tenantId");

-- CreateIndex
CREATE INDEX "machine_capacities_date_idx" ON "machine_capacities"("date");

-- CreateIndex
CREATE INDEX "machine_capacities_machineId_date_idx" ON "machine_capacities"("machineId", "date");

-- CreateIndex
CREATE UNIQUE INDEX "machine_capacities_machineId_date_key" ON "machine_capacities"("machineId", "date");

-- CreateIndex
CREATE INDEX "alerts_tenantId_idx" ON "alerts"("tenantId");

-- CreateIndex
CREATE INDEX "alerts_departmentId_idx" ON "alerts"("departmentId");

-- CreateIndex
CREATE INDEX "alerts_type_idx" ON "alerts"("type");

-- CreateIndex
CREATE INDEX "alerts_severity_idx" ON "alerts"("severity");

-- CreateIndex
CREATE INDEX "alerts_isRead_idx" ON "alerts"("isRead");

-- CreateIndex
CREATE INDEX "alerts_createdAt_idx" ON "alerts"("createdAt");

-- CreateIndex
CREATE INDEX "audit_logs_tenantId_idx" ON "audit_logs"("tenantId");

-- CreateIndex
CREATE INDEX "audit_logs_userId_idx" ON "audit_logs"("userId");

-- CreateIndex
CREATE INDEX "audit_logs_entity_idx" ON "audit_logs"("entity");

-- CreateIndex
CREATE INDEX "audit_logs_createdAt_idx" ON "audit_logs"("createdAt");

-- CreateIndex
CREATE INDEX "audit_logs_action_idx" ON "audit_logs"("action");

-- CreateIndex
CREATE INDEX "import_sessions_tenantId_idx" ON "import_sessions"("tenantId");

-- CreateIndex
CREATE INDEX "import_sessions_status_idx" ON "import_sessions"("status");

-- CreateIndex
CREATE INDEX "import_sessions_createdAt_idx" ON "import_sessions"("createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "item_library_sequences_tenantId_key" ON "item_library_sequences"("tenantId");

-- CreateIndex
CREATE INDEX "item_library_tenantId_normalizedName_idx" ON "item_library"("tenantId", "normalizedName");

-- CreateIndex
CREATE INDEX "item_library_tenantId_category_idx" ON "item_library"("tenantId", "category");

-- CreateIndex
CREATE UNIQUE INDEX "item_library_tenantId_itemCode_key" ON "item_library"("tenantId", "itemCode");

-- CreateIndex
CREATE UNIQUE INDEX "item_library_tenantId_comparisonKey_key" ON "item_library"("tenantId", "comparisonKey");

-- CreateIndex
CREATE INDEX "item_library_variants_libraryItemId_color_idx" ON "item_library_variants"("libraryItemId", "color");

-- CreateIndex
CREATE UNIQUE INDEX "item_library_variants_libraryItemId_variantKey_key" ON "item_library_variants"("libraryItemId", "variantKey");

-- CreateIndex
CREATE INDEX "ai_request_logs_tenantId_createdAt_idx" ON "ai_request_logs"("tenantId", "createdAt");

-- CreateIndex
CREATE INDEX "ai_request_logs_importSessionId_idx" ON "ai_request_logs"("importSessionId");

-- CreateIndex
CREATE INDEX "ai_request_logs_status_idx" ON "ai_request_logs"("status");

-- CreateIndex
CREATE INDEX "chat_rooms_tenantId_idx" ON "chat_rooms"("tenantId");

-- CreateIndex
CREATE INDEX "chat_room_members_userId_idx" ON "chat_room_members"("userId");

-- CreateIndex
CREATE UNIQUE INDEX "chat_room_members_roomId_userId_key" ON "chat_room_members"("roomId", "userId");

-- CreateIndex
CREATE INDEX "chat_messages_roomId_createdAt_idx" ON "chat_messages"("roomId", "createdAt");

-- CreateIndex
CREATE INDEX "chat_messages_senderId_idx" ON "chat_messages"("senderId");

-- CreateIndex
CREATE UNIQUE INDEX "push_subscriptions_endpoint_key" ON "push_subscriptions"("endpoint");

-- CreateIndex
CREATE INDEX "push_subscriptions_userId_idx" ON "push_subscriptions"("userId");

-- CreateIndex
CREATE UNIQUE INDEX "app_settings_tenantId_key" ON "app_settings"("tenantId");

-- CreateIndex
CREATE INDEX "app_settings_tenantId_idx" ON "app_settings"("tenantId");

-- CreateIndex
CREATE INDEX "product_models_tenantId_category_idx" ON "product_models"("tenantId", "category");

-- CreateIndex
CREATE INDEX "product_models_defaultConstructionMethodId_idx" ON "product_models"("defaultConstructionMethodId");

-- CreateIndex
CREATE UNIQUE INDEX "product_models_tenantId_code_key" ON "product_models"("tenantId", "code");

-- CreateIndex
CREATE INDEX "configuration_groups_tenantId_modelId_idx" ON "configuration_groups"("tenantId", "modelId");

-- CreateIndex
CREATE INDEX "configuration_options_tenantId_groupId_idx" ON "configuration_options"("tenantId", "groupId");

-- CreateIndex
CREATE INDEX "model_rules_tenantId_modelId_idx" ON "model_rules"("tenantId", "modelId");

-- CreateIndex
CREATE UNIQUE INDEX "configured_items_itemId_key" ON "configured_items"("itemId");

-- CreateIndex
CREATE INDEX "configured_items_tenantId_modelId_idx" ON "configured_items"("tenantId", "modelId");

-- CreateIndex
CREATE INDEX "configured_items_orderId_idx" ON "configured_items"("orderId");

-- CreateIndex
CREATE INDEX "configured_items_bomTemplateId_idx" ON "configured_items"("bomTemplateId");

-- CreateIndex
CREATE UNIQUE INDEX "configured_items_tenantId_generatedCode_key" ON "configured_items"("tenantId", "generatedCode");

-- CreateIndex
CREATE INDEX "construction_methods_tenantId_idx" ON "construction_methods"("tenantId");

-- CreateIndex
CREATE INDEX "construction_methods_tenantId_category_idx" ON "construction_methods"("tenantId", "category");

-- CreateIndex
CREATE UNIQUE INDEX "construction_methods_tenantId_code_key" ON "construction_methods"("tenantId", "code");

-- CreateIndex
CREATE INDEX "formula_presets_tenantId_constructionMethodId_idx" ON "formula_presets"("tenantId", "constructionMethodId");

-- CreateIndex
CREATE INDEX "bom_templates_tenantId_modelId_idx" ON "bom_templates"("tenantId", "modelId");

-- CreateIndex
CREATE INDEX "bom_templates_tenantId_sourceSignature_idx" ON "bom_templates"("tenantId", "sourceSignature");

-- CreateIndex
CREATE INDEX "bom_templates_familyId_idx" ON "bom_templates"("familyId");

-- CreateIndex
CREATE INDEX "bom_templates_isArchived_idx" ON "bom_templates"("isArchived");

-- CreateIndex
CREATE INDEX "bom_parts_tenantId_bomTemplateId_idx" ON "bom_parts"("tenantId", "bomTemplateId");

-- CreateIndex
CREATE INDEX "bom_parts_constructionMethodId_idx" ON "bom_parts"("constructionMethodId");

-- CreateIndex
CREATE INDEX "bom_parts_materialId_idx" ON "bom_parts"("materialId");

-- CreateIndex
CREATE INDEX "bom_parts_edgeBandMaterialId_idx" ON "bom_parts"("edgeBandMaterialId");

-- CreateIndex
CREATE INDEX "bom_accessories_tenantId_bomTemplateId_idx" ON "bom_accessories"("tenantId", "bomTemplateId");

-- CreateIndex
CREATE INDEX "bom_accessories_materialId_idx" ON "bom_accessories"("materialId");

-- CreateIndex
CREATE INDEX "bom_conditions_tenantId_bomPartId_idx" ON "bom_conditions"("tenantId", "bomPartId");

-- CreateIndex
CREATE INDEX "materials_tenantId_category_idx" ON "materials"("tenantId", "category");

-- CreateIndex
CREATE UNIQUE INDEX "materials_tenantId_code_key" ON "materials"("tenantId", "code");

-- CreateIndex
CREATE INDEX "material_price_history_tenantId_materialId_idx" ON "material_price_history"("tenantId", "materialId");

-- CreateIndex
CREATE INDEX "material_sheet_sizes_tenantId_materialId_idx" ON "material_sheet_sizes"("tenantId", "materialId");

-- CreateIndex
CREATE UNIQUE INDEX "material_sheet_sizes_tenantId_materialId_widthCm_heightCm_key" ON "material_sheet_sizes"("tenantId", "materialId", "widthCm", "heightCm");

-- CreateIndex
CREATE INDEX "cutting_parts_tenantId_orderId_idx" ON "cutting_parts"("tenantId", "orderId");

-- CreateIndex
CREATE INDEX "cutting_parts_materialId_idx" ON "cutting_parts"("materialId");

-- CreateIndex
CREATE INDEX "cutting_batches_tenantId_materialId_idx" ON "cutting_batches"("tenantId", "materialId");

-- CreateIndex
CREATE INDEX "cutting_batches_sheetSizeId_idx" ON "cutting_batches"("sheetSizeId");

-- CreateIndex
CREATE INDEX "cutting_layouts_tenantId_batchId_idx" ON "cutting_layouts"("tenantId", "batchId");

-- CreateIndex
CREATE INDEX "cutting_layouts_partId_idx" ON "cutting_layouts"("partId");

-- CreateIndex
CREATE UNIQUE INDEX "stock_levels_tenantId_materialId_locationId_key" ON "stock_levels"("tenantId", "materialId", "locationId");

-- CreateIndex
CREATE INDEX "stock_movements_tenantId_materialId_idx" ON "stock_movements"("tenantId", "materialId");

-- CreateIndex
CREATE INDEX "stock_locations_tenantId_idx" ON "stock_locations"("tenantId");

-- CreateIndex
CREATE UNIQUE INDEX "stock_locations_tenantId_name_key" ON "stock_locations"("tenantId", "name");

-- CreateIndex
CREATE INDEX "suppliers_tenantId_name_idx" ON "suppliers"("tenantId", "name");

-- CreateIndex
CREATE INDEX "purchase_orders_tenantId_supplierId_idx" ON "purchase_orders"("tenantId", "supplierId");

-- CreateIndex
CREATE INDEX "purchase_orders_tenantId_orderNumber_idx" ON "purchase_orders"("tenantId", "orderNumber");

-- CreateIndex
CREATE INDEX "purchase_order_items_tenantId_purchaseOrderId_idx" ON "purchase_order_items"("tenantId", "purchaseOrderId");

-- CreateIndex
CREATE INDEX "material_requirements_tenantId_configuredItemId_idx" ON "material_requirements"("tenantId", "configuredItemId");

-- CreateIndex
CREATE INDEX "material_requirements_materialId_idx" ON "material_requirements"("materialId");

-- CreateIndex
CREATE UNIQUE INDEX "pre_calculated_orders_postedOrderId_key" ON "pre_calculated_orders"("postedOrderId");

-- CreateIndex
CREATE INDEX "pre_calculated_orders_tenantId_status_idx" ON "pre_calculated_orders"("tenantId", "status");

-- CreateIndex
CREATE INDEX "pre_calculated_orders_createdById_idx" ON "pre_calculated_orders"("createdById");

-- CreateIndex
CREATE INDEX "pre_calculated_orders_customerId_idx" ON "pre_calculated_orders"("customerId");

-- CreateIndex
CREATE INDEX "pre_calculated_order_items_tenantId_preCalculatedOrderId_idx" ON "pre_calculated_order_items"("tenantId", "preCalculatedOrderId");

-- CreateIndex
CREATE INDEX "pre_calculated_order_items_modelId_idx" ON "pre_calculated_order_items"("modelId");

-- CreateIndex
CREATE INDEX "suggestions_tenantId_type_idx" ON "suggestions"("tenantId", "type");

-- CreateIndex
CREATE UNIQUE INDEX "suggestions_tenantId_type_value_key" ON "suggestions"("tenantId", "type", "value");

-- CreateIndex
CREATE INDEX "translation_overrides_tenantId_sourceText_idx" ON "translation_overrides"("tenantId", "sourceText");

-- CreateIndex
CREATE UNIQUE INDEX "translation_overrides_tenantId_sourceKey_key" ON "translation_overrides"("tenantId", "sourceKey");

-- CreateIndex
CREATE INDEX "material_aliases_tenantId_source_idx" ON "material_aliases"("tenantId", "source");

-- CreateIndex
CREATE UNIQUE INDEX "material_aliases_tenantId_source_alias_key" ON "material_aliases"("tenantId", "source", "alias");

-- CreateIndex
CREATE UNIQUE INDEX "bom_rules_settings_tenantId_key" ON "bom_rules_settings"("tenantId");

-- CreateIndex
CREATE INDEX "bom_rules_tenantId_type_isActive_idx" ON "bom_rules"("tenantId", "type", "isActive");

-- CreateIndex
CREATE INDEX "labor_rates_tenantId_isActive_idx" ON "labor_rates"("tenantId", "isActive");

-- CreateIndex
CREATE UNIQUE INDEX "labor_rates_tenantId_code_key" ON "labor_rates"("tenantId", "code");

-- CreateIndex
CREATE INDEX "polyboard_imports_tenantId_status_idx" ON "polyboard_imports"("tenantId", "status");

-- CreateIndex
CREATE INDEX "polyboard_imports_tenantId_createdById_idx" ON "polyboard_imports"("tenantId", "createdById");

-- CreateIndex
CREATE INDEX "material_categories_tenantId_idx" ON "material_categories"("tenantId");

-- CreateIndex
CREATE UNIQUE INDEX "material_categories_tenantId_name_key" ON "material_categories"("tenantId", "name");

-- CreateIndex
CREATE INDEX "material_subcategories_tenantId_idx" ON "material_subcategories"("tenantId");

-- CreateIndex
CREATE INDEX "material_subcategories_categoryId_idx" ON "material_subcategories"("categoryId");

-- CreateIndex
CREATE UNIQUE INDEX "material_subcategories_tenantId_categoryId_name_key" ON "material_subcategories"("tenantId", "categoryId", "name");

-- CreateIndex
CREATE INDEX "material_types_tenantId_idx" ON "material_types"("tenantId");

-- CreateIndex
CREATE UNIQUE INDEX "material_types_tenantId_name_key" ON "material_types"("tenantId", "name");

-- CreateIndex
CREATE UNIQUE INDEX "requisitions_requestNo_key" ON "requisitions"("requestNo");

-- CreateIndex
CREATE INDEX "requisitions_tenantId_idx" ON "requisitions"("tenantId");

-- CreateIndex
CREATE INDEX "requisitions_status_idx" ON "requisitions"("status");

-- CreateIndex
CREATE INDEX "requisition_items_requisitionId_idx" ON "requisition_items"("requisitionId");

-- CreateIndex
CREATE UNIQUE INDEX "material_requisitions_requisitionNo_key" ON "material_requisitions"("requisitionNo");

-- CreateIndex
CREATE INDEX "material_requisitions_tenantId_idx" ON "material_requisitions"("tenantId");

-- CreateIndex
CREATE INDEX "material_requisitions_status_idx" ON "material_requisitions"("status");

-- CreateIndex
CREATE INDEX "material_requisition_items_requisitionId_idx" ON "material_requisition_items"("requisitionId");

-- CreateIndex
CREATE INDEX "material_requisition_items_salesOrderId_idx" ON "material_requisition_items"("salesOrderId");

-- CreateIndex
CREATE UNIQUE INDEX "delivery_notes_deliveryNumber_key" ON "delivery_notes"("deliveryNumber");

-- CreateIndex
CREATE INDEX "delivery_notes_tenantId_idx" ON "delivery_notes"("tenantId");

-- CreateIndex
CREATE INDEX "delivery_notes_status_idx" ON "delivery_notes"("status");

-- CreateIndex
CREATE INDEX "delivery_notes_orderId_idx" ON "delivery_notes"("orderId");

-- CreateIndex
CREATE UNIQUE INDEX "accounting_accounts_code_key" ON "accounting_accounts"("code");

-- CreateIndex
CREATE INDEX "accounting_accounts_tenantId_idx" ON "accounting_accounts"("tenantId");

-- CreateIndex
CREATE INDEX "accounting_journal_entries_tenantId_idx" ON "accounting_journal_entries"("tenantId");

-- CreateIndex
CREATE INDEX "accounting_journal_entries_postingDate_idx" ON "accounting_journal_entries"("postingDate");

-- CreateIndex
CREATE INDEX "accounting_journal_entries_sourceType_idx" ON "accounting_journal_entries"("sourceType");

-- CreateIndex
CREATE INDEX "accounting_journal_lines_entryId_idx" ON "accounting_journal_lines"("entryId");

-- CreateIndex
CREATE INDEX "accounting_journal_lines_accountId_idx" ON "accounting_journal_lines"("accountId");

-- CreateIndex
CREATE INDEX "accounting_periods_tenantId_idx" ON "accounting_periods"("tenantId");

-- CreateIndex
CREATE UNIQUE INDEX "accounting_settings_key_key" ON "accounting_settings"("key");

-- CreateIndex
CREATE INDEX "accounting_settings_tenantId_idx" ON "accounting_settings"("tenantId");

-- CreateIndex
CREATE UNIQUE INDEX "general_ledger_settings_tenantId_key" ON "general_ledger_settings"("tenantId");

-- CreateIndex
CREATE UNIQUE INDEX "sales_invoices_invoiceNo_key" ON "sales_invoices"("invoiceNo");

-- CreateIndex
CREATE INDEX "sales_invoices_tenantId_idx" ON "sales_invoices"("tenantId");

-- CreateIndex
CREATE INDEX "sales_invoices_orderId_idx" ON "sales_invoices"("orderId");

-- CreateIndex
CREATE INDEX "sales_invoices_status_idx" ON "sales_invoices"("status");

-- CreateIndex
CREATE INDEX "sales_invoice_items_salesInvoiceId_idx" ON "sales_invoice_items"("salesInvoiceId");

-- CreateIndex
CREATE INDEX "cost_variances_tenantId_idx" ON "cost_variances"("tenantId");

-- CreateIndex
CREATE INDEX "cost_variances_entityType_entityId_idx" ON "cost_variances"("entityType", "entityId");

-- CreateIndex
CREATE UNIQUE INDEX "hr_employees_employeeCode_key" ON "hr_employees"("employeeCode");

-- CreateIndex
CREATE INDEX "hr_employees_tenantId_idx" ON "hr_employees"("tenantId");

-- CreateIndex
CREATE INDEX "hr_attendance_employeeId_idx" ON "hr_attendance"("employeeId");

-- CreateIndex
CREATE INDEX "hr_attendance_attendanceDate_idx" ON "hr_attendance"("attendanceDate");

-- CreateIndex
CREATE UNIQUE INDEX "hr_time_rules_employeeId_key" ON "hr_time_rules"("employeeId");

-- CreateIndex
CREATE INDEX "hr_leave_requests_tenantId_idx" ON "hr_leave_requests"("tenantId");

-- CreateIndex
CREATE INDEX "hr_leave_requests_employeeId_idx" ON "hr_leave_requests"("employeeId");

-- CreateIndex
CREATE INDEX "hr_leave_requests_status_idx" ON "hr_leave_requests"("status");

-- CreateIndex
CREATE INDEX "hr_payroll_runs_tenantId_idx" ON "hr_payroll_runs"("tenantId");

-- CreateIndex
CREATE INDEX "hr_payroll_items_runId_idx" ON "hr_payroll_items"("runId");

-- CreateIndex
CREATE INDEX "hr_payroll_items_employeeId_idx" ON "hr_payroll_items"("employeeId");

-- CreateIndex
CREATE UNIQUE INDEX "hr_salary_structures_employeeId_key" ON "hr_salary_structures"("employeeId");

-- CreateIndex
CREATE INDEX "hr_salary_structures_tenantId_idx" ON "hr_salary_structures"("tenantId");

-- CreateIndex
CREATE INDEX "hr_employee_loans_tenantId_employeeId_idx" ON "hr_employee_loans"("tenantId", "employeeId");

-- CreateIndex
CREATE INDEX "hr_employee_loans_tenantId_status_idx" ON "hr_employee_loans"("tenantId", "status");

-- CreateIndex
CREATE INDEX "hr_employee_deductions_tenantId_employeeId_idx" ON "hr_employee_deductions"("tenantId", "employeeId");

-- CreateIndex
CREATE INDEX "hr_payroll_lines_runId_employeeId_idx" ON "hr_payroll_lines"("runId", "employeeId");

-- CreateIndex
CREATE INDEX "hr_holidays_tenantId_idx" ON "hr_holidays"("tenantId");

-- CreateIndex
CREATE INDEX "hr_insurance_tenantId_idx" ON "hr_insurance"("tenantId");

-- CreateIndex
CREATE INDEX "hr_allowances_tenantId_idx" ON "hr_allowances"("tenantId");

-- CreateIndex
CREATE INDEX "sales_customers_tenantId_idx" ON "sales_customers"("tenantId");

-- CreateIndex
CREATE INDEX "sales_quotations_tenantId_idx" ON "sales_quotations"("tenantId");

-- CreateIndex
CREATE INDEX "sales_quotations_status_idx" ON "sales_quotations"("status");

-- CreateIndex
CREATE INDEX "sales_quotation_items_quotationId_idx" ON "sales_quotation_items"("quotationId");

-- CreateIndex
CREATE UNIQUE INDEX "order_sequences_tenantId_key" ON "order_sequences"("tenantId");

-- CreateIndex
CREATE UNIQUE INDEX "document_sequences_tenantId_scope_key" ON "document_sequences"("tenantId", "scope");

-- CreateIndex
CREATE INDEX "order_amendments_tenantId_idx" ON "order_amendments"("tenantId");

-- CreateIndex
CREATE INDEX "order_amendments_orderId_idx" ON "order_amendments"("orderId");

-- CreateIndex
CREATE INDEX "order_amendments_status_idx" ON "order_amendments"("status");

-- CreateIndex
CREATE INDEX "payments_tenantId_direction_idx" ON "payments"("tenantId", "direction");

-- CreateIndex
CREATE INDEX "payments_tenantId_partyType_partyId_idx" ON "payments"("tenantId", "partyType", "partyId");

-- CreateIndex
CREATE UNIQUE INDEX "payments_tenantId_paymentNumber_key" ON "payments"("tenantId", "paymentNumber");

-- CreateIndex
CREATE INDEX "payment_allocations_docType_docId_idx" ON "payment_allocations"("docType", "docId");

-- CreateIndex
CREATE INDEX "cash_accounts_tenantId_type_idx" ON "cash_accounts"("tenantId", "type");

-- CreateIndex
CREATE UNIQUE INDEX "cash_transfers_tenantId_transferNumber_key" ON "cash_transfers"("tenantId", "transferNumber");

-- CreateIndex
CREATE UNIQUE INDEX "expense_categories_tenantId_name_key" ON "expense_categories"("tenantId", "name");

-- CreateIndex
CREATE INDEX "expenses_tenantId_status_idx" ON "expenses"("tenantId", "status");

-- CreateIndex
CREATE INDEX "expenses_tenantId_expenseDate_idx" ON "expenses"("tenantId", "expenseDate");

-- CreateIndex
CREATE UNIQUE INDEX "expenses_tenantId_expenseNumber_key" ON "expenses"("tenantId", "expenseNumber");

-- CreateIndex
CREATE INDEX "cost_centres_tenantId_idx" ON "cost_centres"("tenantId");

-- CreateIndex
CREATE UNIQUE INDEX "cost_centres_tenantId_code_key" ON "cost_centres"("tenantId", "code");

-- CreateIndex
CREATE UNIQUE INDEX "zatca_config_tenantId_key" ON "zatca_config"("tenantId");

-- CreateIndex
CREATE UNIQUE INDEX "zatca_invoices_uuid_key" ON "zatca_invoices"("uuid");

-- CreateIndex
CREATE INDEX "zatca_invoices_tenantId_status_idx" ON "zatca_invoices"("tenantId", "status");

-- CreateIndex
CREATE INDEX "zatca_invoices_salesInvoiceId_idx" ON "zatca_invoices"("salesInvoiceId");

-- CreateIndex
CREATE INDEX "bank_statements_tenantId_cashAccountId_idx" ON "bank_statements"("tenantId", "cashAccountId");

-- CreateIndex
CREATE INDEX "bank_statement_entries_statementId_idx" ON "bank_statement_entries"("statementId");

-- CreateIndex
CREATE INDEX "bank_statement_entries_matchStatus_idx" ON "bank_statement_entries"("matchStatus");

-- CreateIndex
CREATE INDEX "fixed_assets_tenantId_category_idx" ON "fixed_assets"("tenantId", "category");

-- CreateIndex
CREATE INDEX "fixed_assets_tenantId_status_idx" ON "fixed_assets"("tenantId", "status");

-- CreateIndex
CREATE UNIQUE INDEX "fixed_assets_tenantId_assetCode_key" ON "fixed_assets"("tenantId", "assetCode");

-- CreateIndex
CREATE INDEX "depreciation_runs_tenantId_month_idx" ON "depreciation_runs"("tenantId", "month");

-- CreateIndex
CREATE INDEX "budgets_tenantId_fiscalYear_idx" ON "budgets"("tenantId", "fiscalYear");

-- CreateIndex
CREATE UNIQUE INDEX "budgets_tenantId_name_fiscalYear_key" ON "budgets"("tenantId", "name", "fiscalYear");

-- CreateIndex
CREATE INDEX "budget_lines_budgetId_accountId_idx" ON "budget_lines"("budgetId", "accountId");

-- CreateIndex
CREATE INDEX "exchange_rates_tenantId_fromCurrency_effectiveDate_idx" ON "exchange_rates"("tenantId", "fromCurrency", "effectiveDate");

-- AddForeignKey
ALTER TABLE "users" ADD CONSTRAINT "users_departmentId_fkey" FOREIGN KEY ("departmentId") REFERENCES "departments"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "machines" ADD CONSTRAINT "machines_departmentId_fkey" FOREIGN KEY ("departmentId") REFERENCES "departments"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "production_orders" ADD CONSTRAINT "production_orders_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "production_orders" ADD CONSTRAINT "production_orders_woodPanelSupervisorId_fkey" FOREIGN KEY ("woodPanelSupervisorId") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "order_attachments" ADD CONSTRAINT "order_attachments_orderId_fkey" FOREIGN KEY ("orderId") REFERENCES "production_orders"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "order_attachments" ADD CONSTRAINT "order_attachments_uploadedBy_fkey" FOREIGN KEY ("uploadedBy") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "items" ADD CONSTRAINT "items_importSessionId_fkey" FOREIGN KEY ("importSessionId") REFERENCES "import_sessions"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "items" ADD CONSTRAINT "items_itemLibraryId_fkey" FOREIGN KEY ("itemLibraryId") REFERENCES "item_library"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "items" ADD CONSTRAINT "items_orderId_fkey" FOREIGN KEY ("orderId") REFERENCES "production_orders"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "item_attachments" ADD CONSTRAINT "item_attachments_itemId_fkey" FOREIGN KEY ("itemId") REFERENCES "items"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "item_attachments" ADD CONSTRAINT "item_attachments_uploadedBy_fkey" FOREIGN KEY ("uploadedBy") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "item_sub_processes" ADD CONSTRAINT "item_sub_processes_itemId_fkey" FOREIGN KEY ("itemId") REFERENCES "items"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "workflows" ADD CONSTRAINT "workflows_previousVersionId_fkey" FOREIGN KEY ("previousVersionId") REFERENCES "workflows"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "workflow_steps" ADD CONSTRAINT "workflow_steps_departmentId_fkey" FOREIGN KEY ("departmentId") REFERENCES "departments"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "workflow_steps" ADD CONSTRAINT "workflow_steps_machineId_fkey" FOREIGN KEY ("machineId") REFERENCES "machines"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "workflow_steps" ADD CONSTRAINT "workflow_steps_workflowId_fkey" FOREIGN KEY ("workflowId") REFERENCES "workflows"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "item_workflow_steps" ADD CONSTRAINT "item_workflow_steps_acknowledgedById_fkey" FOREIGN KEY ("acknowledgedById") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "item_workflow_steps" ADD CONSTRAINT "item_workflow_steps_assignedMachineId_fkey" FOREIGN KEY ("assignedMachineId") REFERENCES "machines"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "item_workflow_steps" ADD CONSTRAINT "item_workflow_steps_itemId_fkey" FOREIGN KEY ("itemId") REFERENCES "items"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "item_workflow_steps" ADD CONSTRAINT "item_workflow_steps_operatorId_fkey" FOREIGN KEY ("operatorId") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "item_workflow_steps" ADD CONSTRAINT "item_workflow_steps_subProcessId_fkey" FOREIGN KEY ("subProcessId") REFERENCES "item_sub_processes"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "item_workflow_steps" ADD CONSTRAINT "item_workflow_steps_workflowStepId_fkey" FOREIGN KEY ("workflowStepId") REFERENCES "workflow_steps"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "quantity_handoffs" ADD CONSTRAINT "quantity_handoffs_handedOffById_fkey" FOREIGN KEY ("handedOffById") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "quantity_handoffs" ADD CONSTRAINT "quantity_handoffs_receivedById_fkey" FOREIGN KEY ("receivedById") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "quantity_handoffs" ADD CONSTRAINT "quantity_handoffs_stepId_fkey" FOREIGN KEY ("stepId") REFERENCES "item_workflow_steps"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "step_status_history" ADD CONSTRAINT "step_status_history_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "step_status_history" ADD CONSTRAINT "step_status_history_stepId_fkey" FOREIGN KEY ("stepId") REFERENCES "item_workflow_steps"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "step_dependencies" ADD CONSTRAINT "step_dependencies_dependsOnSubProcessId_fkey" FOREIGN KEY ("dependsOnSubProcessId") REFERENCES "item_sub_processes"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "step_dependencies" ADD CONSTRAINT "step_dependencies_stepId_fkey" FOREIGN KEY ("stepId") REFERENCES "item_workflow_steps"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "machine_capacities" ADD CONSTRAINT "machine_capacities_machineId_fkey" FOREIGN KEY ("machineId") REFERENCES "machines"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "alerts" ADD CONSTRAINT "alerts_departmentId_fkey" FOREIGN KEY ("departmentId") REFERENCES "departments"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "alerts" ADD CONSTRAINT "alerts_itemId_fkey" FOREIGN KEY ("itemId") REFERENCES "items"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "alerts" ADD CONSTRAINT "alerts_machineId_fkey" FOREIGN KEY ("machineId") REFERENCES "machines"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "alerts" ADD CONSTRAINT "alerts_orderId_fkey" FOREIGN KEY ("orderId") REFERENCES "production_orders"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "audit_logs" ADD CONSTRAINT "audit_logs_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "import_sessions" ADD CONSTRAINT "import_sessions_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "item_library_variants" ADD CONSTRAINT "item_library_variants_libraryItemId_fkey" FOREIGN KEY ("libraryItemId") REFERENCES "item_library"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ai_request_logs" ADD CONSTRAINT "ai_request_logs_importSessionId_fkey" FOREIGN KEY ("importSessionId") REFERENCES "import_sessions"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "chat_room_members" ADD CONSTRAINT "chat_room_members_roomId_fkey" FOREIGN KEY ("roomId") REFERENCES "chat_rooms"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "chat_room_members" ADD CONSTRAINT "chat_room_members_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "chat_messages" ADD CONSTRAINT "chat_messages_roomId_fkey" FOREIGN KEY ("roomId") REFERENCES "chat_rooms"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "chat_messages" ADD CONSTRAINT "chat_messages_senderId_fkey" FOREIGN KEY ("senderId") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "chat_attachments" ADD CONSTRAINT "chat_attachments_messageId_fkey" FOREIGN KEY ("messageId") REFERENCES "chat_messages"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "push_subscriptions" ADD CONSTRAINT "push_subscriptions_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "product_models" ADD CONSTRAINT "product_models_defaultConstructionMethodId_fkey" FOREIGN KEY ("defaultConstructionMethodId") REFERENCES "construction_methods"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "configuration_groups" ADD CONSTRAINT "configuration_groups_modelId_fkey" FOREIGN KEY ("modelId") REFERENCES "product_models"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "configuration_options" ADD CONSTRAINT "configuration_options_groupId_fkey" FOREIGN KEY ("groupId") REFERENCES "configuration_groups"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "model_rules" ADD CONSTRAINT "model_rules_modelId_fkey" FOREIGN KEY ("modelId") REFERENCES "product_models"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "configured_items" ADD CONSTRAINT "configured_items_itemId_fkey" FOREIGN KEY ("itemId") REFERENCES "items"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "configured_items" ADD CONSTRAINT "configured_items_modelId_fkey" FOREIGN KEY ("modelId") REFERENCES "product_models"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "configured_items" ADD CONSTRAINT "configured_items_orderId_fkey" FOREIGN KEY ("orderId") REFERENCES "production_orders"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "configured_items" ADD CONSTRAINT "configured_items_createdBy_fkey" FOREIGN KEY ("createdBy") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "configured_items" ADD CONSTRAINT "configured_items_bomTemplateId_fkey" FOREIGN KEY ("bomTemplateId") REFERENCES "bom_templates"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "formula_presets" ADD CONSTRAINT "formula_presets_constructionMethodId_fkey" FOREIGN KEY ("constructionMethodId") REFERENCES "construction_methods"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "bom_templates" ADD CONSTRAINT "bom_templates_modelId_fkey" FOREIGN KEY ("modelId") REFERENCES "product_models"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "bom_parts" ADD CONSTRAINT "bom_parts_bomTemplateId_fkey" FOREIGN KEY ("bomTemplateId") REFERENCES "bom_templates"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "bom_parts" ADD CONSTRAINT "bom_parts_materialId_fkey" FOREIGN KEY ("materialId") REFERENCES "materials"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "bom_parts" ADD CONSTRAINT "bom_parts_edgeBandMaterialId_fkey" FOREIGN KEY ("edgeBandMaterialId") REFERENCES "materials"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "bom_parts" ADD CONSTRAINT "bom_parts_constructionMethodId_fkey" FOREIGN KEY ("constructionMethodId") REFERENCES "construction_methods"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "bom_accessories" ADD CONSTRAINT "bom_accessories_bomTemplateId_fkey" FOREIGN KEY ("bomTemplateId") REFERENCES "bom_templates"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "bom_accessories" ADD CONSTRAINT "bom_accessories_materialId_fkey" FOREIGN KEY ("materialId") REFERENCES "materials"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "bom_conditions" ADD CONSTRAINT "bom_conditions_bomPartId_fkey" FOREIGN KEY ("bomPartId") REFERENCES "bom_parts"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "material_price_history" ADD CONSTRAINT "material_price_history_materialId_fkey" FOREIGN KEY ("materialId") REFERENCES "materials"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "material_sheet_sizes" ADD CONSTRAINT "material_sheet_sizes_materialId_fkey" FOREIGN KEY ("materialId") REFERENCES "materials"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "cutting_parts" ADD CONSTRAINT "cutting_parts_configuredItemId_fkey" FOREIGN KEY ("configuredItemId") REFERENCES "configured_items"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "cutting_parts" ADD CONSTRAINT "cutting_parts_materialId_fkey" FOREIGN KEY ("materialId") REFERENCES "materials"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "cutting_parts" ADD CONSTRAINT "cutting_parts_orderId_fkey" FOREIGN KEY ("orderId") REFERENCES "production_orders"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "cutting_batches" ADD CONSTRAINT "cutting_batches_materialId_fkey" FOREIGN KEY ("materialId") REFERENCES "materials"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "cutting_batches" ADD CONSTRAINT "cutting_batches_orderId_fkey" FOREIGN KEY ("orderId") REFERENCES "production_orders"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "cutting_batches" ADD CONSTRAINT "cutting_batches_sheetSizeId_fkey" FOREIGN KEY ("sheetSizeId") REFERENCES "material_sheet_sizes"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "cutting_layouts" ADD CONSTRAINT "cutting_layouts_batchId_fkey" FOREIGN KEY ("batchId") REFERENCES "cutting_batches"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "cutting_layouts" ADD CONSTRAINT "cutting_layouts_partId_fkey" FOREIGN KEY ("partId") REFERENCES "cutting_parts"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "stock_levels" ADD CONSTRAINT "stock_levels_materialId_fkey" FOREIGN KEY ("materialId") REFERENCES "materials"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "stock_levels" ADD CONSTRAINT "stock_levels_locationId_fkey" FOREIGN KEY ("locationId") REFERENCES "stock_locations"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "stock_movements" ADD CONSTRAINT "stock_movements_materialId_fkey" FOREIGN KEY ("materialId") REFERENCES "materials"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "stock_movements" ADD CONSTRAINT "stock_movements_locationId_fkey" FOREIGN KEY ("locationId") REFERENCES "stock_locations"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "purchase_orders" ADD CONSTRAINT "purchase_orders_orderId_fkey" FOREIGN KEY ("orderId") REFERENCES "production_orders"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "purchase_orders" ADD CONSTRAINT "purchase_orders_supplierId_fkey" FOREIGN KEY ("supplierId") REFERENCES "suppliers"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "purchase_order_items" ADD CONSTRAINT "purchase_order_items_materialId_fkey" FOREIGN KEY ("materialId") REFERENCES "materials"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "purchase_order_items" ADD CONSTRAINT "purchase_order_items_purchaseOrderId_fkey" FOREIGN KEY ("purchaseOrderId") REFERENCES "purchase_orders"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "material_requirements" ADD CONSTRAINT "material_requirements_configuredItemId_fkey" FOREIGN KEY ("configuredItemId") REFERENCES "configured_items"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "material_requirements" ADD CONSTRAINT "material_requirements_materialId_fkey" FOREIGN KEY ("materialId") REFERENCES "materials"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "pre_calculated_orders" ADD CONSTRAINT "pre_calculated_orders_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "pre_calculated_orders" ADD CONSTRAINT "pre_calculated_orders_customerId_fkey" FOREIGN KEY ("customerId") REFERENCES "sales_customers"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "pre_calculated_orders" ADD CONSTRAINT "pre_calculated_orders_postedOrderId_fkey" FOREIGN KEY ("postedOrderId") REFERENCES "production_orders"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "pre_calculated_order_items" ADD CONSTRAINT "pre_calculated_order_items_modelId_fkey" FOREIGN KEY ("modelId") REFERENCES "product_models"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "pre_calculated_order_items" ADD CONSTRAINT "pre_calculated_order_items_preCalculatedOrderId_fkey" FOREIGN KEY ("preCalculatedOrderId") REFERENCES "pre_calculated_orders"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "material_subcategories" ADD CONSTRAINT "material_subcategories_categoryId_fkey" FOREIGN KEY ("categoryId") REFERENCES "material_categories"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "requisition_items" ADD CONSTRAINT "requisition_items_requisitionId_fkey" FOREIGN KEY ("requisitionId") REFERENCES "requisitions"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "requisition_items" ADD CONSTRAINT "requisition_items_materialId_fkey" FOREIGN KEY ("materialId") REFERENCES "materials"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "material_requisition_items" ADD CONSTRAINT "material_requisition_items_requisitionId_fkey" FOREIGN KEY ("requisitionId") REFERENCES "material_requisitions"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "material_requisition_items" ADD CONSTRAINT "material_requisition_items_materialId_fkey" FOREIGN KEY ("materialId") REFERENCES "materials"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "delivery_notes" ADD CONSTRAINT "delivery_notes_orderId_fkey" FOREIGN KEY ("orderId") REFERENCES "production_orders"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "accounting_journal_lines" ADD CONSTRAINT "accounting_journal_lines_entryId_fkey" FOREIGN KEY ("entryId") REFERENCES "accounting_journal_entries"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "accounting_journal_lines" ADD CONSTRAINT "accounting_journal_lines_accountId_fkey" FOREIGN KEY ("accountId") REFERENCES "accounting_accounts"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "sales_invoices" ADD CONSTRAINT "sales_invoices_orderId_fkey" FOREIGN KEY ("orderId") REFERENCES "production_orders"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "sales_invoice_items" ADD CONSTRAINT "sales_invoice_items_salesInvoiceId_fkey" FOREIGN KEY ("salesInvoiceId") REFERENCES "sales_invoices"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "hr_attendance" ADD CONSTRAINT "hr_attendance_employeeId_fkey" FOREIGN KEY ("employeeId") REFERENCES "hr_employees"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "hr_time_rules" ADD CONSTRAINT "hr_time_rules_employeeId_fkey" FOREIGN KEY ("employeeId") REFERENCES "hr_employees"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "hr_leave_requests" ADD CONSTRAINT "hr_leave_requests_employeeId_fkey" FOREIGN KEY ("employeeId") REFERENCES "hr_employees"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "hr_payroll_items" ADD CONSTRAINT "hr_payroll_items_runId_fkey" FOREIGN KEY ("runId") REFERENCES "hr_payroll_runs"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "hr_payroll_items" ADD CONSTRAINT "hr_payroll_items_employeeId_fkey" FOREIGN KEY ("employeeId") REFERENCES "hr_employees"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "hr_salary_structures" ADD CONSTRAINT "hr_salary_structures_employeeId_fkey" FOREIGN KEY ("employeeId") REFERENCES "hr_employees"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "hr_employee_loans" ADD CONSTRAINT "hr_employee_loans_employeeId_fkey" FOREIGN KEY ("employeeId") REFERENCES "hr_employees"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "hr_employee_deductions" ADD CONSTRAINT "hr_employee_deductions_employeeId_fkey" FOREIGN KEY ("employeeId") REFERENCES "hr_employees"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "hr_payroll_lines" ADD CONSTRAINT "hr_payroll_lines_runId_fkey" FOREIGN KEY ("runId") REFERENCES "hr_payroll_runs"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "hr_payroll_lines" ADD CONSTRAINT "hr_payroll_lines_employeeId_fkey" FOREIGN KEY ("employeeId") REFERENCES "hr_employees"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "sales_quotations" ADD CONSTRAINT "sales_quotations_customerId_fkey" FOREIGN KEY ("customerId") REFERENCES "sales_customers"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "sales_quotation_items" ADD CONSTRAINT "sales_quotation_items_quotationId_fkey" FOREIGN KEY ("quotationId") REFERENCES "sales_quotations"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "order_amendments" ADD CONSTRAINT "order_amendments_orderId_fkey" FOREIGN KEY ("orderId") REFERENCES "production_orders"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "order_amendments" ADD CONSTRAINT "order_amendments_requestedById_fkey" FOREIGN KEY ("requestedById") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "order_amendments" ADD CONSTRAINT "order_amendments_approvedById_fkey" FOREIGN KEY ("approvedById") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "payment_allocations" ADD CONSTRAINT "payment_allocations_paymentId_fkey" FOREIGN KEY ("paymentId") REFERENCES "payments"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "bank_statement_entries" ADD CONSTRAINT "bank_statement_entries_statementId_fkey" FOREIGN KEY ("statementId") REFERENCES "bank_statements"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "budget_lines" ADD CONSTRAINT "budget_lines_budgetId_fkey" FOREIGN KEY ("budgetId") REFERENCES "budgets"("id") ON DELETE CASCADE ON UPDATE CASCADE;
