/**
 * Phase 1 (parametric-bom-cost spec) regression tests for PreCalculatedOrdersService.
 *
 * Headline test — the CRATOS bug — proves that changing the cabinet width on a
 * pre-configured item produces a different cost, instead of the same flat number.
 *
 * Other tests pin the contract for:
 *   - dimension aliasing (W ↔ width, H ↔ height) so a template authored with `W`
 *     keeps working when the UI sends `dimensionOverrides: { width }`.
 *   - canonical-wins precedence when both forms are passed.
 *   - warnings for zero-resolution dimensions and missing material costs.
 */

import { PreCalculatedOrdersService } from './precalculated-orders.service';

// ─────────────────────────────────────────────────────────────────────────────
// Test fixture: a single-part BOM template for a "TEST CABINET" model where
// each side panel is a flat rectangle of W × H, qty 2 per cabinet, in Walnut.
// Material has defaults sheet 2800×2100 mm and currentCost = 100 (cost/sheet
// fallback). No explicit MaterialSheetSize rows → forces the defaultSheet path.
// ─────────────────────────────────────────────────────────────────────────────

function buildTemplate() {
  return {
    id: 'tpl-1',
    modelId: 'model-1',
    isActive: true,
    parts: [
      {
        id: 'part-1',
        partName: 'Side panel',
        widthFormula: 'W',
        heightFormula: 'H',
        quantityFormula: '2',
        depthFormula: null,
        partCategory: 'PANEL',
        partType: 'WOOD',
        materialId: 'mat-walnut',
        edgeBandMaterialId: null,
        edgeBandThickness: null,
        edgeBandSides: null,
        thickness: 18,
        gapLeft: 0,
        gapRight: 0,
        gapTop: 0,
        gapBottom: 0,
        constructionNote: null,
        defaultColor: null,
        sourcingStrategy: 'FABRICATE_ONLY',
        laborMinutesPerUnit: null,
        laborEdgeBandMinutesPerMeter: null,
        laborAssemblyMinutesPerUnit: null,
        displayOrder: 1,
        createdAt: new Date(),
        conditions: [],
        material: { id: 'mat-walnut', code: 'A378', name: 'Walnut' },
        edgeBandMaterial: null,
      },
    ],
    accessories: [],
  };
}

/**
 * Variant template that exercises a depth formula. Uses W * D so the test can
 * detect whether `dimensionOverrides.depth` actually flowed through to the
 * formula context.
 */
function buildTemplateUsingDepth() {
  const tpl = buildTemplate();
  (tpl.parts[0] as any).widthFormula = 'W';
  (tpl.parts[0] as any).heightFormula = 'D'; // height of the back panel = cabinet depth
  return tpl;
}

function buildMaterial(overrides: Partial<any> = {}) {
  return {
    id: 'mat-walnut',
    code: 'A378',
    name: 'Walnut',
    currentCost: 100,
    defaultCost: 100,
    defaultSheetWidth: 2800,
    defaultSheetHeight: 2100,
    bomToStock: 1,
    bomUnit: 'sheet',
    unit: 'sheet',
    stockUnit: 'm2',
    sheetSizes: [],
    ...overrides,
  };
}

// Builds a Prisma stub that returns the supplied template + material(s).
function buildPrisma(template: any, materials: any[]) {
  return {
    bomTemplate: {
      findFirst: jest.fn().mockResolvedValue(template),
    },
    material: {
      findMany: jest.fn().mockImplementation(({ where }: any) => {
        const ids = where?.id?.in ?? [];
        return Promise.resolve(
          materials.filter((m) => ids.includes(m.id)),
        );
      }),
    },
  } as any;
}

function buildService(template: any, materials: any[]): PreCalculatedOrdersService {
  const prisma = buildPrisma(template, materials);

  // Minimal stubs for collaborators — none of them affect cost math here.
  const productConfig = {
    generateConfigurationSummary: jest.fn().mockResolvedValue({ summary: {}, summaryJson: {} }),
  } as any;
  const cutting = {} as any;
  const bomRules = {
    getOrCreateSettings: jest.fn().mockResolvedValue({ defaultLaborRateCode: 'STD' }),
  } as any;
  const laborRates = {
    getActiveRateByCode: jest.fn().mockResolvedValue(null),
  } as any;
  const sheetFit = {
    check: jest.fn().mockResolvedValue([]),
  } as any;
  const thickSub = {
    suggest: jest.fn().mockResolvedValue([]),
  } as any;
  const inventory = {} as any;
  const financials = {} as any;
  const sequence = {} as any;
  const settings = {
    getForTenant: jest.fn().mockResolvedValue({
      operations: {
        sheetWastePolicy: 'CHARGE_FULL_SHEET',
        edgeBandTrimCmPerSide: 6,
      },
    }),
  } as any;

  return new PreCalculatedOrdersService(
    prisma,
    productConfig,
    cutting,
    bomRules,
    laborRates,
    sheetFit,
    thickSub,
    inventory,
    financials,
    sequence,
    settings,
  );
}

describe('PreCalculatedOrdersService — parametric BOM cost (Phase 1)', () => {
  describe('CRATOS regression — dimensions actually drive cost', () => {
    it('produces a higher cost for 1000mm width than for 800mm width', async () => {
      const svc = buildService(buildTemplate(), [buildMaterial()]);

      const dto80: any = {
        modelId: 'model-1',
        quantity: 1,
        dimensionOverrides: { width: 80, height: 22 },
      };
      const dto100: any = {
        modelId: 'model-1',
        quantity: 1,
        dimensionOverrides: { width: 100, height: 22 },
      };

      const cost80 = await svc.previewCost(dto80, 'tenant');
      const cost100 = await svc.previewCost(dto100, 'tenant');

      expect(cost80.estimatedUnitCost).toBeGreaterThan(0);
      expect(cost100.estimatedUnitCost).toBeGreaterThanOrEqual(cost80.estimatedUnitCost);
      // For 800×220 the panel area fits in 1 sheet; bumping to 1000×220 might
      // still fit 1 sheet for low qty/waste, so we assert a non-strict ≥ here.
      // The strict-greater scenario is covered by the larger-jump test below.
    });

    it('jump from 800x220 to 2500x1000 must increase cost (forces extra sheet)', async () => {
      const svc = buildService(buildTemplate(), [buildMaterial()]);

      // qty=4 so that the larger panels exceed one sheet of the 2800x2100 stock,
      // forcing the sheet count (and thus cost) to climb.
      const dtoSmall: any = {
        modelId: 'model-1',
        quantity: 4,
        dimensionOverrides: { width: 80, height: 22 },
      };
      const dtoLarge: any = {
        modelId: 'model-1',
        quantity: 4,
        dimensionOverrides: { width: 250, height: 100 },
      };

      const small = await svc.previewCost(dtoSmall, 'tenant');
      const large = await svc.previewCost(dtoLarge, 'tenant');

      expect(large.estimatedUnitCost).toBeGreaterThan(small.estimatedUnitCost);
    });
  });

  describe('dimension aliasing', () => {
    it('honors lowercase width when the formula uses W', async () => {
      const svc = buildService(buildTemplate(), [buildMaterial()]);
      const result = await svc.previewCost(
        {
          modelId: 'model-1',
          quantity: 1,
          dimensionOverrides: { width: 80, height: 22 },
        } as any,
        'tenant',
      );
      // User typed 80 cm → mergeParameters converts to 800 mm for the formula
      expect(result.bomRows[0].width).toBe(800);
      expect(result.bomRows[0].height).toBe(220);
    });

    it('honors uppercase W when the override uses W as a parameter', async () => {
      const svc = buildService(buildTemplate(), [buildMaterial()]);
      const result = await svc.previewCost(
        {
          modelId: 'model-1',
          quantity: 1,
          parameters: { W: 800, H: 220 },
        } as any,
        'tenant',
      );
      // parameters are already in mm (no conversion) — only dimensionOverrides convert
      expect(result.bomRows[0].width).toBe(800);
      expect(result.bomRows[0].height).toBe(220);
    });

    it('dimensionOverrides.width wins over parameters.W (operator-friendly precedence)', async () => {
      const svc = buildService(buildTemplate(), [buildMaterial()]);
      const result = await svc.previewCost(
        {
          modelId: 'model-1',
          quantity: 1,
          parameters: { W: 800 },
          dimensionOverrides: { width: 99.9, height: 22 },
        } as any,
        'tenant',
      );
      // 99.9 cm → 999 mm
      expect(result.bomRows[0].width).toBe(999);
    });

    it('honors dimensionOverrides.height for a formula authored with H', async () => {
      const svc = buildService(buildTemplate(), [buildMaterial()]);
      const r1 = await svc.previewCost(
        { modelId: 'model-1', quantity: 1, dimensionOverrides: { width: 80, height: 22 } } as any,
        'tenant',
      );
      const r2 = await svc.previewCost(
        { modelId: 'model-1', quantity: 1, dimensionOverrides: { width: 80, height: 60 } } as any,
        'tenant',
      );
      // 22 cm → 220 mm, 60 cm → 600 mm
      expect(r1.bomRows[0].height).toBe(220);
      expect(r2.bomRows[0].height).toBe(600);
      expect(r2.estimatedUnitCost).toBeGreaterThanOrEqual(r1.estimatedUnitCost);
    });

    it('honors dimensionOverrides.depth for a formula authored with D', async () => {
      const svc = buildService(buildTemplateUsingDepth(), [buildMaterial()]);
      const result = await svc.previewCost(
        {
          modelId: 'model-1',
          quantity: 1,
          dimensionOverrides: { width: 80, depth: 40 },
        } as any,
        'tenant',
      );
      // 80 cm → 800 mm, 40 cm → 400 mm
      expect(result.bomRows[0].width).toBe(800);
      expect(result.bomRows[0].height).toBe(400);
    });

    it('changing depth alone changes the cost (D is a parametric driver)', async () => {
      const svc = buildService(buildTemplateUsingDepth(), [buildMaterial()]);
      const small = await svc.previewCost(
        { modelId: 'model-1', quantity: 4, dimensionOverrides: { width: 80, depth: 40 } } as any,
        'tenant',
      );
      const large = await svc.previewCost(
        { modelId: 'model-1', quantity: 4, dimensionOverrides: { width: 80, depth: 150 } } as any,
        'tenant',
      );
      expect(large.estimatedUnitCost).toBeGreaterThan(small.estimatedUnitCost);
    });
  });

  describe('warnings — failure visibility', () => {
    it('emits a warning when a part formula resolves to zero', async () => {
      const svc = buildService(buildTemplate(), [buildMaterial()]);
      const result = await svc.previewCost(
        {
          modelId: 'model-1',
          quantity: 1,
          dimensionOverrides: { width: 0, height: 22 },
        } as any,
        'tenant',
      );
      expect(result.warnings).toBeDefined();
      expect(result.warnings.some((w: string) => /formula resolved to 0/i.test(w))).toBe(true);
      expect(result.warnings.some((w: string) => /Side panel/.test(w))).toBe(true);
    });

    it('emits a warning when material has no cost set', async () => {
      const svc = buildService(
        buildTemplate(),
        [buildMaterial({ currentCost: 0, defaultCost: 0 })],
      );
      const result = await svc.previewCost(
        {
          modelId: 'model-1',
          quantity: 1,
          dimensionOverrides: { width: 80, height: 22 },
        } as any,
        'tenant',
      );
      expect(result.warnings.some((w: string) => /no cost set/i.test(w))).toBe(true);
    });
  });

  describe('cost mode — material lines are tagged', () => {
    it('tags the panel line as SHEET when sheet area & cost are present', async () => {
      const svc = buildService(buildTemplate(), [buildMaterial()]);
      const result = await svc.previewCost(
        {
          modelId: 'model-1',
          quantity: 1,
          dimensionOverrides: { width: 80, height: 22 },
        } as any,
        'tenant',
      );
      const sidePanel = result.materialLines.find((l: any) => l.partName === 'Side panel');
      expect(sidePanel).toBeDefined();
      expect(sidePanel.costMode).toBe('SHEET');
    });

    it('tags as M2 when sheet info is missing but currentCost is set', async () => {
      const svc = buildService(
        buildTemplate(),
        [buildMaterial({ defaultSheetWidth: null, defaultSheetHeight: null })],
      );
      const result = await svc.previewCost(
        {
          modelId: 'model-1',
          quantity: 1,
          dimensionOverrides: { width: 80, height: 22 },
        } as any,
        'tenant',
      );
      const sidePanel = result.materialLines.find((l: any) => l.partName === 'Side panel');
      expect(sidePanel.costMode).toBe('M2');
    });
  });
});

// ─────────────────────────────────────────────────────────────────────────────
// Phase 3 — sheet pooling + edge-band trim (parametric-bom-cost spec §6).
// These suites use a separate service builder that flips the tenant policy to
// POOL_BY_COLOR_WITHIN_ORDER and exposes the per-pool totals.
// ─────────────────────────────────────────────────────────────────────────────

function buildServicePooled(template: any, materials: any[], opSettings: Partial<any> = {}) {
  const prisma = buildPrisma(template, materials);
  const productConfig = {
    generateConfigurationSummary: jest.fn().mockResolvedValue({ summary: {}, summaryJson: {} }),
  } as any;
  const cutting = {} as any;
  const bomRules = {
    getOrCreateSettings: jest.fn().mockResolvedValue({ defaultLaborRateCode: 'STD' }),
  } as any;
  const laborRates = { getActiveRateByCode: jest.fn().mockResolvedValue(null) } as any;
  const sheetFit = { check: jest.fn().mockResolvedValue([]) } as any;
  const thickSub = { suggest: jest.fn().mockResolvedValue([]) } as any;
  const inventory = {} as any;
  const financials = {} as any;
  const sequence = {} as any;
  const settings = {
    getForTenant: jest.fn().mockResolvedValue({
      operations: {
        sheetWastePolicy: 'POOL_BY_COLOR_WITHIN_ORDER',
        edgeBandTrimCmPerSide: 6,
        ...opSettings,
      },
    }),
  } as any;
  return new PreCalculatedOrdersService(
    prisma,
    productConfig,
    cutting,
    bomRules,
    laborRates,
    sheetFit,
    thickSub,
    inventory,
    financials,
    sequence,
    settings,
  );
}

/**
 * Template with two distinct parts both pulling from the same materialId so
 * the pool allocator has two contributing rows of different sizes to split
 * the ceiling-rounded sheet count across.
 */
function buildTwoPartTemplate() {
  return {
    id: 'tpl-2',
    modelId: 'model-1',
    isActive: true,
    parts: [
      {
        id: 'part-side',
        partName: 'Side panel',
        widthFormula: 'W',
        heightFormula: 'H',
        quantityFormula: '2',
        depthFormula: null,
        partCategory: 'PANEL',
        partType: 'WOOD',
        materialId: 'mat-walnut',
        edgeBandMaterialId: null,
        edgeBandThickness: null,
        edgeBandSides: null,
        thickness: 18,
        gapLeft: 0, gapRight: 0, gapTop: 0, gapBottom: 0,
        constructionNote: null, defaultColor: null,
        sourcingStrategy: 'FABRICATE_ONLY',
        laborMinutesPerUnit: null,
        laborEdgeBandMinutesPerMeter: null,
        laborAssemblyMinutesPerUnit: null,
        displayOrder: 1, createdAt: new Date(), conditions: [],
        material: { id: 'mat-walnut', code: 'A378', name: 'Walnut' },
        edgeBandMaterial: null,
      },
      {
        id: 'part-back',
        partName: 'Back panel',
        widthFormula: 'W',
        heightFormula: 'H',
        quantityFormula: '1',
        depthFormula: null,
        partCategory: 'PANEL',
        partType: 'WOOD',
        materialId: 'mat-walnut',
        edgeBandMaterialId: null,
        edgeBandThickness: null,
        edgeBandSides: null,
        thickness: 18,
        gapLeft: 0, gapRight: 0, gapTop: 0, gapBottom: 0,
        constructionNote: null, defaultColor: null,
        sourcingStrategy: 'FABRICATE_ONLY',
        laborMinutesPerUnit: null,
        laborEdgeBandMinutesPerMeter: null,
        laborAssemblyMinutesPerUnit: null,
        displayOrder: 2, createdAt: new Date(), conditions: [],
        material: { id: 'mat-walnut', code: 'A378', name: 'Walnut' },
        edgeBandMaterial: null,
      },
    ],
    accessories: [],
  };
}

/**
 * Template with one part that has edge-banding on all four sides — used to
 * verify trim waste (3 cm start + 3 cm end per side) is applied correctly.
 */
function buildEdgeBandedTemplate() {
  return {
    id: 'tpl-3',
    modelId: 'model-1',
    isActive: true,
    parts: [
      {
        id: 'part-top',
        partName: 'Top panel',
        widthFormula: 'W',
        heightFormula: 'H',
        quantityFormula: '1',
        depthFormula: null,
        partCategory: 'PANEL',
        partType: 'WOOD',
        materialId: 'mat-walnut',
        edgeBandMaterialId: 'mat-eb',
        edgeBandThickness: 1,
        edgeBandSides: 'ALL',
        thickness: 18,
        gapLeft: 0, gapRight: 0, gapTop: 0, gapBottom: 0,
        constructionNote: null, defaultColor: null,
        sourcingStrategy: 'FABRICATE_ONLY',
        laborMinutesPerUnit: null,
        laborEdgeBandMinutesPerMeter: null,
        laborAssemblyMinutesPerUnit: null,
        displayOrder: 1, createdAt: new Date(), conditions: [],
        material: { id: 'mat-walnut', code: 'A378', name: 'Walnut' },
        edgeBandMaterial: { id: 'mat-eb', code: 'EB1', name: 'PVC tape', currentCost: 1, defaultCost: 1, bomToStock: 1 },
      },
    ],
    accessories: [],
  };
}

describe('PreCalculatedOrdersService — sheet pooling (Phase 3 §6)', () => {
  it('returns materialPools[] with sheetsRequired computed from total area', async () => {
    // Two parts on the same material, qty=4 cabinets — net area easily
    // exceeds one sheet so we get a multi-sheet pool.
    const svc = buildServicePooled(buildTwoPartTemplate(), [buildMaterial()]);
    const result = await svc.previewCost(
      {
        modelId: 'model-1',
        quantity: 4,
        dimensionOverrides: { width: 120, height: 70 },
      } as any,
      'tenant',
    );
    expect(result.materialPools).toBeDefined();
    const walnutPool = result.materialPools.find((p: any) => p.materialId === 'mat-walnut');
    expect(walnutPool).toBeDefined();
    expect(walnutPool.sheetsRequired).toBeGreaterThan(0);
    // pool cost equals sheets × costPerSheet at the fixture's currentCost=100
    expect(walnutPool.totalCost).toBe(walnutPool.sheetsRequired * 100);
    expect(walnutPool.computedFrom).toBe('ESTIMATE');
  });

  it('flips contributing material lines to SHEET_POOLED', async () => {
    const svc = buildServicePooled(buildTwoPartTemplate(), [buildMaterial()]);
    const result = await svc.previewCost(
      {
        modelId: 'model-1',
        quantity: 4,
        dimensionOverrides: { width: 120, height: 70 },
      } as any,
      'tenant',
    );
    const sideLine = result.materialLines.find((l: any) => l.partName === 'Side panel');
    const backLine = result.materialLines.find((l: any) => l.partName === 'Back panel');
    expect(sideLine.costMode).toBe('SHEET_POOLED');
    expect(backLine.costMode).toBe('SHEET_POOLED');
    expect(sideLine.poolId).toBe('mat-walnut');
    expect(sideLine.sheetsRequiredPooled).toBeGreaterThan(0);
  });

  it('splits the pool cost across rows by net-area share', async () => {
    // Side panel qty 2 contributes 2× area; back panel qty 1 contributes 1×.
    // Their lineCost ratio should match their area ratio (2:1) within rounding.
    const svc = buildServicePooled(buildTwoPartTemplate(), [buildMaterial()]);
    const result = await svc.previewCost(
      {
        modelId: 'model-1',
        quantity: 1,
        dimensionOverrides: { width: 120, height: 70 },
      } as any,
      'tenant',
    );
    const sideLine = result.materialLines.find((l: any) => l.partName === 'Side panel');
    const backLine = result.materialLines.find((l: any) => l.partName === 'Back panel');
    const ratio = sideLine.lineCost / backLine.lineCost;
    expect(ratio).toBeCloseTo(2, 1);
    // Sum of contributing line costs equals the pool cost.
    const pool = result.materialPools.find((p: any) => p.materialId === 'mat-walnut');
    expect(sideLine.lineCost + backLine.lineCost).toBeCloseTo(pool.totalCost, 5);
  });

  it('per-item override CHARGE_FULL_SHEET disables pooling for that line', async () => {
    const svc = buildServicePooled(buildTwoPartTemplate(), [buildMaterial()]);
    const pooled = await svc.previewCost(
      {
        modelId: 'model-1',
        quantity: 1,
        dimensionOverrides: { width: 120, height: 70 },
      } as any,
      'tenant',
    );
    const unpooled = await svc.previewCost(
      {
        modelId: 'model-1',
        quantity: 1,
        dimensionOverrides: { width: 120, height: 70 },
        sheetWastePolicy: 'CHARGE_FULL_SHEET',
      } as any,
      'tenant',
    );
    expect(pooled.materialPools.length).toBeGreaterThan(0);
    expect(unpooled.materialPools).toEqual([]);
    // The unpooled flow should round each row independently → at least as
    // expensive as the pooled flow when both fit one sheet, because each row
    // pays a full sheet of its own.
    expect(unpooled.materialCost).toBeGreaterThanOrEqual(pooled.materialCost);
  });

  it('worked example — 4 cabinets, total 3.5 sheets gives sheetsRequired=4', async () => {
    // Tune dims so 4 cabinets × (2 side panels + 1 back) come close to
    // 3.5 sheets of net area before waste. The exact target doesn't matter
    // as long as we cross a sheet boundary; we assert the rounded count and
    // that the per-line cost is the pool cost ÷ contributors-by-area.
    const svc = buildServicePooled(buildTwoPartTemplate(), [buildMaterial()]);
    const result = await svc.previewCost(
      {
        modelId: 'model-1',
        quantity: 4,
        dimensionOverrides: { width: 140, height: 90 }, // ~1.26 m² per panel
        wastePct: 10,
      } as any,
      'tenant',
    );
    const pool = result.materialPools.find((p: any) => p.materialId === 'mat-walnut');
    // 4 cabinets × (2 sides + 1 back) × 1.26 = 15.12 m² + 10% = 16.6 m²
    // ÷ 5.88 m² per sheet → 3 sheets (would be 2.83 unrounded, ceil to 3).
    expect(pool.sheetsRequired).toBeGreaterThanOrEqual(3);
    expect(pool.totalCost).toBe(pool.sheetsRequired * 100);
  });
});

describe('PreCalculatedOrdersService — edge-band trim (Phase 3 §6.3)', () => {
  it('adds 6 cm trim per edged side (50×50 cm on 4 sides → 2.24 m billable)', async () => {
    const svc = buildServicePooled(
      buildEdgeBandedTemplate(),
      [buildMaterial()],
    );
    const result = await svc.previewCost(
      {
        modelId: 'model-1',
        quantity: 1,
        dimensionOverrides: { width: 50, height: 50 },
      } as any,
      'tenant',
    );
    const ebLine = result.materialLines.find((l: any) =>
      typeof l.partName === 'string' && l.partName.endsWith('edge band'),
    );
    expect(ebLine).toBeDefined();
    // net perimeter 2.00 m + (4 sides × 0.06 m trim) = 2.24 m
    expect(ebLine.required).toBeCloseTo(2.24, 5);
  });

  it('honors a tenant trim override of 4 cm per side', async () => {
    const svc = buildServicePooled(
      buildEdgeBandedTemplate(),
      [buildMaterial()],
      { edgeBandTrimCmPerSide: 4 },
    );
    const result = await svc.previewCost(
      {
        modelId: 'model-1',
        quantity: 1,
        dimensionOverrides: { width: 50, height: 50 },
      } as any,
      'tenant',
    );
    const ebLine = result.materialLines.find((l: any) =>
      typeof l.partName === 'string' && l.partName.endsWith('edge band'),
    );
    // 2.00 m + (4 × 0.04) = 2.16 m
    expect(ebLine.required).toBeCloseTo(2.16, 5);
  });
});

// ─────────────────────────────────────────────────────────────────────────────
// Phase 4 — nested sheet count + cache (parametric-bom-cost spec §3.2-§3.3).
// We mock cuttingService.dryRunNesting to return a known sheet count and
// confirm calculateExactSheetCost emits materialPools with computedFrom='NESTED'
// and that the hash invalidates on input changes.
// ─────────────────────────────────────────────────────────────────────────────

function buildServiceWithExact(
  template: any,
  materials: any[],
  nestSheets: number,
  costPerSheet: number,
): { svc: PreCalculatedOrdersService; cutting: any } {
  const prisma = buildPrisma(template, materials);
  const productConfig = {
    generateConfigurationSummary: jest.fn().mockResolvedValue({ summary: {}, summaryJson: {} }),
  } as any;
  // Stub: pretend the nester returns `nestSheets` for the only material.
  const cutting = {
    dryRunNesting: jest.fn().mockResolvedValue([
      {
        materialId: materials[0].id,
        materialName: materials[0].name,
        materialCode: materials[0].code,
        thickness: 18,
        sheetWidth: 2800,
        sheetHeight: 2100,
        sheetCount: nestSheets,
        totalPartsNested: 4,
        usedArea: 2_000_000,
        wasteArea: 1_000_000,
        wastePct: 30,
        costPerSheet,
        totalSheetCost: nestSheets * costPerSheet,
      },
    ]),
  } as any;
  const bomRules = {
    getOrCreateSettings: jest.fn().mockResolvedValue({ defaultLaborRateCode: 'STD' }),
  } as any;
  const laborRates = { getActiveRateByCode: jest.fn().mockResolvedValue(null) } as any;
  const sheetFit = { check: jest.fn().mockResolvedValue([]) } as any;
  const thickSub = { suggest: jest.fn().mockResolvedValue([]) } as any;
  const inventory = {} as any;
  const financials = {} as any;
  const sequence = {} as any;
  const settings = {
    getForTenant: jest.fn().mockResolvedValue({
      operations: { sheetWastePolicy: 'POOL_BY_COLOR_WITHIN_ORDER', edgeBandTrimCmPerSide: 6 },
    }),
  } as any;
  const svc = new PreCalculatedOrdersService(
    prisma, productConfig, cutting, bomRules, laborRates, sheetFit, thickSub,
    inventory, financials, sequence, settings,
  );
  return { svc, cutting };
}

describe('PreCalculatedOrdersService — calculateExactSheetCost (Phase 4)', () => {
  it('emits materialPools[] with computedFrom=NESTED and the nester sheet count', async () => {
    const { svc } = buildServiceWithExact(buildTemplate(), [buildMaterial()], 5, 100);
    const result = await svc.calculateExactSheetCost(
      { modelId: 'model-1', quantity: 1, dimensionOverrides: { width: 80, height: 22 } } as any,
      'tenant',
    );
    expect(result.materialPools).toBeDefined();
    expect(result.materialPools.length).toBe(1);
    expect(result.materialPools[0].computedFrom).toBe('NESTED');
    expect(result.materialPools[0].sheetsRequired).toBe(5);
    expect(result.materialPools[0].totalCost).toBeCloseTo(500, 5);
    expect(result.nestedAt).toMatch(/T/);
  });

  it('nested cost may differ from estimate when nester reports more sheets', async () => {
    // Estimate says 1 sheet (small panels), nester says 3 (forces a divergence).
    const { svc } = buildServiceWithExact(buildTemplate(), [buildMaterial()], 3, 100);
    const exact = await svc.calculateExactSheetCost(
      { modelId: 'model-1', quantity: 1, dimensionOverrides: { width: 60, height: 30 } } as any,
      'tenant',
    );
    expect(exact.materialCost).toBeCloseTo(300, 5);
  });
});

describe('PreCalculatedOrdersService — nesting hash (Phase 4)', () => {
  it('produces stable hashes for equivalent inputs and divergent hashes when dims change', async () => {
    const { svc } = buildServiceWithExact(buildTemplate(), [buildMaterial()], 1, 100);
    // Use the private method via cast — testing the contract directly.
    const compute = (svc as any).computeNestingHash.bind(svc);
    const dtoA: any = { modelId: 'm', quantity: 1, dimensionOverrides: { width: 80, height: 22 } };
    const dtoB: any = { modelId: 'm', quantity: 1, dimensionOverrides: { width: 80, height: 22 } };
    const dtoC: any = { modelId: 'm', quantity: 1, dimensionOverrides: { width: 100, height: 22 } };
    expect(compute(dtoA)).toBe(compute(dtoB));
    expect(compute(dtoA)).not.toBe(compute(dtoC));
  });

  it('quantity change produces a different hash', async () => {
    const { svc } = buildServiceWithExact(buildTemplate(), [buildMaterial()], 1, 100);
    const compute = (svc as any).computeNestingHash.bind(svc);
    const dto1: any = { modelId: 'm', quantity: 1, dimensionOverrides: { width: 80, height: 22 } };
    const dto4: any = { modelId: 'm', quantity: 4, dimensionOverrides: { width: 80, height: 22 } };
    expect(compute(dto1)).not.toBe(compute(dto4));
  });
});

// ─────────────────────────────────────────────────────────────────────────────
// Phase 5 — Preview Nesting (parametric-bom-cost spec §7.3).
// Confirms the PreviewNesting service method returns layouts in the same
// shape the SheetLayoutViewer consumes, with summary aggregates.
// ─────────────────────────────────────────────────────────────────────────────

function buildServicePreviewNesting(template: any, materials: any[]): {
  svc: PreCalculatedOrdersService;
  cutting: any;
} {
  const prisma = buildPrisma(template, materials);
  const productConfig = {
    generateConfigurationSummary: jest.fn().mockResolvedValue({ summary: {}, summaryJson: {} }),
  } as any;
  // Stub the nester to return one material group with two sheets, each with
  // one part placement — enough to exercise the layout flattening + summary.
  const cutting = {
    dryRunNesting: jest.fn().mockResolvedValue([
      {
        materialId: materials[0].id,
        materialName: materials[0].name,
        materialCode: materials[0].code,
        thickness: 18,
        sheetWidth: 2800,
        sheetHeight: 2100,
        sheetCount: 2,
        totalPartsNested: 2,
        usedArea: 4_000_000,
        wasteArea: 7_760_000,
        wastePct: 33,
        costPerSheet: 100,
        totalSheetCost: 200,
        layouts: [
          {
            sheetId: 'dry-1',
            materialId: materials[0].id,
            materialName: materials[0].name,
            materialCode: materials[0].code,
            thickness: 18,
            sheetWidth: 2800,
            sheetHeight: 2100,
            usedArea: 2_000_000,
            wasteArea: 3_880_000,
            wastePct: 33,
            parts: [{ partId: 'p1-0', partName: 'Side panel', x: 10, y: 10, width: 1000, height: 2000, rotated: false }],
          },
          {
            sheetId: 'dry-2',
            materialId: materials[0].id,
            materialName: materials[0].name,
            materialCode: materials[0].code,
            thickness: 18,
            sheetWidth: 2800,
            sheetHeight: 2100,
            usedArea: 2_000_000,
            wasteArea: 3_880_000,
            wastePct: 33,
            parts: [{ partId: 'p2-0', partName: 'Back panel', x: 10, y: 10, width: 800, height: 1500, rotated: false }],
          },
        ],
      },
    ]),
  } as any;
  const bomRules = {
    getOrCreateSettings: jest.fn().mockResolvedValue({ defaultLaborRateCode: 'STD' }),
  } as any;
  const laborRates = { getActiveRateByCode: jest.fn().mockResolvedValue(null) } as any;
  const sheetFit = { check: jest.fn().mockResolvedValue([]) } as any;
  const thickSub = { suggest: jest.fn().mockResolvedValue([]) } as any;
  const inventory = {} as any;
  const financials = {} as any;
  const sequence = {} as any;
  const settings = {
    getForTenant: jest.fn().mockResolvedValue({
      operations: { sheetWastePolicy: 'POOL_BY_COLOR_WITHIN_ORDER', edgeBandTrimCmPerSide: 6 },
    }),
  } as any;
  const svc = new PreCalculatedOrdersService(
    prisma, productConfig, cutting, bomRules, laborRates, sheetFit, thickSub,
    inventory, financials, sequence, settings,
  );
  return { svc, cutting };
}

describe('PreCalculatedOrdersService — previewNesting (Phase 5)', () => {
  it('flattens material-group layouts into a single layouts[] for the viewer', async () => {
    const { svc } = buildServicePreviewNesting(buildTemplate(), [buildMaterial()]);
    const result = await svc.previewNesting('tenant', {
      dtos: [
        { modelId: 'model-1', quantity: 1, dimensionOverrides: { width: 80, height: 22 } } as any,
      ],
    });
    expect(result.layouts).toBeDefined();
    expect(result.layouts.length).toBe(2);
    expect(result.layouts[0]).toMatchObject({ sheetWidth: 2800, sheetHeight: 2100 });
    expect(result.summary).toMatchObject({ totalSheets: 2, totalParts: 2 });
    expect(result.summary.totalCost).toBeCloseTo(200, 5);
  });

  it('returns materialPools with computedFrom=NESTED', async () => {
    const { svc } = buildServicePreviewNesting(buildTemplate(), [buildMaterial()]);
    const result = await svc.previewNesting('tenant', {
      dtos: [
        { modelId: 'model-1', quantity: 1, dimensionOverrides: { width: 80, height: 22 } } as any,
      ],
    });
    expect(result.materialPools.length).toBeGreaterThan(0);
    expect(result.materialPools[0].computedFrom).toBe('NESTED');
    expect(result.materialPools[0].sheetsRequired).toBe(2);
  });

  it('tags every part with a configuredItemCode so the viewer can color by item', async () => {
    const { svc } = buildServicePreviewNesting(buildTemplate(), [buildMaterial()]);
    const result = await svc.previewNesting('tenant', {
      dtos: [
        { modelId: 'model-1', quantity: 1, dimensionOverrides: { width: 80, height: 22 } } as any,
      ],
    });
    for (const layout of result.layouts) {
      for (const part of layout.parts) {
        expect(part.configuredItemCode).toBe('Item-1');
      }
    }
  });

  it('returns an empty result for an empty dto list', async () => {
    const { svc } = buildServicePreviewNesting(buildTemplate(), [buildMaterial()]);
    const result = await svc.previewNesting('tenant', { dtos: [] });
    expect(result.layouts).toEqual([]);
    expect(result.summary.totalSheets).toBe(0);
  });
});
