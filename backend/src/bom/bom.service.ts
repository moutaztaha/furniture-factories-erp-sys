import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { randomUUID } from 'crypto';
import * as XLSX from 'xlsx';
import { PrismaService } from '../prisma/prisma.service';
import { CreateBomAccessoryDto, CreateBomPartDto, UpdateBomAccessoryDto, UpdateBomPartDto } from './bom.dto';
import { evaluateFormula } from './formula-evaluator';
import { FormulaInferenceService, ObservedRow, Dims, Sample } from './formula-inference.service';
import { BomRuleEngineService } from '../bom-rules/bom-rule-engine.service';

const MANUFACTURING_FIELDS = [
  'partCategory', 'grainDirection', 'depthFormula',
  'edgeBandMaterialId', 'edgeBandThickness', 'edgeBandSides',
  'constructionNote', 'constructionMethodId', 'gapTop', 'gapBottom', 'gapLeft', 'gapRight', 'gapBetween',
  'placement', 'displayOrder',
  'partType', 'sourcingStrategy', 'defaultColor', 'fabricationNotes',
  'sheetRuleMaxWidth', 'sheetRuleGroupBelow', 'sheetRuleGroupAbove',
  'laborMinutesPerUnit', 'laborEdgeBandMinutesPerMeter', 'laborAssemblyMinutesPerUnit',
] as const;

type GenerateBomOptions = {
  quantityOverride?: number;
  persistSnapshot?: boolean;
};

@Injectable()
export class BomService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly inference: FormulaInferenceService,
    private readonly ruleEngine: BomRuleEngineService,
  ) {}

  // ─── Construction method formula resolution ─────────────────

  /**
   * When a BOM part is linked to a construction method, formula presets on that
   * method override the part's own formulas. Presets are matched by dimension
   * (WIDTH/HEIGHT/QTY/DEPTH) and prefer a partCategory-specific preset, falling
   * back to a generic preset (no category). If no preset matches, the part's own
   * formula is used.
   */
  private getEffectiveFormulas(part: any): {
    widthFormula: string;
    heightFormula: string;
    quantityFormula: string;
    depthFormula?: string;
  } {
    const fallback = {
      widthFormula: part.widthFormula,
      heightFormula: part.heightFormula,
      quantityFormula: part.quantityFormula,
      depthFormula: part.depthFormula,
    };
    const formulas = part.constructionMethod?.formulas;
    if (!Array.isArray(formulas) || formulas.length === 0) {
      return fallback;
    }
    const findFormula = (dimension: string) => {
      const match =
        formulas.find((f: any) => f.dimension === dimension && f.partCategory === part.partCategory) ||
        formulas.find((f: any) => f.dimension === dimension && !f.partCategory);
      return match?.formula;
    };
    return {
      widthFormula: findFormula('WIDTH') || fallback.widthFormula,
      heightFormula: findFormula('HEIGHT') || fallback.heightFormula,
      quantityFormula: findFormula('QTY') || fallback.quantityFormula,
      depthFormula: findFormula('DEPTH') || fallback.depthFormula,
    };
  }

  // ─── Formula validation ───────────────────────────────────

  /**
   * Reference context used to dry-run formulas during save / validate.
   * The values match what the BOM template editor uses for its "Test with
   * reference dims" button — kept as constants so the reject-on-save behavior
   * and the manual test button see the same numbers.
   */
  private readonly REFERENCE_DIMS = {
    W: 800,
    H: 720,
    D: 600,
    T: 18,
    BACK_T: 3,
    KICK: 80,
    SIDE_T: 18,
    TOP_T: 18,
    BOTTOM_T: 18,
  } as const;

  private buildReferenceContext(): Record<string, any> {
    const dims = this.REFERENCE_DIMS;
    return {
      W: dims.W, width: dims.W, Width: dims.W,
      H: dims.H, height: dims.H, Height: dims.H,
      D: dims.D, depth: dims.D, Depth: dims.D,
      T: dims.T, thickness: dims.T, Thickness: dims.T,
      BACK_T: dims.BACK_T,
      KICK: dims.KICK,
      SIDE_T: dims.SIDE_T,
      TOP_T: dims.TOP_T,
      BOTTOM_T: dims.BOTTOM_T,
      qty: 1,
    };
  }

  /**
   * Run a single formula against the reference context. Returns null when the
   * formula is valid and resolves to a positive (or, for `requirePositive=false`,
   * any finite) number. Returns a string message when invalid.
   */
  private validateSingleFormula(
    formula: string | null | undefined,
    fieldLabel: string,
    requirePositive: boolean,
  ): string | null {
    if (formula == null || String(formula).trim() === '') {
      // Optional formulas (e.g. depthFormula) are allowed to be empty.
      return null;
    }
    let value: number;
    try {
      value = Number(evaluateFormula(formula, this.buildReferenceContext()));
    } catch (err: any) {
      return `${fieldLabel}: ${err?.message || 'failed to evaluate'} ("${formula}")`;
    }
    if (!Number.isFinite(value)) {
      return `${fieldLabel}: formula "${formula}" produced a non-finite value`;
    }
    if (requirePositive && value <= 0) {
      return `${fieldLabel}: formula "${formula}" resolved to ${value} at reference dims — must be positive`;
    }
    return null;
  }

  /**
   * Validate the formulas attached to a CreateBomPartDto / UpdateBomPartDto
   * before persisting. Throws BadRequestException with a structured payload
   * the frontend can render inline next to the offending field.
   */
  private validatePartFormulasOrThrow(
    dto: { widthFormula?: string; heightFormula?: string; quantityFormula?: string; depthFormula?: string | null },
  ) {
    const errors: Array<{ field: string; formula: string; message: string }> = [];
    const checks: Array<[keyof typeof dto, string, boolean]> = [
      ['widthFormula', 'Width formula', true],
      ['heightFormula', 'Height formula', true],
      ['quantityFormula', 'Quantity formula', true],
      ['depthFormula', 'Depth formula', false],
    ];
    for (const [field, label, requirePositive] of checks) {
      const formula = (dto as any)[field];
      if (formula === undefined) continue; // PATCH / partial: only validate sent fields
      const message = this.validateSingleFormula(formula, label, requirePositive);
      if (message) {
        errors.push({ field: String(field), formula: String(formula ?? ''), message });
      }
    }
    if (errors.length) {
      throw new BadRequestException({
        message: 'BOM part formula validation failed',
        errors,
      });
    }
  }

  private validateAccessoryFormulasOrThrow(dto: { quantityFormula?: string }) {
    if (dto.quantityFormula === undefined) return;
    const message = this.validateSingleFormula(dto.quantityFormula, 'Accessory quantity formula', true);
    if (message) {
      throw new BadRequestException({
        message: 'BOM accessory formula validation failed',
        errors: [{ field: 'quantityFormula', formula: dto.quantityFormula ?? '', message }],
      });
    }
  }

  /**
   * Validate every formula on every part + accessory in the saved template.
   * Returns a structured report so the editor can show each offender inline.
   */
  async validateTemplate(templateId: string, tenantId: string) {
    const template = await this.prisma.bomTemplate.findFirst({
      where: { id: templateId, tenantId },
      include: {
        parts: { orderBy: [{ displayOrder: 'asc' }, { createdAt: 'asc' }] },
        accessories: { orderBy: { createdAt: 'asc' } },
      },
    });
    if (!template) throw new NotFoundException('BOM template not found');

    const errors: Array<{
      partId?: string;
      accessoryId?: string;
      partName: string;
      field: string;
      formula: string;
      message: string;
    }> = [];

    for (const part of template.parts) {
      const checks: Array<[string, string | null | undefined, boolean]> = [
        ['widthFormula', part.widthFormula, true],
        ['heightFormula', part.heightFormula, true],
        ['quantityFormula', part.quantityFormula, true],
        ['depthFormula', (part as any).depthFormula, false],
      ];
      for (const [field, formula, requirePositive] of checks) {
        const message = this.validateSingleFormula(formula, field, requirePositive);
        if (message) {
          errors.push({
            partId: part.id,
            partName: part.partName,
            field,
            formula: String(formula ?? ''),
            message,
          });
        }
      }
    }

    for (const acc of template.accessories) {
      const message = this.validateSingleFormula(acc.quantityFormula, 'quantityFormula', true);
      if (message) {
        errors.push({
          accessoryId: acc.id,
          partName: (acc as any).material?.name || 'Accessory',
          field: 'quantityFormula',
          formula: acc.quantityFormula ?? '',
          message,
        });
      }
    }

    return { ok: errors.length === 0, errors };
  }

  // ─── Templates ────────────────────────────────────────────

  async listTemplates(tenantId: string, modelId?: string) {
    return this.prisma.bomTemplate.findMany({
      where: { tenantId, isArchived: false, ...(modelId ? { modelId } : {}) },
      include: {
        model: true,
        parts: {
          include: { conditions: true, material: true, edgeBandMaterial: true, constructionMethod: true },
          orderBy: [{ displayOrder: 'asc' }, { createdAt: 'asc' }],
        },
        accessories: {
          include: { material: true },
          orderBy: { createdAt: 'asc' },
        },
      },
      orderBy: { createdAt: 'desc' },
    });
  }

  async createTemplate(dto: { modelId: string; name: string }, tenantId: string) {
    const model = await this.prisma.productModel.findFirst({ where: { id: dto.modelId, tenantId } });
    if (!model) throw new NotFoundException('Model not found');
    // Generate the uuid client-side so familyId can equal id on creation.
    const id = require('crypto').randomUUID();
    return this.prisma.bomTemplate.create({
      data: {
        id,
        tenantId,
        modelId: dto.modelId,
        name: dto.name,
        familyId: id,
      },
    });
  }

  /**
   * Returns the id of an editable (non-archived) template row. When the
   * requested template is already referenced by a ConfiguredItem or a
   * PreCalculatedOrderItem, a new version is cloned (same familyId,
   * version+1) and the old row is archived.
   */
  private async ensureEditableTemplate(templateId: string, tenantId: string): Promise<string> {
    const current = await this.prisma.bomTemplate.findFirst({
      where: { id: templateId, tenantId },
      include: { parts: { include: { conditions: true } }, accessories: true },
    });
    if (!current) throw new NotFoundException('BOM template not found');

    // Is this version already used anywhere?
    const [ciRef, pcoRef] = await Promise.all([
      this.prisma.configuredItem.count({ where: { tenantId, bomTemplateVersionId: templateId } }),
      this.prisma.preCalculatedOrderItem.count({ where: { tenantId, bomTemplateVersionId: templateId } }),
    ]);
    if (ciRef === 0 && pcoRef === 0 && !current.isArchived) {
      return current.id;
    }
    if (current.isArchived) {
      throw new BadRequestException('Cannot edit an archived template version');
    }

    // Clone: new template row, then clone parts + accessories.
    const cloned = await this.prisma.bomTemplate.create({
      data: {
        tenantId,
        modelId: current.modelId,
        name: current.name,
        isActive: current.isActive,
        version: current.version + 1,
        familyId: current.familyId,
        previousVersionId: current.id,
        sourceSystem: current.sourceSystem,
        sourceSignature: current.sourceSignature,
        referenceDims: current.referenceDims as any,
        parameterizationStatus: current.parameterizationStatus,
        samples: current.samples as any,
      },
    });
    for (const p of current.parts) {
      const newPart = await this.prisma.bomPart.create({
        data: {
          tenantId,
          bomTemplateId: cloned.id,
          partName: p.partName,
          materialId: p.materialId ?? undefined,
          widthFormula: p.widthFormula,
          heightFormula: p.heightFormula,
          quantityFormula: p.quantityFormula,
          thickness: p.thickness ?? undefined,
          edgeBand: p.edgeBand ?? undefined,
          notes: p.notes ?? undefined,
          partCategory: p.partCategory ?? undefined,
          grainDirection: p.grainDirection ?? undefined,
          depthFormula: p.depthFormula ?? undefined,
          edgeBandMaterialId: p.edgeBandMaterialId ?? undefined,
          edgeBandThickness: p.edgeBandThickness ?? undefined,
          edgeBandSides: p.edgeBandSides ?? undefined,
          constructionNote: p.constructionNote ?? undefined,
          constructionMethodId: p.constructionMethodId ?? undefined,
          gapTop: p.gapTop ?? undefined,
          gapBottom: p.gapBottom ?? undefined,
          gapLeft: p.gapLeft ?? undefined,
          gapRight: p.gapRight ?? undefined,
          gapBetween: p.gapBetween ?? undefined,
          placement: p.placement ?? undefined,
          displayOrder: p.displayOrder,
          partType: p.partType ?? undefined,
          sourcingStrategy: p.sourcingStrategy ?? undefined,
          defaultColor: p.defaultColor ?? undefined,
          fabricationNotes: p.fabricationNotes ?? undefined,
          sheetRuleMaxWidth: p.sheetRuleMaxWidth ?? undefined,
          sheetRuleGroupBelow: p.sheetRuleGroupBelow ?? undefined,
          sheetRuleGroupAbove: p.sheetRuleGroupAbove ?? undefined,
          laborMinutesPerUnit: p.laborMinutesPerUnit ?? undefined,
          laborEdgeBandMinutesPerMeter: p.laborEdgeBandMinutesPerMeter ?? undefined,
          laborAssemblyMinutesPerUnit: p.laborAssemblyMinutesPerUnit ?? undefined,
          formulaOrigin: p.formulaOrigin ?? undefined,
          formulaConfidence: p.formulaConfidence ?? undefined,
          inferredSamples: p.inferredSamples as any,
          bomTemplateVersionId: cloned.id,
        },
      });
      for (const c of p.conditions) {
        await this.prisma.bomCondition.create({
          data: {
            tenantId,
            bomPartId: newPart.id,
            conditionJson: c.conditionJson as any,
            action: c.action,
          },
        });
      }
    }
    for (const a of current.accessories) {
      await this.prisma.bomAccessory.create({
        data: {
          tenantId,
          bomTemplateId: cloned.id,
          materialId: a.materialId,
          quantityFormula: a.quantityFormula,
          notes: a.notes ?? undefined,
          conditionKey: a.conditionKey ?? undefined,
          conditionValue: a.conditionValue ?? undefined,
        },
      });
    }

    // Archive the old version.
    await this.prisma.bomTemplate.update({ where: { id: current.id }, data: { isArchived: true } });
    return cloned.id;
  }

  async deleteTemplate(id: string, tenantId: string) {
    const template = await this.prisma.bomTemplate.findFirst({ where: { id, tenantId } });
    if (!template) throw new NotFoundException('BOM template not found');
    const [ciRef, pcoRef] = await Promise.all([
      this.prisma.configuredItem.count({ where: { tenantId, bomTemplateVersionId: id } }),
      this.prisma.preCalculatedOrderItem.count({ where: { tenantId, bomTemplateVersionId: id } }),
    ]);
    if (ciRef > 0 || pcoRef > 0) {
      await this.prisma.bomTemplate.update({
        where: { id },
        data: { isArchived: true, isActive: false },
      });
      return { deleted: false, archived: true };
    }
    const parts = await this.prisma.bomPart.findMany({ where: { bomTemplateId: id } });
    for (const part of parts) {
      await this.prisma.bomCondition.deleteMany({ where: { bomPartId: part.id } });
    }
    await this.prisma.bomPart.deleteMany({ where: { bomTemplateId: id } });
    await this.prisma.bomAccessory.deleteMany({ where: { bomTemplateId: id } });
    await this.prisma.bomTemplate.delete({ where: { id } });
    return { deleted: true };
  }

  async updateTemplate(id: string, dto: { name?: string; isActive?: boolean }, tenantId: string) {
    const template = await this.prisma.bomTemplate.findFirst({ where: { id, tenantId } });
    if (!template) throw new NotFoundException('BOM template not found');
    const data: Record<string, any> = {};
    if (dto.name !== undefined) data.name = dto.name;
    if (dto.isActive !== undefined) data.isActive = dto.isActive;
    return this.prisma.bomTemplate.update({ where: { id }, data });
  }

  async duplicateTemplate(id: string, tenantId: string) {
    const template = await this.prisma.bomTemplate.findFirst({
      where: { id, tenantId },
      include: {
        parts: { include: { conditions: true } },
        accessories: true,
      },
    });
    if (!template) throw new NotFoundException('BOM template not found');

    const newId = require('crypto').randomUUID();
    const cloned = await this.prisma.bomTemplate.create({
      data: {
        id: newId,
        tenantId,
        modelId: template.modelId,
        name: `Copy of ${template.name}`,
        familyId: newId,
        referenceDims: template.referenceDims as any || undefined,
      },
    });

    // Clone parts
    for (const part of template.parts) {
      const newPartId = require('crypto').randomUUID();
      await this.prisma.bomPart.create({
        data: {
          id: newPartId,
          bomTemplateId: newId,
          tenantId,
          partName: part.partName,
          materialId: part.materialId,
          widthFormula: part.widthFormula,
          heightFormula: part.heightFormula,
          quantityFormula: part.quantityFormula,
          thickness: part.thickness,
          edgeBand: part.edgeBand,
          notes: part.notes,
          partCategory: part.partCategory,
          grainDirection: part.grainDirection,
          depthFormula: part.depthFormula,
          edgeBandMaterialId: part.edgeBandMaterialId,
          edgeBandThickness: part.edgeBandThickness,
          edgeBandSides: part.edgeBandSides,
          constructionNote: part.constructionNote,
          constructionMethodId: part.constructionMethodId,
          gapTop: part.gapTop,
          gapBottom: part.gapBottom,
          gapLeft: part.gapLeft,
          gapRight: part.gapRight,
          gapBetween: part.gapBetween,
          placement: part.placement,
          displayOrder: part.displayOrder,
          partType: part.partType,
          sourcingStrategy: part.sourcingStrategy,
          defaultColor: part.defaultColor,
          fabricationNotes: part.fabricationNotes,
          sheetRuleMaxWidth: part.sheetRuleMaxWidth,
          sheetRuleGroupBelow: part.sheetRuleGroupBelow,
          sheetRuleGroupAbove: part.sheetRuleGroupAbove,
          laborMinutesPerUnit: part.laborMinutesPerUnit,
          laborEdgeBandMinutesPerMeter: part.laborEdgeBandMinutesPerMeter,
          laborAssemblyMinutesPerUnit: part.laborAssemblyMinutesPerUnit,
        },
      });
      // Clone conditions
      for (const cond of part.conditions || []) {
        await this.prisma.bomCondition.create({
          data: {
            bomPartId: newPartId,
            conditionJson: cond.conditionJson as any,
            action: cond.action,
          },
        });
      }
    }

    // Clone accessories
    for (const acc of template.accessories) {
      await this.prisma.bomAccessory.create({
        data: {
          bomTemplateId: newId,
          tenantId,
          materialId: acc.materialId,
          quantityFormula: acc.quantityFormula,
          notes: acc.notes,
          conditionKey: acc.conditionKey,
          conditionValue: acc.conditionValue,
        },
      });
    }

    return cloned;
  }

  // ─── Parts ────────────────────────────────────────────────

  async addPart(dto: CreateBomPartDto, tenantId: string) {
    this.validatePartFormulasOrThrow(dto);
    const template = await this.prisma.bomTemplate.findFirst({
      where: { id: dto.bomTemplateId, tenantId },
    });
    if (!template) throw new NotFoundException('BOM template not found');

    // Fork a new version if this template is already used by any posted work.
    const writableTemplateId = await this.ensureEditableTemplate(dto.bomTemplateId, tenantId);

    const mfgData: Record<string, any> = {};
    for (const field of MANUFACTURING_FIELDS) {
      if ((dto as any)[field] !== undefined) {
        mfgData[field] = (dto as any)[field];
      }
    }

    return this.prisma.bomPart.create({
      data: {
        tenantId,
        bomTemplateId: writableTemplateId,
        partName: dto.partName,
        materialId: dto.materialId,
        widthFormula: dto.widthFormula,
        heightFormula: dto.heightFormula,
        quantityFormula: dto.quantityFormula,
        thickness: dto.thickness,
        edgeBand: dto.edgeBand,
        notes: dto.notes,
        bomTemplateVersionId: writableTemplateId,
        ...mfgData,
        conditions: dto.conditions?.length
          ? {
              create: dto.conditions.map((condition) => ({
                tenantId,
                conditionJson: condition.conditionJson,
                action: condition.action ?? 'INCLUDE',
              })),
            }
          : undefined,
      },
      include: { conditions: true, material: true, edgeBandMaterial: true },
    });
  }

  async updatePart(id: string, dto: UpdateBomPartDto, tenantId: string) {
    this.validatePartFormulasOrThrow(dto);
    const part = await this.prisma.bomPart.findFirst({ where: { id, tenantId } });
    if (!part) throw new NotFoundException('BOM part not found');

    const writableTemplateId = await this.ensureEditableTemplate(part.bomTemplateId, tenantId);
    let targetPartId = id;
    if (writableTemplateId !== part.bomTemplateId) {
      const clonedPart = await this.prisma.bomPart.findFirst({
        where: {
          tenantId,
          bomTemplateId: writableTemplateId,
          partName: part.partName,
          displayOrder: part.displayOrder,
        },
        orderBy: { createdAt: 'desc' },
      });
      if (!clonedPart) {
        throw new NotFoundException('Editable BOM part version not found');
      }
      targetPartId = clonedPart.id;
    }

    const data: Record<string, any> = {};
    const allFields = [
      'partName', 'materialId', 'widthFormula', 'heightFormula', 'quantityFormula',
      'thickness', 'edgeBand', 'notes', ...MANUFACTURING_FIELDS,
    ];
    for (const field of allFields) {
      if ((dto as any)[field] !== undefined) {
        data[field] = (dto as any)[field];
      }
    }

    return this.prisma.bomPart.update({
      where: { id: targetPartId },
      data: {
        ...data,
        ...(dto.conditions !== undefined
          ? {
              conditions: {
                deleteMany: {},
                create: dto.conditions.map((condition) => ({
                  tenantId,
                  conditionJson: condition.conditionJson,
                  action: condition.action ?? 'INCLUDE',
                })),
              },
            }
          : {}),
      },
      include: { conditions: true, material: true, edgeBandMaterial: true },
    });
  }

  async deletePart(id: string, tenantId: string) {
    const part = await this.prisma.bomPart.findFirst({ where: { id, tenantId } });
    if (!part) throw new NotFoundException('BOM part not found');
    const writableTemplateId = await this.ensureEditableTemplate(part.bomTemplateId, tenantId);
    let targetPartId = id;
    if (writableTemplateId !== part.bomTemplateId) {
      const clonedPart = await this.prisma.bomPart.findFirst({
        where: {
          tenantId,
          bomTemplateId: writableTemplateId,
          partName: part.partName,
          displayOrder: part.displayOrder,
        },
        orderBy: { createdAt: 'desc' },
      });
      if (!clonedPart) {
        throw new NotFoundException('Editable BOM part version not found');
      }
      targetPartId = clonedPart.id;
    }
    await this.prisma.bomCondition.deleteMany({ where: { bomPartId: targetPartId } });
    await this.prisma.bomPart.delete({ where: { id: targetPartId } });
    return { deleted: true, bomTemplateId: writableTemplateId };
  }

  // ─── Accessories ──────────────────────────────────────────

  async addAccessory(dto: CreateBomAccessoryDto, tenantId: string) {
    this.validateAccessoryFormulasOrThrow(dto);
    const template = await this.prisma.bomTemplate.findFirst({
      where: { id: dto.bomTemplateId, tenantId },
    });
    if (!template) throw new NotFoundException('BOM template not found');
    const writableTemplateId = await this.ensureEditableTemplate(dto.bomTemplateId, tenantId);

    return this.prisma.bomAccessory.create({
      data: {
        tenantId,
        bomTemplateId: writableTemplateId,
        materialId: dto.materialId,
        quantityFormula: dto.quantityFormula || '1',
        notes: dto.notes,
        conditionKey: dto.conditionKey,
        conditionValue: dto.conditionValue,
      },
      include: { material: true },
    });
  }

  async updateAccessory(id: string, dto: UpdateBomAccessoryDto, tenantId: string) {
    this.validateAccessoryFormulasOrThrow(dto);
    const acc = await this.prisma.bomAccessory.findFirst({ where: { id, tenantId } });
    if (!acc) throw new NotFoundException('BOM accessory not found');
    const writableTemplateId = await this.ensureEditableTemplate(acc.bomTemplateId, tenantId);
    let targetAccessoryId = id;
    if (writableTemplateId !== acc.bomTemplateId) {
      const clonedAccessory = await this.prisma.bomAccessory.findFirst({
        where: {
          tenantId,
          bomTemplateId: writableTemplateId,
          materialId: acc.materialId,
          quantityFormula: acc.quantityFormula,
        },
        orderBy: { createdAt: 'desc' },
      });
      if (!clonedAccessory) {
        throw new NotFoundException('Editable BOM accessory version not found');
      }
      targetAccessoryId = clonedAccessory.id;
    }

    const data: Record<string, any> = {};
    for (const field of ['materialId', 'quantityFormula', 'notes', 'conditionKey', 'conditionValue']) {
      if ((dto as any)[field] !== undefined) data[field] = (dto as any)[field];
    }

    return this.prisma.bomAccessory.update({
      where: { id: targetAccessoryId },
      data,
      include: { material: true },
    });
  }

  async deleteAccessory(id: string, tenantId: string) {
    const acc = await this.prisma.bomAccessory.findFirst({ where: { id, tenantId } });
    if (!acc) throw new NotFoundException('BOM accessory not found');
    const writableTemplateId = await this.ensureEditableTemplate(acc.bomTemplateId, tenantId);
    let targetAccessoryId = id;
    if (writableTemplateId !== acc.bomTemplateId) {
      const clonedAccessory = await this.prisma.bomAccessory.findFirst({
        where: {
          tenantId,
          bomTemplateId: writableTemplateId,
          materialId: acc.materialId,
          quantityFormula: acc.quantityFormula,
        },
        orderBy: { createdAt: 'desc' },
      });
      if (!clonedAccessory) {
        throw new NotFoundException('Editable BOM accessory version not found');
      }
      targetAccessoryId = clonedAccessory.id;
    }
    await this.prisma.bomAccessory.delete({ where: { id: targetAccessoryId } });
    return { deleted: true, bomTemplateId: writableTemplateId };
  }

  /**
   * Blocks updates/deletes that would silently rewrite a template version
   * already referenced by posted work. Users should add a new part/accessory
   * instead, which forks the template into a new version automatically.
   */
  private async guardEditableTemplate(templateId: string, tenantId: string) {
    const [ciRef, pcoRef] = await Promise.all([
      this.prisma.configuredItem.count({ where: { tenantId, bomTemplateVersionId: templateId } }),
      this.prisma.preCalculatedOrderItem.count({ where: { tenantId, bomTemplateVersionId: templateId } }),
    ]);
    if (ciRef > 0 || pcoRef > 0) {
      throw new BadRequestException(
        'This template version is already used on posted orders or quotes. Create a new version by adding a new part or accessory; edits on used versions are blocked to preserve cost history.',
      );
    }
  }

  // ─── BOM Generation ───────────────────────────────────────

  /**
   * Preview a BOM template at custom dimensions without needing a ConfiguredItem.
   * Used by the frontend "Preview Full BOM" panel.
   */
  async previewTemplate(
    templateId: string,
    dims: { W: number; H: number; D: number; T?: number; BACK_T?: number; KICK?: number },
    tenantId: string,
  ) {
    const template = await this.prisma.bomTemplate.findFirst({
      where: { id: templateId, tenantId },
      include: {
        parts: {
          include: { conditions: true, material: true, edgeBandMaterial: true, constructionMethod: { include: { formulas: true } } },
          orderBy: [{ displayOrder: 'asc' }, { createdAt: 'asc' }],
        },
        accessories: {
          include: { material: true },
          orderBy: { createdAt: 'asc' },
        },
      },
    });
    if (!template) throw new NotFoundException('BOM template not found');

    const partThicks = this.extractPartThicknesses(template.parts);
    const context: Record<string, any> = {
      W: dims.W, width: dims.W,
      H: dims.H, height: dims.H,
      D: dims.D, depth: dims.D,
      T: dims.T ?? 18,
      BACK_T: dims.BACK_T ?? 3,
      KICK: dims.KICK ?? 80,
      ...partThicks,
      qty: 1,
    };

    const rows = template.parts
      .filter((part: any) => this.isPartIncluded(part.conditions, context))
      .map((part: any) => {
        const effective = this.getEffectiveFormulas(part);
        let width = Number(evaluateFormula(effective.widthFormula, context));
        let height = Number(evaluateFormula(effective.heightFormula, context));
        const quantity = Number(evaluateFormula(effective.quantityFormula, context)) || 1;
        const depth = effective.depthFormula ? Number(evaluateFormula(effective.depthFormula, context)) : undefined;

        // Apply construction rules
        if (part.constructionNote === 'sides_over_bottom' || part.constructionNote === 'sides_over_top_bottom') {
          if (part.partCategory === 'PANEL' && part.partName.toLowerCase().includes('bottom')) {
            width -= 2 * (part.thickness || 18);
          }
          if (part.constructionNote === 'sides_over_top_bottom' && part.partName.toLowerCase().includes('top')) {
            width -= 2 * (part.thickness || 18);
          }
        }
        if (part.constructionNote === 'top_bottom_over_sides') {
          if (part.partCategory === 'PANEL' && (part.partName.toLowerCase().includes('side') || part.partName.toLowerCase().includes('partition'))) {
            height -= 2 * (part.thickness || 18);
          }
        }

        // Apply clearance gaps
        const gl = part.gapLeft || 0, gr = part.gapRight || 0;
        const gt = part.gapTop || 0, gb = part.gapBottom || 0;
        if (part.partCategory === 'DOOR' || part.partCategory === 'DRAWER_FRONT') {
          width -= (gl + gr);
          height -= (gt + gb);
        }

        width = Math.max(0, width);
        height = Math.max(0, height);

        return {
          partName: part.partName,
          partCategory: part.partCategory || 'PANEL',
          width: Math.round(width),
          height: Math.round(height),
          depth: depth ? Math.round(depth) : undefined,
          quantity,
          thickness: part.thickness,
          grainDirection: part.grainDirection || 'NONE',
          edgeBandSides: part.edgeBandSides || '',
          edgeBandThickness: part.edgeBandThickness || 0,
          materialId: part.materialId,
          material: part.material,
          edgeBandMaterialId: part.edgeBandMaterialId,
          edgeBandMaterial: part.edgeBandMaterial,
          partType: part.partType || 'WOOD',
          sourcingStrategy: part.sourcingStrategy || 'FABRICATE_ONLY',
          area: width > 0 && height > 0 ? Number(((width * height * quantity) / 1000000).toFixed(4)) : 0,
        };
      })
      .filter((row: any) => row.quantity > 0);

    // Add accessories
    const accessories = template.accessories
      .filter((acc: any) => {
        if (!acc.conditionKey) return true;
        return context[acc.conditionKey] === acc.conditionValue || String(context[acc.conditionKey]) === acc.conditionValue;
      })
      .map((acc: any) => ({
        partName: acc.material?.name || 'Accessory',
        partCategory: 'ACCESSORY',
        width: 0,
        height: 0,
        quantity: Number(evaluateFormula(acc.quantityFormula, context)) || 1,
        thickness: 0,
        grainDirection: 'NONE',
        edgeBandSides: '',
        edgeBandThickness: 0,
        materialId: acc.materialId,
        material: acc.material,
        partType: 'ACCESSORY',
        sourcingStrategy: 'STOCK_ONLY',
        area: 0,
        isAccessory: true,
      }));

    return [...rows, ...accessories];
  }

  async generateBOM(configuredItemId: string, tenantId: string, options: GenerateBomOptions = {}) {
    const configuredItem = await this.prisma.configuredItem.findFirst({
      where: { id: configuredItemId, tenantId },
      include: { model: true },
    });
    if (!configuredItem) throw new NotFoundException('Configured item not found');

    // Honour the pinned template version so posted orders never silently shift
    // to a newer BOM revision. Falls back to the current active template for
    // pre-pinning history or unposted items.
    const templateInclude = {
      parts: {
        include: { conditions: true, material: true, edgeBandMaterial: true, constructionMethod: { include: { formulas: true } } },
        orderBy: [{ displayOrder: 'asc' }, { createdAt: 'asc' }],
      },
      accessories: {
        include: { material: true },
        orderBy: { createdAt: 'asc' },
      },
    } as const;

    let template: any = null;
    if (configuredItem.bomTemplateVersionId) {
      template = await this.prisma.bomTemplate.findFirst({
        where: { id: configuredItem.bomTemplateVersionId, tenantId },
        include: templateInclude as any,
      });
    }
    if (!template) {
      template = await this.prisma.bomTemplate.findFirst({
        where: { tenantId, modelId: configuredItem.modelId, isActive: true, isArchived: false },
        include: templateInclude as any,
        orderBy: { createdAt: 'asc' },
      });
    }
    if (!template) return [];

    const parameters = (configuredItem.parametersJson as Record<string, any>) || {};
    const itemOptions = (configuredItem.optionsJson as Record<string, any>) || {};
    const contextQty = options.quantityOverride ?? configuredItem.quantity;

    // Start from template reference dims (or sensible defaults) so formulas that
    // reference T/BACK_T/KICK work even when the configured item only overrides
    // W/H/D. Parameters always win over defaults.
    const refDims = (template.referenceDims as Record<string, number>) || {};
    const context: Record<string, any> = {
      W: refDims.W ?? 800, width: refDims.W ?? 800, Width: refDims.W ?? 800,
      H: refDims.H ?? 720, height: refDims.H ?? 720, Height: refDims.H ?? 720,
      D: refDims.D ?? 560, depth: refDims.D ?? 560, Depth: refDims.D ?? 560,
      T: refDims.T ?? 18, thickness: refDims.T ?? 18, Thickness: refDims.T ?? 18,
      BACK_T: refDims.BACK_T ?? 3,
      KICK: refDims.KICK ?? 80,
      qty: contextQty,
      ...parameters,
      ...itemOptions,
    };
    const woodMaterialOverrides = (itemOptions._woodMaterialOverrides as Record<string, string>) || {};
    const edgeBandOverrides = (itemOptions._edgeBandOverrides as Record<string, string>) || {};
    const metalColorOverrides = (itemOptions._metalColorOverrides as Record<string, string>) || {};
    const overrideMaterialIds = [
      ...Object.values(woodMaterialOverrides),
      ...Object.values(edgeBandOverrides),
    ].filter(Boolean);
    const overrideMaterials = overrideMaterialIds.length
      ? await this.prisma.material.findMany({ where: { tenantId, id: { in: overrideMaterialIds } } })
      : [];
    const overrideMaterialMap = new Map(overrideMaterials.map((material) => [material.id, material]));

    // ── Generate panel parts ────────────────────────────────
    // BOM-rules substitutions recorded when the PCO was posted.
    // Source: configuredItem.optionsJson._substitutions = [{ bomPartId, reason, chosenLayers?, chosenSheetSizeId? }, ...]
    // Same shape used in cutting.service.generateCuttingParts so we keep behaviour symmetric.
    const substitutionsArr: any[] = Array.isArray(itemOptions._substitutions) ? itemOptions._substitutions : [];
    const subByPart = new Map<string, any>();
    for (const s of substitutionsArr) if (s?.bomPartId) subByPart.set(s.bomPartId, s);
    const substitutionOverrideMaterialIds = substitutionsArr
      .flatMap((s: any) => Array.isArray(s?.chosenLayers) ? s.chosenLayers.map((l: any) => l?.materialId) : [])
      .filter(Boolean) as string[];
    const substitutionMaterials = substitutionOverrideMaterialIds.length
      ? await this.prisma.material.findMany({ where: { tenantId, id: { in: substitutionOverrideMaterialIds } } })
      : [];
    for (const m of substitutionMaterials) overrideMaterialMap.set(m.id, m);

    const partThicks = this.extractPartThicknesses(template.parts, overrideMaterialMap, woodMaterialOverrides);
    Object.assign(context, partThicks);

    const rows = template.parts
      .filter((part: any) => this.isPartIncluded(part.conditions, context))
      .map((part: any) => {
        const effective = this.getEffectiveFormulas(part);
        let width = Number(evaluateFormula(effective.widthFormula, context));
        let height = Number(evaluateFormula(effective.heightFormula, context));
        const formulaQuantity = Number(evaluateFormula(effective.quantityFormula, context));
        const quantity = this.formulaUsesQty(effective.quantityFormula) ? formulaQuantity : formulaQuantity * contextQty;
        const depth = effective.depthFormula ? Number(evaluateFormula(effective.depthFormula, context)) : undefined;
        const isWood = !part.partType || part.partType === 'WOOD';
        const materialOverrideId = isWood && part.materialId ? woodMaterialOverrides[part.materialId] : undefined;
        const edgeBandOverrideId = isWood && part.edgeBandMaterialId ? edgeBandOverrides[part.edgeBandMaterialId] : undefined;
        const materialId = materialOverrideId || part.materialId;
        const edgeBandMaterialId = edgeBandOverrideId || part.edgeBandMaterialId;
        const material = materialOverrideId ? overrideMaterialMap.get(materialOverrideId) || part.material : part.material;
        const edgeBandMaterial = edgeBandOverrideId ? overrideMaterialMap.get(edgeBandOverrideId) || part.edgeBandMaterial : part.edgeBandMaterial;
        const selectedColor = metalColorOverrides[part.id] || part.defaultColor;

        if (width < 0 || height < 0 || quantity < 0) {
          throw new BadRequestException(`Negative BOM result for part ${part.partName}`);
        }

        // ── Apply construction rules ──────────────────────
        if (part.constructionNote === 'sides_over_bottom' || part.constructionNote === 'sides_over_top_bottom') {
          // Side panels are full height; top/bottom panels deduct 2× side thickness
          if (part.partCategory === 'PANEL' && part.partName.toLowerCase().includes('bottom')) {
            width -= 2 * (part.thickness || 18);
          }
          if (part.constructionNote === 'sides_over_top_bottom' && part.partName.toLowerCase().includes('top')) {
            width -= 2 * (part.thickness || 18);
          }
        }
        if (part.constructionNote === 'top_bottom_over_sides') {
          // Top/bottom are full width; sides deduct 2× panel thickness
          if (part.partCategory === 'PANEL' && (part.partName.toLowerCase().includes('side') || part.partName.toLowerCase().includes('partition'))) {
            height -= 2 * (part.thickness || 18);
          }
        }

        // ── Apply clearance gaps ──────────────────────────
        const gl = part.gapLeft || 0;
        const gr = part.gapRight || 0;
        const gt = part.gapTop || 0;
        const gb = part.gapBottom || 0;
        if (part.partCategory === 'DOOR' || part.partCategory === 'DRAWER_FRONT') {
          width -= (gl + gr);
          height -= (gt + gb);
        }

        // Ensure positive dimensions
        width = Math.max(0, width);
        height = Math.max(0, height);

        return {
          partName: part.partName,
          width,
          height,
          depth,
          quantity,
          thickness: part.thickness,
          edgeBand: part.edgeBand,
          notes: part.notes,
          materialId,
          material,
          // Manufacturing details for cutting
          bomPartId: part.id,
          partCategory: part.partCategory,
          grainDirection: part.grainDirection || 'NONE',
          edgeBandMaterialId,
          edgeBandMaterial,
          edgeBandThickness: part.edgeBandThickness,
          edgeBandSides: part.edgeBandSides,
          constructionNote: part.constructionNote,
          placement: part.placement,
          gapLeft: gl, gapRight: gr, gapTop: gt, gapBottom: gb, gapBetween: part.gapBetween || 0,
          partType: part.partType || 'WOOD',
          sourcingStrategy: part.sourcingStrategy || 'FABRICATE_ONLY',
          defaultColor: selectedColor,
          fabricationNotes: part.fabricationNotes,
          sheetRuleMaxWidth: part.sheetRuleMaxWidth,
          sheetRuleGroupBelow: part.sheetRuleGroupBelow,
          sheetRuleGroupAbove: part.sheetRuleGroupAbove,
        };
      })
      .filter((row: any) => row.quantity > 0);

    // ── Expand BOM-rules substitutions ───────────────────
    // THICKNESS → emit one row per chosen layer, each with its own materialId/thickness.
    // SHEET_FIT → keep row, tag chosenSheetSizeId so downstream nesting can honour it.
    const expandedRows: any[] = [];
    for (const row of rows as any[]) {
      const sub = row.bomPartId ? subByPart.get(row.bomPartId) : undefined;
      if (sub?.reason === 'THICKNESS' && Array.isArray(sub.chosenLayers) && sub.chosenLayers.length) {
        for (const layer of sub.chosenLayers) {
          expandedRows.push({
            ...row,
            materialId: layer.materialId,
            material: overrideMaterialMap.get(layer.materialId) || row.material,
            thickness: layer.thickness ?? row.thickness,
            substitutionReason: 'THICKNESS',
            layerOfBomPartId: row.bomPartId,
          });
        }
      } else if (sub?.reason === 'SHEET_FIT') {
        expandedRows.push({
          ...row,
          substitutionReason: 'SHEET_FIT',
          chosenSheetSizeId: sub.chosenSheetSizeId,
        });
      } else {
        expandedRows.push(row);
      }
    }

    // ── Generate accessories ─────────────────────────────
    const accessories = template.accessories
      .filter((acc: any) => {
        if (!acc.conditionKey) return true;
        const expected = acc.conditionValue === 'true' ? true : acc.conditionValue === 'false' ? false : acc.conditionValue;
        return context[acc.conditionKey] === expected;
      })
      .map((acc: any) => {
        const formulaQuantity = Number(evaluateFormula(acc.quantityFormula, context));
        const qty = this.formulaUsesQty(acc.quantityFormula) ? formulaQuantity : formulaQuantity * contextQty;
        return {
          partName: acc.material?.name || 'Accessory',
          materialId: acc.materialId,
          material: acc.material,
          quantity: qty,
          isAccessory: true,
          notes: acc.notes,
          width: 0, height: 0, thickness: 0,
        };
      })
      .filter((a: any) => a.quantity > 0);

    const allRows = [...expandedRows, ...accessories];

    // ── Apply tenant BOM rules (substitutions, markups, multipliers, constraints, auto-includes)
    try {
      const { rows: ruledRows } = await this.ruleEngine.evaluate(tenantId, allRows, context);
      if (options.persistSnapshot !== false) {
        await this.prisma.configuredItem.update({
          where: { id: configuredItem.id },
          data: { bomSnapshotJson: ruledRows },
        });
      }
      return ruledRows;
    } catch (err) {
      // Rule engine must never break core BOM generation.
      if (options.persistSnapshot !== false) {
        await this.prisma.configuredItem.update({
          where: { id: configuredItem.id },
          data: { bomSnapshotJson: allRows },
        });
      }
      return allRows;
    }
  }

  // ─── Cost Report ──────────────────────────────────────────

  async generateCostReport(orderId: string, tenantId: string) {
    const configuredItems = await this.prisma.configuredItem.findMany({
      where: { orderId, tenantId },
      include: { model: true },
    });

    const report: Array<{
      configuredItemCode: string;
      modelName: string;
      quantity: number;
      materials: Array<{
        materialId: string;
        materialName: string;
        materialCode: string;
        category: string;
        required: number;
        unit: string;
        unitCost: number;
        lineCost: number;
      }>;
      totalCost: number;
    }> = [];

    for (const item of configuredItems) {
      const bom = await this.generateBOM(item.id, tenantId);
      const materialCosts: Record<string, any> = {};

      for (const _row of bom) {
        const row = _row as any;
        if (!row.materialId) continue;
        const key = row.materialId;
        if (!materialCosts[key]) {
          materialCosts[key] = {
            materialId: row.materialId,
            materialName: row.material?.name || '?',
            materialCode: row.material?.code || '?',
            category: row.isAccessory ? 'ACCESSORY' : 'PANEL',
            required: 0,
            unit: row.material?.unit || 'pcs',
            unitCost: row.material?.currentCost || row.material?.defaultCost || 0,
            lineCost: 0,
          };
        }
        materialCosts[key].required += row.quantity;
        materialCosts[key].lineCost = materialCosts[key].required * materialCosts[key].unitCost;

        // Edge banding cost
        if (row.edgeBandMaterialId && row.edgeBandMaterial) {
          const ebKey = row.edgeBandMaterialId;
          if (!materialCosts[ebKey]) {
            materialCosts[ebKey] = {
              materialId: ebKey,
              materialName: row.edgeBandMaterial.name,
              materialCode: row.edgeBandMaterial.code,
              category: 'EDGE_BAND',
              required: 0,
              unit: row.edgeBandMaterial.unit || 'm',
              unitCost: row.edgeBandMaterial.currentCost || 0,
              lineCost: 0,
            };
          }
          // Calculate linear meters of edge band
          const ebSides = row.edgeBandSides || '';
          let linearMM = 0;
          if (ebSides.includes('L') || ebSides === 'ALL') linearMM += 2 * row.width;
          if (ebSides.includes('W') || ebSides === 'ALL') linearMM += 2 * row.height;
          if (ebSides === 'L1') linearMM += row.width;
          if (ebSides === 'L1W') linearMM += row.width + 2 * row.height;
          materialCosts[ebKey].required += (linearMM / 1000) * row.quantity;
          materialCosts[ebKey].lineCost = materialCosts[ebKey].required * materialCosts[ebKey].unitCost;
        }
      }

      const materials = Object.values(materialCosts);
      report.push({
        configuredItemCode: item.generatedCode,
        modelName: item.model.name,
        quantity: item.quantity,
        materials,
        totalCost: materials.reduce((s: number, m: any) => s + m.lineCost, 0),
      });
    }

    return {
      items: report,
      grandTotal: report.reduce((s, r) => s + r.totalCost, 0),
    };
  }

  // ─── Edge Band Plan ───────────────────────────────────────

  /**
   * Plan edge-banding material requirements for a sales/production order.
   * Aggregates linear meters per edge-band material across all configured items
   * and returns both a material summary and the per-item breakdown.
   */
  async generateEdgeBandPlan(orderId: string, tenantId: string) {
    const configuredItems = await this.prisma.configuredItem.findMany({
      where: { orderId, tenantId },
      include: { model: true },
    });

    const materialMap = new Map<string, {
      materialId: string;
      materialName: string;
      materialCode: string;
      unit: string;
      unitCost: number;
      totalLinearMeters: number;
      lineCost: number;
      items: Array<{ configuredItemCode: string; modelName: string; quantity: number; linearMeters: number; lineCost: number }>;
    }>();

    for (const item of configuredItems) {
      const bom = await this.generateBOM(item.id, tenantId);

      for (const _row of bom) {
        const row = _row as any;
        if (!row.edgeBandMaterialId || !row.edgeBandMaterial) continue;

        const ebSides = row.edgeBandSides || '';
        let linearMm = 0;
        if (ebSides.includes('L') || ebSides === 'ALL') linearMm += 2 * row.width;
        if (ebSides.includes('W') || ebSides === 'ALL') linearMm += 2 * row.height;
        if (ebSides === 'L1') linearMm += row.width;
        if (ebSides === 'L1W') linearMm += row.width + 2 * row.height;

        const linearMeters = (linearMm / 1000) * row.quantity;
        if (linearMeters <= 0) continue;

        const unitCost = row.edgeBandMaterial.currentCost || row.edgeBandMaterial.defaultCost || 0;
        const lineCost = linearMeters * unitCost;

        const existing = materialMap.get(row.edgeBandMaterialId);
        if (existing) {
          existing.totalLinearMeters += linearMeters;
          existing.lineCost += lineCost;
          existing.items.push({
            configuredItemCode: item.generatedCode,
            modelName: item.model.name,
            quantity: item.quantity,
            linearMeters,
            lineCost,
          });
        } else {
          materialMap.set(row.edgeBandMaterialId, {
            materialId: row.edgeBandMaterialId,
            materialName: row.edgeBandMaterial.name,
            materialCode: row.edgeBandMaterial.code,
            unit: row.edgeBandMaterial.unit || 'm',
            unitCost,
            totalLinearMeters: linearMeters,
            lineCost,
            items: [{
              configuredItemCode: item.generatedCode,
              modelName: item.model.name,
              quantity: item.quantity,
              linearMeters,
              lineCost,
            }],
          });
        }
      }
    }

    const materials = Array.from(materialMap.values());
    return {
      orderId,
      materials,
      grandTotal: materials.reduce((s, m) => s + m.lineCost, 0),
    };
  }

  /**
   * Compare material costs across multiple orders.
   * Returns per-order totals and a breakdown by material category.
   */
  async compareCosts(orderIds: string[], tenantId: string) {
    const results: Array<{
      orderId: string;
      orderNumber: string;
      clientName: string;
      itemCount: number;
      totalCost: number;
      panelCost: number;
      edgeBandCost: number;
      accessoryCost: number;
      metalCost: number;
    }> = [];

    for (const orderId of orderIds) {
      const order = await this.prisma.productionOrder.findFirst({
        where: { id: orderId, tenantId },
        select: { id: true, orderNumber: true, clientName: true },
      });
      if (!order) continue;

      const report = await this.generateCostReport(orderId, tenantId);
      let panelCost = 0, edgeBandCost = 0, accessoryCost = 0, metalCost = 0;
      for (const item of report.items) {
        for (const mat of item.materials) {
          if (mat.category === 'EDGE_BAND') edgeBandCost += mat.lineCost;
          else if (mat.category === 'ACCESSORY') accessoryCost += mat.lineCost;
          else if (mat.category === 'METAL') metalCost += mat.lineCost;
          else panelCost += mat.lineCost;
        }
      }

      results.push({
        orderId: order.id,
        orderNumber: order.orderNumber,
        clientName: order.clientName,
        itemCount: report.items.length,
        totalCost: report.grandTotal,
        panelCost,
        edgeBandCost,
        accessoryCost,
        metalCost,
      });
    }

    return {
      orders: results,
      summary: {
        totalOrders: results.length,
        avgCostPerOrder: results.length > 0 ? results.reduce((s, r) => s + r.totalCost, 0) / results.length : 0,
        maxCost: Math.max(...results.map(r => r.totalCost), 0),
        minCost: Math.min(...results.map(r => r.totalCost), 0),
      },
    };
  }

  async getGeneratedBom(configuredItemId: string, tenantId: string) {
    const item = await this.prisma.configuredItem.findFirst({
      where: { id: configuredItemId, tenantId },
    });
    if (!item) throw new NotFoundException('Configured item not found');

    if (Array.isArray(item.bomSnapshotJson)) {
      return item.bomSnapshotJson;
    }
    return this.generateBOM(configuredItemId, tenantId);
  }

  private isPartIncluded(conditions: Array<{ conditionJson: any; action: string }>, context: Record<string, any>) {
    if (!conditions.length) return true;
    let included = true;
    for (const condition of conditions) {
      const matches = Object.entries(condition.conditionJson || {}).every(([key, expected]) => context[key] === expected);
      if (!matches) continue;
      included = condition.action === 'INCLUDE';
    }
    return included;
  }

  private formulaUsesQty(formula: string) {
    return /\bqty\b/i.test(formula || '');
  }

  // ─── Excel BOM Template Import ────────────────────────────

  /**
   * Import a BOM template from an Excel file.
   * Expected columns (case-insensitive):
   *   partName, widthFormula (or width), heightFormula (or height),
   *   quantityFormula (or quantity/qty), materialCode, thickness,
   *   grainDirection, partCategory, edgeBandSides, edgeBandThickness,
   *   edgeBandMaterialCode.
   * Rows without partName or dimensions are skipped.
   */
  async importTemplateFromExcel(
    file: Express.Multer.File,
    tenantId: string,
    modelId: string,
    templateName?: string,
  ) {
    const model = await this.prisma.productModel.findFirst({
      where: { id: modelId, tenantId },
    });
    if (!model) throw new NotFoundException('Model not found');

    const workbook = XLSX.read(file.buffer, { type: 'buffer' });
    const sheet = workbook.Sheets[workbook.SheetNames[0]];
    const rows: any[] = XLSX.utils.sheet_to_json(sheet);
    if (!rows.length) throw new BadRequestException('Excel sheet is empty');

    const materialCodes = [
      ...new Set(
        rows
          .map((r) => String(r.materialCode || r.material || '').trim().toUpperCase())
          .filter(Boolean),
      ),
    ];
    const ebCodes = [
      ...new Set(
        rows
          .map((r) => String(r.edgeBandMaterialCode || r.edgeBandCode || '').trim().toUpperCase())
          .filter(Boolean),
      ),
    ];

    const [materials, ebMaterials] = await Promise.all([
      this.prisma.material.findMany({
        where: { tenantId, code: { in: materialCodes } },
      }),
      this.prisma.material.findMany({
        where: { tenantId, code: { in: ebCodes } },
      }),
    ]);
    const materialByCode = new Map(materials.map((m) => [m.code.toUpperCase(), m]));
    const ebMaterialByCode = new Map(ebMaterials.map((m) => [m.code.toUpperCase(), m]));

    const templateId = randomUUID();
    const template = await this.prisma.bomTemplate.create({
      data: {
        id: templateId,
        tenantId,
        modelId,
        name: templateName?.trim() || `Imported ${new Date().toISOString().slice(0, 10)}`,
        familyId: templateId,
        sourceSystem: 'EXCEL_IMPORT',
        referenceDims: { W: 800, H: 720, D: 560, T: 18, BACK_T: 3, KICK: 80 } as any,
        parameterizationStatus: 'IMPORTED',
        isActive: true,
      },
    });

    let displayOrder = 0;
    for (const row of rows) {
      const partName = String(row.partName || row.Part || row.part || '').trim();
      if (!partName) continue;
      const widthFormula = String(row.widthFormula ?? row.width ?? '').trim();
      const heightFormula = String(row.heightFormula ?? row.height ?? '').trim();
      const quantityFormula = String(row.quantityFormula ?? row.quantity ?? row.qty ?? '1').trim();
      if (!widthFormula || !heightFormula) continue;

      const materialCode = String(row.materialCode || row.material || '').trim().toUpperCase();
      const material = materialCode ? materialByCode.get(materialCode) : undefined;
      const ebCode = String(row.edgeBandMaterialCode || row.edgeBandCode || '').trim().toUpperCase();
      const ebMaterial = ebCode ? ebMaterialByCode.get(ebCode) : undefined;

      await this.prisma.bomPart.create({
        data: {
          tenantId,
          bomTemplateId: template.id,
          partName,
          materialId: material?.id || undefined,
          widthFormula,
          heightFormula,
          quantityFormula,
          thickness: parseFloat(row.thickness) || undefined,
          grainDirection: String(row.grainDirection || 'NONE').toUpperCase(),
          partCategory: String(row.partCategory || 'PANEL').toUpperCase(),
          edgeBandSides: String(row.edgeBandSides || '').toUpperCase(),
          edgeBandThickness: parseFloat(row.edgeBandThickness) || undefined,
          edgeBandMaterialId: ebMaterial?.id || undefined,
          displayOrder: displayOrder++,
        },
      });
    }

    return template;
  }

  // ─── Construction Methods ─────────────────────────────────

  async listConstructionMethods(tenantId: string) {
    return this.prisma.constructionMethod.findMany({
      where: { tenantId },
      include: { formulas: { orderBy: [{ dimension: 'asc' }, { displayOrder: 'asc' }] } },
      orderBy: { name: 'asc' },
    });
  }

  async createConstructionMethod(tenantId: string, data: { name: string; code: string; category?: string; description?: string }) {
    return this.prisma.constructionMethod.create({
      data: { tenantId, name: data.name, code: data.code.toLowerCase().replace(/\s+/g, '_'), category: data.category || 'CARCASS', description: data.description },
      include: { formulas: true },
    });
  }

  async updateConstructionMethod(id: string, tenantId: string, data: { name?: string; code?: string; category?: string; description?: string; isActive?: boolean }) {
    const m = await this.prisma.constructionMethod.findFirst({ where: { id, tenantId } });
    if (!m) throw new NotFoundException('Construction method not found');
    const update: any = {};
    if (data.name !== undefined) update.name = data.name;
    if (data.code !== undefined) update.code = data.code.toLowerCase().replace(/\s+/g, '_');
    if (data.category !== undefined) update.category = data.category;
    if (data.description !== undefined) update.description = data.description;
    if (data.isActive !== undefined) update.isActive = data.isActive;
    return this.prisma.constructionMethod.update({ where: { id }, data: update, include: { formulas: true } });
  }

  async deleteConstructionMethod(id: string, tenantId: string) {
    const m = await this.prisma.constructionMethod.findFirst({ where: { id, tenantId } });
    if (!m) throw new NotFoundException('Construction method not found');
    await this.prisma.formulaPreset.deleteMany({ where: { constructionMethodId: id } });
    await this.prisma.constructionMethod.delete({ where: { id } });
    return { deleted: true };
  }

  // ─── Formula Presets ──────────────────────────────────────

  async listFormulaPresets(tenantId: string, constructionMethodId?: string) {
    return this.prisma.formulaPreset.findMany({
      where: { tenantId, ...(constructionMethodId ? { constructionMethodId } : {}) },
      include: { constructionMethod: { select: { id: true, name: true, code: true } } },
      orderBy: [{ dimension: 'asc' }, { displayOrder: 'asc' }],
    });
  }

  async createFormulaPreset(tenantId: string, data: { constructionMethodId: string; dimension: string; name: string; formula: string; partCategory?: string; description?: string; displayOrder?: number }) {
    const method = await this.prisma.constructionMethod.findFirst({ where: { id: data.constructionMethodId, tenantId } });
    if (!method) throw new NotFoundException('Construction method not found');
    return this.prisma.formulaPreset.create({
      data: {
        tenantId,
        constructionMethodId: data.constructionMethodId,
        dimension: data.dimension,
        name: data.name,
        formula: data.formula,
        partCategory: data.partCategory,
        description: data.description,
        displayOrder: data.displayOrder ?? 0,
      },
      include: { constructionMethod: { select: { id: true, name: true, code: true } } },
    });
  }

  async updateFormulaPreset(id: string, tenantId: string, data: { name?: string; formula?: string; dimension?: string; partCategory?: string; description?: string; displayOrder?: number }) {
    const f = await this.prisma.formulaPreset.findFirst({ where: { id, tenantId } });
    if (!f) throw new NotFoundException('Formula preset not found');
    const update: any = {};
    for (const key of ['name', 'formula', 'dimension', 'partCategory', 'description', 'displayOrder']) {
      if ((data as any)[key] !== undefined) update[key] = (data as any)[key];
    }
    return this.prisma.formulaPreset.update({ where: { id }, data: update, include: { constructionMethod: { select: { id: true, name: true, code: true } } } });
  }

  async deleteFormulaPreset(id: string, tenantId: string) {
    const f = await this.prisma.formulaPreset.findFirst({ where: { id, tenantId } });
    if (!f) throw new NotFoundException('Formula preset not found');
    await this.prisma.formulaPreset.delete({ where: { id } });
    return { deleted: true };
  }

  // ─── Parametric Inference (shared by manual + import) ─────

  /** Set or update the template-level reference dimensions used for formula inference. */
  async setReferenceDims(templateId: string, dims: Dims, tenantId: string) {
    const template = await this.prisma.bomTemplate.findFirst({ where: { id: templateId, tenantId } });
    if (!template) throw new NotFoundException('BOM template not found');
    if (!dims || typeof dims !== 'object') throw new BadRequestException('dims must be an object');
    for (const key of ['W', 'H', 'D', 'T']) {
      if (typeof (dims as any)[key] !== 'number' || !Number.isFinite((dims as any)[key])) {
        throw new BadRequestException(`dims.${key} is required (number in mm)`);
      }
    }
    return this.prisma.bomTemplate.update({
      where: { id: templateId },
      data: { referenceDims: dims as any },
    });
  }

  /** Add a new size sample — promotes INFERRED → VERIFIED when multiple samples agree. */
  async addSample(
    templateId: string,
    input: {
      dims: Dims;
      partObservations?: Record<string, { observedWidth: number; observedHeight: number; observedQty?: number }>;
      source?: string;
    },
    tenantId: string,
  ) {
    const template = await this.prisma.bomTemplate.findFirst({
      where: { id: templateId, tenantId },
      include: { parts: true },
    });
    if (!template) throw new NotFoundException('BOM template not found');

    const newEntry = {
      dims: input.dims,
      capturedAt: new Date().toISOString(),
      source: input.source || 'MANUAL',
    };
    const prior = Array.isArray(template.samples) ? (template.samples as any[]) : [];
    const samples = [...prior, newEntry];

    // Fold observations into each part's inferredSamples and try to upgrade the formulas
    let verifiedCount = 0;
    for (const part of template.parts) {
      const obs = input.partObservations?.[part.id];
      if (!obs) continue;
      const prevSamples = Array.isArray(part.inferredSamples) ? (part.inferredSamples as any[]) : [];
      const partSamples: Sample[] = [
        ...prevSamples.map((s: any) => ({
          dims: s.dims,
          observedWidth: s.observedWidth,
          observedHeight: s.observedHeight,
          observedQty: s.observedQty ?? 1,
        })),
        {
          dims: input.dims,
          observedWidth: obs.observedWidth,
          observedHeight: obs.observedHeight,
          observedQty: obs.observedQty ?? 1,
        },
      ];

      const solvedW = this.inference.solveFromSamples(partSamples, 'width');
      const solvedH = this.inference.solveFromSamples(partSamples, 'height');

      const updates: Record<string, any> = {
        inferredSamples: partSamples as any,
      };
      if (solvedW && solvedW.confidence >= 0.7) {
        updates.widthFormula = solvedW.formula;
        updates.formulaOrigin = 'INFERRED_SOLVED';
        updates.formulaConfidence = solvedW.confidence;
      }
      if (solvedH && solvedH.confidence >= 0.7) {
        updates.heightFormula = solvedH.formula;
        updates.formulaOrigin = 'INFERRED_SOLVED';
        updates.formulaConfidence = Math.min(updates.formulaConfidence ?? 1, solvedH.confidence);
      }
      if (solvedW && solvedH) verifiedCount++;
      await this.prisma.bomPart.update({ where: { id: part.id }, data: updates });
    }

    // Template-level status: VERIFIED when at least one solve succeeded across ≥ 2 samples
    const status = samples.length >= 2 && verifiedCount > 0 ? 'VERIFIED' : 'INFERRED';
    return this.prisma.bomTemplate.update({
      where: { id: templateId },
      data: { samples: samples as any, parameterizationStatus: status },
      include: { parts: true },
    });
  }

  /** Suggest formulas for a batch of observed rows (manual editor or import preview). */
  async inferRows(
    templateId: string,
    rows: ObservedRow[],
    dims: Dims | undefined,
    tenantId: string,
  ) {
    const template = await this.prisma.bomTemplate.findFirst({ where: { id: templateId, tenantId } });
    if (!template) throw new NotFoundException('BOM template not found');
    const refDims = (dims ?? (template.referenceDims as any)) as Dims;
    if (!refDims) throw new BadRequestException('No reference dims — set them first or pass them in the request');
    return this.inference.suggestForRows(tenantId, rows, refDims);
  }

  /**
   * Convenience — apply inference to a specific part, given its observed W/H at the reference size.
   * If `persist` is true, writes the suggested formulas back onto the part.
   */
  async fromObserved(
    partId: string,
    input: { observedWidth: number; observedHeight: number; observedQty?: number; dims?: Dims; persist?: boolean },
    tenantId: string,
  ) {
    const part = await this.prisma.bomPart.findFirst({
      where: { id: partId, tenantId },
      include: { bomTemplate: true },
    });
    if (!part) throw new NotFoundException('BOM part not found');
    const refDims = (input.dims ?? (part.bomTemplate?.referenceDims as any)) as Dims;
    if (!refDims) throw new BadRequestException('No reference dims — set them on the template first or pass them in the request');

    const presets = await this.prisma.formulaPreset.findMany({ where: { tenantId } });
    const suggestion = this.inference.suggestForRow(
      {
        partName: part.partName,
        partCategory: part.partCategory ?? undefined,
        grainDirection: part.grainDirection ?? undefined,
        constructionNote: part.constructionNote ?? undefined,
        observedWidth: input.observedWidth,
        observedHeight: input.observedHeight,
        observedQty: input.observedQty ?? 1,
        thickness: part.thickness ?? undefined,
      },
      refDims,
      presets,
    );

    if (input.persist !== false) {
      const nextSamples = [
        ...((part.inferredSamples as any[]) || []),
        {
          dims: refDims,
          observedWidth: input.observedWidth,
          observedHeight: input.observedHeight,
          observedQty: input.observedQty ?? 1,
          capturedAt: new Date().toISOString(),
        },
      ];
      const avgConfidence = Math.min(
        suggestion.widthFormula.confidence,
        suggestion.heightFormula.confidence,
      );
      await this.prisma.bomPart.update({
        where: { id: partId },
        data: {
          widthFormula: suggestion.widthFormula.formula,
          heightFormula: suggestion.heightFormula.formula,
          quantityFormula: suggestion.quantityFormula.formula,
          formulaOrigin: 'INFERRED_LIB',
          formulaConfidence: avgConfidence,
          inferredSamples: nextSamples as any,
        },
      });
    }

    return suggestion;
  }

  private extractPartThicknesses(
    parts: any[],
    overrideMaterialMap?: Map<string, any>,
    woodMaterialOverrides?: Record<string, string>,
  ): { SIDE_T: number; TOP_T: number; BOTTOM_T: number } {
    let sideT = 18;
    let topT = 18;
    let bottomT = 18;

    const getThickness = (p: any) => {
      if (woodMaterialOverrides && p.materialId) {
        const ovrId = woodMaterialOverrides[p.materialId];
        if (ovrId && overrideMaterialMap) {
          const ovrMat = overrideMaterialMap.get(ovrId);
          if (ovrMat && ovrMat.thickness != null) return ovrMat.thickness;
        }
      }
      return p.thickness ?? 18;
    };

    const sidePart = parts.find(p => /side|جنب/i.test(p.partName || ''));
    if (sidePart) sideT = getThickness(sidePart);

    const topPart = parts.find(p => /top|سقف/i.test(p.partName || ''));
    if (topPart) topT = getThickness(topPart);

    const bottomPart = parts.find(p => /bottom|قاعدة/i.test(p.partName || ''));
    if (bottomPart) bottomT = getThickness(bottomPart);

    return { SIDE_T: sideT, TOP_T: topT, BOTTOM_T: bottomT };
  }
}
