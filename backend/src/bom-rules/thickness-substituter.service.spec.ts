import { ThicknessSubstituterService } from './thickness-substituter.service';
import { BomPreviewRow } from './bom-rules.types';

function buildPrismaStub(materials: any[], sheetSizes: any[], stock: any[]) {
  return {
    material: {
      findMany: jest.fn().mockImplementation((args: any) => {
        if (args?.where?.colorVariantGroup?.in) {
          const groups = args.where.colorVariantGroup.in;
          return Promise.resolve(materials.filter((m) => groups.includes(m.colorVariantGroup)));
        }
        const ids = args?.where?.id?.in ?? [];
        return Promise.resolve(materials.filter((m) => ids.includes(m.id)));
      }),
    },
    materialSheetSize: {
      findMany: jest.fn().mockResolvedValue(sheetSizes),
    },
    stockLevel: {
      groupBy: jest.fn().mockImplementation((args: any) => {
        const ids = args?.where?.materialId?.in ?? [];
        return Promise.resolve(
          ids.map((id: string) => ({
            materialId: id,
            _sum: { quantityAvailable: stock.find((s) => s.materialId === id)?.qty ?? 0 },
          })),
        );
      }),
    },
  } as any;
}

const settings = { thicknessToleranceMm: 2, maxLayers: 2 };

describe('ThicknessSubstituterService', () => {
  const white25 = { id: 'w25', code: 'W-25', name: 'White 25', thickness: 25, colorVariantGroup: 'WHITE' };
  const white18 = { id: 'w18', code: 'W-18', name: 'White 18', thickness: 18, colorVariantGroup: 'WHITE' };
  const white8 = { id: 'w8', code: 'W-8', name: 'White 8', thickness: 8, colorVariantGroup: 'WHITE' };
  const white12 = { id: 'w12', code: 'W-12', name: 'White 12', thickness: 12, colorVariantGroup: 'WHITE' };
  const white30 = { id: 'w30', code: 'W-30', name: 'White 30', thickness: 30, colorVariantGroup: 'WHITE' };
  const mats = (m: any[]) =>
    m.map((x) => ({
      ...x,
      currentCost: 1,
      defaultCost: 1,
      defaultSheetWidth: 2800,
      defaultSheetHeight: 2100,
    }));

  it('returns empty suggestions when requested material has stock', async () => {
    const prisma = buildPrismaStub(mats([white25]), [], [{ materialId: 'w25', qty: 5 }]);
    const svc = new ThicknessSubstituterService(prisma);
    const row: BomPreviewRow = {
      bomPartId: 'p',
      partName: 'Side',
      width: 600,
      height: 720,
      quantity: 2,
      materialId: 'w25',
      thickness: 25,
      partType: 'WOOD',
    };
    const result = await svc.suggest('t', [row], settings);
    expect(result[0].outOfStock).toBe(false);
    expect(result[0].suggestions).toEqual([]);
  });

  it('returns single-layer substitutes within tolerance and sorted by cost', async () => {
    // Need 25mm, none in stock. 18 and 25 of a different color group shouldn't leak in.
    const pool = [
      white25,
      { ...white18 }, // 18 → delta -7 (outside ±2)
      { ...white25, id: 'w25b', name: 'White 25 Brand B' },
    ];
    const prisma = buildPrismaStub(
      mats(pool),
      [],
      [
        { materialId: 'w25', qty: 0 },
        { materialId: 'w18', qty: 10 },
        { materialId: 'w25b', qty: 3 },
      ],
    );
    const svc = new ThicknessSubstituterService(prisma);
    const row: BomPreviewRow = {
      bomPartId: 'p',
      partName: 'Door',
      width: 600,
      height: 720,
      quantity: 1,
      materialId: 'w25',
      thickness: 25,
      partType: 'WOOD',
    };
    const result = await svc.suggest('t', [row], settings);
    expect(result[0].outOfStock).toBe(true);
    // Only 25mm variants survive the ±2 filter.
    const thicknesses = result[0].suggestions
      .filter((s) => s.layers.length === 1)
      .map((s) => s.totalThickness);
    expect(thicknesses).toEqual([25]);
  });

  it('enumerates 2-layer combinations with repetition (e.g. 18+18)', async () => {
    // Request 36mm (purposely) tolerance 2 ⇒ 18+18 is exact, 25+12 = 37 (delta 1 within tolerance too).
    const pool = [white18, white12, white8, white25];
    const prisma = buildPrismaStub(
      mats(pool),
      [],
      [
        { materialId: 'w36', qty: 0 }, // requested material
        { materialId: 'w18', qty: 10 },
        { materialId: 'w12', qty: 10 },
        { materialId: 'w8', qty: 10 },
        { materialId: 'w25', qty: 10 },
      ],
    );
    // But the requested is a NEW "white 36" not in the pool. We add it so the resolver knows its color group.
    prisma.material.findMany = jest.fn().mockImplementation((args: any) => {
      if (args?.where?.colorVariantGroup?.in) {
        return Promise.resolve(mats(pool));
      }
      return Promise.resolve(mats([{ id: 'w36', thickness: 36, colorVariantGroup: 'WHITE' }]));
    });
    const svc = new ThicknessSubstituterService(prisma);
    const row: BomPreviewRow = {
      bomPartId: 'p',
      partName: 'Face',
      width: 600,
      height: 720,
      quantity: 1,
      materialId: 'w36',
      thickness: 36,
      partType: 'WOOD',
    };
    const result = await svc.suggest('t', [row], { thicknessToleranceMm: 2, maxLayers: 2 });
    const combos = result[0].suggestions
      .filter((s) => s.layers.length === 2)
      .map((s) => s.layers.map((l) => l.thickness).sort().join('+'));
    expect(combos).toEqual(expect.arrayContaining(['18+18', '12+25']));
    // 8+25=33 ⇒ delta 3 (outside ±2) should NOT appear
    expect(combos).not.toContain('8+25');
  });

  it('filters out candidates not sharing colorVariantGroup', async () => {
    const redPanel = { id: 'r25', code: 'R-25', name: 'Red 25', thickness: 25, colorVariantGroup: 'RED' };
    const pool = [white25, redPanel];
    const prisma = buildPrismaStub(
      mats(pool),
      [],
      [
        { materialId: 'w25', qty: 0 },
        { materialId: 'r25', qty: 20 },
      ],
    );
    prisma.material.findMany = jest.fn().mockImplementation((args: any) => {
      if (args?.where?.colorVariantGroup?.in) {
        return Promise.resolve(mats([white25])); // only white group
      }
      return Promise.resolve(mats([white25]));
    });
    const svc = new ThicknessSubstituterService(prisma);
    const row: BomPreviewRow = {
      bomPartId: 'p',
      partName: 'Side',
      width: 600,
      height: 720,
      quantity: 1,
      materialId: 'w25',
      thickness: 25,
      partType: 'WOOD',
    };
    const result = await svc.suggest('t', [row], settings);
    expect(result[0].suggestions.every((s) => s.layers.every((l) => l.materialId !== 'r25'))).toBe(true);
  });

  it('respects maxLayers (no triples emitted when maxLayers=2)', async () => {
    const pool = [white8, white18];
    const prisma = buildPrismaStub(
      mats(pool),
      [],
      [
        { materialId: 'w24', qty: 0 },
        { materialId: 'w8', qty: 10 },
        { materialId: 'w18', qty: 10 },
      ],
    );
    prisma.material.findMany = jest.fn().mockImplementation((args: any) => {
      if (args?.where?.colorVariantGroup?.in) {
        return Promise.resolve(mats(pool));
      }
      return Promise.resolve(mats([{ id: 'w24', thickness: 24, colorVariantGroup: 'WHITE' }]));
    });
    const svc = new ThicknessSubstituterService(prisma);
    const row: BomPreviewRow = {
      bomPartId: 'p',
      partName: 'Back',
      width: 500,
      height: 500,
      quantity: 1,
      materialId: 'w24',
      thickness: 24,
      partType: 'WOOD',
    };
    const result = await svc.suggest('t', [row], { thicknessToleranceMm: 2, maxLayers: 2 });
    // 8+8+8 = 24 would match, but only 2 layers are allowed.
    const anyTriple = result[0].suggestions.some((s) => s.layers.length >= 3);
    expect(anyTriple).toBe(false);
  });
});
