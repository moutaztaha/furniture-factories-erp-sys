import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import {
  CreateConfigurationGroupDto,
  CreateConfigurationOptionDto,
  CreateConfiguredItemDto,
  CreateModelRuleDto,
  CreateProductModelDto,
  DuplicateModelDto,
  ReorderConfigurationGroupsDto,
  UpdateConfigurationGroupDto,
  UpdateConfigurationOptionDto,
  UpdateProductModelDto,
} from './product-config.dto';
import { ConfigurationGroup, ConfigurationInputKind, Prisma } from '@prisma/client';

type PlainObject = Record<string, any>;

@Injectable()
export class ProductConfigService {
  constructor(private readonly prisma: PrismaService) {}

  async listModels(tenantId: string) {
    return this.prisma.productModel.findMany({
      where: { tenantId },
      orderBy: [{ isActive: 'desc' }, { name: 'asc' }],
    });
  }

  async getModel(id: string, tenantId: string) {
    const model = await this.prisma.productModel.findFirst({ where: { id, tenantId } });
    if (!model) throw new NotFoundException('Model not found');
    return model;
  }

  async createModel(dto: CreateProductModelDto, tenantId: string) {
    return this.prisma.productModel.create({
      data: {
        tenantId,
        code: dto.code.trim().toUpperCase(),
        name: dto.name.trim(),
        category: dto.category.trim().toLowerCase(),
        isActive: dto.isActive ?? true,
        defaultConstructionMethodId: dto.defaultConstructionMethodId ?? undefined,
      },
    });
  }

  async updateModel(id: string, dto: UpdateProductModelDto & { imagesJson?: any }, tenantId: string) {
    await this.getModelOrThrow(id, tenantId);
    return this.prisma.productModel.update({
      where: { id },
      data: {
        ...(dto.code !== undefined ? { code: dto.code.trim().toUpperCase() } : {}),
        ...(dto.name !== undefined ? { name: dto.name.trim() } : {}),
        ...(dto.category !== undefined ? { category: dto.category.trim().toLowerCase() } : {}),
        ...(dto.isActive !== undefined ? { isActive: dto.isActive } : {}),
        ...(dto.imagesJson !== undefined ? { imagesJson: dto.imagesJson } : {}),
        ...(dto.defaultConstructionMethodId !== undefined ? { defaultConstructionMethodId: dto.defaultConstructionMethodId || null } : {}),
      },
    });
  }

  async duplicateModel(id: string, dto: DuplicateModelDto, tenantId: string) {
    const source = await this.prisma.productModel.findFirst({
      where: { id, tenantId },
      include: {
        configurationGroups: {
          include: {
            options: { orderBy: { displayOrder: 'asc' } },
          },
          orderBy: { displayOrder: 'asc' },
        },
        modelRules: true,
      },
    });
    if (!source) throw new NotFoundException('Model not found');

    return this.prisma.$transaction(async (tx) => {
      const model = await tx.productModel.create({
        data: {
          tenantId,
          code: dto.code.trim().toUpperCase(),
          name: dto.name.trim(),
          category: source.category,
          isActive: source.isActive,
          defaultConstructionMethodId: source.defaultConstructionMethodId,
        },
      });

      for (const group of source.configurationGroups) {
        const newGroup = await tx.configurationGroup.create({
          data: {
            tenantId,
            modelId: model.id,
            name: group.name,
            type: group.type,
            inputKind: group.inputKind,
            parameterKey: group.parameterKey,
            validationJson: group.validationJson ?? undefined,
            displayOrder: group.displayOrder,
          },
        });

        if (group.options.length > 0) {
          await tx.configurationOption.createMany({
            data: group.options.map((option: any) => ({
              tenantId,
              groupId: newGroup.id,
              name: option.name,
              optionCode: option.optionCode,
              value: option.value ?? undefined,
              priceModifier: option.priceModifier,
              displayOrder: option.displayOrder,
              isActive: option.isActive,
            })),
          });
        }
      }

      if (source.modelRules.length > 0) {
        await tx.modelRule.createMany({
          data: source.modelRules.map((rule: any) => ({
            tenantId,
            modelId: model.id,
            name: rule.name,
            conditionJson: rule.conditionJson,
            actionJson: rule.actionJson,
            isActive: rule.isActive,
          })),
        });
      }

      return model;
    });
  }

  async deleteModel(id: string, tenantId: string) {
    await this.getModelOrThrow(id, tenantId);
    await this.prisma.productModel.delete({ where: { id } });
    return { success: true };
  }

  async getModelConfig(id: string, tenantId: string) {
    const model = await this.prisma.productModel.findFirst({
      where: { id, tenantId },
      include: {
        configurationGroups: {
          include: {
            options: {
              where: { isActive: true },
              orderBy: [{ displayOrder: 'asc' }, { name: 'asc' }],
            },
          },
          orderBy: [{ displayOrder: 'asc' }, { createdAt: 'asc' }],
        },
        modelRules: {
          where: { isActive: true },
          orderBy: { createdAt: 'asc' },
        },
      },
    });
    if (!model) throw new NotFoundException('Model not found');
    return model;
  }

  async listGroups(tenantId: string, modelId?: string) {
    return this.prisma.configurationGroup.findMany({
      where: { tenantId, ...(modelId ? { modelId } : {}) },
      include: {
        model: { select: { id: true, code: true, name: true } },
        options: { orderBy: [{ displayOrder: 'asc' }, { name: 'asc' }] },
      },
      orderBy: [{ displayOrder: 'asc' }, { createdAt: 'asc' }],
    });
  }

  async createGroup(dto: CreateConfigurationGroupDto, tenantId: string) {
    await this.getModelOrThrow(dto.modelId, tenantId);
    return this.prisma.configurationGroup.create({
      data: {
        tenantId,
        modelId: dto.modelId,
        name: dto.name,
        type: dto.type ?? 'REQUIRED',
        inputKind: dto.inputKind ?? 'OPTION',
        parameterKey: dto.parameterKey,
        validationJson: dto.validationJson ?? undefined,
        displayOrder: dto.displayOrder ?? 0,
      },
    });
  }

  async updateGroup(id: string, dto: UpdateConfigurationGroupDto, tenantId: string) {
    const group = await this.prisma.configurationGroup.findFirst({ where: { id, tenantId } });
    if (!group) throw new NotFoundException('Configuration group not found');
    if (dto.modelId) {
      await this.getModelOrThrow(dto.modelId, tenantId);
    }
    return this.prisma.configurationGroup.update({
      where: { id },
      data: {
        ...(dto.modelId !== undefined ? { modelId: dto.modelId } : {}),
        ...(dto.name !== undefined ? { name: dto.name } : {}),
        ...(dto.type !== undefined ? { type: dto.type } : {}),
        ...(dto.inputKind !== undefined ? { inputKind: dto.inputKind } : {}),
        ...(dto.parameterKey !== undefined ? { parameterKey: dto.parameterKey } : {}),
        ...(dto.validationJson !== undefined ? { validationJson: dto.validationJson as Prisma.JsonObject } : {}),
        ...(dto.displayOrder !== undefined ? { displayOrder: dto.displayOrder } : {}),
      },
    });
  }

  async reorderGroups(modelId: string, dto: ReorderConfigurationGroupsDto, tenantId: string) {
    await this.getModelOrThrow(modelId, tenantId);
    await this.prisma.$transaction(
      dto.groupIds.map((groupId, index) =>
        this.prisma.configurationGroup.updateMany({
          where: { id: groupId, tenantId, modelId },
          data: { displayOrder: index + 1 },
        }),
      ),
    );
    return this.listGroups(tenantId, modelId);
  }

  async deleteGroup(id: string, tenantId: string) {
    const group = await this.prisma.configurationGroup.findFirst({ where: { id, tenantId } });
    if (!group) throw new NotFoundException('Configuration group not found');
    await this.prisma.configurationGroup.delete({ where: { id } });
    return { success: true };
  }

  async listOptions(tenantId: string, groupId?: string) {
    return this.prisma.configurationOption.findMany({
      where: { tenantId, ...(groupId ? { groupId } : {}) },
      include: {
        group: {
          include: {
            model: { select: { id: true, code: true, name: true } },
          },
        },
      },
      orderBy: [{ displayOrder: 'asc' }, { name: 'asc' }],
    });
  }

  async createOption(dto: CreateConfigurationOptionDto, tenantId: string) {
    const group = await this.prisma.configurationGroup.findFirst({
      where: { id: dto.groupId, tenantId },
    });
    if (!group) throw new NotFoundException('Configuration group not found');
    return this.prisma.configurationOption.create({
      data: {
        tenantId,
        groupId: dto.groupId,
        name: dto.name,
        optionCode: dto.optionCode,
        value: dto.value ?? undefined,
        priceModifier: dto.priceModifier ?? 0,
        displayOrder: dto.displayOrder ?? 0,
        isActive: dto.isActive ?? true,
      },
    });
  }

  async updateOption(id: string, dto: UpdateConfigurationOptionDto, tenantId: string) {
    const option = await this.prisma.configurationOption.findFirst({ where: { id, tenantId } });
    if (!option) throw new NotFoundException('Configuration option not found');
    if (dto.groupId) {
      const group = await this.prisma.configurationGroup.findFirst({ where: { id: dto.groupId, tenantId } });
      if (!group) throw new NotFoundException('Configuration group not found');
    }
    return this.prisma.configurationOption.update({
      where: { id },
      data: {
        ...(dto.groupId !== undefined ? { groupId: dto.groupId } : {}),
        ...(dto.name !== undefined ? { name: dto.name } : {}),
        ...(dto.optionCode !== undefined ? { optionCode: dto.optionCode } : {}),
        ...(dto.value !== undefined ? { value: dto.value } : {}),
        ...(dto.priceModifier !== undefined ? { priceModifier: dto.priceModifier } : {}),
        ...(dto.displayOrder !== undefined ? { displayOrder: dto.displayOrder } : {}),
        ...(dto.isActive !== undefined ? { isActive: dto.isActive } : {}),
      },
    });
  }

  async deleteOption(id: string, tenantId: string) {
    const option = await this.prisma.configurationOption.findFirst({ where: { id, tenantId } });
    if (!option) throw new NotFoundException('Configuration option not found');
    await this.prisma.configurationOption.delete({ where: { id } });
    return { success: true };
  }

  async listRules(tenantId: string, modelId?: string) {
    return this.prisma.modelRule.findMany({
      where: { tenantId, ...(modelId ? { modelId } : {}) },
      include: { model: true },
      orderBy: { createdAt: 'asc' },
    });
  }

  async createRule(dto: CreateModelRuleDto, tenantId: string) {
    await this.getModelOrThrow(dto.modelId, tenantId);
    return this.prisma.modelRule.create({
      data: {
        tenantId,
        modelId: dto.modelId,
        name: dto.name,
        conditionJson: dto.conditionJson,
        actionJson: dto.actionJson,
        isActive: dto.isActive ?? true,
      },
    });
  }

  async deleteRule(id: string, tenantId: string) {
    const rule = await this.prisma.modelRule.findFirst({ where: { id, tenantId } });
    if (!rule) throw new NotFoundException('Rule not found');
    await this.prisma.modelRule.delete({ where: { id } });
    return { success: true };
  }

  async previewConfiguredItems(tenantId: string, orderId?: string) {
    return this.prisma.configuredItem.findMany({
      where: { tenantId, ...(orderId ? { orderId } : {}) },
      include: {
        model: true,
        order: { select: { id: true, orderNumber: true } },
      },
      orderBy: { createdAt: 'desc' },
    });
  }

  async generateConfigurationSummary(tenantId: string, modelId: string, parameters: PlainObject = {}, options: PlainObject = {}) {
    const model = await this.getModelConfig(modelId, tenantId);
    this.validateConfiguration(model.configurationGroups, parameters, options);
    this.applyRules(model.modelRules, parameters, options);

    const summaryParts = model.configurationGroups.map((group: any) => {
      const rawValue = group.inputKind === ConfigurationInputKind.OPTION
        ? options[group.parameterKey || group.name]
        : parameters[group.parameterKey || group.name];
      if (rawValue === undefined || rawValue === null || rawValue === '') return null;

      const printable = group.inputKind === ConfigurationInputKind.OPTION
        ? group.options.find((option: any) => option.id === rawValue || option.optionCode === rawValue)?.name || rawValue
        : rawValue;

      return `${group.name}: ${printable}`;
    }).filter(Boolean);

    return {
      summary: `${model.name}${summaryParts.length ? ` | ${summaryParts.join(' | ')}` : ''}`,
      summaryJson: {
        modelCode: model.code,
        modelName: model.name,
        parameters,
        options,
        lines: summaryParts,
      },
    };
  }

  async createConfiguredItem(dto: CreateConfiguredItemDto, tenantId: string, userId: string) {
    return this.createConfiguredItemForOrder({
      tenantId,
      userId,
      orderId: dto.orderId,
      modelId: dto.modelId,
      quantity: dto.quantity ?? 1,
    parameters: dto.parameters ?? {},
    options: dto.options ?? {},
    metalColorOverrides: dto.metalColorOverrides,
    woodMaterialOverrides: dto.woodMaterialOverrides,
    edgeBandOverrides: dto.edgeBandOverrides,
    estimatedUnitCost: dto.estimatedUnitCost,
    sellingPrice: dto.sellingPrice,
    lineCost: dto.lineCost,
    lineTotal: dto.lineTotal,
    marginPct: dto.marginPct,
    costingJson: dto.costingJson,
  });
  }

  /**
   * Returns everything the sales configuration form needs in one call:
   * - model info + images
   * - BOM-derived default dimensions
   * - wood material groups (grouped by current material) with compatible alternatives
   * - edge band material groups with alternatives
   * - metal parts with available color variants
   */
  async getSalesConfig(modelId: string, tenantId: string) {
    const model = await this.prisma.productModel.findFirst({
      where: { id: modelId, tenantId },
      include: {
        configurationGroups: {
          include: { options: { where: { isActive: true }, orderBy: [{ displayOrder: 'asc' }] } },
          orderBy: [{ displayOrder: 'asc' }],
        },
      },
    });
    if (!model) throw new NotFoundException('Model not found');

    const templates = await this.prisma.bomTemplate.findMany({
      where: { modelId, tenantId, isActive: true },
      include: {
        parts: {
          include: {
            material: { select: { id: true, name: true, code: true, category: true, thickness: true, colorVariantGroup: true } },
            edgeBandMaterial: { select: { id: true, name: true, code: true, category: true, thickness: true } },
          },
          orderBy: { displayOrder: 'asc' },
        },
      },
    });

    // ── Dimensions: prefer BOM template referenceDims (the canonical
    //    "what size is this cabinet" set the estimator captures), fall back
    //    to ConfigurationGroup.validationJson, then to hardcoded defaults.
    //    referenceDims are stored in mm; the PCO UI works in cm, so we
    //    divide by 10 when sourcing them.
    const refDims = (templates[0]?.referenceDims as Record<string, number> | null) || null;
    const dimKeys = ['width', 'height', 'depth'];
    const refDimKeyMap: Record<string, string> = { width: 'W', height: 'H', depth: 'D' };
    const hardcodedFallback: Record<string, number> = { width: 120, height: 80, depth: 40 };
    const dimensions: Record<string, { default: number; min: number; max: number }> = {};
    for (const key of dimKeys) {
      const group = model.configurationGroups.find(
        (g: any) => (g.parameterKey || g.name)?.toLowerCase() === key && g.inputKind === 'NUMBER'
      );
      const validation = (group?.validationJson || {}) as any;
      const refValueMm = refDims ? Number(refDims[refDimKeyMap[key]]) : NaN;
      const refValueCm = Number.isFinite(refValueMm) && refValueMm > 0 ? Math.round(refValueMm / 10) : null;
      dimensions[key] = {
        default:
          refValueCm
          ?? validation.default
          ?? validation.min
          ?? hardcodedFallback[key],
        min: validation.min ?? 10,
        max: validation.max ?? 500,
      };
    }

    // ── Wood Material Groups: group parts by materialId ────────────────
    const woodMaterialMap = new Map<string, { material: any; parts: string[]; thickness: number }>();
    const edgeBandMap = new Map<string, { material: any; parts: string[]; thickness: number }>();
    const metalParts: any[] = [];

    for (const template of templates) {
      for (const part of template.parts) {
        const isWood = !part.partType || part.partType === 'WOOD';
        const isMetal = part.partType === 'METAL';

        if (isWood && part.material) {
          const key = part.materialId!;
          if (!woodMaterialMap.has(key)) {
            woodMaterialMap.set(key, {
              material: part.material,
              parts: [],
              thickness: part.material.thickness || part.thickness || 18,
            });
          }
          woodMaterialMap.get(key)!.parts.push(part.partName);
        }

        // Edge band grouping
        if (isWood && part.edgeBandMaterial) {
          const key = part.edgeBandMaterialId!;
          if (!edgeBandMap.has(key)) {
            edgeBandMap.set(key, {
              material: part.edgeBandMaterial,
              parts: [],
              thickness: part.edgeBandThickness || part.edgeBandMaterial.thickness || 0.4,
            });
          }
          edgeBandMap.get(key)!.parts.push(part.partName);
        }

        // Metal parts
        if (isMetal) {
          const partInfo: any = {
            bomPartId: part.id,
            partName: part.partName,
            partCategory: part.partCategory,
            sourcingStrategy: part.sourcingStrategy,
            defaultColor: part.defaultColor,
            fabricationNotes: part.fabricationNotes,
            materialName: part.material?.name,
            colorVariantGroup: part.material?.colorVariantGroup,
            availableColors: [] as any[],
          };
          if (part.sourcingStrategy !== 'FABRICATE_ONLY' && part.material?.colorVariantGroup) {
            partInfo.availableColors = await this.prisma.material.findMany({
              where: { tenantId, category: 'FINISHED_PART', colorVariantGroup: part.material.colorVariantGroup },
              select: { id: true, name: true, code: true, currentCost: true },
              orderBy: { name: 'asc' },
            });
          }
          metalParts.push(partInfo);
        }
      }
    }

    // ── Find compatible materials for each wood group ──────────────────
    const woodMaterialGroups: any[] = [];
    for (const [materialId, group] of woodMaterialMap) {
      const compatibles = await this.prisma.material.findMany({
        where: {
          tenantId,
          category: group.material.category || 'BOARD',
          thickness: group.thickness,
        },
        select: { id: true, name: true, code: true, thickness: true, imagePath: true },
        orderBy: { name: 'asc' },
      });
      woodMaterialGroups.push({
        materialId,
        currentMaterial: group.material,
        usedByParts: group.parts,
        thickness: group.thickness,
        compatibleMaterials: compatibles,
      });
    }

    // ── Find compatible edge band materials ───────────────────────────
    const edgeBandGroups: any[] = [];
    for (const [materialId, group] of edgeBandMap) {
      // Find compatible edge band materials. Match by:
      //   1. Any category that looks like edge banding (case-insensitive contains)
      //   2. Same thickness (or any thickness if not specified)
      // This is forgiving so dropdowns aren't empty when category names vary.
      const allMaterials = await this.prisma.material.findMany({
        where: { tenantId },
        select: { id: true, name: true, code: true, thickness: true, category: true, materialType: true, imagePath: true },
        orderBy: { name: 'asc' },
      });
      const compatibles = allMaterials.filter(m => {
        const cat = (m.category || '').toUpperCase();
        const isEdgeBand = cat === 'EDGE_BAND'
          || cat.includes('EDGE')
          || cat === 'EDGEBAND'
          || cat === 'EDGE BAND'
          || cat === 'EDGE BANDING'
          || cat === 'PVC'
          || cat === 'ABS'
          || cat === 'TAPE';
        if (!isEdgeBand) return false;
        // Match thickness if both have one, otherwise allow
        if (group.thickness != null && m.thickness != null) {
          return Math.abs(Number(m.thickness) - Number(group.thickness)) < 0.01;
        }
        return true;
      });
      // Always include the current material itself so the user sees what's selected
      const currentExists = compatibles.find(m => m.id === materialId);
      if (!currentExists && group.material) {
        compatibles.unshift({
          id: materialId,
          name: group.material.name,
          code: group.material.code,
          thickness: group.thickness,
          category: group.material.category,
          materialType: group.material.materialType,
        } as any);
      }
      edgeBandGroups.push({
        materialId,
        currentMaterial: group.material,
        usedByParts: group.parts,
        thickness: group.thickness,
        compatibleMaterials: compatibles,
      });
    }

    return {
      model: {
        id: model.id,
        code: model.code,
        name: model.name,
        category: model.category,
        imagesJson: model.imagesJson,
      },
      dimensions,
      woodMaterialGroups,
      edgeBandGroups,
      metalParts,
      configurationGroups: model.configurationGroups,
    };
  }

  /**
   * Backwards-compatible: returns metal parts only
   */
  async getMetalPartsForModel(modelId: string, tenantId: string) {
    const config = await this.getSalesConfig(modelId, tenantId);
    return config.metalParts;
  }

  async createConfiguredItemForOrder(input: {
    tenantId: string;
    userId: string;
    orderId?: string;
    modelId: string;
    quantity: number;
    parameters: PlainObject;
    options: PlainObject;
    metalColorOverrides?: Record<string, string>;
    woodMaterialOverrides?: Record<string, string>;
    edgeBandOverrides?: Record<string, string>;
    estimatedUnitCost?: number;
    sellingPrice?: number;
    lineCost?: number;
    lineTotal?: number;
    marginPct?: number;
    costingJson?: Record<string, any>;
  }) {
    const { tenantId, userId } = input;
    const model = await this.getModelConfig(input.modelId, tenantId);
    const parameters = input.parameters ?? {};
    const options = input.options ?? {};
    this.validateConfiguration(model.configurationGroups, parameters, options);
    this.applyRules(model.modelRules, parameters, options);

    const { summary, summaryJson } = await this.generateConfigurationSummary(tenantId, input.modelId, parameters, options);
    const generatedCode = await this.nextConfiguredItemCode(tenantId, model.code);

    return this.prisma.$transaction(async (tx) => {
      let itemId: string | undefined;
      if (input.orderId) {
        const order = await tx.productionOrder.findFirst({ where: { id: input.orderId, tenantId } });
        if (!order) throw new NotFoundException('Order not found');
        const item = await tx.item.create({
          data: {
            tenantId,
            orderId: input.orderId,
            productName: summary,
            normalizedName: model.name,
            rawImportText: summary,
            type: 'STANDARD',
            quantity: input.quantity ?? 1,
            length: this.numberOrUndefined(parameters.width),
            width: this.numberOrUndefined(parameters.depth),
            height: this.numberOrUndefined(parameters.height),
            thickness: this.numberOrUndefined(parameters.thickness),
            color: typeof options.color === 'string' ? options.color : undefined,
            material: 'WOOD',
            notes: [
              `Configured item ${generatedCode}`,
              input.estimatedUnitCost !== undefined ? `Unit Cost: ${input.estimatedUnitCost}` : '',
              input.sellingPrice !== undefined ? `Selling Price: ${input.sellingPrice}` : '',
            ].filter(Boolean).join(' | '),
          },
        });
        itemId = item.id;
      }

      return tx.configuredItem.create({
        data: {
          tenantId,
          orderId: input.orderId,
          itemId,
          modelId: input.modelId,
          parametersJson: parameters,
          optionsJson: {
            ...options,
            ...(input.metalColorOverrides ? { _metalColorOverrides: input.metalColorOverrides } : {}),
            ...(input.woodMaterialOverrides ? { _woodMaterialOverrides: input.woodMaterialOverrides } : {}),
            ...(input.edgeBandOverrides ? { _edgeBandOverrides: input.edgeBandOverrides } : {}),
          },
          summaryJson,
          estimatedUnitCost: input.estimatedUnitCost ?? 0,
          sellingPrice: input.sellingPrice ?? 0,
          lineCost: input.lineCost ?? ((input.estimatedUnitCost ?? 0) * (input.quantity ?? 1)),
          lineTotal: input.lineTotal ?? ((input.sellingPrice ?? 0) * (input.quantity ?? 1)),
          marginPct: input.marginPct ?? 0,
          costingJson: input.costingJson,
          bomTemplateVersionId: (options as any)?._bomTemplateVersionId || undefined,
          generatedCode,
          quantity: input.quantity ?? 1,
          createdBy: userId,
        },
        include: {
          model: true,
          order: { select: { id: true, orderNumber: true } },
          item: true,
        },
      });
    });
  }

  private validateConfiguration(groups: Array<ConfigurationGroup & { options: any[] }>, parameters: PlainObject, options: PlainObject) {
    for (const group of groups) {
      const key = group.parameterKey || group.name;
      const value = group.inputKind === ConfigurationInputKind.OPTION ? options[key] : parameters[key];

      if (group.type === 'REQUIRED' && (value === undefined || value === null || value === '')) {
        throw new BadRequestException(`${group.name} is required`);
      }

      if (group.inputKind === ConfigurationInputKind.OPTION && value !== undefined && value !== null && value !== '') {
        const isValid = group.options.some((option: any) => option.id === value || option.optionCode === value);
        if (!isValid) {
          throw new BadRequestException(`Invalid option selected for ${group.name}`);
        }
      }

      if (group.inputKind === ConfigurationInputKind.NUMBER && value !== undefined && value !== null && value !== '') {
        const numericValue = Number(value);
        if (Number.isNaN(numericValue)) {
          throw new BadRequestException(`${group.name} must be numeric`);
        }
        const validation = (group.validationJson || {}) as PlainObject;
        if (validation.min !== undefined && numericValue < Number(validation.min)) {
          throw new BadRequestException(`${group.name} must be >= ${validation.min}`);
        }
        if (validation.max !== undefined && numericValue > Number(validation.max)) {
          throw new BadRequestException(`${group.name} must be <= ${validation.max}`);
        }
      }
    }
  }

  private applyRules(rules: Array<{ conditionJson: any; actionJson: any }>, parameters: PlainObject, options: PlainObject) {
    for (const rule of rules) {
      if (!this.matchesRule(rule.conditionJson || {}, parameters, options)) {
        continue;
      }
      const action = rule.actionJson || {};
      if (action.type === 'invalidate') {
        throw new BadRequestException(action.message || 'Invalid configuration combination');
      }
    }
  }

  private matchesRule(condition: PlainObject, parameters: PlainObject, options: PlainObject) {
    return Object.entries(condition).every(([key, expected]) => {
      const actual = options[key] ?? parameters[key];
      return actual === expected;
    });
  }

  private async nextConfiguredItemCode(tenantId: string, modelCode: string) {
    const count = await this.prisma.configuredItem.count({ where: { tenantId } });
    return `${modelCode}-${String(count + 1).padStart(5, '0')}`;
  }

  private async getModelOrThrow(id: string, tenantId: string) {
    const model = await this.prisma.productModel.findFirst({ where: { id, tenantId } });
    if (!model) throw new NotFoundException('Model not found');
    return model;
  }

  private numberOrUndefined(value: any) {
    const parsed = Number(value);
    return Number.isFinite(parsed) ? parsed : undefined;
  }
}
