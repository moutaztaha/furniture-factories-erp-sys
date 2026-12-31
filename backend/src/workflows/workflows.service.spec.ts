import { Test, TestingModule } from '@nestjs/testing';
import { WorkflowsService } from './workflows.service';
import { PrismaService } from '../prisma/prisma.service';
import { TrackingGateway } from '../tracking/tracking.gateway';
import { SettingsService } from '../settings/settings.service';
import { ProductionAccountingService } from '../accounting/production-accounting.service';
import { NotFoundException } from '@nestjs/common';
import { ProductionRoute, StepStatus, StepType } from '@prisma/client';
import { buildItemBarcode, buildOrderBarcode } from '@pms/shared';

describe('WorkflowsService', () => {
  let service: WorkflowsService;
  let prisma: any;
  let tracking: any;

  beforeEach(async () => {
    // Mock Prisma Service
    const prismaMock = {
      item: {
        findFirst: jest.fn(),
        findUnique: jest.fn(),
        update: jest.fn(),
      },
      workflow: {
        create: jest.fn(),
        findFirst: jest.fn(),
        findMany: jest.fn(),
        update: jest.fn(),
        deleteMany: jest.fn(),
      },
      itemSubProcess: {
        create: jest.fn(),
        update: jest.fn(),
        findUnique: jest.fn(),
        findMany: jest.fn(),
      },
      itemWorkflowStep: {
        findUnique: jest.fn(),
        update: jest.fn(),
        findFirst: jest.fn(),
        findMany: jest.fn(),
      },
      stepStatusHistory: {
        create: jest.fn(),
      },
      alert: {
        create: jest.fn().mockImplementation(async ({ data }) => ({
          id: 'alert-1',
          title: data.title,
          message: data.message,
          departmentId: data.departmentId,
        })),
        updateMany: jest.fn(),
      },
      $transaction: jest.fn(async (callback) => {
        return callback(prisma);
      }),
    };

    // Mock Tracking Gateway
    const trackingMock = {
      emitStepUpdate: jest.fn(),
      emitStepStarted: jest.fn(),
      emitStepCompleted: jest.fn(),
      emitStepSkipped: jest.fn(),
      emitOrderCompleted: jest.fn(),
      emitNewAlert: jest.fn(),
    };

    const settingsMock = {
      getForTenant: jest.fn().mockResolvedValue({
        operations: {
          acknowledgements: {
            firstStepRequired: true,
            woodRouteRequiresEveryStep: true,
            nonWoodIntermediateAutoAcknowledge: true,
          },
        },
        notifications: {
          pushEnabled: true,
          chatEnabled: true,
          alertBroadcastEnabled: true,
        },
      }),
    };

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        WorkflowsService,
        { provide: PrismaService, useValue: prismaMock },
        { provide: TrackingGateway, useValue: trackingMock },
        { provide: SettingsService, useValue: settingsMock },
        {
          provide: ProductionAccountingService,
          useValue: {
            postWipToCogsTransfer: jest.fn().mockResolvedValue(null),
            postPurchaseReceivedJe: jest.fn().mockResolvedValue(null),
            postMaterialIssueJe: jest.fn().mockResolvedValue(null),
            postCostVarianceJe: jest.fn().mockResolvedValue(null),
          },
        },
      ],
    }).compile();

    service = module.get<WorkflowsService>(WorkflowsService);
    prisma = module.get<PrismaService>(PrismaService);
    tracking = module.get<TrackingGateway>(TrackingGateway);
  });

  afterEach(() => {
    jest.clearAllMocks();
  });

  describe('updateStepStatus', () => {
    it('should throw NotFoundException if step does not exist', async () => {
      prisma.itemWorkflowStep.findUnique.mockResolvedValue(null);
      await expect(
        service.updateStepStatus({ stepId: 'missing-id', customStatus: StepStatus.IN_PROGRESS })
      ).rejects.toThrow(NotFoundException);
    });

    it('should acknowledge a step successfully and emit event', async () => {
      const mockStep = {
        id: 'step-1',
        itemId: 'item-1',
        status: StepStatus.WAIT_TO_PROCESS,
        sequenceOrder: 1,
        subProcessId: 'sp-1',
        item: { tenantId: 'tenant-1', productName: 'Table', id: 'item-1' },
        workflowStep: { departmentId: 'dept-1', name: 'Cutting' },
      };

      prisma.itemWorkflowStep.findUnique.mockResolvedValue(mockStep);
      prisma.itemSubProcess.findUnique.mockResolvedValue({ id: 'sp-1', status: 'PENDING' });
      prisma.itemWorkflowStep.update.mockResolvedValue({ ...mockStep, status: StepStatus.ACKNOWLEDGED });

      const res = await service.acknowledgeStep('step-1', 'user-1');

      expect(res.status).toBe(StepStatus.ACKNOWLEDGED);
      expect(prisma.itemWorkflowStep.update).toHaveBeenCalled();
      expect(tracking.emitStepUpdate).toHaveBeenCalledWith({
        tenantId: 'tenant-1',
        type: 'acknowledged',
        stepId: 'step-1',
        itemId: 'item-1',
        departmentId: 'dept-1',
        stepName: 'Cutting',
        productName: 'Table',
      });
    });

    it('should complete a step and trigger autoRouteToNext', async () => {
      const mockStep = {
        id: 'step-1',
        itemId: 'item-1',
        subProcessId: 'sp-1',
        status: StepStatus.IN_PROGRESS,
        sequenceOrder: 1,
        stepType: StepType.CUTTING,
        item: { tenantId: 'tenant-1', productName: 'Table', orderId: 'order-1', id: 'item-1' },
        workflowStep: { departmentId: 'dept-1', name: 'Cutting' },
        dependencies: [],
      };

      // Find step
      prisma.itemWorkflowStep.findUnique.mockResolvedValue(mockStep);
      // Update step to COMPLETED
      prisma.itemWorkflowStep.update.mockResolvedValue({ ...mockStep, status: StepStatus.COMPLETED });
      // Find next step simulating none exists (end of sub-process)
      prisma.itemWorkflowStep.findFirst.mockResolvedValue(null);
      // Find all sub-processes (simulate another route still pending to avoid order-completion branch)
      prisma.itemSubProcess.findMany.mockResolvedValue([
        { id: 'sp-1', status: 'COMPLETED' },
        { id: 'sp-2', status: 'IN_PROGRESS' },
      ]);
      prisma.itemWorkflowStep.findMany.mockResolvedValue([]);

      await service.updateStepStatus({ stepId: 'step-1', customStatus: 'FINISHED' });

      expect(tracking.emitStepCompleted).toHaveBeenCalled();
      expect(prisma.itemSubProcess.update).toHaveBeenCalledWith({
        where: { id: 'sp-1' },
        data: expect.objectContaining({ status: 'COMPLETED' }),
      });
    });

    it('should auto-acknowledge the next upholstery step after completion', async () => {
      const currentStep = {
        id: 'step-1',
        itemId: 'item-1',
        subProcessId: 'sp-1',
        status: StepStatus.IN_PROGRESS,
        sequenceOrder: 1,
        stepType: StepType.UPHOLSTERY_CARPENTRY,
        item: { tenantId: 'tenant-1', productName: 'Bench Cushion', orderId: 'order-1', id: 'item-1' },
        subProcess: { route: ProductionRoute.UPHOLSTERY },
        workflowStep: { departmentId: 'dept-uph', name: 'Carpentry' },
        dependencies: [],
      };

      const nextStep = {
        id: 'step-2',
        itemId: 'item-1',
        subProcessId: 'sp-1',
        sequenceOrder: 2,
      };

      prisma.itemWorkflowStep.findUnique.mockResolvedValue(currentStep);
      prisma.itemWorkflowStep.update.mockResolvedValue({ ...currentStep, status: StepStatus.COMPLETED });
      prisma.itemWorkflowStep.findFirst
        .mockResolvedValueOnce(nextStep)
        .mockResolvedValueOnce(null);

      await service.updateStepStatus({ stepId: 'step-1', customStatus: 'FINISHED' });

      expect(prisma.itemWorkflowStep.update).toHaveBeenCalledWith({
        where: { id: 'step-2' },
        data: expect.objectContaining({
          status: StepStatus.ACKNOWLEDGED,
          acknowledgedAt: expect.any(Date),
          acknowledgedById: null,
        }),
      });
    });

    it('should reopen the previous step when QC sends work to rework', async () => {
      const qcStep = {
        id: 'qc-step',
        itemId: 'item-1',
        subProcessId: 'sp-1',
        status: StepStatus.ACKNOWLEDGED,
        sequenceOrder: 3,
        stepType: StepType.QUALITY_CONTROL,
        item: { tenantId: 'tenant-1', productName: 'Desk Top', orderId: 'order-1', id: 'item-1' },
        subProcess: { route: ProductionRoute.WOOD },
        workflowStep: { departmentId: 'dept-qc', name: 'QC' },
        dependencies: [],
      };

      const previousStep = {
        id: 'step-2',
        subProcessId: 'sp-1',
        sequenceOrder: 2,
        status: StepStatus.COMPLETED,
        workflowStep: { name: 'Edge Banding', departmentId: 'dept-wood' },
      };

      prisma.itemWorkflowStep.findUnique.mockResolvedValue(qcStep);
      prisma.itemWorkflowStep.update
        .mockResolvedValueOnce({ ...qcStep, status: StepStatus.PENDING, customStatus: null })
        .mockResolvedValueOnce({ ...previousStep, status: StepStatus.WAIT_TO_PROCESS });
      prisma.itemWorkflowStep.findFirst.mockResolvedValue(previousStep);

      await service.updateStepStatus({
        stepId: 'qc-step',
        customStatus: 'REWORK_REQUIRED',
        qualityNotes: 'Edge needs cleanup before QC can pass',
      });

      expect(prisma.itemWorkflowStep.update).toHaveBeenNthCalledWith(1, expect.objectContaining({
        where: { id: 'qc-step' },
        data: expect.objectContaining({
          status: StepStatus.PENDING,
          customStatus: null,
        }),
      }));

      expect(prisma.itemWorkflowStep.update).toHaveBeenNthCalledWith(2, expect.objectContaining({
        where: { id: 'step-2' },
        data: expect.objectContaining({
          status: StepStatus.WAIT_TO_PROCESS,
          customStatus: null,
        }),
      }));

      expect(prisma.item.update).toHaveBeenCalledWith({
        where: { id: 'item-1' },
        data: { currentStepId: 'step-2' },
      });
    });
  });

  describe('checkUnblockDependentSteps', () => {
    it('should conditionally unblock and alert the next dependent department', async () => {
      const blockedStep = {
        id: 'step-2',
        itemId: 'item-1',
        status: StepStatus.PENDING,
        subProcessId: 'sp-2',
        sequenceOrder: 1,
        dependencies: [
          { dependsOnSubProcess: { status: 'COMPLETED' } }
        ],
        item: { tenantId: 'tenant-1', productName: 'Table', orderId: 'order-1' },
        workflowStep: { name: 'Painting', departmentId: 'dept-2' }
      };

      prisma.itemWorkflowStep.findMany.mockResolvedValue([blockedStep]);
      prisma.itemWorkflowStep.findFirst.mockResolvedValue(null); // No previous incomplete step
      
      const unlockedStep = { ...blockedStep, status: StepStatus.WAIT_TO_PROCESS };
      prisma.itemWorkflowStep.update.mockResolvedValue(unlockedStep);

      // We bypass full isolation by testing the internal method via (service as any) for precise logic checks
      await (service as any).checkUnblockDependentSteps('item-1');

      expect(prisma.itemWorkflowStep.update).toHaveBeenCalledWith({
        where: { id: 'step-2' },
        data: { status: StepStatus.WAIT_TO_PROCESS },
        include: expect.any(Object),
      });

      expect(tracking.emitNewAlert).toHaveBeenCalledWith(expect.objectContaining({
        tenantId: 'tenant-1',
        departmentId: 'dept-2',
        type: 'WORKFLOW_ASSIGNED',
        title: expect.stringContaining('Sequence Unlocked'),
      }));
    });

    it('should auto-acknowledge unlocked non-wood dependent steps after the first handoff', async () => {
      const blockedStep = {
        id: 'step-3',
        itemId: 'item-1',
        status: StepStatus.PENDING,
        subProcessId: 'sp-2',
        sequenceOrder: 2,
        dependencies: [{ dependsOnSubProcess: { status: 'COMPLETED' } }],
        item: { tenantId: 'tenant-1', productName: 'Bench Cushion', orderId: 'order-1' },
        subProcess: { route: ProductionRoute.UPHOLSTERY },
        workflowStep: { name: 'Finishing', departmentId: 'dept-2' },
      };

      prisma.itemWorkflowStep.findMany.mockResolvedValue([blockedStep]);
      prisma.itemWorkflowStep.findFirst.mockResolvedValue(null);
      prisma.itemWorkflowStep.update.mockResolvedValue({ ...blockedStep, status: StepStatus.ACKNOWLEDGED });

      await (service as any).checkUnblockDependentSteps('item-1');

      expect(prisma.itemWorkflowStep.update).toHaveBeenCalledWith({
        where: { id: 'step-3' },
        data: expect.objectContaining({
          status: StepStatus.ACKNOWLEDGED,
          acknowledgedAt: expect.any(Date),
          acknowledgedById: null,
        }),
        include: expect.any(Object),
      });
    });
  });

  describe('scanBarcode', () => {
    it('should resolve canonical item barcodes directly', async () => {
      const mockItem = {
        id: 'item-1',
        productName: 'Desk',
        material: 'WOOD',
        quantity: 2,
        order: { orderNumber: 'ORD-001', clientName: 'Acme' },
      };

      prisma.item.findFirst.mockResolvedValueOnce(mockItem);
      prisma.itemWorkflowStep.findMany.mockResolvedValue([]);

      const res = await service.scanBarcode(buildItemBarcode('item-1'), 'tenant-1');

      expect(prisma.item.findFirst).toHaveBeenCalledWith({
        where: { id: 'item-1', tenantId: 'tenant-1' },
        include: { order: true },
      });
      expect(res.item.id).toBe('item-1');
      expect(res.order.orderNumber).toBe('ORD-001');
    });

    it('should resolve canonical order barcodes without falling back to legacy parsing', async () => {
      const mockItem = {
        id: 'item-2',
        productName: 'Chair',
        material: 'WOOD',
        quantity: 1,
        order: { orderNumber: 'ORD-002', clientName: 'Beta' },
      };

      prisma.item.findFirst.mockResolvedValueOnce(mockItem);
      prisma.itemWorkflowStep.findMany.mockResolvedValue([]);

      const res = await service.scanBarcode(buildOrderBarcode('ORD-002'), 'tenant-1');

      expect(prisma.item.findFirst).toHaveBeenCalledWith({
        where: {
          tenantId: 'tenant-1',
          order: { orderNumber: { equals: 'ORD-002', mode: 'insensitive' } },
        },
        include: { order: true },
      });
      expect(res.item.productName).toBe('Chair');
    });
  });

  describe('template versioning', () => {
    it('should create a new template version instead of mutating the existing one', async () => {
      const currentTemplate = {
        id: 'wf-1',
        tenantId: 'tenant-1',
        familyId: 'family-1',
        version: 1,
        previousVersionId: null,
        name: 'Standard Wood',
        description: 'Base template',
        isTemplate: true,
        isArchived: false,
        materialType: 'WOOD',
        route: 'WOOD',
        steps: [
          {
            name: 'Cut',
            nameAr: '',
            nameHi: '',
            stepType: StepType.CUTTING,
            departmentId: 'dept-1',
            machineId: null,
            sequenceOrder: 1,
            estimatedDurationMinutes: 15,
            validStatuses: null,
            department: { id: 'dept-1', name: 'Cutting' },
            machine: null,
          },
        ],
      };

      prisma.workflow.findFirst.mockResolvedValue(currentTemplate);
      prisma.workflow.update.mockResolvedValue({ ...currentTemplate });
      prisma.workflow.create.mockResolvedValue({
        ...currentTemplate,
        id: 'wf-2',
        version: 2,
        previousVersionId: 'wf-1',
        description: 'Updated template',
        steps: currentTemplate.steps,
      });

      const result = await service.updateTemplate('wf-1', { description: 'Updated template' }, 'tenant-1');

      expect(prisma.workflow.update).toHaveBeenCalledWith({
        where: { id: 'wf-1' },
        data: expect.objectContaining({
          isArchived: true,
        }),
      });
      expect(prisma.workflow.create).toHaveBeenCalled();
      expect(result.version).toBe(2);
      expect(result.previousVersionId).toBe('wf-1');
      expect(result.description).toBe('Updated template');
    });
  });
});
