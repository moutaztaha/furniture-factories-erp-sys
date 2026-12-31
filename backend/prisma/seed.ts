// ============================================================
// Database Seed Script — Manufacturing Execution System
// ============================================================

import {
  PrismaClient,
  Role,
  DepartmentType,
  MachineStatus,
  StepType,
  ProductionRoute,
  Priority,
  OrderStatus,
  ItemType,
  MaterialType,
  StepStatus,
  SubProcessStatus,
} from '@prisma/client';
import * as bcrypt from 'bcrypt';

const prisma = new PrismaClient();

const DEFAULT_TENANT = 'default-tenant';
const SAMPLE_ORDER_NUMBER = 'DEMO-2026-001';

async function assignTemplateToItem(itemId: string, template: any) {
  const subProcess = await prisma.itemSubProcess.create({
    data: {
      itemId,
      route: template.route || ProductionRoute.WOOD,
      status: SubProcessStatus.PENDING,
    },
  });

  for (const step of template.steps) {
    await prisma.itemWorkflowStep.create({
      data: {
        itemId,
        subProcessId: subProcess.id,
        workflowStepId: step.id,
        stepType: step.stepType ?? StepType.QUALITY_CONTROL,
        status: StepStatus.PENDING,
        sequenceOrder: step.sequenceOrder,
      },
    });
  }

  const firstStep = await prisma.itemWorkflowStep.findFirst({
    where: { subProcessId: subProcess.id },
    orderBy: { sequenceOrder: 'asc' },
  });

  if (firstStep) {
    await prisma.itemWorkflowStep.update({
      where: { id: firstStep.id },
      data: { status: StepStatus.WAIT_TO_PROCESS },
    });

    await prisma.item.update({
      where: { id: itemId },
      data: { currentStepId: firstStep.id },
    });
  }
}

async function main() {
  console.log('🌱 Seeding database...\n');

  // ── Departments ─────────────────────────────────────────────
  const departments = [
    { name: 'Wood Panels',               nameAr: 'ألواح خشب',               nameHi: 'लकड़ी के पैनल',      type: DepartmentType.WOOD_PANELS },
    { name: 'Carpentry',                 nameAr: 'أعمال نجارة',             nameHi: 'बढ़ईगीरी',           type: DepartmentType.CARPENTRY },
    { name: 'Upholstery',                nameAr: 'أعمال التنجيد',           nameHi: 'असबाब',            type: DepartmentType.UPHOLSTERY },
    { name: 'Metal Fabrication',         nameAr: 'تصنيع معادن',             nameHi: 'धातु निर्माण',       type: DepartmentType.METAL_FABRICATION },
    { name: 'Metal Painting',            nameAr: 'دهان معادن',              nameHi: 'धातु पेंटिंग',       type: DepartmentType.METAL_PAINTING },
    { name: 'Wood Painting',             nameAr: 'دهان خشب',                nameHi: 'लकड़ी पेंटिंग',      type: DepartmentType.WOOD_PAINTING },
    { name: 'WareHouse (Chairs & Legs)', nameAr: 'المستودع (كراسي وأرجل)', nameHi: 'गोदाम',             type: DepartmentType.WAREHOUSE },
    { name: 'Finished Product',          nameAr: 'المنتجات النهائية',       nameHi: 'तैयार उत्पाद',      type: DepartmentType.FINISHED_PRODUCT },
    { name: 'Purchasing',                nameAr: 'المشتريات',               nameHi: 'खरीद',              type: DepartmentType.PURCHASING },
  ];

  const createdDepts: Record<string, string> = {};

  for (const dept of departments) {
    const d = await prisma.department.upsert({
      where: { tenantId_name: { tenantId: DEFAULT_TENANT, name: dept.name } },
      update: { nameAr: dept.nameAr, nameHi: dept.nameHi },
      create: { tenantId: DEFAULT_TENANT, ...dept },
    });
    createdDepts[dept.type] = d.id;
    console.log(`  ✅ Department: ${dept.name}`);
  }

  // ── Machines ────────────────────────────────────────────────
  const machines = [
    { name: 'Beam Saw 1',     code: 'BS-01',   type: 'Beam Saw',       deptType: DepartmentType.WOOD_PANELS,       capacityPerHour: 20, capacityPerDay: 160 },
    { name: 'Beam Saw 2',     code: 'BS-02',   type: 'Beam Saw',       deptType: DepartmentType.WOOD_PANELS,       capacityPerHour: 20, capacityPerDay: 160 },
    { name: 'Table Saw',      code: 'TSAW-01', type: 'Table Saw',      deptType: DepartmentType.WOOD_PANELS,       capacityPerHour: 15, capacityPerDay: 120 },
    { name: 'CNC Router',     code: 'CNC-01',  type: 'CNC Router',     deptType: DepartmentType.WOOD_PANELS,       capacityPerHour: 8,  capacityPerDay: 64 },
    { name: 'SCM K360',       code: 'EB-01',   type: 'Edge Bander',    deptType: DepartmentType.WOOD_PANELS,       capacityPerHour: 30, capacityPerDay: 240 },
    { name: 'SCM K560',       code: 'EB-02',   type: 'Edge Bander',    deptType: DepartmentType.WOOD_PANELS,       capacityPerHour: 40, capacityPerDay: 320 },
    { name: 'Biesse',         code: 'EB-03',   type: 'Edge Bander',    deptType: DepartmentType.WOOD_PANELS,       capacityPerHour: 35, capacityPerDay: 280 },
    { name: 'Boring Machine', code: 'BOR-01',  type: 'Boring Machine', deptType: DepartmentType.WOOD_PANELS,       capacityPerHour: 25, capacityPerDay: 200 },
  ];

  const machineMap: Record<string, string> = {};

  for (const machine of machines) {
    const m = await prisma.machine.upsert({
      where: { tenantId_code: { tenantId: DEFAULT_TENANT, code: machine.code } },
      update: { name: machine.name, capacityPerHour: machine.capacityPerHour, capacityPerDay: machine.capacityPerDay },
      create: {
        tenantId: DEFAULT_TENANT,
        name: machine.name,
        code: machine.code,
        type: machine.type,
        departmentId: createdDepts[machine.deptType],
        capacityPerHour: machine.capacityPerHour,
        capacityPerDay: machine.capacityPerDay,
        status: MachineStatus.ACTIVE,
      },
    });
    machineMap[machine.code] = m.id;
    console.log(`  ✅ Machine: ${machine.name} (${machine.code})`);
  }

  // ── Admin User ──────────────────────────────────────────────
  const adminPassword = await bcrypt.hash('admin123', 12);

  const admin = await prisma.user.upsert({
    where: { tenantId_email: { tenantId: DEFAULT_TENANT, email: 'admin@pms.local' } },
    update: {},
    create: {
      tenantId: DEFAULT_TENANT,
      email: 'admin@pms.local',
      password: adminPassword,
      name: 'System Administrator',
      role: Role.ADMIN,
      language: 'en',
    },
  });
  console.log(`  ✅ Admin: ${admin.email}`);

  // ── Demo Users ──────────────────────────────────────────────
  const demoPassword = await bcrypt.hash('demo123', 12);

  await prisma.user.upsert({
    where: { tenantId_email: { tenantId: DEFAULT_TENANT, email: 'manager@pms.local' } },
    update: {},
    create: {
      tenantId: DEFAULT_TENANT,
      email: 'manager@pms.local',
      password: demoPassword,
      name: 'Production Manager',
      role: Role.PRODUCTION_MANAGER,
      language: 'en',
    },
  });
  console.log(`  ✅ User: manager@pms.local`);

  await prisma.user.upsert({
    where: { tenantId_email: { tenantId: DEFAULT_TENANT, email: 'wood.supervisor@pms.local' } },
    update: {},
    create: {
      tenantId: DEFAULT_TENANT,
      email: 'wood.supervisor@pms.local',
      password: demoPassword,
      name: 'Wood Supervisor',
      role: Role.SUPERVISOR,
      departmentId: createdDepts[DepartmentType.WOOD_PANELS],
      language: 'ar',
    },
  });
  console.log(`  ✅ User: wood.supervisor@pms.local`);

  await prisma.user.upsert({
    where: { tenantId_email: { tenantId: DEFAULT_TENANT, email: 'metal.supervisor@pms.local' } },
    update: {},
    create: {
      tenantId: DEFAULT_TENANT,
      email: 'metal.supervisor@pms.local',
      password: demoPassword,
      name: 'Metal Supervisor',
      role: Role.SUPERVISOR,
      departmentId: createdDepts[DepartmentType.METAL_FABRICATION],
      language: 'ar',
    },
  });
  console.log(`  ✅ User: metal.supervisor@pms.local`);

  await prisma.user.upsert({
    where: { tenantId_email: { tenantId: DEFAULT_TENANT, email: 'operator@pms.local' } },
    update: {},
    create: {
      tenantId: DEFAULT_TENANT,
      email: 'operator@pms.local',
      password: demoPassword,
      name: 'CNC Operator',
      role: Role.OPERATOR,
      departmentId: createdDepts[DepartmentType.WOOD_PANELS],
      language: 'hi',
    },
  });
  console.log(`  ✅ User: operator@pms.local`);

  // ── Workflow Templates ──────────────────────────────────────

  // Standard Wood 8-Step Workflow (as per factory requirements)
  const woodWf = await prisma.workflow.create({
    data: {
      tenantId: DEFAULT_TENANT,
      name: 'Standard Wood Production',
      description: 'Full 8-step wood production: Raw Material → Cutting → Edge Banding → Drilling → First QC → Accessories → Assembly → Final QA & Packing',
      isTemplate: true,
      materialType: 'WOOD',
      route: ProductionRoute.WOOD,
      steps: {
        create: [
          {
            name: 'Raw Material Issue', nameAr: 'صرف المواد الخام', nameHi: 'कच्चा माल जारी',
            stepType: StepType.RAW_MATERIAL_ISSUE,
            departmentId: createdDepts[DepartmentType.WOOD_PANELS],
            sequenceOrder: 1, estimatedDurationMinutes: 15,
            validStatuses: JSON.stringify(['NA', 'REQUESTED', 'PENDING', 'ISSUED', 'NO_STOCK']),
          },
          {
            name: 'Cutting', nameAr: 'القص', nameHi: 'कटिंग',
            stepType: StepType.CUTTING,
            departmentId: createdDepts[DepartmentType.WOOD_PANELS],
            sequenceOrder: 2, estimatedDurationMinutes: 30,
            validStatuses: JSON.stringify(['NA', 'START_CUT', 'IN_PROGRESS', 'HOLD', 'FINISHED']),
          },
          {
            name: 'Edge Banding', nameAr: 'تلبيس الحواف', nameHi: 'एज बैंडिंग',
            stepType: StepType.EDGE_BANDING,
            departmentId: createdDepts[DepartmentType.WOOD_PANELS],
            sequenceOrder: 3, estimatedDurationMinutes: 20,
            validStatuses: JSON.stringify(['NA', 'STARTED', 'IN_PROGRESS', 'HOLD', 'FINISHED']),
          },
          {
            name: 'Drilling', nameAr: 'التخريم', nameHi: 'ड्रिलिंग',
            stepType: StepType.DRILLING,
            departmentId: createdDepts[DepartmentType.WOOD_PANELS],
            sequenceOrder: 4, estimatedDurationMinutes: 15,
            validStatuses: JSON.stringify(['NA', 'STARTED', 'IN_PROGRESS', 'HOLD', 'FINISHED']),
          },
          {
            name: 'First Quality Check', nameAr: 'فحص الجودة الأول', nameHi: 'पहली गुणवत्ता जांच',
            stepType: StepType.FIRST_QC,
            departmentId: createdDepts[DepartmentType.WOOD_PANELS],
            sequenceOrder: 5, estimatedDurationMinutes: 20,
            validStatuses: JSON.stringify(['NA', 'PART_QUALITY_ISSUE', 'QUALITY_APPROVED']),
          },
          {
            name: 'Accessories Issue', nameAr: 'صرف الإكسسوارات', nameHi: 'एक्सेसरीज जारी',
            stepType: StepType.ACCESSORIES_ISSUE,
            departmentId: createdDepts[DepartmentType.CARPENTRY],
            sequenceOrder: 6, estimatedDurationMinutes: 15,
            validStatuses: JSON.stringify(['NA', 'REQUESTED', 'ISSUED', 'NO_STOCK']),
          },
          {
            name: 'Assembly', nameAr: 'التجميع', nameHi: 'असेंबली',
            stepType: StepType.ASSEMBLY,
            departmentId: createdDepts[DepartmentType.CARPENTRY],
            sequenceOrder: 7, estimatedDurationMinutes: 60,
            validStatuses: JSON.stringify(['NA', 'STARTED', 'IN_PROGRESS', 'HOLD', 'FINISHED']),
          },
          {
            name: 'Final QA & Packing', nameAr: 'الفحص النهائي والتغليف', nameHi: 'अंतिम QA और पैकिंग',
            stepType: StepType.FINAL_QA_PACKING,
            departmentId: createdDepts[DepartmentType.FINISHED_PRODUCT],
            sequenceOrder: 8, estimatedDurationMinutes: 30,
            validStatuses: JSON.stringify(['PACKING', 'WAITING_FOR_DELIVERY', 'HOLD', 'DELIVERED']),
          },
        ],
      },
    },
    include: {
      steps: {
        orderBy: { sequenceOrder: 'asc' },
      },
    },
  });
  console.log(`  ✅ Workflow: ${woodWf.name}`);

  // Metal Workflow
  const metalWf = await prisma.workflow.create({
    data: {
      tenantId: DEFAULT_TENANT,
      name: 'Metal Production',
      description: 'Metal processing: Fabrication → Painting → QC → Packaging',
      isTemplate: true,
      materialType: 'METAL',
      route: ProductionRoute.METAL,
      steps: {
        create: [
          {
            name: 'Metal Fabrication', nameAr: 'تصنيع المعادن', nameHi: 'धातु निर्माण',
            stepType: StepType.METAL_FABRICATION,
            departmentId: createdDepts[DepartmentType.METAL_FABRICATION],
            sequenceOrder: 1, estimatedDurationMinutes: 60,
            validStatuses: JSON.stringify(['NA', 'STARTED', 'IN_PROGRESS', 'HOLD', 'FINISHED']),
          },
          {
            name: 'Metal Painting', nameAr: 'دهان المعادن', nameHi: 'धातु पेंटिंग',
            stepType: StepType.METAL_PAINTING,
            departmentId: createdDepts[DepartmentType.METAL_PAINTING],
            sequenceOrder: 2, estimatedDurationMinutes: 45,
            validStatuses: JSON.stringify(['NA', 'STARTED', 'IN_PROGRESS', 'HOLD', 'FINISHED']),
          },
          {
            name: 'Quality Control', nameAr: 'مراقبة الجودة', nameHi: 'गुणवत्ता नियंत्रण',
            stepType: StepType.QUALITY_CONTROL,
            departmentId: createdDepts[DepartmentType.FINISHED_PRODUCT],
            sequenceOrder: 3, estimatedDurationMinutes: 15,
            validStatuses: JSON.stringify(['NA', 'PART_QUALITY_ISSUE', 'QUALITY_APPROVED']),
          },
          {
            name: 'Packaging', nameAr: 'التغليف', nameHi: 'पैकेजिंग',
            stepType: StepType.PACKAGING,
            departmentId: createdDepts[DepartmentType.FINISHED_PRODUCT],
            sequenceOrder: 4, estimatedDurationMinutes: 20,
            validStatuses: JSON.stringify(['PACKING', 'WAITING_FOR_DELIVERY', 'HOLD', 'DELIVERED']),
          },
        ],
      },
    },
    include: {
      steps: {
        orderBy: { sequenceOrder: 'asc' },
      },
    },
  });
  console.log(`  ✅ Workflow: ${metalWf.name}`);

  // Upholstery Workflow
  const uphWf = await prisma.workflow.create({
    data: {
      tenantId: DEFAULT_TENANT,
      name: 'Upholstery Production',
      description: 'Upholstery processing: Carpentry → Finishing → QC → Packaging',
      isTemplate: true,
      materialType: 'UPHOLSTERY',
      route: ProductionRoute.UPHOLSTERY,
      steps: {
        create: [
          {
            name: 'Carpentry', nameAr: 'النجارة', nameHi: 'बढ़ईगीरी',
            stepType: StepType.UPHOLSTERY_CARPENTRY,
            departmentId: createdDepts[DepartmentType.CARPENTRY],
            sequenceOrder: 1, estimatedDurationMinutes: 60,
            validStatuses: JSON.stringify(['NA', 'STARTED', 'IN_PROGRESS', 'HOLD', 'FINISHED']),
          },
          {
            name: 'Foam & Finishing', nameAr: 'الفوم والتشطيب', nameHi: 'फोम और फिनिशिंग',
            stepType: StepType.UPHOLSTERY_FINISHING,
            departmentId: createdDepts[DepartmentType.UPHOLSTERY],
            sequenceOrder: 2, estimatedDurationMinutes: 45,
            validStatuses: JSON.stringify(['NA', 'STARTED', 'IN_PROGRESS', 'HOLD', 'FINISHED']),
          },
          {
            name: 'Quality Control', nameAr: 'مراقبة الجودة', nameHi: 'गुणवत्ता नियंत्रण',
            stepType: StepType.QUALITY_CONTROL,
            departmentId: createdDepts[DepartmentType.FINISHED_PRODUCT],
            sequenceOrder: 3, estimatedDurationMinutes: 15,
            validStatuses: JSON.stringify(['NA', 'PART_QUALITY_ISSUE', 'QUALITY_APPROVED']),
          },
          {
            name: 'Packaging', nameAr: 'التغليف', nameHi: 'पैकेजिंग',
            stepType: StepType.PACKAGING,
            departmentId: createdDepts[DepartmentType.FINISHED_PRODUCT],
            sequenceOrder: 4, estimatedDurationMinutes: 20,
            validStatuses: JSON.stringify(['PACKING', 'WAITING_FOR_DELIVERY', 'HOLD', 'DELIVERED']),
          },
        ],
      },
    },
    include: {
      steps: {
        orderBy: { sequenceOrder: 'asc' },
      },
    },
  });
  console.log(`  ✅ Workflow: ${uphWf.name}`);

  console.log('\n✨ Seed completed successfully!');
  const existingDemoOrder = await prisma.productionOrder.findUnique({
    where: {
      tenantId_orderNumber: {
        tenantId: DEFAULT_TENANT,
        orderNumber: SAMPLE_ORDER_NUMBER,
      },
    },
  });

  if (existingDemoOrder) {
    await prisma.productionOrder.delete({ where: { id: existingDemoOrder.id } });
  }

  const demoOrder = await prisma.productionOrder.create({
    data: {
      tenantId: DEFAULT_TENANT,
      orderNumber: SAMPLE_ORDER_NUMBER,
      clientName: 'Acme Interiors Demo',
      orderDate: new Date('2026-03-30T08:00:00.000Z'),
      dueDate: new Date('2026-04-06T15:00:00.000Z'),
      priority: Priority.HIGH,
      status: OrderStatus.CONFIRMED,
      notes: 'Demo order seeded automatically for UI smoke testing.',
      createdById: admin.id,
    },
  });
  console.log(`  âœ… Demo Order: ${demoOrder.orderNumber}`);

  const demoItems = await Promise.all([
    prisma.item.create({
      data: {
        tenantId: DEFAULT_TENANT,
        orderId: demoOrder.id,
        productName: 'Executive Desk Top',
        type: ItemType.STANDARD,
        quantity: 2,
        length: 1800,
        width: 800,
        thickness: 36,
        color: 'Walnut',
        material: MaterialType.WOOD,
        notes: 'Panel batch A1',
        managerNotes: 'Prioritize edge quality on exposed faces.',
      },
    }),
    prisma.item.create({
      data: {
        tenantId: DEFAULT_TENANT,
        orderId: demoOrder.id,
        productName: 'Powder-Coated Desk Legs',
        type: ItemType.STANDARD,
        quantity: 4,
        length: 720,
        width: 80,
        thickness: 40,
        color: 'Matte Black',
        material: MaterialType.METAL,
        notes: 'Match the wood desk set above.',
        managerNotes: 'Verify weld cleanup before painting.',
      },
    }),
    prisma.item.create({
      data: {
        tenantId: DEFAULT_TENANT,
        orderId: demoOrder.id,
        productName: 'Reception Bench Cushion',
        type: ItemType.STANDARD,
        quantity: 1,
        length: 1600,
        width: 500,
        thickness: 120,
        color: 'Sand Beige',
        material: MaterialType.UPHOLSTERY,
        notes: 'Customer requested firm foam feel.',
        managerNotes: 'Confirm stitching direction with showroom sample.',
      },
    }),
  ]);

  await assignTemplateToItem(demoItems[0].id, woodWf);
  await assignTemplateToItem(demoItems[1].id, metalWf);
  await assignTemplateToItem(demoItems[2].id, uphWf);
  console.log(`  âœ… Demo Items with workflows: ${demoItems.length}`);
}

main()
  .catch((e) => {
    console.error('❌ Seed failed:', e);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
