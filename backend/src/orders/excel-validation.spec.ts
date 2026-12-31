import { Test, TestingModule } from '@nestjs/testing';
import { AppModule } from '../app.module';
import { OrdersService } from './orders.service';
import { SettingsService } from '../settings/settings.service';
import { PrismaService } from '../prisma/prisma.service';
import * as ExcelJS from 'exceljs';
import { OrderStatus, DepartmentType, Priority, StepType, MaterialType } from '@prisma/client';

describe('Excel Dropdown Data Validation E2E/Integration Test', () => {
  let appModule: TestingModule;
  let ordersService: OrdersService;
  let settingsService: SettingsService;
  let prisma: PrismaService;

  const tenantId = 'test-dropdown-tenant';
  let adminUser: any;
  let deptWood: any;
  let deptCarpentry: any;

  beforeAll(async () => {
    appModule = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();

    ordersService = appModule.get<OrdersService>(OrdersService);
    settingsService = appModule.get<SettingsService>(SettingsService);
    prisma = appModule.get<PrismaService>(PrismaService);

    // Clean up test data if any exists
    await prisma.itemWorkflowStep.deleteMany({ where: { item: { tenantId } } });
    await prisma.item.deleteMany({ where: { tenantId } });
    await prisma.workflowStep.deleteMany({ where: { workflow: { tenantId } } });
    await prisma.workflow.deleteMany({ where: { tenantId } });
    await prisma.productionOrder.deleteMany({ where: { tenantId } });
    await prisma.appSetting.deleteMany({ where: { tenantId } });
    await prisma.user.deleteMany({ where: { tenantId } });
    await prisma.department.deleteMany({ where: { tenantId } });

    // Create a department
    deptWood = await prisma.department.create({
      data: {
        tenantId,
        name: 'Wood Panels Test',
        nameAr: 'المسطحات تجربة',
        type: DepartmentType.WOOD_PANELS,
      },
    });

    deptCarpentry = await prisma.department.create({
      data: {
        tenantId,
        name: 'Carpentry Test',
        nameAr: 'النجارة تجربة',
        type: DepartmentType.CARPENTRY,
      },
    });

    // Create admin user for the tenant
    adminUser = await prisma.user.create({
      data: {
        tenantId,
        email: 'admin-test@pms.local',
        password: 'dummyPassword123',
        name: 'Test Administrator',
        role: 'ADMIN',
      },
    });

    // Create dummy order
    const order = await prisma.productionOrder.create({
      data: {
        tenantId,
        orderNumber: 'TR-ORD-001',
        clientName: 'Client Dropdown Inc',
        orderDate: new Date(),
        dueDate: new Date(),
        priority: Priority.MEDIUM,
        status: OrderStatus.CONFIRMED,
        createdById: adminUser.id,
      },
    });

    // Create workflow & steps
    const workflow = await prisma.workflow.create({
      data: {
        tenantId,
        name: 'Test Workflow',
        isTemplate: true,
      },
    });

    const workflowStep = await prisma.workflowStep.create({
      data: {
        workflowId: workflow.id,
        name: 'Cutting Step',
        stepType: StepType.CUTTING,
        departmentId: deptWood.id,
        sequenceOrder: 1,
      },
    });

    // Create item
    const item = await prisma.item.create({
      data: {
        tenantId,
        orderId: order.id,
        productName: 'Wood Panel Part',
        material: MaterialType.WOOD,
      },
    });

    // Create item workflow step
    await prisma.itemWorkflowStep.create({
      data: {
        itemId: item.id,
        workflowStepId: workflowStep.id,
        stepType: StepType.CUTTING,
        sequenceOrder: 1,
      },
    });
  });

  afterAll(async () => {
    // Clean up test data
    await prisma.itemWorkflowStep.deleteMany({ where: { item: { tenantId } } });
    await prisma.item.deleteMany({ where: { tenantId } });
    await prisma.workflowStep.deleteMany({ where: { workflow: { tenantId } } });
    await prisma.workflow.deleteMany({ where: { tenantId } });
    await prisma.productionOrder.deleteMany({ where: { tenantId } });
    await prisma.appSetting.deleteMany({ where: { tenantId } });
    await prisma.user.deleteMany({ where: { tenantId } });
    await prisma.department.deleteMany({ where: { tenantId } });
    await appModule.close();
  });

  it('should export Excel containing dropdown validations as configured in settings and conditional cell coloring', async () => {
    // 1. Update the setting with custom values
    const customDropdowns = {
      woodPanels: ['W1', 'W2', 'W3'],
      carpentry: ['C1', 'C2'],
      upholstery: ['U1', 'U2', 'U3', 'U4'],
      metal: ['M1'],
      warehouse: ['WH1', 'WH2'],
      purchasing: ['P1', 'P2'],
    };

    await settingsService.updateForTenant(tenantId, {
      operations: {
        acknowledgements: {
          firstStepRequired: true,
          woodRouteRequiresEveryStep: true,
          nonWoodIntermediateAutoAcknowledge: true,
        },
        excelStatusDropdowns: customDropdowns,
      },
    });

    // 2. Export general Excel
    const buffer = await ordersService.exportExcel(tenantId, undefined, {}, adminUser);
    expect(buffer).toBeDefined();

    // 3. Load using ExcelJS
    const workbook = new ExcelJS.Workbook();
    await workbook.xlsx.load(buffer as any);
    const worksheet = workbook.getWorksheet('تقرير الطلبات');
    expect(worksheet).toBeDefined();
    if (!worksheet) throw new Error('Worksheet not found');

    // The data row should be Row 2 (Row 1 is headers)
    const dataRow = worksheet.getRow(2);
    expect(dataRow).toBeDefined();

    // Check Sales Rep (Col 3) header
    expect(worksheet.getRow(1).getCell(3).value).toBe('اسم المندوب');

    // Check Wood Panels (Col 8) - Has work, should be Yellow (FFFFF2CC)
    const woodPanelsCell = dataRow.getCell(8);
    expect(woodPanelsCell.dataValidation).toBeDefined();
    expect(woodPanelsCell.dataValidation?.type).toBe('list');
    expect(woodPanelsCell.dataValidation?.formulae).toEqual(['"W1,W2,W3"']);
    expect(woodPanelsCell.fill).toBeDefined();
    expect((woodPanelsCell.fill as any).fgColor?.argb).toBe('FFFFF2CC');

    // Check Carpentry (Col 9) - No work, should be Light Blue (FFD9E1F2)
    const carpentryCell = dataRow.getCell(9);
    expect(carpentryCell.dataValidation).toBeDefined();
    expect(carpentryCell.dataValidation?.type).toBe('list');
    expect(carpentryCell.dataValidation?.formulae).toEqual(['"C1,C2"']);
    expect(carpentryCell.fill).toBeDefined();
    expect((carpentryCell.fill as any).fgColor?.argb).toBe('FFD9E1F2');

    // Check Upholstery (Col 10) - No work, should be Light Blue (FFD9E1F2)
    const upholsteryCell = dataRow.getCell(10);
    expect(upholsteryCell.dataValidation).toBeDefined();
    expect(upholsteryCell.dataValidation?.type).toBe('list');
    expect(upholsteryCell.dataValidation?.formulae).toEqual(['"U1,U2,U3,U4"']);
    expect(upholsteryCell.fill).toBeDefined();
    expect((upholsteryCell.fill as any).fgColor?.argb).toBe('FFD9E1F2');

    // Check Metal (Col 11) - No work, should be Light Blue (FFD9E1F2)
    const metalCell = dataRow.getCell(11);
    expect(metalCell.dataValidation).toBeDefined();
    expect(metalCell.dataValidation?.type).toBe('list');
    expect(metalCell.dataValidation?.formulae).toEqual(['"M1"']);
    expect(metalCell.fill).toBeDefined();
    expect((metalCell.fill as any).fgColor?.argb).toBe('FFD9E1F2');

    // Check Warehouse (Col 12) - No work, should be Light Blue (FFD9E1F2)
    const warehouseCell = dataRow.getCell(12);
    expect(warehouseCell.dataValidation).toBeDefined();
    expect(warehouseCell.dataValidation?.type).toBe('list');
    expect(warehouseCell.dataValidation?.formulae).toEqual(['"WH1,WH2"']);
    expect(warehouseCell.fill).toBeDefined();
    expect((warehouseCell.fill as any).fgColor?.argb).toBe('FFD9E1F2');

    // Check Purchasing (Col 13) - No work, should be Light Blue (FFD9E1F2)
    const purchasingCell = dataRow.getCell(13);
    expect(purchasingCell.dataValidation).toBeDefined();
    expect(purchasingCell.dataValidation?.type).toBe('list');
    expect(purchasingCell.dataValidation?.formulae).toEqual(['"P1,P2"']);
    expect(purchasingCell.fill).toBeDefined();
    expect((purchasingCell.fill as any).fgColor?.argb).toBe('FFD9E1F2');

    // Check Glass (Col 14) - No glass, should be Light Blue (FFD9E1F2)
    const glassCell = dataRow.getCell(14);
    expect(glassCell.fill).toBeDefined();
    expect((glassCell.fill as any).fgColor?.argb).toBe('FFD9E1F2');
  });

  it('should export single department Excel with dropdown validation and yellow coloring for that department', async () => {
    // 1. Export Excel for WOOD_PANELS department
    const buffer = await ordersService.exportExcel(
      tenantId,
      undefined,
      {},
      adminUser,
      deptWood.id,
    );

    // 2. Load workbook
    const workbook = new ExcelJS.Workbook();
    await workbook.xlsx.load(buffer as any);
    const worksheet = workbook.getWorksheet('تقرير الطلبات');
    expect(worksheet).toBeDefined();
    if (!worksheet) throw new Error('Worksheet not found');

    // The data row should be Row 2 (Row 1 is headers)
    const dataRow = worksheet.getRow(2);

    // Wood Panels single department export maps to Column 8
    // Has work, should be Yellow (FFFFF2CC)
    const deptCell = dataRow.getCell(8);
    expect(deptCell.dataValidation).toBeDefined();
    expect(deptCell.dataValidation?.type).toBe('list');
    expect(deptCell.dataValidation?.formulae).toEqual(['"W1,W2,W3"']);
    expect(deptCell.fill).toBeDefined();
    expect((deptCell.fill as any).fgColor?.argb).toBe('FFFFF2CC');
  });

  it('should color glass column yellow when glass items exist', async () => {
    // 1. Create a glass item in the database
    const testOrder = await prisma.productionOrder.findFirst({ where: { tenantId } });
    if (!testOrder) throw new Error('Test order not found');

    await prisma.item.create({
      data: {
        tenantId,
        orderId: testOrder.id,
        productName: 'Glass panel decoration',
        material: MaterialType.WOOD,
      },
    });

    // 2. Export general Excel
    const buffer = await ordersService.exportExcel(tenantId, undefined, {}, adminUser);
    expect(buffer).toBeDefined();

    // 3. Load workbook
    const workbook = new ExcelJS.Workbook();
    await workbook.xlsx.load(buffer as any);
    const worksheet = workbook.getWorksheet('تقرير الطلبات');
    expect(worksheet).toBeDefined();
    if (!worksheet) throw new Error('Worksheet not found');

    // Find the row representing the order
    const dataRow = worksheet.getRow(2);
    const glassCell = dataRow.getCell(14);
    
    // The glass cell value should be empty because the item name is placed in the note/comment
    expect(glassCell.value).toBeFalsy();

    // The glass cell should have a note containing the product name
    expect(glassCell.note).toBeDefined();
    expect(typeof glassCell.note === 'object' ? (glassCell.note as any).texts[0].text : glassCell.note).toContain('Glass panel decoration');

    // The glass cell should have a status dropdown validation
    expect(glassCell.dataValidation).toBeDefined();
    expect(glassCell.dataValidation?.type).toBe('list');

    // The glass cell should be yellow (FFFFF2CC) because of the newly added glass item
    expect(glassCell.fill).toBeDefined();
    expect((glassCell.fill as any).fgColor?.argb).toBe('FFFFF2CC');

    // Verify conditional formatting is added to the worksheet
    const rules = (worksheet as any).conditionalFormattings;
    expect(rules).toBeDefined();
  });

  it('should export Excel with collapsible items list when includeItems is true', async () => {
    // 1. Export Excel with includeItems = true
    const buffer = await ordersService.exportExcel(
      tenantId,
      undefined,
      {},
      adminUser,
      undefined,
      true, // includeItems
    );
    expect(buffer).toBeDefined();

    // 2. Load workbook
    const workbook = new ExcelJS.Workbook();
    await workbook.xlsx.load(buffer as any);
    const worksheet = workbook.getWorksheet('تقرير الطلبات');
    expect(worksheet).toBeDefined();
    if (!worksheet) throw new Error('Worksheet not found');

    // 3. Verify outline level and contents of child rows
    // Row 2 is the parent order row
    const parentRow = worksheet.getRow(2);
    expect(parentRow.outlineLevel).toBe(0);

    // Row 3 should be the child item row
    const childRow = worksheet.getRow(3);
    expect(childRow.outlineLevel).toBe(1);
    expect(childRow.hidden).toBe(true);

    // Verify cell values on child row
    expect(childRow.getCell(1).value).toBe('1.1'); // sn
    expect(childRow.getCell(2).value).toBe('↳ Wood Panel Part'); // productName prefixed
    expect(childRow.getCell(3).value).toBe(''); // salesRep empty on child row
    expect(childRow.getCell(5).value).toBe('خشب'); // material translated
    expect(childRow.getCell(6).value).toBe(1); // quantity
  });

  it('should pre-fill item statuses when exportStatuses is true', async () => {
    // 1. Export Excel with includeItems = true and exportStatuses = true
    const buffer = await ordersService.exportExcel(
      tenantId,
      undefined,
      {},
      adminUser,
      undefined,
      true, // includeItems
      true, // exportStatuses
    );
    expect(buffer).toBeDefined();

    // 2. Load workbook
    const workbook = new ExcelJS.Workbook();
    await workbook.xlsx.load(buffer as any);
    const worksheet = workbook.getWorksheet('تقرير الطلبات');
    expect(worksheet).toBeDefined();
    if (!worksheet) throw new Error('Worksheet not found');

    // Row 3 is the child item row
    const childRow = worksheet.getRow(3);
    // Wood panels status is in column 8
    // Since item has a CUTTING step in WOOD_PANELS (status defaults to WAIT_TO_PROCESS), it should map to 'لم يبدأ'
    expect(childRow.getCell(8).value).toBe('لم يبدأ');
    expect(childRow.getCell(8).dataValidation).toBeDefined();
    expect(childRow.getCell(8).dataValidation?.type).toBe('list');
  });

  it('should leave item statuses empty but validated when exportStatuses is false', async () => {
    // 1. Export Excel with includeItems = true and exportStatuses = false
    const buffer = await ordersService.exportExcel(
      tenantId,
      undefined,
      {},
      adminUser,
      undefined,
      true, // includeItems
      false, // exportStatuses
    );
    expect(buffer).toBeDefined();

    // 2. Load workbook
    const workbook = new ExcelJS.Workbook();
    await workbook.xlsx.load(buffer as any);
    const worksheet = workbook.getWorksheet('تقرير الطلبات');
    expect(worksheet).toBeDefined();
    if (!worksheet) throw new Error('Worksheet not found');

    // Row 3 is the child item row
    const childRow = worksheet.getRow(3);
    // Wood panels status is in column 8
    // Should be empty string ''
    expect(childRow.getCell(8).value).toBe('');
    expect(childRow.getCell(8).dataValidation).toBeDefined();
    expect(childRow.getCell(8).dataValidation?.type).toBe('list');
  });

  it('should export only active/under-process orders when range is active, and everything when range is all', async () => {
    // 1. Create a completed order for this tenant
    const completedOrder = await prisma.productionOrder.create({
      data: {
        tenantId,
        orderNumber: 'TR-ORD-COMPLETED',
        clientName: 'Client Completed Inc',
        orderDate: new Date(),
        dueDate: new Date(),
        priority: Priority.MEDIUM,
        status: OrderStatus.COMPLETED,
        createdById: adminUser.id,
      },
    });

    try {
      // 2. Export with range = 'active'
      const bufferActive = await ordersService.exportExcel(tenantId, 'active', {}, adminUser);
      const wbActive = new ExcelJS.Workbook();
      await wbActive.xlsx.load(bufferActive as any);
      const wsActive = wbActive.getWorksheet('تقرير الطلبات');
      expect(wsActive).toBeDefined();
      if (!wsActive) throw new Error('Worksheet not found');
      
      // Total rows (including header) should contain 'TR-ORD-001' but NOT 'TR-ORD-COMPLETED'
      const activeOrderNumbers: any[] = [];
      wsActive.eachRow((row, rowNum) => {
        if (rowNum === 1) return;
        activeOrderNumbers.push(row.getCell(7).value); // Col 7 is orderNumber
      });
      expect(activeOrderNumbers).toContain('TR-ORD-001');
      expect(activeOrderNumbers).not.toContain('TR-ORD-COMPLETED');

      // 3. Export with range = 'all'
      const bufferAll = await ordersService.exportExcel(tenantId, 'all', {}, adminUser);
      const wbAll = new ExcelJS.Workbook();
      await wbAll.xlsx.load(bufferAll as any);
      const wsAll = wbAll.getWorksheet('تقرير الطلبات');
      expect(wsAll).toBeDefined();
      if (!wsAll) throw new Error('Worksheet not found');
      
      // Total rows (including header) should contain both
      const allOrderNumbers: any[] = [];
      wsAll.eachRow((row, rowNum) => {
        if (rowNum === 1) return;
        allOrderNumbers.push(row.getCell(7).value);
      });
      expect(allOrderNumbers).toContain('TR-ORD-001');
      expect(allOrderNumbers).toContain('TR-ORD-COMPLETED');

      // 4. Export with range = 'completed' with date range
      const todayStr = new Date().toISOString().slice(0, 10);
      const bufferCompleted = await ordersService.exportExcel(
        tenantId,
        'completed',
        {},
        adminUser,
        undefined,
        false,
        true,
        todayStr,
        todayStr,
        'dueDate',
      );
      const wbCompleted = new ExcelJS.Workbook();
      await wbCompleted.xlsx.load(bufferCompleted as any);
      const wsCompleted = wbCompleted.getWorksheet('تقرير الطلبات');
      expect(wsCompleted).toBeDefined();
      const completedOrderNumbers: any[] = [];
      wsCompleted?.eachRow((row, rowNum) => {
        if (rowNum === 1) return;
        completedOrderNumbers.push(row.getCell(7).value);
      });
      expect(completedOrderNumbers).toContain('TR-ORD-COMPLETED');
      expect(completedOrderNumbers).not.toContain('TR-ORD-001');

      // 4b. Verify completed-only columns (Actual Completion Date, Delay Reason & Delay Department)
      const headerRowCompleted = wsCompleted?.getRow(1);
      expect(headerRowCompleted?.getCell(15).value).toBe('الفعلي');
      expect(headerRowCompleted?.getCell(16).value).toBe('سبب التأخير');
      expect(headerRowCompleted?.getCell(17).value).toBe('القسم المتسبب بالتأخير');

      // Verify active export does NOT contain these columns
      const headerRowActive = wsActive.getRow(1);
      expect(headerRowActive.getCell(15).value).toBeFalsy();
      expect(headerRowActive.getCell(16).value).toBeFalsy();
      expect(headerRowActive.getCell(17).value).toBeFalsy();

      // 5. Date range that doesn't match should return empty
      const pastDateStr = '2020-01-01';
      const bufferEmpty = await ordersService.exportExcel(
        tenantId,
        'completed',
        {},
        adminUser,
        undefined,
        false,
        true,
        pastDateStr,
        pastDateStr,
        'dueDate',
      );
      const wbEmpty = new ExcelJS.Workbook();
      await wbEmpty.xlsx.load(bufferEmpty as any);
      const wsEmpty = wbEmpty.getWorksheet('تقرير الطلبات');
      const emptyOrderNumbers: any[] = [];
      wsEmpty?.eachRow((row, rowNum) => {
        if (rowNum === 1) return;
        emptyOrderNumbers.push(row.getCell(7).value);
      });
      expect(emptyOrderNumbers).not.toContain('TR-ORD-COMPLETED');
    } finally {
      // Cleanup completed order
      await prisma.productionOrder.deleteMany({
        where: { tenantId, orderNumber: 'TR-ORD-COMPLETED' }
      });
    }
  });
});
