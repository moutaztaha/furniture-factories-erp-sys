import { INestApplication, ExecutionContext } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import { AppModule } from '../src/app.module';
import { configureApp } from '../src/main';
import { JwtAuthGuard } from '../src/common/guards/jwt-auth.guard';
import { PrismaService } from '../src/prisma/prisma.service';

describe('Parametric edge cases — BOM rules, batch cutting, thickness substitution', () => {
  let app: INestApplication;
  let baseUrl: string;
  let prisma: PrismaService;

  const tenantId = `edge-tenant-${Date.now()}`;
  const userId = `edge-test-user-${Date.now()}`;
  const mockUser = {
    sub: userId,
    id: userId,
    email: `edge-${Date.now()}@pms.local`,
    role: 'ADMIN',
    tenantId,
    departmentId: null,
    permissions: [],
  };

  const cleanup = {
    cuttingBatchIds: [] as string[],
    configuredItemIds: [] as string[],
    productionOrderIds: [] as string[],
    pcoItemIds: [] as string[],
    pcoIds: [] as string[],
    sheetSizeIds: [] as string[],
    materialIds: [] as string[],
    templateIds: [] as string[],
    modelIds: [] as string[],
    customerIds: [] as string[],
    ruleIds: [] as string[],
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
    return request(path, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(payload) });
  }

  async function createModel(code: string, name: string) {
    const model = await post('/models', { code, name, category: 'cabinets', isActive: true });
    cleanup.modelIds.push(model.id);
    return model;
  }

  async function createMaterial(payload: any) {
    const material = await post('/materials', payload);
    cleanup.materialIds.push(material.id);
    return material;
  }

  async function createTemplate(modelId: string, name: string) {
    const template = await post('/bom/templates', { modelId, name });
    cleanup.templateIds.push(template.id);
    return template;
  }

  async function addPart(templateId: string, part: any) {
    return post('/bom/parts', { ...part, bomTemplateId: templateId });
  }

  async function createPcoAndItem(modelId: string, quantity: number, overrides: any = {}) {
    const pco = await post('/precalculated-orders', {
      clientName: 'Edge Test Customer',
      orderDate: '2026-08-06',
      dueDate: '2026-09-06',
    });
    cleanup.pcoIds.push(pco.id);
    cleanup.customerIds.push(pco.customerId);

    const item = await post(`/precalculated-orders/${pco.id}/items`, {
      modelId,
      quantity,
      dimensionOverrides: { width: 80, height: 70, depth: 50 },
      ...overrides,
    });
    cleanup.pcoItemIds.push(item.id);

    const productionOrder = await post(`/precalculated-orders/${pco.id}/post`, {});
    cleanup.productionOrderIds.push(productionOrder.id);

    const configuredItems = await request(`/configured-items?orderId=${productionOrder.id}`);
    const configuredItemId = configuredItems[0]?.id;
    cleanup.configuredItemIds.push(configuredItemId);

    return { pco, item, productionOrder, configuredItemId };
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

    await prisma.user.create({
      data: { id: userId, tenantId, email: mockUser.email, password: 'not-used', name: 'Edge Test User', role: 'ADMIN', isActive: true },
    });
  }, 60000);

  afterAll(async () => {
    for (const batchId of cleanup.cuttingBatchIds) {
      await prisma.cuttingLayout.deleteMany({ where: { batchId } }).catch(() => {});
      await prisma.cuttingBatch.deleteMany({ where: { id: batchId } }).catch(() => {});
    }
    await prisma.materialRequirement.deleteMany({ where: { configuredItemId: { in: cleanup.configuredItemIds } } }).catch(() => {});
    await prisma.configuredItem.deleteMany({ where: { id: { in: cleanup.configuredItemIds } } }).catch(() => {});
    await prisma.productionOrder.deleteMany({ where: { id: { in: cleanup.productionOrderIds } } }).catch(() => {});
    await prisma.preCalculatedOrderItem.deleteMany({ where: { id: { in: cleanup.pcoItemIds } } }).catch(() => {});
    await prisma.preCalculatedOrder.deleteMany({ where: { id: { in: cleanup.pcoIds } } }).catch(() => {});
    await prisma.materialSheetSize.deleteMany({ where: { id: { in: cleanup.sheetSizeIds } } }).catch(() => {});
    await prisma.materialRequirement.deleteMany({ where: { materialId: { in: cleanup.materialIds } } }).catch(() => {});
    for (const templateId of cleanup.templateIds) {
      await prisma.bomPart.deleteMany({ where: { bomTemplateId: templateId } }).catch(() => {});
      await prisma.bomAccessory.deleteMany({ where: { bomTemplateId: templateId } }).catch(() => {});
    }
    await prisma.bomTemplate.deleteMany({ where: { id: { in: cleanup.templateIds } } }).catch(() => {});
    await prisma.productModel.deleteMany({ where: { id: { in: cleanup.modelIds } } }).catch(() => {});
    await prisma.material.deleteMany({ where: { id: { in: cleanup.materialIds } } }).catch(() => {});
    await prisma.customer.deleteMany({ where: { id: { in: cleanup.customerIds } } }).catch(() => {});
    await prisma.bomRule.deleteMany({ where: { id: { in: cleanup.ruleIds } } }).catch(() => {});
    await prisma.auditLog.deleteMany({ where: { userId } }).catch(() => {});
    await prisma.user.deleteMany({ where: { id: userId } }).catch(() => {});
    await prisma.bomRulesSettings.deleteMany({ where: { tenantId } }).catch(() => {});
    await app.close();
  }, 120000);

  it('applies BOM rules during generation', async () => {
    // Materials
    const walnut = await createMaterial({
      code: 'WAL-18', name: 'Walnut 18mm', category: 'BOARD', unit: 'sheet', thickness: 18,
      defaultCost: 100, defaultSheetWidth: 2800, defaultSheetHeight: 2100,
    });
    const oak = await createMaterial({
      code: 'OAK-18', name: 'Oak 18mm', category: 'BOARD', unit: 'sheet', thickness: 18,
      defaultCost: 90, defaultSheetWidth: 2800, defaultSheetHeight: 2100,
    });

    // Sheet sizes for both so cutting can run.
    const walnutSheet = await post(`/materials/${walnut.id}/sheet-sizes`, { widthCm: 280, heightCm: 210, costPerSheet: 100, stockQty: 100 });
    cleanup.sheetSizeIds.push(walnutSheet.id);
    const oakSheet = await post(`/materials/${oak.id}/sheet-sizes`, { widthCm: 280, heightCm: 210, costPerSheet: 90, stockQty: 100 });
    cleanup.sheetSizeIds.push(oakSheet.id);

    // Model + BOM
    const model = await createModel('EDGE-RULES', 'Rules Test Cabinet');
    const template = await createTemplate(model.id, 'Default');
    await addPart(template.id, {
      partName: 'Side panel', partCategory: 'PANEL', partType: 'WOOD', materialId: walnut.id,
      widthFormula: 'D', heightFormula: 'H', quantityFormula: '2', thickness: 18,
    });
    await addPart(template.id, {
      partName: 'Back panel', partCategory: 'BACK', partType: 'WOOD', materialId: walnut.id,
      widthFormula: 'W', heightFormula: 'H', quantityFormula: '1', thickness: 18,
    });

    // Create active BOM rules.
    const subRule = await post('/bom-rules/rules', {
      name: 'Side to Oak',
      type: 'MATERIAL_SUBSTITUTE',
      priority: 1,
      conditionKey: 'partName',
      conditionOperator: 'contains',
      conditionValue: 'Side',
      actionValue: oak.id,
    });
    cleanup.ruleIds.push(subRule.id);

    const qtyRule = await post('/bom-rules/rules', {
      name: 'Back qty multiplier',
      type: 'QUANTITY_MULTIPLIER',
      priority: 2,
      conditionKey: 'partName',
      conditionOperator: 'contains',
      conditionValue: 'Back',
      actionValue: '2',
    });
    cleanup.ruleIds.push(qtyRule.id);

    const { configuredItemId } = await createPcoAndItem(model.id, 1);

    const bom = await post(`/bom/generate/${configuredItemId}`, {});
    const side = bom.find((r: any) => r.partName === 'Side panel');
    const back = bom.find((r: any) => r.partName === 'Back panel');

    expect(side.materialId).toBe(oak.id);
    expect(back.quantity).toBe(2); // 1 * multiplier 2
  }, 120000);

  it('runs batch cutting optimization across multiple configured items', async () => {
    const material = await createMaterial({
      code: 'Ply-18', name: 'Plywood 18mm', category: 'BOARD', unit: 'sheet', thickness: 18,
      defaultCost: 80, defaultSheetWidth: 2800, defaultSheetHeight: 2100,
    });
    const sheet = await post(`/materials/${material.id}/sheet-sizes`, { widthCm: 280, heightCm: 210, costPerSheet: 80, stockQty: 100 });
    cleanup.sheetSizeIds.push(sheet.id);

    const modelA = await createModel('EDGE-A', 'Cabinet A');
    const tplA = await createTemplate(modelA.id, 'Default A');
    await addPart(tplA.id, {
      partName: 'Side A', partCategory: 'PANEL', partType: 'WOOD', materialId: material.id,
      widthFormula: 'D', heightFormula: 'H', quantityFormula: '2', thickness: 18,
    });

    const modelB = await createModel('EDGE-B', 'Cabinet B');
    const tplB = await createTemplate(modelB.id, 'Default B');
    await addPart(tplB.id, {
      partName: 'Side B', partCategory: 'PANEL', partType: 'WOOD', materialId: material.id,
      widthFormula: 'D', heightFormula: 'H', quantityFormula: '2', thickness: 18,
    });

    const { productionOrder: orderA, configuredItemId: ciA } = await createPcoAndItem(modelA.id, 1);
    const { productionOrder: orderB, configuredItemId: ciB } = await createPcoAndItem(modelB.id, 1);

    const batch = await post('/cutting/batch-optimize', {
      selections: [
        { orderId: orderA.id, items: [{ configuredItemId: ciA, quantity: 1 }] },
        { orderId: orderB.id, items: [{ configuredItemId: ciB, quantity: 1 }] },
      ],
    });

    expect(Array.isArray(batch)).toBe(true);
    expect(batch.length).toBeGreaterThan(0);
    expect(batch[0].parts.length).toBeGreaterThan(0);
    cleanup.cuttingBatchIds.push(batch[0].sheetId);
  }, 120000);
});
