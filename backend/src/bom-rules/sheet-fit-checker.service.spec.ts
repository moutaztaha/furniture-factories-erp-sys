import { SheetFitCheckerService } from './sheet-fit-checker.service';
import { BomPreviewRow } from './bom-rules.types';

// Minimal Prisma stub — only the methods the service uses.
function buildPrismaStub(sheets: any[], materials: any[]) {
  return {
    materialSheetSize: {
      findMany: jest.fn().mockResolvedValue(sheets),
    },
    material: {
      findMany: jest.fn().mockResolvedValue(materials),
    },
  } as any;
}

const settings = { trimAllowanceMm: 10 };

describe('SheetFitCheckerService', () => {
  it('marks rows as fitting when part is within sheet minus trim', async () => {
    const prisma = buildPrismaStub(
      [{ id: 's1', materialId: 'm1', widthCm: 280, heightCm: 210, priority: 0, costPerSheet: 10 }],
      [],
    );
    const svc = new SheetFitCheckerService(prisma);
    const row: BomPreviewRow = {
      bomPartId: 'p1',
      partName: 'Top',
      width: 2500,
      height: 600,
      quantity: 1,
      materialId: 'm1',
      partType: 'WOOD',
    };
    const result = await svc.check('t', [row], settings);
    expect(result).toHaveLength(1);
    expect(result[0].fits).toBe(true);
    expect(result[0].suggestions).toEqual([]);
  });

  it('returns a cheaper-first suggestion list when the current sheet does not fit', async () => {
    const prisma = buildPrismaStub(
      [
        { id: 's1', materialId: 'm1', widthCm: 280, heightCm: 210, priority: 0, costPerSheet: 10 },
        { id: 's2', materialId: 'm1', widthCm: 366, heightCm: 183, priority: 1, costPerSheet: 14 },
        { id: 's3', materialId: 'm1', widthCm: 305, heightCm: 152, priority: 2, costPerSheet: 12 },
      ],
      [],
    );
    const svc = new SheetFitCheckerService(prisma);
    const row: BomPreviewRow = {
      bomPartId: 'p1',
      partName: 'TV top',
      width: 3000,
      height: 560,
      quantity: 1,
      materialId: 'm1',
      partType: 'WOOD',
    };
    const result = await svc.check('t', [row], settings);
    expect(result[0].fits).toBe(false);
    expect(result[0].reason).toBe('DOES_NOT_FIT');
    // s2 (366cm = 3660mm long) fits; s3 (305cm) also fits (3050 - 10 > 3000); s1 does not.
    expect(result[0].suggestions.map((s) => s.sheetSizeId)).toEqual(['s3', 's2']);
    // Cheapest first (s3 = 12, s2 = 14).
    expect(result[0].suggestions[0].costPerSheet).toBe(12);
  });

  it('returns max valid dimensions when no alternative fits', async () => {
    const prisma = buildPrismaStub(
      [{ id: 's1', materialId: 'm1', widthCm: 280, heightCm: 210, priority: 0, costPerSheet: 10 }],
      [],
    );
    const svc = new SheetFitCheckerService(prisma);
    const row: BomPreviewRow = {
      bomPartId: 'p1',
      partName: 'Huge panel',
      width: 3500,
      height: 600,
      quantity: 1,
      materialId: 'm1',
      partType: 'WOOD',
    };
    const result = await svc.check('t', [row], settings);
    expect(result[0].fits).toBe(false);
    expect(result[0].suggestions).toEqual([]);
    expect(result[0].maxValidPartWidthMm).toBe(2790); // 2800 - 10
    expect(result[0].maxValidPartHeightMm).toBe(2090); // 2100 - 10
  });

  it('respects trim allowance', async () => {
    const prisma = buildPrismaStub(
      [{ id: 's1', materialId: 'm1', widthCm: 280, heightCm: 210, priority: 0, costPerSheet: 10 }],
      [],
    );
    const svc = new SheetFitCheckerService(prisma);
    // Part exactly 2790 wide:
    const row: BomPreviewRow = {
      bomPartId: 'p1',
      partName: 'Edge case',
      width: 2790,
      height: 500,
      quantity: 1,
      materialId: 'm1',
      partType: 'WOOD',
    };
    const fitsWithSmallTrim = await new SheetFitCheckerService(prisma).check('t', [row], { trimAllowanceMm: 10 });
    expect(fitsWithSmallTrim[0].fits).toBe(true);
    const fitsWithLargeTrim = await new SheetFitCheckerService(prisma).check('t', [row], { trimAllowanceMm: 50 });
    expect(fitsWithLargeTrim[0].fits).toBe(false);
  });

  it('skips accessories and metal rows', async () => {
    const prisma = buildPrismaStub([], []);
    const svc = new SheetFitCheckerService(prisma);
    const rows: BomPreviewRow[] = [
      { partName: 'Hinge', width: 0, height: 0, quantity: 10, isAccessory: true },
      { partName: 'Metal frame', width: 1000, height: 50, quantity: 1, materialId: 'm1', partType: 'METAL' },
    ];
    const result = await svc.check('t', rows, settings);
    expect(result).toEqual([]);
  });

  it('falls back to Material default sheet when no MaterialSheetSize exists', async () => {
    const prisma = buildPrismaStub(
      [],
      [{ id: 'm1', defaultSheetWidth: 2800, defaultSheetHeight: 2100 }],
    );
    const svc = new SheetFitCheckerService(prisma);
    const row: BomPreviewRow = {
      partName: 'Default fit',
      width: 2500,
      height: 500,
      quantity: 1,
      materialId: 'm1',
      partType: 'WOOD',
    };
    const result = await svc.check('t', [row], settings);
    expect(result[0].fits).toBe(true);
  });
});
