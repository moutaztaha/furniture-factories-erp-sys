import { INestApplication, ExecutionContext } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import { AppModule } from '../src/app.module';
import { configureApp } from '../src/main';
import { JwtAuthGuard } from '../src/common/guards/jwt-auth.guard';
import { PrismaService } from '../src/prisma/prisma.service';

describe('Parametric model → BOM → sales order → production → cutting smoke test', () => {
  let app: INestApplication;
  let baseUrl: string;
  let prisma: PrismaService;

  const tenantId = `smoke-tenant-${Date.now()}`;
  const userId = `smoke-test-user-${Date.now()}`;
  const mockUser = {
    sub: userId,
    id: userId,
    email: `smoke-${Date.now()}@pms.local`,
    role: 'ADMIN',
    tenantId,
    departmentId: null,
    permissions: [],
  };

  // Track created ids for cleanup.
  const created = {
    modelId: '',
    templateId: '',
    materialIds: [] as string[],
    sheetSizeIds: [] as string[],
    pcoId: '',
    pcoItemId: '',
    productionOrderId: '',
    configuredItemId: '',
    customerId: '',
    cuttingBatchId: '',
  };

  async function request(path: string, init?: RequestInit) {
    const response = await fetch(`${baseUrl}${path}`, init);
    const text = await response.text();
    let body: any = null;
    try {
      body = text ? JSON.parse(text) : null;
    } catch {
      body = text;
    }
    if (!response.ok) {
      throw new Error(`HTTP ${response.status} on ${path}: ${JSON.stringify(body)}`);
    }
    return body;
  }

  async function post(path: string, payload: any) {
    return request(path, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
  }

  beforeAll(async () => {
    const moduleFixture: TestingModule = await Test.createTestingModule({
      imports: [AppModule],
    })
      .overrideGuard(JwtAuthGuard)
      .useValue({
        canActivate: (ctx: ExecutionContext) => {
          ctx.switchToHttp().getRequest().user = mockUser;
          return true;
        },
      })
      .compile();

    app = moduleFixture.createNestApplication();
    await configureApp(app as any);
    await app.listen(0);

    const address = app.getHttpServer().address();
    baseUrl = `http://127.0.0.1:${address.port}/api/v1`;
    prisma = app.get(PrismaService);

    // Disable auto-invoice for the smoke tenant so posting doesn't fight the
    // invoice-number sequence (the error is caught, but it pollutes logs).
    await prisma.bomRulesSettings.upsert({
      where: { tenantId },
      update: { autoInvoiceOnPost: false },
      create: {
        tenantId,
        thicknessToleranceMm: 2,
        maxLayers: 2,
        trimAllowanceMm: 10,
        autoInvoiceOnPost: false,
      },
    });

    // Create a real user so the audit interceptor's FK constraint is satisfied.
    await prisma.user.create({
      data: {
        id: userId,
        tenantId,
        email: mockUser.email,
        password: 'not-used',
        name: 'Smoke Test User',
        role: 'ADMIN',
        isActive: true,
      },
    });
  }, 60000);

  afterAll(async () => {
    // Clean up in dependency order.
    if (created.productionOrderId) {
      await prisma.cuttingLayout.deleteMany({ where: { batch: { orderId: created.productionOrderId } } }).catch(() => {});
      await prisma.cuttingBatch.deleteMany({ where: { orderId: created.productionOrderId } }).catch(() => {});
      await prisma.cuttingPart.deleteMany({ where: { orderId: created.productionOrderId } }).catch(() => {});
    }
    if (created.configuredItemId) {
      await prisma.materialRequirement.deleteMany({ where: { configuredItemId: created.configuredItemId } }).catch(() => {});
      await prisma.configuredItem.deleteMany({ where: { id: created.configuredItemId } }).catch(() => {});
    }
    if (created.productionOrderId) {
      await prisma.productionOrder.deleteMany({ where: { id: created.productionOrderId } }).catch(() => {});
    }
    if (created.pcoItemId) {
      await prisma.preCalculatedOrderItem.deleteMany({ where: { id: created.pcoItemId } }).catch(() => {});
    }
    if (created.pcoId) {
      await prisma.preCalculatedOrder.deleteMany({ where: { id: created.pcoId } }).catch(() => {});
    }
    if (created.sheetSizeIds.length) {
      await prisma.materialSheetSize.deleteMany({ where: { id: { in: created.sheetSizeIds } } }).catch(() => {});
    }
    if (created.materialIds.length) {
      await prisma.materialRequirement.deleteMany({ where: { materialId: { in: created.materialIds } } }).catch(() => {});
      await prisma.material.deleteMany({ where: { id: { in: created.materialIds } } }).catch(() => {});
    }
    if (created.templateId) {
      await prisma.bomPart.deleteMany({ where: { bomTemplateId: created.templateId } }).catch(() => {});
      await prisma.bomAccessory.deleteMany({ where: { bomTemplateId: created.templateId } }).catch(() => {});
      await prisma.bomTemplate.deleteMany({ where: { id: created.templateId } }).catch(() => {});
    }
    if (created.modelId) {
      await prisma.productModel.deleteMany({ where: { id: created.modelId } }).catch(() => {});
    }
    if (created.customerId) {
      await prisma.customer.deleteMany({ where: { id: created.customerId } }).catch(() => {});
    }
    await prisma.auditLog.deleteMany({ where: { userId } }).catch(() => {});
    await prisma.user.deleteMany({ where: { id: userId } }).catch(() => {});
    await prisma.bomRulesSettings.deleteMany({ where: { tenantId } }).catch(() => {});
    await app.close();
  }, 120000);

  it('runs the full parametric cycle', async () => {
    // 1. Create parametric model.
    const model = await post('/models', {
      code: 'SMK-CAB',
      name: 'Smoke Cabinet',
      category: 'cabinets',
      isActive: true,
    });
    created.modelId = model.id;
    expect(model.tenantId).toBe(tenantId);
    expect(model.isActive).toBe(true);

    // 2. Create materials used by the model.
    const walnut = await post('/materials', {
      code: 'WAL-18',
      name: 'Walnut 18mm',
      category: 'BOARD',
      unit: 'sheet',
      thickness: 18,
      defaultCost: 100,
      defaultSheetWidth: 2800,
      defaultSheetHeight: 2100,
      grainDirection: 'LENGTH',
    });
    created.materialIds.push(walnut.id);

    const oak = await post('/materials', {
      code: 'OAK-18',
      name: 'Oak 18mm',
      category: 'BOARD',
      unit: 'sheet',
      thickness: 18,
      defaultCost: 90,
      defaultSheetWidth: 2800,
      defaultSheetHeight: 2100,
      grainDirection: 'LENGTH',
    });
    created.materialIds.push(oak.id);

    const handle = await post('/materials', {
      code: 'HDL-01',
      name: 'Cabinet Handle',
      category: 'HARDWARE',
      unit: 'piece',
      defaultCost: 5,
    });
    created.materialIds.push(handle.id);

    // 3. Add sheet sizes so cutting optimizer has stock to nest against.
    const walnutSheet = await post(`/materials/${walnut.id}/sheet-sizes`, {
      widthCm: 280,
      heightCm: 210,
      costPerSheet: 100,
      stockQty: 100,
      priority: 0,
    });
    created.sheetSizeIds.push(walnutSheet.id);

    const oakSheet = await post(`/materials/${oak.id}/sheet-sizes`, {
      widthCm: 280,
      heightCm: 210,
      costPerSheet: 90,
      stockQty: 100,
      priority: 0,
    });
    created.sheetSizeIds.push(oakSheet.id);

    // 4. Create BOM template for the model.
    const template = await post('/bom/templates', {
      modelId: created.modelId,
      name: 'Default Template',
    });
    created.templateId = template.id;

    // 5. Add parametric parts.
    // Formulas use W/H/D in mm. Reference dims default to 800x720x560 mm.
    const side = await post('/bom/parts', {
      bomTemplateId: created.templateId,
      partName: 'Side panel',
      partCategory: 'PANEL',
      partType: 'WOOD',
      materialId: walnut.id,
      widthFormula: 'D',
      heightFormula: 'H',
      quantityFormula: '2',
      thickness: 18,
      grainDirection: 'LENGTH',
      edgeBandSides: 'LW',
      edgeBandThickness: 1,
    });
    expect(side.bomTemplateId).toBe(created.templateId);

    const back = await post('/bom/parts', {
      bomTemplateId: created.templateId,
      partName: 'Back panel',
      partCategory: 'BACK',
      partType: 'WOOD',
      materialId: walnut.id,
      widthFormula: 'W',
      heightFormula: 'H',
      quantityFormula: '1',
      thickness: 18,
      grainDirection: 'NONE',
    });

    const shelf = await post('/bom/parts', {
      bomTemplateId: created.templateId,
      partName: 'Shelf',
      partCategory: 'SHELF',
      partType: 'WOOD',
      materialId: walnut.id,
      widthFormula: 'W - 2*T',
      heightFormula: 'D - 20',
      quantityFormula: '2',
      thickness: 18,
      grainDirection: 'WIDTH',
    });

    const handleAcc = await post('/bom/accessories', {
      bomTemplateId: created.templateId,
      materialId: handle.id,
      quantityFormula: '2',
      notes: 'Per cabinet',
    });
    expect(handleAcc.bomTemplateId).toBe(created.templateId);

    // 6. Preview BOM at a custom size (preview endpoint expects mm).
    const preview = await post('/bom/templates/' + created.templateId + '/preview', {
      W: 1000,
      H: 800,
      D: 600,
    });
    expect(Array.isArray(preview)).toBe(true);
    expect(preview.length).toBeGreaterThan(0);

    const sidePreview = preview.find((p: any) => p.partName === 'Side panel');
    expect(sidePreview).toBeDefined();
    expect(sidePreview.width).toBe(600); // D = 600 mm
    expect(sidePreview.height).toBe(800); // H = 800 mm
    expect(sidePreview.quantity).toBe(2);

    const shelfPreview = preview.find((p: any) => p.partName === 'Shelf');
    expect(shelfPreview).toBeDefined();
    expect(shelfPreview.width).toBe(964); // W - 2*T = 1000 - 36 = 964 mm
    expect(shelfPreview.height).toBe(580); // D - 20 = 600 - 20 = 580 mm

    // 7. Create a sales order (PCO).
    const pco = await post('/precalculated-orders', {
      clientName: 'Smoke Test Customer',
      orderDate: '2026-08-06',
      dueDate: '2026-09-06',
    });
    created.pcoId = pco.id;
    created.customerId = pco.customerId;
    expect(pco.clientName).toBe('Smoke Test Customer');

    // 8. Add a configured item with different size AND a wood material override.
    // Dimension overrides in cm: 90cm W x 70cm H x 50cm D → 900x700x500 mm.
    const item = await post(`/precalculated-orders/${pco.id}/items`, {
      modelId: created.modelId,
      quantity: 2,
      dimensionOverrides: { width: 90, height: 70, depth: 50 },
      woodMaterialOverrides: { [walnut.id]: oak.id },
    });
    created.pcoItemId = item.id;
    expect(item.modelId).toBe(created.modelId);
    expect(item.quantity).toBe(2);
    expect(item.estimatedUnitCost).toBeGreaterThan(0);
    expect(item.sellingPrice).toBeGreaterThan(0);

    // Verify the costing snapshot has material costs.
    const costing = item.costingJson || {};
    expect(costing.materialCost).toBeGreaterThan(0);

    // 9. Post the PCO to production.
    const productionOrder = await post(`/precalculated-orders/${pco.id}/post`, {});
    created.productionOrderId = productionOrder.id;
    expect(productionOrder.status).toBe('CONFIRMED');
    expect(productionOrder.orderNumber).toMatch(/^ORD-/);
    expect(productionOrder.cuttingBatchIds).toBeDefined();
    expect(productionOrder.cuttingBatchIds.length).toBeGreaterThan(0);
    expect(productionOrder.cuttingPartsCount).toBeGreaterThan(0);

    // 9a. Pending cutting batches were created automatically (Milestone 2).
    const pendingBatches = await request(`/cutting/batches`);
    const orderBatches = (pendingBatches || []).filter(
      (b: any) => b.order?.orderNumber === productionOrder.orderNumber,
    );
    expect(orderBatches.length).toBeGreaterThan(0);
    for (const batch of orderBatches) {
      expect(batch.status).toBe('pending');
      expect(batch.partCount).toBeGreaterThan(0);
    }

    // 10. Find the configured item created by posting.
    const configuredItems = await request(`/configured-items?orderId=${productionOrder.id}`);
    expect(Array.isArray(configuredItems)).toBe(true);
    expect(configuredItems.length).toBe(1);
    created.configuredItemId = configuredItems[0].id;

    // 11. Generate the real BOM for the configured item.
    const bom = await post(`/bom/generate/${created.configuredItemId}`, {});
    expect(Array.isArray(bom)).toBe(true);

    const bomSide = bom.find((r: any) => r.partName === 'Side panel');
    expect(bomSide).toBeDefined();
    expect(bomSide.materialId).toBe(oak.id); // overridden to Oak
    expect(bomSide.width).toBe(500); // D = 50 cm → 500 mm
    expect(bomSide.height).toBe(700); // H = 70 cm → 700 mm
    expect(bomSide.quantity).toBe(4); // 2 per cabinet × 2 cabinets

    const bomShelf = bom.find((r: any) => r.partName === 'Shelf');
    expect(bomShelf).toBeDefined();
    expect(bomShelf.materialId).toBe(oak.id); // overridden to Oak
    expect(bomShelf.width).toBe(864); // W - 2*T = 900 - 36 = 864 mm
    expect(bomShelf.height).toBe(480); // D - 20 = 500 - 20 = 480 mm
    expect(bomShelf.quantity).toBe(4); // 2 per cabinet × 2 cabinets

    const bomHandle = bom.find((r: any) => r.partName === 'Cabinet Handle');
    expect(bomHandle).toBeDefined();
    expect(bomHandle.isAccessory).toBe(true);
    expect(bomHandle.quantity).toBe(4); // 2 per cabinet × 2 cabinets

    // 12. Run cutting optimization on the production order.
    const cutting = await post(`/cutting/generate/${productionOrder.id}`, {});
    expect(Array.isArray(cutting)).toBe(true);
    expect(cutting.length).toBeGreaterThan(0);

    const firstSheet = cutting[0];
    expect(firstSheet.sheetId).toBeDefined();
    expect(firstSheet.parts.length).toBeGreaterThan(0);
    expect(firstSheet.materialId).toBeDefined();
    expect(firstSheet.thickness).toBe(18);
    created.cuttingBatchId = firstSheet.sheetId;

    // 13. Dry-run preview should produce consistent sheet counts.
    const dryRun = await post('/cutting/dry-run', { bomRows: bom.filter((r: any) => !r.isAccessory) });
    expect(Array.isArray(dryRun)).toBe(true);
    expect(dryRun.length).toBeGreaterThan(0);
    const dryRunGroup = dryRun.find((g: any) => g.materialId === oak.id);
    expect(dryRunGroup).toBeDefined();
    expect(dryRunGroup.sheetCount).toBeGreaterThan(0);
    expect(dryRunGroup.totalPartsNested).toBeGreaterThan(0);
  }, 120000);
});
