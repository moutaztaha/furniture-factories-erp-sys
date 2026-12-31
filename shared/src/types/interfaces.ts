// ============================================================
// PMS Shared Interfaces — Manufacturing Execution System
// ============================================================

import {
  Role,
  DepartmentType,
  MachineStatus,
  OrderStatus,
  Priority,
  ItemType,
  MaterialType,
  StepStatus,
  StepType,
  ProductionRoute,
  SubProcessStatus,
  AlertType,
  AlertSeverity,
  ImportFileType,
  ImportStatus,
  AuditAction,
} from './enums';

// ── Base ──────────────────────────────────────────────────────

export interface BaseEntity {
  id: string;
  createdAt: string;
  updatedAt: string;
}

export interface TenantEntity extends BaseEntity {
  tenantId: string;
}

// ── Auth ──────────────────────────────────────────────────────

export interface LoginRequest {
  email: string;
  password: string;
}

export interface LoginResponse {
  accessToken: string;
  refreshToken: string;
  user: UserSummary;
}

export interface RefreshRequest {
  refreshToken: string;
}

// ── User ──────────────────────────────────────────────────────

export interface User extends TenantEntity {
  email: string;
  name: string;
  role: Role;
  departmentId: string | null;
  department?: Department;
  language: string;
  isActive: boolean;
  avatarUrl?: string;
  phone?: string;
}

export interface UserSummary {
  id: string;
  email: string;
  name: string;
  role: Role;
  departmentId: string | null;
  language: string;
  avatarUrl?: string;
  phone?: string;
}

export interface CreateUserRequest {
  email: string;
  password: string;
  name: string;
  role: Role;
  departmentId?: string;
  language?: string;
}

export interface UpdateUserRequest {
  name?: string;
  role?: Role;
  departmentId?: string | null;
  language?: string;
  isActive?: boolean;
}

// ── Department ────────────────────────────────────────────────

export interface Department extends TenantEntity {
  name: string;
  nameAr: string;
  nameHi: string;
  type: DepartmentType;
  description: string | null;
  machines?: Machine[];
}

export interface CreateDepartmentRequest {
  name: string;
  nameAr: string;
  nameHi: string;
  type: DepartmentType;
  description?: string;
}

// ── Machine ───────────────────────────────────────────────────

export interface Machine extends TenantEntity {
  name: string;
  code: string;
  departmentId: string;
  department?: Department;
  type: string;
  capacityPerHour: number;
  capacityPerDay: number;
  status: MachineStatus;
  metadata: Record<string, unknown> | null;
}

export interface CreateMachineRequest {
  name: string;
  code: string;
  departmentId: string;
  type: string;
  capacityPerHour: number;
  capacityPerDay: number;
  status?: MachineStatus;
  metadata?: Record<string, unknown>;
}

// ── Production Order ──────────────────────────────────────────

export interface ProductionOrder extends TenantEntity {
  orderNumber: string;
  clientName: string;
  orderDate: string;
  dueDate: string;
  priority: Priority;
  status: OrderStatus;
  notes: string | null;
  createdById: string;
  createdBy?: UserSummary;
  items?: Item[];
  _count?: { items: number };
}

export interface CreateOrderRequest {
  orderNumber: string;
  clientName: string;
  orderDate: string;
  dueDate: string;
  priority: Priority;
  notes?: string;
}

export interface UpdateOrderRequest {
  clientName?: string;
  dueDate?: string;
  priority?: Priority;
  status?: OrderStatus;
  notes?: string;
}

// ── Item ──────────────────────────────────────────────────────

export interface Item extends TenantEntity {
  orderId: string;
  order?: ProductionOrder;
  productName: string;
  type: ItemType;
  quantity: number;
  length: number | null;
  width: number | null;
  thickness: number | null;
  color: string | null;
  material: MaterialType;
  requiredRoutes: ProductionRoute[] | null;
  notes: string | null;
  currentStepId: string | null;
  currentStep?: ItemWorkflowStep;
  workflowSteps?: ItemWorkflowStep[];
  subProcesses?: ItemSubProcess[];
}

export interface CreateItemRequest {
  orderId: string;
  productName: string;
  type: ItemType;
  quantity: number;
  length?: number;
  width?: number;
  thickness?: number;
  color?: string;
  material: MaterialType;
  requiredRoutes?: ProductionRoute[];
  notes?: string;
}

// ── Item Sub-Process (Parallel Route) ─────────────────────────

export interface ItemSubProcess extends BaseEntity {
  itemId: string;
  item?: Item;
  route: ProductionRoute;
  status: SubProcessStatus;
  startedAt: string | null;
  completedAt: string | null;
  steps?: ItemWorkflowStep[];
}

// ── Workflow ──────────────────────────────────────────────────

export interface Workflow extends TenantEntity {
  name: string;
  description: string | null;
  isTemplate: boolean;
  materialType: MaterialType | null;
  route: ProductionRoute | null;
  steps?: WorkflowStep[];
}

export interface WorkflowStep extends BaseEntity {
  workflowId: string;
  name: string;
  nameAr: string;
  nameHi: string;
  stepType: StepType;
  departmentId: string;
  department?: Department;
  machineId: string | null;
  machine?: Machine;
  sequenceOrder: number;
  estimatedDurationMinutes: number;
  validStatuses: string[] | null;
}

export interface CreateWorkflowRequest {
  name: string;
  description?: string;
  isTemplate: boolean;
  materialType?: MaterialType;
  route?: ProductionRoute;
  steps: CreateWorkflowStepRequest[];
}

export interface CreateWorkflowStepRequest {
  name: string;
  nameAr: string;
  nameHi: string;
  stepType: StepType;
  departmentId: string;
  machineId?: string;
  sequenceOrder: number;
  estimatedDurationMinutes: number;
  validStatuses?: string[];
}

// ── Item Workflow Step (Tracking) ─────────────────────────────

export interface ItemWorkflowStep extends BaseEntity {
  itemId: string;
  item?: Item;
  subProcessId: string | null;
  subProcess?: ItemSubProcess;
  workflowStepId: string;
  workflowStep?: WorkflowStep;
  stepType: StepType;
  status: StepStatus;
  customStatus: string | null;
  sequenceOrder: number;

  // Acknowledgment
  acknowledgedAt: string | null;
  acknowledgedById: string | null;
  acknowledgedBy?: UserSummary;

  // Operation
  operatorId: string | null;
  operator?: UserSummary;
  assignedMachineId: string | null;
  assignedMachine?: Machine;

  // Time tracking
  startTime: string | null;
  endTime: string | null;
  actualDurationMinutes: number | null;

  // Quality
  qualityImages: string[] | null;
  qualityNotes: string | null;

  // General
  notes: string | null;

  // Dependencies
  dependencies?: StepDependency[];
}

// ── Step Dependency ──────────────────────────────────────────

export interface StepDependency extends BaseEntity {
  stepId: string;
  dependsOnSubProcessId: string;
  dependsOnSubProcess?: ItemSubProcess;
}

// ── Capacity ──────────────────────────────────────────────────

export interface MachineCapacity extends TenantEntity {
  machineId: string;
  machine?: Machine;
  date: string;
  shiftStart: string;
  shiftEnd: string;
  availableMinutes: number;
  bookedMinutes: number;
  efficiencyFactor: number;
  downtimeMinutes: number;
  laborCount: number;
}

// ── Alert ─────────────────────────────────────────────────────

export interface Alert extends TenantEntity {
  type: AlertType;
  severity: AlertSeverity;
  title: string;
  message: string;
  orderId: string | null;
  itemId: string | null;
  machineId: string | null;
  isRead: boolean;
  resolvedAt: string | null;
}

// ── Audit Log ─────────────────────────────────────────────────

export interface AuditLog extends BaseEntity {
  tenantId: string;
  userId: string | null;
  user?: UserSummary;
  action: AuditAction;
  entity: string;
  entityId: string | null;
  oldValue: Record<string, unknown> | null;
  newValue: Record<string, unknown> | null;
  ipAddress: string | null;
}

// ── Import ────────────────────────────────────────────────────

export interface ImportSession extends TenantEntity {
  fileName: string;
  fileType: ImportFileType;
  status: ImportStatus;
  rawData: string | null;
  parsedData: ParsedImportData | null;
  errors: ImportError[] | null;
  createdById: string;
}

export interface ParsedImportData {
  orderNumber?: string;
  clientName?: string;
  orderDate?: string;
  dueDate?: string;
  items: ParsedImportItem[];
}

export interface ParsedImportItem {
  rowIndex: number;
  productName: string;
  quantity: number;
  length?: number;
  width?: number;
  thickness?: number;
  color?: string;
  material: MaterialType;
  notes?: string;
  confidence: number;
  warnings: string[];
}

export interface ImportError {
  row: number;
  column: string;
  message: string;
  severity: 'error' | 'warning';
}

// ── Pagination ────────────────────────────────────────────────

export interface PaginatedRequest {
  page?: number;
  limit?: number;
  sortBy?: string;
  sortOrder?: 'asc' | 'desc';
  search?: string;
}

export interface PaginatedResponse<T> {
  data: T[];
  meta: {
    total: number;
    page: number;
    limit: number;
    totalPages: number;
  };
}

// ── Dashboard ─────────────────────────────────────────────────

export interface DashboardKPIs {
  activeOrders: number;
  delayedOrders: number;
  ordersDueToday: number;
  completedToday: number;
  completionRate7d: number;
  completionRate30d: number;
  averageCycleTimeHours: number;
}

export interface DepartmentWorkload {
  departmentId: string;
  departmentName: string;
  pendingSteps: number;
  activeSteps: number;
  completedToday: number;
  utilizationPercent: number;
}

// ── WebSocket Events ──────────────────────────────────────────

export interface WsStepUpdate {
  itemId: string;
  stepId: string;
  status: StepStatus;
  operatorId?: string;
  timestamp: string;
}

export interface WsOrderProgress {
  orderId: string;
  completedSteps: number;
  totalSteps: number;
  status: OrderStatus;
}

export interface WsAlert {
  alert: Alert;
}

// ── MES-Specific ──────────────────────────────────────────────

export interface AssignWorkflowRequest {
  itemId: string;
  workflowId?: string;
}

export interface UpdateStepStatusRequest {
  customStatus: string;
  machineId?: string;
  operatorId?: string;
  notes?: string;
  qualityImages?: string[];
  qualityNotes?: string;
}

export interface QualityIssueRequest {
  notes: string;
  images?: string[];
}

export interface SubProcessProgress {
  subProcessId: string;
  route: ProductionRoute;
  status: SubProcessStatus;
  progress: number;
  totalSteps: number;
  completedSteps: number;
  currentStep: ItemWorkflowStep | null;
}

export interface ItemProgress {
  itemId: string;
  productName: string;
  material: MaterialType;
  overallProgress: number;
  totalSteps: number;
  completedSteps: number;
  subProcesses: SubProcessProgress[];
}
