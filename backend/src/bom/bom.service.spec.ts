/**
 * Phase 2 (parametric-bom-cost spec) tests for BOM template formula validation.
 *
 * Covers:
 *   - addPart and updatePart reject bad formulas with a structured BadRequestException.
 *   - addAccessory and updateAccessory reject a bad accessory quantity formula.
 *   - validateTemplate returns a per-part / per-accessory error report.
 */

import { BadRequestException } from '@nestjs/common';
import * as XLSX from 'xlsx';
import { BomService } from './bom.service';

function buildPrismaStub(parts: any[] = [], accessories: any[] = []) {
  const template = {
    id: 'tpl-1',
    tenantId: 'tenant',
    parts,
    accessories,
  };
  return {
    bomTemplate: {
      findFirst: jest.fn().mockResolvedValue(template),
    },
    bomPart: {
      findFirst: jest.fn().mockResolvedValue({ id: 'p1', tenantId: 'tenant', bomTemplateId: 'tpl-1' }),
      create: jest.fn().mockResolvedValue({ id: 'p1' }),
      update: jest.fn().mockResolvedValue({ id: 'p1' }),
    },
    bomAccessory: {
      findFirst: jest.fn().mockResolvedValue({ id: 'a1', tenantId: 'tenant', bomTemplateId: 'tpl-1' }),
      create: jest.fn().mockResolvedValue({ id: 'a1' }),
      update: jest.fn().mockResolvedValue({ id: 'a1' }),
    },
    configuredItem: { count: jest.fn().mockResolvedValue(0) },
    preCalculatedOrderItem: { count: jest.fn().mockResolvedValue(0) },
  } as any;
}

function buildService(prismaOverride?: any): BomService {
  const prisma = prismaOverride ?? buildPrismaStub();
  // FormulaInferenceService and rule engine are unused by validation paths; pass bare stubs.
  const inference = {} as any;
  const ruleEngine = { evaluate: jest.fn().mockResolvedValue({ rows: [], results: [] }) } as any;
  return new BomService(prisma, inference, ruleEngine);
}

describe('BomService — formula validation (Phase 2)', () => {
  describe('addPart', () => {
    it('rejects when widthFormula uses an unknown identifier', async () => {
      const svc = buildService();
      await expect(
        svc.addPart(
          {
            bomTemplateId: 'tpl-1',
            partName: 'Side panel',
            widthFormula: 'XYZ * 2', // unknown identifier
            heightFormula: 'H',
            quantityFormula: '2',
          } as any,
          'tenant',
        ),
      ).rejects.toBeInstanceOf(BadRequestException);
    });

    it('rejects when widthFormula resolves to 0 at reference dims', async () => {
      const svc = buildService();
      await expect(
        svc.addPart(
          {
            bomTemplateId: 'tpl-1',
            partName: 'Side panel',
            widthFormula: '0', // resolves to 0 — invalid
            heightFormula: 'H',
            quantityFormula: '2',
          } as any,
          'tenant',
        ),
      ).rejects.toMatchObject({
        response: expect.objectContaining({
          message: 'BOM part formula validation failed',
          errors: expect.arrayContaining([
            expect.objectContaining({ field: 'widthFormula', message: expect.stringContaining('resolved to 0') }),
          ]),
        }),
      });
    });

    it('accepts a clean formula and proceeds to persist', async () => {
      const prisma = buildPrismaStub();
      const svc = buildService(prisma);
      await svc.addPart(
        {
          bomTemplateId: 'tpl-1',
          partName: 'Side panel',
          widthFormula: 'W',
          heightFormula: 'H',
          quantityFormula: '2',
        } as any,
        'tenant',
      );
      expect(prisma.bomPart.create).toHaveBeenCalled();
    });

    it('allows depthFormula to be missing (optional)', async () => {
      const prisma = buildPrismaStub();
      const svc = buildService(prisma);
      await svc.addPart(
        {
          bomTemplateId: 'tpl-1',
          partName: 'Side panel',
          widthFormula: 'W',
          heightFormula: 'H',
          quantityFormula: '2',
          // depthFormula deliberately omitted
        } as any,
        'tenant',
      );
      expect(prisma.bomPart.create).toHaveBeenCalled();
    });
  });

  describe('updatePart', () => {
    it('rejects a bad height formula via PATCH', async () => {
      const svc = buildService();
      await expect(
        svc.updatePart('p1', { heightFormula: 'IF(W > 0, 0, 0)' } as any, 'tenant'),
      ).rejects.toBeInstanceOf(BadRequestException);
    });

    it('skips validation for fields not in the PATCH body', async () => {
      // Sending a PATCH that only updates partName must not validate formulas
      // (the existing template's stored formulas are unchanged).
      const prisma = buildPrismaStub();
      const svc = buildService(prisma);
      await svc.updatePart('p1', { partName: 'Renamed' } as any, 'tenant');
      expect(prisma.bomPart.update).toHaveBeenCalled();
    });
  });

  describe('addAccessory / updateAccessory', () => {
    it('rejects a non-positive accessory quantity formula', async () => {
      const svc = buildService();
      await expect(
        svc.addAccessory(
          { bomTemplateId: 'tpl-1', materialId: 'm1', quantityFormula: '0' } as any,
          'tenant',
        ),
      ).rejects.toBeInstanceOf(BadRequestException);
    });

    it('accepts a sensible accessory formula', async () => {
      const prisma = buildPrismaStub();
      const svc = buildService(prisma);
      await svc.addAccessory(
        { bomTemplateId: 'tpl-1', materialId: 'm1', quantityFormula: '4' } as any,
        'tenant',
      );
      expect(prisma.bomAccessory.create).toHaveBeenCalled();
    });
  });

  describe('validateTemplate', () => {
    it('returns ok=true when every formula resolves cleanly', async () => {
      const prisma = buildPrismaStub(
        [
          {
            id: 'p1',
            partName: 'Side panel',
            widthFormula: 'W',
            heightFormula: 'H',
            quantityFormula: '2',
            depthFormula: null,
          },
        ],
        [{ id: 'a1', quantityFormula: '4', material: { name: 'Hinge' } }],
      );
      const svc = buildService(prisma);
      const result = await svc.validateTemplate('tpl-1', 'tenant');
      expect(result.ok).toBe(true);
      expect(result.errors).toEqual([]);
    });

    it('lists every offending part with field, formula, and message', async () => {
      const prisma = buildPrismaStub(
        [
          {
            id: 'p1',
            partName: 'Side panel',
            widthFormula: 'XYZ', // unknown identifier
            heightFormula: '0', // resolves to 0
            quantityFormula: '2',
            depthFormula: null,
          },
          {
            id: 'p2',
            partName: 'Back panel',
            widthFormula: 'W - 2 * T',
            heightFormula: 'H',
            quantityFormula: '1',
            depthFormula: null,
          },
        ],
        [],
      );
      const svc = buildService(prisma);
      const result = await svc.validateTemplate('tpl-1', 'tenant');
      expect(result.ok).toBe(false);
      // Two errors on p1, none on p2.
      const onP1 = result.errors.filter((e) => e.partId === 'p1');
      const onP2 = result.errors.filter((e) => e.partId === 'p2');
      expect(onP1.length).toBeGreaterThanOrEqual(2);
      expect(onP2.length).toBe(0);
      expect(onP1.some((e) => e.field === 'widthFormula')).toBe(true);
      expect(onP1.some((e) => e.field === 'heightFormula')).toBe(true);
    });

    it('reports accessory formula errors with accessoryId set', async () => {
      const prisma = buildPrismaStub(
        [],
        [{ id: 'a1', quantityFormula: '0', material: { name: 'Hinge' } }],
      );
      const svc = buildService(prisma);
      const result = await svc.validateTemplate('tpl-1', 'tenant');
      expect(result.ok).toBe(false);
      expect(result.errors[0]).toMatchObject({
        accessoryId: 'a1',
        field: 'quantityFormula',
      });
    });
  });

  describe('importTemplateFromExcel', () => {
    it('creates a BOM template and parts from an Excel buffer', async () => {
      const prisma = {
        productModel: { findFirst: jest.fn().mockResolvedValue({ id: 'm1' }) },
        material: { findMany: jest.fn().mockResolvedValue([{ id: 'mat1', code: 'PANEL-WHITE' }]) },
        bomTemplate: { create: jest.fn().mockResolvedValue({ id: 'tpl-new' }) },
        bomPart: { create: jest.fn().mockResolvedValue({ id: 'p1' }) },
      } as any;
      const svc = buildService(prisma);

      const wb = XLSX.utils.book_new();
      const ws = XLSX.utils.aoa_to_sheet([
        ['partName', 'widthFormula', 'heightFormula', 'quantityFormula', 'materialCode', 'thickness', 'grainDirection', 'partCategory'],
        ['Side', 'W - 2 * T', 'H', '1', 'PANEL-WHITE', 18, 'NONE', 'PANEL'],
      ]);
      XLSX.utils.book_append_sheet(wb, ws, 'Parts');
      const buf = XLSX.write(wb, { type: 'buffer', bookType: 'xlsx' });

      await svc.importTemplateFromExcel({ buffer: buf } as Express.Multer.File, 'tenant', 'm1', 'Imported');

      expect(prisma.bomTemplate.create).toHaveBeenCalledWith(
        expect.objectContaining({ data: expect.objectContaining({ name: 'Imported', modelId: 'm1' }) }),
      );
      expect(prisma.bomPart.create).toHaveBeenCalledWith(
        expect.objectContaining({ data: expect.objectContaining({ partName: 'Side', widthFormula: 'W - 2 * T' }) }),
      );
    });
  });
});
