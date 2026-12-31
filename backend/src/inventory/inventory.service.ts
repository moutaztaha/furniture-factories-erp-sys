import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { BomService } from '../bom/bom.service';
import { SequenceService } from '../common/sequence.service';
import { ProductionAccountingService } from '../accounting/production-accounting.service';
import * as XLSX from 'xlsx';
import * as fs from 'fs';
import * as path from 'path';
import {
  CreateMaterialDto, UpdateMaterialDto, MaterialsQueryDto,
  CreatePurchaseOrderDto, CreateStockMovementDto,
  UpdatePurchaseOrderStatusDto, CreateSupplierDto, UpdateSupplierDto, UpsertStockLevelDto,
  CreateRequisitionDto, ApproveRequisitionDto, IssueRequisitionDto,
  CreateMaterialRequisitionDto,
  CreateMaterialTypeDto,
  UpdateMaterialTypeDto,
} from './inventory.dto';

@Injectable()
export class InventoryService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly bomService: BomService,
    private readonly sequence: SequenceService,
    private readonly productionAccounting: ProductionAccountingService,
  ) {}

  // ─── Materials ────────────────────────────────────────────────────────────

  async listMaterials(tenantId: string, query: MaterialsQueryDto = {}) {
    const page = Math.max(1, Number(query.page) || 1);
    // If neither page nor pageSize is provided, default to a large number for dropdowns.
    // Otherwise, maintain small default for paginated views.
    const defaultPageSize = (query.page === undefined && query.pageSize === undefined) ? 2000 : 20;
    const pageSize = Math.min(5000, Math.max(1, Number(query.pageSize) || defaultPageSize));
    const skip = (page - 1) * pageSize;

    const where: any = { tenantId };

    if (query.search) {
      where.OR = [
        { name: { contains: query.search, mode: 'insensitive' } },
        { code: { contains: query.search, mode: 'insensitive' } },
        { brand: { contains: query.search, mode: 'insensitive' } },
        { description: { contains: query.search, mode: 'insensitive' } },
      ];
    }
    if (query.category) where.category = query.category;
    if (query.subCategory) where.subCategory = query.subCategory;
    if (query.minCost !== undefined) where.currentCost = { ...(where.currentCost || {}), gte: Number(query.minCost) };
    if (query.maxCost !== undefined) where.currentCost = { ...(where.currentCost || {}), lte: Number(query.maxCost) };

    const validSortFields: Record<string, string> = {
      name: 'name', code: 'code', currentCost: 'currentCost',
      category: 'category', createdAt: 'createdAt', updatedAt: 'updatedAt',
    };
    const sortField = validSortFields[query.sortField || 'name'] || 'name';
    const sortOrder = query.sortOrder === 'desc' ? 'desc' : 'asc';

    const [total, data] = await Promise.all([
      this.prisma.material.count({ where }),
      this.prisma.material.findMany({
        where, skip, take: pageSize,
        include: { stockLevels: true, sheetSizes: { orderBy: [{ priority: 'asc' }] }, priceHistory: { orderBy: { createdAt: 'desc' }, take: 1 } },
        orderBy: { [sortField]: sortOrder },
      }),
    ]);

    // ── Phase 6 (parametric-bom-cost spec §7.5): annotate every material row
    //    with usedInActiveBom so the materials page can highlight ones that
    //    feed live BOM templates but are missing currentCost / sheet info.
    //    Two cheap queries (one for parts, one for accessories) instead of
    //    joining inside the main material query, so existing callers don't
    //    pay for the lookup unless they actually render the flag.
    const materialIdsOnPage = data.map((m) => m.id);
    const referencedIds = materialIdsOnPage.length
      ? await this.collectActiveBomMaterialIds(tenantId, materialIdsOnPage)
      : new Set<string>();
    const dataWithFlag = data.map((m) => ({
      ...m,
      usedInActiveBom: referencedIds.has(m.id),
    }));

    return {
      data: dataWithFlag,
      pagination: { current: page, pageSize, total, totalPages: Math.ceil(total / pageSize) },
    };
  }

  /**
   * Returns the set of material IDs (from `materialIds`) that are referenced
   * by any part or accessory on an active, non-archived BomTemplate. Used by
   * the materials list to flag rows that need cost / sheet info to keep BOM
   * preview accurate.
   */
  private async collectActiveBomMaterialIds(tenantId: string, materialIds: string[]): Promise<Set<string>> {
    const [partRefs, accRefs, ebRefs] = await Promise.all([
      this.prisma.bomPart.findMany({
        where: {
          tenantId,
          materialId: { in: materialIds },
          bomTemplate: { isActive: true, isArchived: false },
        },
        select: { materialId: true },
      }),
      this.prisma.bomAccessory.findMany({
        where: {
          tenantId,
          materialId: { in: materialIds },
          bomTemplate: { isActive: true, isArchived: false },
        },
        select: { materialId: true },
      }),
      this.prisma.bomPart.findMany({
        where: {
          tenantId,
          edgeBandMaterialId: { in: materialIds },
          bomTemplate: { isActive: true, isArchived: false },
        },
        select: { edgeBandMaterialId: true },
      }),
    ]);

    const set = new Set<string>();
    for (const r of partRefs) if (r.materialId) set.add(r.materialId);
    for (const r of accRefs) if (r.materialId) set.add(r.materialId);
    for (const r of ebRefs) if (r.edgeBandMaterialId) set.add(r.edgeBandMaterialId);
    return set;
  }

  async getMaterial(id: string, tenantId: string) {
    const m = await this.prisma.material.findFirst({ where: { id, tenantId }, include: { stockLevels: true, priceHistory: { orderBy: { createdAt: 'desc' } } } });
    if (!m) throw new NotFoundException('Material not found');
    return m;
  }

  async createMaterial(dto: CreateMaterialDto, tenantId: string) {
    const material = await this.prisma.material.create({
      data: {
        tenantId,
        code: dto.code.trim().toUpperCase(),
        name: dto.name.trim(),
        category: dto.category,
        subCategory: dto.subCategory,
        unit: dto.unit,
        thickness: dto.thickness,
        defaultCost: dto.defaultCost ?? 0,
        defaultSheetWidth: dto.defaultSheetWidth,
        defaultSheetHeight: dto.defaultSheetHeight,
        grainDirection: dto.grainDirection || 'NONE',
        brand: dto.brand,
        description: dto.description,
        currentCost: dto.currentCost ?? dto.defaultCost ?? 0,
        purchaseUnit: dto.purchaseUnit || dto.unit || 'pcs',
        stockUnit: dto.stockUnit || dto.unit || 'pcs',
        issueUnit: dto.issueUnit || dto.unit || 'pcs',
        bomUnit: dto.bomUnit || dto.unit || 'pcs',
        purchaseToStock: dto.purchaseToStock ?? 1,
        issueToStock: dto.issueToStock ?? 1,
        bomToStock: dto.bomToStock ?? 1,
        purchasePackSize: dto.purchasePackSize ?? 1,
        unitCategory: dto.unitCategory || 'COUNT',
        imagePath: dto.imagePath,
        materialType: dto.materialType || 'PRODUCTION',
      },
    });

    await this.prisma.stockLevel.create({ data: { tenantId, materialId: material.id } });

    // Record initial price history
    const cost = dto.currentCost ?? dto.defaultCost ?? 0;
    if (cost > 0) {
      await this.prisma.materialPriceHistory.create({
        data: { tenantId, materialId: material.id, price: cost, notes: 'Initial price' },
      });
    }

    return material;
  }

  async updateMaterial(id: string, dto: UpdateMaterialDto, tenantId: string) {
    const material = await this.prisma.material.findFirst({ where: { id, tenantId } });
    if (!material) throw new NotFoundException('Material not found');

    const updated = await this.prisma.material.update({
      where: { id },
      data: {
        ...(dto.code !== undefined ? { code: dto.code.trim().toUpperCase() } : {}),
        ...(dto.name !== undefined ? { name: dto.name.trim() } : {}),
        ...(dto.category !== undefined ? { category: dto.category } : {}),
        ...(dto.subCategory !== undefined ? { subCategory: dto.subCategory } : {}),
        ...(dto.unit !== undefined ? { unit: dto.unit } : {}),
        ...(dto.thickness !== undefined ? { thickness: dto.thickness } : {}),
        ...(dto.defaultCost !== undefined ? { defaultCost: dto.defaultCost } : {}),
        ...(dto.defaultSheetWidth !== undefined ? { defaultSheetWidth: dto.defaultSheetWidth } : {}),
        ...(dto.defaultSheetHeight !== undefined ? { defaultSheetHeight: dto.defaultSheetHeight } : {}),
        ...(dto.grainDirection !== undefined ? { grainDirection: dto.grainDirection } : {}),
        ...(dto.brand !== undefined ? { brand: dto.brand } : {}),
        ...(dto.description !== undefined ? { description: dto.description } : {}),
        ...(dto.currentCost !== undefined ? { currentCost: dto.currentCost } : {}),
        ...(dto.purchaseUnit !== undefined ? { purchaseUnit: dto.purchaseUnit } : {}),
        ...(dto.stockUnit !== undefined ? { stockUnit: dto.stockUnit } : {}),
        ...(dto.issueUnit !== undefined ? { issueUnit: dto.issueUnit } : {}),
        ...(dto.bomUnit !== undefined ? { bomUnit: dto.bomUnit } : {}),
        ...(dto.purchaseToStock !== undefined ? { purchaseToStock: dto.purchaseToStock } : {}),
        ...(dto.issueToStock !== undefined ? { issueToStock: dto.issueToStock } : {}),
        ...(dto.bomToStock !== undefined ? { bomToStock: dto.bomToStock } : {}),
        ...(dto.purchasePackSize !== undefined ? { purchasePackSize: dto.purchasePackSize } : {}),
        ...(dto.unitCategory !== undefined ? { unitCategory: dto.unitCategory } : {}),
        ...(dto.imagePath !== undefined ? { imagePath: dto.imagePath } : {}),
        ...(dto.materialType !== undefined ? { materialType: dto.materialType } : {}),
      },
      include: { stockLevels: true },
    });

    // Track cost change in price history
    if (dto.currentCost !== undefined && dto.currentCost !== (material.currentCost ?? 0)) {
      await this.prisma.materialPriceHistory.create({
        data: { tenantId, materialId: id, price: dto.currentCost, notes: 'Price updated' },
      });
    }

    return updated;
  }

  async deleteMaterial(id: string, tenantId: string) {
    const material = await this.prisma.material.findFirst({ where: { id, tenantId } });
    if (!material) throw new NotFoundException('Material not found');
    const refs = await this.prisma.bomPart.count({ where: { materialId: id } });
    if (refs > 0) throw new BadRequestException('Cannot delete material — it is referenced by BOM parts');
    await this.prisma.stockMovement.deleteMany({ where: { materialId: id } });
    await this.prisma.stockLevel.deleteMany({ where: { materialId: id } });
    await this.prisma.materialPriceHistory.deleteMany({ where: { materialId: id } });
    // Delete image file if exists
    if (material.imagePath) {
      const filePath = path.join(process.cwd(), 'uploads', path.basename(material.imagePath));
      try { if (fs.existsSync(filePath)) fs.unlinkSync(filePath); } catch {}
    }
    await this.prisma.material.delete({ where: { id } });
    return { deleted: true };
  }

  async deleteAllMaterials(tenantId: string) {
    // Find materials not referenced by BOM parts
    const referencedMaterialIds = (await this.prisma.bomPart.findMany({
      where: { material: { tenantId } },
      select: { materialId: true },
      distinct: ['materialId']
    })).map(p => p.materialId);

    const materialsToDelete = await this.prisma.material.findMany({
      where: {
        tenantId,
        id: { notIn: referencedMaterialIds.filter(id => id !== null) as string[] }
      }
    });

    const idsToDelete = materialsToDelete.map(m => m.id);

    if (idsToDelete.length === 0) {
      return { deletedCount: 0, message: 'No materials could be deleted (all might be referenced by BOM parts).' };
    }

    await this.prisma.stockMovement.deleteMany({ where: { materialId: { in: idsToDelete } } });
    await this.prisma.stockLevel.deleteMany({ where: { materialId: { in: idsToDelete } } });
    await this.prisma.materialPriceHistory.deleteMany({ where: { materialId: { in: idsToDelete } } });
    
    // Cleanup images
    materialsToDelete.forEach(m => {
      if (m.imagePath) {
        const filePath = path.join(process.cwd(), 'uploads', path.basename(m.imagePath));
        try { if (fs.existsSync(filePath)) fs.unlinkSync(filePath); } catch {}
      }
    });

    const result = await this.prisma.material.deleteMany({
      where: { id: { in: idsToDelete } }
    });

    return { deletedCount: result.count };
  }

  async getMaterialPriceHistory(id: string, tenantId: string) {
    const material = await this.prisma.material.findFirst({ where: { id, tenantId } });
    if (!material) throw new NotFoundException('Material not found');
    return this.prisma.materialPriceHistory.findMany({
      where: { materialId: id, tenantId },
      orderBy: { createdAt: 'desc' },
    });
  }

  /**
   * Where-used report for a material. Shows:
   *  - BOM templates (and owning model) that reference it as panel or edge-band
   *  - BOM accessories that reference it
   *  - Active MaterialRequirement rows (orders needing it)
   *  - Open purchase orders (on-order state)
   */
  async getWhereUsed(id: string, tenantId: string) {
    const material = await this.prisma.material.findFirst({ where: { id, tenantId } });
    if (!material) throw new NotFoundException('Material not found');

    const [partsAsPanel, partsAsEdge, accessories, requirements, poItems] = await Promise.all([
      this.prisma.bomPart.findMany({
        where: { tenantId, materialId: id, bomTemplate: { isArchived: false } },
        include: { bomTemplate: { include: { model: true } } },
      }),
      this.prisma.bomPart.findMany({
        where: { tenantId, edgeBandMaterialId: id, bomTemplate: { isArchived: false } },
        include: { bomTemplate: { include: { model: true } } },
      }),
      this.prisma.bomAccessory.findMany({
        where: { tenantId, materialId: id, bomTemplate: { isArchived: false } },
        include: { bomTemplate: { include: { model: true } } },
      }),
      this.prisma.materialRequirement.findMany({
        where: { tenantId, materialId: id },
        include: { configuredItem: { include: { order: true, model: true } } },
      }),
      this.prisma.purchaseOrderItem.findMany({
        where: { tenantId, materialId: id, purchaseOrder: { status: { in: ['DRAFT', 'ORDERED'] } } },
        include: { purchaseOrder: { include: { supplier: true } } },
      }),
    ]);

    return {
      material,
      bomTemplates: [
        ...partsAsPanel.map((p: any) => ({
          role: 'PANEL' as const,
          templateId: p.bomTemplateId,
          templateName: p.bomTemplate.name,
          modelId: p.bomTemplate.modelId,
          modelName: p.bomTemplate.model?.name,
          partName: p.partName,
        })),
        ...partsAsEdge.map((p: any) => ({
          role: 'EDGE_BAND' as const,
          templateId: p.bomTemplateId,
          templateName: p.bomTemplate.name,
          modelId: p.bomTemplate.modelId,
          modelName: p.bomTemplate.model?.name,
          partName: p.partName,
        })),
        ...accessories.map((a: any) => ({
          role: 'ACCESSORY' as const,
          templateId: a.bomTemplateId,
          templateName: a.bomTemplate.name,
          modelId: a.bomTemplate.modelId,
          modelName: a.bomTemplate.model?.name,
          partName: a.notes || 'Accessory',
        })),
      ],
      openRequirements: requirements.map((r: any) => ({
        configuredItemId: r.configuredItemId,
        orderId: r.configuredItem?.orderId,
        orderNumber: r.configuredItem?.order?.orderNumber,
        modelName: r.configuredItem?.model?.name,
        required: r.requiredQuantity,
      })),
      openPurchaseOrders: poItems.map((p: any) => ({
        poId: p.purchaseOrderId,
        poNumber: p.purchaseOrder?.orderNumber,
        supplier: p.purchaseOrder?.supplier?.name,
        status: p.purchaseOrder?.status,
        quantity: p.quantity,
      })),
    };
  }

  // ─── Material Types ──────────────────────────────────────────────────────────

  async getMaterialTypes(tenantId: string) {
    let types = await this.prisma.materialTypeDef.findMany({
      where: { tenantId },
      orderBy: { name: 'asc' },
    });

    if (types.length === 0) {
      const defaults = ['PRODUCTION', 'CONSUMABLE_TOOL', 'MAINTENANCE', 'LUBRICANT', 'CLEANING'];
      await Promise.all(
        defaults.map(name =>
          this.prisma.materialTypeDef.create({
            data: { tenantId, name },
          }),
        ),
      );
      types = await this.prisma.materialTypeDef.findMany({
        where: { tenantId },
        orderBy: { name: 'asc' },
      });
    }

    return types;
  }

  async createMaterialType(tenantId: string, dto: CreateMaterialTypeDto) {
    return this.prisma.materialTypeDef.create({
      data: { tenantId, name: dto.name, description: dto.description },
    });
  }

  async updateMaterialType(id: string, tenantId: string, dto: UpdateMaterialTypeDto) {
    return this.prisma.materialTypeDef.update({
      where: { id, tenantId },
      data: { name: dto.name, description: dto.description },
    });
  }

  async deleteMaterialType(id: string, tenantId: string) {
    const inUse = await this.prisma.material.findFirst({
      where: { tenantId, materialType: { equals: id } }
    });
    // For safety, checking if it is used by name since we might save the name or ID.
    const typeDef = await this.prisma.materialTypeDef.findUnique({ where: { id, tenantId } });
    if (typeDef) {
      const inUseByName = await this.prisma.material.findFirst({
        where: { tenantId, materialType: { equals: typeDef.name } }
      });
      if (inUse || inUseByName) throw new BadRequestException('Cannot delete Material Type because it is in use.');
    }

    return this.prisma.materialTypeDef.delete({
      where: { id, tenantId },
    });
  }

  // ─── Categories & Sub-Categories ──────────────────────────────────────────

  async getCategories(tenantId: string) {
    return this.prisma.materialCategoryDef.findMany({
      where: { tenantId },
      include: { subCategories: true },
      orderBy: { name: 'asc' },
    });
  }

  async createCategory(tenantId: string, dto: any) {
    return this.prisma.materialCategoryDef.create({
      data: { tenantId, name: dto.name, systemType: dto.systemType, description: dto.description },
    });
  }

  async updateCategory(id: string, tenantId: string, dto: any) {
    return this.prisma.materialCategoryDef.update({
      where: { id },
      data: { name: dto.name, systemType: dto.systemType, description: dto.description },
    });
  }

  async deleteCategory(id: string, tenantId: string) {
    const refs = await this.prisma.material.count({ where: { category: id, tenantId } });
    if (refs > 0) throw new BadRequestException('Cannot delete category in use by materials');
    await this.prisma.materialCategoryDef.delete({ where: { id } });
    return { deleted: true };
  }

  async createSubCategory(tenantId: string, dto: any) {
    return this.prisma.materialSubCategoryDef.create({
      data: { tenantId, categoryId: dto.categoryId, name: dto.name, description: dto.description },
    });
  }

  async updateSubCategory(id: string, tenantId: string, dto: any) {
    return this.prisma.materialSubCategoryDef.update({
      where: { id },
      data: { categoryId: dto.categoryId, name: dto.name, description: dto.description },
    });
  }

  async deleteSubCategory(id: string, tenantId: string) {
    await this.prisma.materialSubCategoryDef.delete({ where: { id } });
    return { deleted: true };
  }

  async importMaterialsExcel(file: Express.Multer.File, tenantId: string) {
    const workbook = XLSX.readFile(file.path);
    const sheet = workbook.Sheets[workbook.SheetNames[0]];
    const rows: any[] = XLSX.utils.sheet_to_json(sheet);
    try { fs.unlinkSync(file.path); } catch {}

    if (!rows.length) throw new BadRequestException('Spreadsheet is empty');

    let imported = 0, updated = 0;
    const errors: string[] = [];

    for (let i = 0; i < rows.length; i++) {
      const row = rows[i];
      const name = (row['Name'] || row['name'] || '').toString().trim();
      let code = (row['Code'] || row['code'] || row['SKU'] || row['sku'] || '').toString().trim().toUpperCase();

      if (!name) { errors.push(`Row ${i + 2}: name is required`); continue; }
      
      // Auto-generate code if missing
      if (!code) {
        const idCol = row['ID'] || row['id'];
        if (idCol) {
          code = idCol.toString().trim().toUpperCase();
        } else {
          // Fallback: use first 10 chars of name + random string to ensure uniqueness
          code = name.substring(0, 10).toUpperCase().replace(/[^A-Z0-9]/g, '_') + '_' + Math.random().toString(36).substring(2, 6).toUpperCase();
        }
      }

      // Map category & sub-category (DB-driven)
      let categoryId = 'OTHER';
      let subCategoryId = null;

      const rawCat = (row['Category'] || row['category'] || '').toString().trim();
      const rawSub = (row['Sub-Category'] || row['sub_category'] || row['SubCategory'] || '').toString().trim();

      if (rawCat) {
        // Try to find category in DB
        let cat = await this.prisma.materialCategoryDef.findFirst({
          where: { tenantId, name: { equals: rawCat, mode: 'insensitive' } }
        });
        if (!cat) {
          cat = await this.prisma.materialCategoryDef.create({
            data: { tenantId, name: rawCat, systemType: 'OTHER' }
          });
        }
        categoryId = cat.id;

        if (rawSub) {
          let sub = await this.prisma.materialSubCategoryDef.findFirst({
            where: { tenantId, categoryId: cat.id, name: { equals: rawSub, mode: 'insensitive' } }
          });
          if (!sub) {
            sub = await this.prisma.materialSubCategoryDef.create({
              data: { tenantId, categoryId: cat.id, name: rawSub }
            });
          }
          subCategoryId = sub.id;
        }
      }

      const data: any = {
        tenantId, code, name, 
        category: categoryId,
        subCategory: subCategoryId,
        unit: (row['Unit'] || row['unit'] || 'pcs').toString().trim(),
        brand: row['Brand'] || row['brand'] || null,
        description: row['Description'] || row['description'] || null,
        currentCost: parseFloat(row['Cost'] || row['cost'] || row['Price'] || row['price'] || '0') || 0,
        defaultCost: parseFloat(row['Cost'] || row['cost'] || row['Price'] || row['price'] || '0') || 0,
        thickness: parseFloat(row['Thickness'] || row['thickness'] || '') || null,
        purchaseUnit: row['Purchase Unit'] || row['purchase_unit'] || null,
        stockUnit: row['Stock Unit'] || row['stock_unit'] || null,
        issueUnit: row['Issue Unit'] || row['issue_unit'] || null,
        bomUnit: row['BOM Unit'] || row['bom_unit'] || null,
        purchaseToStock: parseFloat(row['Purchase To Stock'] || row['purchase_to_stock'] || '1') || 1,
        issueToStock: parseFloat(row['Issue To Stock'] || row['issue_to_stock'] || '1') || 1,
        bomToStock: parseFloat(row['BOM To Stock'] || row['bom_to_stock'] || '1') || 1,
        unitCategory: row['Unit Category'] || row['unit_category'] || 'COUNT',
        materialType: row['Material Type'] || row['material_type'] || 'PRODUCTION',
      };

      try {
        const existing = await this.prisma.material.findUnique({ where: { tenantId_code: { tenantId, code } } });
        if (existing) {
          await this.prisma.material.update({ where: { id: existing.id }, data });
          // track cost change
          if (data.currentCost && data.currentCost !== (existing.currentCost ?? 0)) {
            await this.prisma.materialPriceHistory.create({
              data: { tenantId, materialId: existing.id, price: data.currentCost, notes: 'Excel import update' },
            });
          }
          updated++;
        } else {
          const m = await this.prisma.material.create({ data });
          await this.prisma.stockLevel.create({ data: { tenantId, materialId: m.id } });
          if (data.currentCost > 0) {
            await this.prisma.materialPriceHistory.create({
              data: { tenantId, materialId: m.id, price: data.currentCost, notes: 'Excel import' },
            });
          }
          imported++;
        }
      } catch (e: any) {
        errors.push(`Row ${i + 2} (${code}): ${e.message}`);
      }
    }

    return { imported, updated, total_processed: rows.length, errors };
  }

  async exportMaterialsExcel(tenantId: string): Promise<Buffer> {
    const materials = await this.prisma.material.findMany({
      where: { tenantId },
      orderBy: { name: 'asc' },
    });

    const ExcelJS = require('exceljs');
    const wb = new ExcelJS.Workbook();
    const ws = wb.addWorksheet('Materials');

    ws.columns = [
      { header: 'Image', key: 'image', width: 15 },
      { header: 'Code', key: 'code', width: 20 },
      { header: 'Name', key: 'name', width: 30 },
      { header: 'Brand', key: 'brand', width: 15 },
      { header: 'Category', key: 'category', width: 15 },
      { header: 'Unit', key: 'unit', width: 10 },
      { header: 'Thickness', key: 'thickness', width: 12 },
      { header: 'Cost', key: 'cost', width: 12 },
      { header: 'Purchase Unit', key: 'purchaseUnit', width: 15 },
      { header: 'Stock Unit', key: 'stockUnit', width: 12 },
      { header: 'Issue Unit', key: 'issueUnit', width: 12 },
      { header: 'BOM Unit', key: 'bomUnit', width: 10 },
      { header: 'Purchase To Stock', key: 'purchaseToStock', width: 18 },
      { header: 'Issue To Stock', key: 'issueToStock', width: 15 },
      { header: 'BOM To Stock', key: 'bomToStock', width: 15 },
      { header: 'Unit Category', key: 'unitCategory', width: 15 },
      { header: 'Material Type', key: 'materialType', width: 15 },
      { header: 'Description', key: 'description', width: 30 },
      { header: 'Sheet Width', key: 'sheetWidth', width: 15 },
      { header: 'Sheet Height', key: 'sheetHeight', width: 15 },
      { header: 'Grain Direction', key: 'grainDirection', width: 15 },
      { header: 'Color Variant Group', key: 'colorVariantGroup', width: 20 },
      { header: 'Created At', key: 'createdAt', width: 20 },
    ];

    for (let i = 0; i < materials.length; i++) {
      const m = materials[i];
      const rowIndex = i + 2; // Row 1 is header
      
      ws.addRow({
        code: m.code,
        name: m.name,
        brand: m.brand || '',
        category: m.category,
        unit: m.unit,
        thickness: m.thickness ?? '',
        cost: m.currentCost ?? m.defaultCost ?? 0,
        purchaseUnit: m.purchaseUnit || '',
        stockUnit: m.stockUnit || '',
        issueUnit: m.issueUnit || '',
        bomUnit: m.bomUnit || '',
        purchaseToStock: m.purchaseToStock ?? 1,
        issueToStock: m.issueToStock ?? 1,
        bomToStock: m.bomToStock ?? 1,
        unitCategory: m.unitCategory || 'COUNT',
        materialType: m.materialType || 'PRODUCTION',
        description: m.description || '',
        sheetWidth: m.defaultSheetWidth ?? '',
        sheetHeight: m.defaultSheetHeight ?? '',
        grainDirection: m.grainDirection || 'NONE',
        colorVariantGroup: m.colorVariantGroup || '',
        createdAt: m.createdAt.toISOString(),
      });

      ws.getRow(rowIndex).height = 60; // Make row tall enough for image

      // Embed image if exists
      if (m.imagePath) {
        try {
          const fs = require('fs');
          const path = require('path');
          // m.imagePath usually looks like /uploads/materials/filename.jpg
          // We need to resolve it to absolute path on disk
          const absolutePath = path.join(process.cwd(), m.imagePath.replace(/^\//, ''));
          if (fs.existsSync(absolutePath)) {
            const ext = path.extname(absolutePath).toLowerCase();
            const imageId = wb.addImage({
              filename: absolutePath,
              extension: ext === '.png' ? 'png' : 'jpeg',
            });
            ws.addImage(imageId, {
              tl: { col: 0, row: rowIndex - 1 },
              ext: { width: 80, height: 80 },
              editAs: 'oneCell'
            });
          }
        } catch (err) {
          console.error(`Failed to embed image for ${m.code}`, err);
        }
      }
    }

    return await wb.xlsx.writeBuffer() as Buffer;
  }

  async uploadMaterialImage(file: Express.Multer.File): Promise<string> {
    const uploadsDir = path.join(process.cwd(), 'uploads', 'materials');
    if (!fs.existsSync(uploadsDir)) fs.mkdirSync(uploadsDir, { recursive: true });
    const ext = path.extname(file.originalname) || '.jpg';
    const filename = `material_${Date.now()}${ext}`;
    const dest = path.join(uploadsDir, filename);
    fs.renameSync(file.path, dest);
    return `/uploads/materials/${filename}`;
  }

  // ─── Material Sheet Sizes ──────────────────────────────────────────────────

  async listSheetSizes(materialId: string, tenantId: string) {
    return this.prisma.materialSheetSize.findMany({
      where: { tenantId, materialId },
      orderBy: [{ priority: 'asc' }, { widthCm: 'asc' }],
    });
  }

  async upsertSheetSize(tenantId: string, data: {
    materialId: string; widthCm: number; heightCm: number;
    groupLabel?: string; priority?: number; stockQty?: number;
    reservedQty?: number; minStock?: number; costPerSheet?: number;
  }) {
    const label = `${data.widthCm}×${data.heightCm}`;
    return this.prisma.materialSheetSize.upsert({
      where: { tenantId_materialId_widthCm_heightCm: { tenantId, materialId: data.materialId, widthCm: data.widthCm, heightCm: data.heightCm } },
      update: {
        ...(data.groupLabel !== undefined ? { groupLabel: data.groupLabel } : {}),
        ...(data.priority !== undefined ? { priority: data.priority } : {}),
        ...(data.stockQty !== undefined ? { stockQty: data.stockQty } : {}),
        ...(data.reservedQty !== undefined ? { reservedQty: data.reservedQty } : {}),
        ...(data.minStock !== undefined ? { minStock: data.minStock } : {}),
        ...(data.costPerSheet !== undefined ? { costPerSheet: data.costPerSheet } : {}),
        label,
      },
      create: {
        tenantId, materialId: data.materialId,
        widthCm: data.widthCm, heightCm: data.heightCm, label,
        groupLabel: data.groupLabel || 'A',
        priority: data.priority ?? 0,
        stockQty: data.stockQty ?? 0,
        reservedQty: data.reservedQty ?? 0,
        minStock: data.minStock ?? 0,
        costPerSheet: data.costPerSheet,
      },
    });
  }

  async deleteSheetSize(id: string, tenantId: string) {
    const ss = await this.prisma.materialSheetSize.findFirst({ where: { id, tenantId } });
    if (!ss) throw new NotFoundException('Sheet size not found');
    await this.prisma.materialSheetSize.delete({ where: { id } });
    return { deleted: true };
  }

  /**
   * Stock-aware sheet reservation dashboard.
   * Returns every sheet size with stock, reserved, available quantities,
   * plus a count of cutting batches currently holding that reservation.
   */
  async getSheetReservations(tenantId: string) {
    const sheetSizes = await this.prisma.materialSheetSize.findMany({
      where: { tenantId },
      include: {
        material: true,
        _count: { select: { cuttingBatches: true } },
      },
      orderBy: [{ material: { name: 'asc' } }, { priority: 'asc' }],
    });

    return sheetSizes.map((s) => ({
      id: s.id,
      materialId: s.materialId,
      materialName: s.material.name,
      materialCode: s.material.code,
      thickness: s.material.thickness,
      widthCm: s.widthCm,
      heightCm: s.heightCm,
      label: s.label,
      groupLabel: s.groupLabel,
      stockQty: s.stockQty,
      reservedQty: s.reservedQty,
      availableQty: Math.max(0, s.stockQty - s.reservedQty),
      batchCount: s._count.cuttingBatches,
      costPerSheet: Number(s.costPerSheet || 0),
    }));
  }

  /**
   * Given a part's dimensions (in cm) and the material's grain direction,
   * find all sheet sizes that can physically fit the part.
   * Grain-aware: if material has grain (LENGTH), the part cannot be rotated.
   * Returns viable sizes sorted by priority (preferred first).
   */
  async findViableSheetSizes(materialId: string, partWidthCm: number, partHeightCm: number, tenantId: string) {
    const material = await this.prisma.material.findFirst({ where: { id: materialId, tenantId } });
    const allSizes = await this.prisma.materialSheetSize.findMany({
      where: { tenantId, materialId },
      orderBy: [{ priority: 'asc' }, { widthCm: 'asc' }],
    });

    const grainForced = material?.grainDirection && material.grainDirection !== 'NONE';

    return allSizes.filter(sheet => {
      // Normal orientation: part width ≤ sheet width AND part height ≤ sheet height
      const fitsNormal = partWidthCm <= sheet.widthCm && partHeightCm <= sheet.heightCm;
      if (fitsNormal) return true;

      // Rotated orientation (only if grain is not forced)
      if (!grainForced) {
        const fitsRotated = partWidthCm <= sheet.heightCm && partHeightCm <= sheet.widthCm;
        if (fitsRotated) return true;
      }

      return false;
    });
  }

  /**
   * Check sheet-size availability for an order.
   * For each cutting part, determines which sheet sizes are viable and if they have stock.
   * Uses preference: always pick lowest-priority (preferred) viable sheet with stock.
   */
  async checkSheetSizeAvailability(orderId: string, tenantId: string) {
    const cuttingParts = await this.prisma.cuttingPart.findMany({
      where: { tenantId, order: { id: orderId } },
      include: { material: { include: { sheetSizes: { orderBy: [{ priority: 'asc' }] } } } },
    });

    if (!cuttingParts.length) return { status: 'OK' as const, items: [] };

    const issues: Array<{
      partName: string; partWidthCm: number; partHeightCm: number;
      materialName: string; materialId: string; quantity: number;
      viableSizes: Array<{ label: string; group: string; stockQty: number; available: boolean }>;
      resolved: boolean; selectedSheet: string | null; appliedRule: string | null;
    }> = [];

    for (const cp of cuttingParts) {
      const sheetSizes = cp.material.sheetSizes;
      if (!sheetSizes.length) continue; // no sheet sizes defined → skip (legacy behavior)

      // Part dimensions are in mm in CuttingPart, convert to cm
      const pwCm = cp.width / 10;
      const phCm = cp.height / 10;
      const grainForced = cp.material.grainDirection && cp.material.grainDirection !== 'NONE';

      // Apply per-part sheet rule: filter by allowed groups
      let allowedSheets = sheetSizes;
      const ruleMax = (cp as any).sheetRuleMaxWidth;
      const ruleGroupBelow = (cp as any).sheetRuleGroupBelow;
      const ruleGroupAbove = (cp as any).sheetRuleGroupAbove;

      if (ruleMax != null && ruleMax > 0) {
        const allowedGroups = pwCm <= ruleMax
          ? (ruleGroupBelow || '').split(',').map((g: string) => g.trim()).filter(Boolean)
          : (ruleGroupAbove || '').split(',').map((g: string) => g.trim()).filter(Boolean);

        if (allowedGroups.length > 0) {
          allowedSheets = sheetSizes.filter(s => allowedGroups.includes(s.groupLabel));
        }
      }

      const viable = allowedSheets.filter(sheet => {
        const fitsNormal = pwCm <= sheet.widthCm && phCm <= sheet.heightCm;
        if (fitsNormal) return true;
        if (!grainForced) {
          return pwCm <= sheet.heightCm && phCm <= sheet.widthCm;
        }
        return false;
      });

      const viableInfo = viable.map(s => ({
        label: s.label || `${s.widthCm}×${s.heightCm}`,
        group: s.groupLabel,
        stockQty: s.stockQty - s.reservedQty,
        available: (s.stockQty - s.reservedQty) >= cp.quantity,
      }));

      // Pick first viable size with sufficient stock (sorted by priority already)
      const bestMatch = viableInfo.find(v => v.available);

      issues.push({
        partName: cp.partName,
        partWidthCm: pwCm,
        partHeightCm: phCm,
        materialName: cp.material.name,
        materialId: cp.materialId,
        quantity: cp.quantity,
        viableSizes: viableInfo,
        resolved: !!bestMatch,
        selectedSheet: bestMatch?.label || null,
        appliedRule: ruleMax ? `≤${ruleMax}cm→${ruleGroupBelow || 'Any'} | >${ruleMax}cm→${ruleGroupAbove || 'Any'}` : null,
      });
    }

    const shortages = issues.filter(i => !i.resolved && i.viableSizes.length > 0);
    const noFit = issues.filter(i => i.viableSizes.length === 0);

    return {
      status: (shortages.length > 0 || noFit.length > 0) ? 'SHORTAGE' as const : 'OK' as const,
      shortages,
      noFit,
      allItems: issues,
    };
  }

  // ─── Stock Levels ─────────────────────────────────────────────────────────

  async listStockLevels(tenantId: string) {
    return this.prisma.stockLevel.findMany({
      where: { tenantId },
      include: { material: true, location: true },
      orderBy: { updatedAt: 'desc' },
    });
  }

  async upsertStockLevel(dto: UpsertStockLevelDto, tenantId: string) {
    return this.prisma.stockLevel.upsert({
      where: { tenantId_materialId_locationId: { tenantId, materialId: dto.materialId, locationId: (dto.locationId || null) as any } },
      update: {
        ...(dto.quantityAvailable !== undefined ? { quantityAvailable: dto.quantityAvailable } : {}),
        ...(dto.quantityReserved !== undefined ? { quantityReserved: dto.quantityReserved } : {}),
        ...(dto.quantityOnOrder !== undefined ? { quantityOnOrder: dto.quantityOnOrder } : {}),
      },
      create: {
        tenantId, materialId: dto.materialId,
        locationId: dto.locationId,
        quantityAvailable: dto.quantityAvailable ?? 0,
        quantityReserved: dto.quantityReserved ?? 0,
        quantityOnOrder: dto.quantityOnOrder ?? 0,
      },
      include: { material: true, location: true },
    });
  }

  // ─── Stock Movements ──────────────────────────────────────────────────────

  async listMovements(tenantId: string) {
    return this.prisma.stockMovement.findMany({
      where: { tenantId }, include: { material: true, location: true },
      orderBy: { createdAt: 'desc' }, take: 200,
    });
  }

  async createMovement(dto: CreateStockMovementDto, tenantId: string) {
    if (dto.type as string === 'TRANSFER') {
      if (!dto.transferLocationId) throw new BadRequestException('Transfer destination is required');
      
      let sourceLevel = await this.prisma.stockLevel.findFirst({ where: { tenantId, materialId: dto.materialId, locationId: dto.locationId || null } });
      if (!sourceLevel || sourceLevel.quantityAvailable < dto.quantity) throw new BadRequestException('Insufficient stock for transfer');
      
      await this.prisma.stockLevel.update({ where: { id: sourceLevel.id }, data: { quantityAvailable: { decrement: dto.quantity } } });
      
      let targetLevel = await this.prisma.stockLevel.findFirst({ where: { tenantId, materialId: dto.materialId, locationId: dto.transferLocationId } });
      if (!targetLevel) {
        targetLevel = await this.prisma.stockLevel.create({ data: { tenantId, materialId: dto.materialId, locationId: dto.transferLocationId } });
      }
      await this.prisma.stockLevel.update({ where: { id: targetLevel.id }, data: { quantityAvailable: { increment: dto.quantity } } });
      
      return this.prisma.stockMovement.create({
        data: {
          tenantId, materialId: dto.materialId, type: 'TRANSFER' as any,
          quantity: dto.quantity, referenceType: dto.referenceType,
          referenceId: dto.referenceId, locationId: dto.locationId
        },
        include: { material: true, location: true },
      });
    }

    let level = await this.prisma.stockLevel.findFirst({
      where: { tenantId, materialId: dto.materialId, locationId: dto.locationId || null },
    });
    
    if (!level) {
      level = await this.prisma.stockLevel.create({
        data: { tenantId, materialId: dto.materialId, locationId: dto.locationId || null },
      });
    }

    const delta = dto.quantity;
    const next = {
      quantityAvailable:
        dto.type === 'IN' ? level.quantityAvailable + delta :
        dto.type === 'OUT' ? level.quantityAvailable - delta : level.quantityAvailable,
      quantityReserved:
        dto.type === 'RESERVED' ? level.quantityReserved + delta :
        dto.type === 'RELEASED' ? level.quantityReserved - delta : level.quantityReserved,
      quantityOnOrder: level.quantityOnOrder,
    };
    if (next.quantityAvailable < 0 || next.quantityReserved < 0)
      throw new BadRequestException('Stock movement would create negative quantities');
    await this.prisma.stockLevel.update({ where: { id: level.id }, data: next });
    
    const movement = await this.prisma.stockMovement.create({
      data: { 
        tenantId, materialId: dto.materialId, type: dto.type, 
        quantity: dto.quantity, referenceType: dto.referenceType, 
        referenceId: dto.referenceId, locationId: dto.locationId 
      },
      include: { material: true, location: true },
    });

    if (dto.postToAccounting && (dto.type === 'IN' || dto.type === 'OUT')) {
      const material = await this.prisma.material.findUnique({ where: { id: dto.materialId } });
      if (!material) throw new BadRequestException('Material not found for accounting');
      if (!material.currentCost || material.currentCost <= 0) {
        throw new BadRequestException('Cannot post to accounting: Material has 0 cost. Please update the material cost first.');
      }

      const totalValue = material.currentCost * dto.quantity;

      const getOrCreateAccount = async (code: string, name: string, type: string) => {
        let acc = await this.prisma.accountingAccount.findUnique({ where: { code } });
        if (!acc) acc = await this.prisma.accountingAccount.create({ data: { tenantId, code, name, type } });
        return acc;
      };

      const inventoryAccount = await getOrCreateAccount('1200', 'Inventory Asset', 'ASSET');
      
      let debitAccountId = '';
      let creditAccountId = '';
      let desc = '';

      if (dto.type === 'IN') {
        debitAccountId = inventoryAccount.id;
        if (dto.accountingType === 'OPENING') {
          const equityAccount = await getOrCreateAccount('3000', 'Opening Balance Equity', 'EQUITY');
          creditAccountId = equityAccount.id;
          desc = `Opening Balance: ${material.name}`;
        } else {
          const expenseAccount = await getOrCreateAccount('5000', 'Inventory Adjustment', 'EXPENSE');
          creditAccountId = expenseAccount.id;
          desc = `Inventory Found/Correction: ${material.name}`;
        }
      } else if (dto.type === 'OUT') {
        creditAccountId = inventoryAccount.id;
        const expenseAccount = await getOrCreateAccount('5000', 'Inventory Adjustment', 'EXPENSE');
        debitAccountId = expenseAccount.id;
        desc = dto.accountingType === 'WASTAGE' ? `Wastage/Damaged: ${material.name}` : `Inventory Correction: ${material.name}`;
      }

      await this.prisma.accountingJournalEntry.create({
        data: {
          tenantId,
          sourceType: 'MANUAL',
          sourceId: movement.id,
          description: desc,
          lines: {
            create: [
              { accountId: debitAccountId, debit: totalValue, credit: 0, materialId: material.id, qty: dto.quantity, unit: material.stockUnit },
              { accountId: creditAccountId, debit: 0, credit: totalValue, materialId: material.id, qty: dto.quantity, unit: material.stockUnit }
            ]
          }
        }
      });
    }

    return movement;
  }

  // ─── Stock Locations ──────────────────────────────────────────────────────
  async listLocations(tenantId: string) {
    return this.prisma.stockLocation.findMany({
      where: { tenantId },
      orderBy: { name: 'asc' },
    });
  }

  async createLocation(tenantId: string, dto: any) {
    if (dto.isDefault) {
      await this.prisma.stockLocation.updateMany({ where: { tenantId }, data: { isDefault: false } });
    }
    return this.prisma.stockLocation.create({
      data: { tenantId, name: dto.name, description: dto.description, isDefault: !!dto.isDefault },
    });
  }

  async updateLocation(id: string, tenantId: string, dto: any) {
    if (dto.isDefault) {
      await this.prisma.stockLocation.updateMany({ where: { tenantId }, data: { isDefault: false } });
    }
    return this.prisma.stockLocation.update({
      where: { id },
      data: { name: dto.name, description: dto.description, isDefault: !!dto.isDefault },
    });
  }

  async deleteLocation(id: string, tenantId: string) {
    const refs = await this.prisma.stockLevel.count({ where: { locationId: id } });
    if (refs > 0) throw new BadRequestException('Cannot delete location in use by stock levels');
    await this.prisma.stockLocation.delete({ where: { id } });
    return { deleted: true };
  }

  // ─── Suppliers ────────────────────────────────────────────────────────────

  async listSuppliers(tenantId: string) {
    return this.prisma.supplier.findMany({ where: { tenantId }, include: { purchaseOrders: true }, orderBy: { name: 'asc' } });
  }

  async createSupplier(dto: CreateSupplierDto, tenantId: string) {
    return this.prisma.supplier.create({ data: { tenantId, name: dto.name, contactInfo: dto.contactInfo } });
  }

  async updateSupplier(id: string, dto: UpdateSupplierDto, tenantId: string) {
    const supplier = await this.prisma.supplier.findFirst({ where: { id, tenantId } });
    if (!supplier) throw new NotFoundException('Supplier not found');
    return this.prisma.supplier.update({ where: { id }, data: { ...(dto.name !== undefined ? { name: dto.name } : {}), ...(dto.contactInfo !== undefined ? { contactInfo: dto.contactInfo } : {}) } });
  }

  async deleteSupplier(id: string, tenantId: string) {
    const supplier = await this.prisma.supplier.findFirst({ where: { id, tenantId } });
    if (!supplier) throw new NotFoundException('Supplier not found');
    const poCount = await this.prisma.purchaseOrder.count({ where: { supplierId: id } });
    if (poCount > 0) throw new BadRequestException('Cannot delete supplier — has purchase orders');
    await this.prisma.supplier.delete({ where: { id } });
    return { deleted: true };
  }

  // ─── Purchase Orders ──────────────────────────────────────────────────────

  async listPurchaseOrders(tenantId: string) {
    return this.prisma.purchaseOrder.findMany({
      where: { tenantId },
      include: { supplier: true, order: { select: { id: true, orderNumber: true } }, items: { include: { material: true } } },
      orderBy: { createdAt: 'desc' },
    });
  }

  async createPurchaseOrder(dto: CreatePurchaseOrderDto, tenantId: string) {
    const orderNumber = await this.sequence.next(tenantId, 'PURCHASE_ORDER');
    const po = await this.prisma.purchaseOrder.create({
      data: {
        tenantId, supplierId: dto.supplierId, orderId: dto.orderId,
        orderNumber,
        status: dto.status ?? 'DRAFT',
        expectedDate: dto.expectedDate ? new Date(dto.expectedDate) : undefined,
        items: { create: dto.items.map(item => ({ tenantId, materialId: item.materialId, quantity: item.quantity, unitPrice: item.unitPrice ?? 0 })) },
      },
      include: { supplier: true, items: { include: { material: true } } },
    });
    for (const item of po.items) {
      await this.prisma.stockLevel.upsert({
        where: { tenantId_materialId_locationId: { tenantId, materialId: item.materialId, locationId: null as any } },
        update: { quantityOnOrder: { increment: item.quantity } },
        create: { tenantId, materialId: item.materialId, quantityOnOrder: item.quantity, locationId: null },
      });
    }
    return po;
  }

  async updatePurchaseOrderStatus(id: string, dto: UpdatePurchaseOrderStatusDto, tenantId: string) {
    const po = await this.prisma.purchaseOrder.findFirst({
      where: { id, tenantId },
      include: { items: { include: { material: true } }, supplier: true },
    });
    if (!po) throw new NotFoundException('Purchase order not found');
    const valid: Record<string, string[]> = { DRAFT: ['ORDERED', 'CANCELLED'], ORDERED: ['RECEIVED', 'CANCELLED'], RECEIVED: [], CANCELLED: [] };
    if (!valid[po.status]?.includes(dto.status)) throw new BadRequestException(`Cannot transition from ${po.status} to ${dto.status}`);
    if (dto.status === 'RECEIVED') {
      for (const item of po.items) {
        await this.prisma.stockLevel.upsert({
          where: { tenantId_materialId_locationId: { tenantId, materialId: item.materialId, locationId: null as any } },
          update: { quantityAvailable: { increment: item.quantity }, quantityOnOrder: { decrement: item.quantity } },
          create: { tenantId, materialId: item.materialId, quantityAvailable: item.quantity, locationId: null },
        });
        await this.prisma.stockMovement.create({ data: { tenantId, materialId: item.materialId, type: 'IN', quantity: item.quantity, referenceType: 'purchase_received', referenceId: po.id, locationId: null } });

        // Weighted-average landed cost: fold this receipt into Material.currentCost
        // new avg = (old_qty * old_cost + received_qty * unit_price) / (old_qty + received_qty)
        if (item.unitPrice && item.unitPrice > 0) {
          const material = await this.prisma.material.findFirst({ where: { id: item.materialId, tenantId } });
          if (material) {
            const level = await this.prisma.stockLevel.findFirst({ where: { tenantId, materialId: item.materialId, locationId: null } });
            const existingQty = Math.max(0, (level?.quantityAvailable ?? 0) - item.quantity);
            const existingCost = Number(material.currentCost || 0);
            const newQty = existingQty + item.quantity;
            const newCost = newQty > 0
              ? ((existingQty * existingCost) + (item.quantity * item.unitPrice)) / newQty
              : item.unitPrice;
            await this.prisma.material.update({
              where: { id: item.materialId },
              data: { currentCost: newCost },
            });
            await this.prisma.materialPriceHistory.create({
              data: {
                tenantId,
                materialId: item.materialId,
                price: newCost,
                notes: `Received on PO ${po.id}`,
              },
            }).catch(() => { /* non-fatal */ });
          }
        }
      }

      // Stage 1 — post PO receipt JE (Dr Inventory / Cr AP) with per-line detail.
      await this.productionAccounting.postPurchaseReceivedJe({
        tenantId,
        poId: po.id,
        poNumber: po.orderNumber,
        supplierId: po.supplierId,
        supplierName: po.supplier?.name ?? null,
        items: po.items.map((it: any) => ({
          materialId: it.materialId,
          materialName: it.material?.name ?? it.materialId,
          quantity: it.quantity,
          unitPrice: it.unitPrice ?? 0,
          stockUnit: it.material?.stockUnit ?? null,
        })),
      });
    }

    // Releasing an ORDERED PO: return the on-order qty so demand/availability stay honest.
    if (dto.status === 'CANCELLED' && po.status === 'ORDERED') {
      for (const item of po.items) {
        await this.prisma.stockLevel.updateMany({
          where: { tenantId, materialId: item.materialId, locationId: null },
          data: { quantityOnOrder: { decrement: item.quantity } },
        });
        await this.prisma.stockMovement.create({
          data: {
            tenantId,
            materialId: item.materialId,
            type: 'RELEASED',
            quantity: item.quantity,
            referenceType: 'purchase_cancelled',
            referenceId: po.id,
            locationId: null,
          },
        });
      }
    }

    return this.prisma.purchaseOrder.update({ where: { id }, data: { status: dto.status }, include: { supplier: true, items: { include: { material: true } } } });
  }

  // ─── Material Requirements / Availability ─────────────────────────────────

  async calculateMaterialRequirements(configuredItemId: string, tenantId: string) {
    const bomRows = await this.bomService.generateBOM(configuredItemId, tenantId);
    await this.prisma.materialRequirement.deleteMany({ where: { tenantId, configuredItemId } });
    const grouped = new Map<string, number>();
    for (const row of bomRows) {
      if (!row.materialId) continue;
      const qty = row.width && row.height ? (row.width * row.height * row.quantity) / 1000000 : row.quantity;
      grouped.set(row.materialId, (grouped.get(row.materialId) || 0) + qty);
    }
    if (grouped.size > 0) {
      await this.prisma.materialRequirement.createMany({
        data: Array.from(grouped.entries()).map(([materialId, requiredQuantity]) => ({ tenantId, configuredItemId, materialId, requiredQuantity })),
      });
    }
    return this.prisma.materialRequirement.findMany({ where: { tenantId, configuredItemId }, include: { material: true } });
  }

  async listMaterialRequirements(tenantId: string) {
    return this.prisma.materialRequirement.findMany({
      where: { tenantId },
      include: { material: true, configuredItem: { include: { order: { select: { id: true, orderNumber: true } }, model: true } } },
      orderBy: { createdAt: 'desc' },
    });
  }

  async checkMaterialAvailability(orderId: string, tenantId: string) {
    const configuredItems = await this.prisma.configuredItem.findMany({ where: { tenantId, orderId }, include: { model: true } });
    for (const ci of configuredItems) {
      const existing = await this.prisma.materialRequirement.count({ where: { tenantId, configuredItemId: ci.id } });
      if (!existing) await this.calculateMaterialRequirements(ci.id, tenantId);
    }
    const requirements = await this.prisma.materialRequirement.findMany({ where: { tenantId, configuredItem: { orderId } }, include: { material: true } });
    const grouped = new Map<string, { material: any; required: number }>();
    for (const row of requirements) {
      const current = grouped.get(row.materialId) || { material: row.material, required: 0 };
      current.required += row.requiredQuantity;
      grouped.set(row.materialId, current);
    }
    const shortages = [];
    for (const [materialId, value] of grouped.entries()) {
      const levels = await this.prisma.stockLevel.findMany({ where: { tenantId, materialId } });
      const totalAvailable = levels.reduce((acc, l) => acc + (l.quantityAvailable - l.quantityReserved), 0);
      if (totalAvailable < value.required) shortages.push({ materialId, material: value.material, required: value.required, available: totalAvailable, shortage: value.required - totalAvailable });
    }

    // Also check sheet-size availability (hard block)
    const sheetCheck = await this.checkSheetSizeAvailability(orderId, tenantId);
    const sheetShortages = sheetCheck.status === 'SHORTAGE' ? sheetCheck.shortages : [];
    const sheetNoFit = sheetCheck.noFit || [];

    const hasIssues = shortages.length > 0 || sheetShortages.length > 0 || sheetNoFit.length > 0;
    return {
      status: hasIssues ? 'SHORTAGE' : 'OK',
      shortages,
      sheetShortages,
      sheetNoFit,
    };
  }

  async reserveMaterialsForOrder(orderId: string, tenantId: string) {
    const availability = await this.checkMaterialAvailability(orderId, tenantId);
    if (availability.status === 'SHORTAGE') throw new BadRequestException({ message: 'Materials not available', shortages: availability.shortages });
    const requirements = await this.prisma.materialRequirement.findMany({ where: { tenantId, configuredItem: { orderId } } });
    const grouped = new Map<string, number>();
    for (const row of requirements) grouped.set(row.materialId, (grouped.get(row.materialId) || 0) + row.requiredQuantity);
    for (const [materialId, required] of grouped.entries()) {
      const level = await this.prisma.stockLevel.findFirst({ where: { tenantId, materialId } }); // Pick first available for reservation
      if (!level || level.quantityAvailable < required) throw new BadRequestException('Cannot reserve more than available stock');
      await this.prisma.stockLevel.update({ where: { id: level.id }, data: { quantityAvailable: { decrement: required }, quantityReserved: { increment: required } } });
      await this.prisma.stockMovement.create({ data: { tenantId, materialId, type: 'RESERVED', quantity: required, referenceType: 'order', referenceId: orderId, locationId: level.locationId } });
    }
    return { success: true };
  }

  /**
   * Auto-deduct stock for STOCK_ONLY parts when a PCO is posted.
   * Only deducts materials where the BOM part has sourcingStrategy = 'STOCK_ONLY'.
   * Creates ISSUED stock movements and decrements available quantity.
   */
  async deductStockOnlyParts(orderId: string, tenantId: string) {
    const configuredItems = await this.prisma.configuredItem.findMany({
      where: { tenantId, orderId },
    });

    const deductions: Array<{ materialId: string; quantity: number }> = [];

    for (const ci of configuredItems) {
      const bomRows = await this.bomService.generateBOM(ci.id, tenantId);
      for (const _row of bomRows) {
        const row = _row as any;
        if (row.sourcingStrategy !== 'STOCK_ONLY') continue;
        if (!row.materialId || row.quantity <= 0) continue;
        deductions.push({ materialId: row.materialId, quantity: row.quantity });
      }
    }

    // Group by material
    const grouped = new Map<string, number>();
    for (const d of deductions) {
      grouped.set(d.materialId, (grouped.get(d.materialId) || 0) + d.quantity);
    }

    const results: Array<{ materialId: string; deducted: number; remaining: number }> = [];
    for (const [materialId, required] of grouped.entries()) {
      const level = await this.prisma.stockLevel.findFirst({ where: { tenantId, materialId } });
      if (!level) continue; // No stock record — skip silently
      const deductAmount = Math.min(required, level.quantityAvailable);
      if (deductAmount <= 0) continue;

      await this.prisma.stockLevel.update({
        where: { id: level.id },
        data: { quantityAvailable: { decrement: deductAmount } },
      });
      await this.prisma.stockMovement.create({
        data: {
          tenantId,
          materialId,
          type: 'OUT',
          quantity: deductAmount,
          referenceType: 'order',
          referenceId: orderId,
          locationId: level.locationId,
        },
      });
      results.push({ materialId, deducted: deductAmount, remaining: level.quantityAvailable - deductAmount });
    }

    return { success: true, deductions: results };
  }

  // ─── Generic Requisitions ──────────────────────────────────────────────────

  async listRequisitions(tenantId: string) {
    return this.prisma.requisition.findMany({
      where: { tenantId },
      include: { items: { include: { material: true } } },
      orderBy: { createdAt: 'desc' },
    });
  }

  async createRequisition(dto: CreateRequisitionDto, tenantId: string, userId: string) {
    const requestNo = await this.sequence.next(tenantId, 'REQUISITION');
    return this.prisma.requisition.create({
      data: {
        tenantId,
        requestNo,
        department: dto.department,
        notes: dto.notes,
        requesterId: userId,
        status: 'DRAFT',
        items: {
          create: dto.items.map(i => ({
            materialId: i.materialId,
            requestedQty: i.requestedQty,
            unit: i.unit,
            remarks: i.remarks,
          })),
        },
      },
      include: { items: { include: { material: true } } },
    });
  }

  async submitRequisition(id: string, tenantId: string) {
    const req = await this.prisma.requisition.findFirst({ where: { id, tenantId } });
    if (!req) throw new NotFoundException('Requisition not found');
    return this.prisma.requisition.update({
      where: { id },
      data: { status: 'SUBMITTED' },
    });
  }

  async approveRequisition(id: string, dto: ApproveRequisitionDto, tenantId: string, userId: string) {
    const req = await this.prisma.requisition.findFirst({ where: { id, tenantId }, include: { items: true } });
    if (!req) throw new NotFoundException('Requisition not found');
    
    for (const approval of dto.approvals) {
      const item = req.items.find(i => i.id === approval.itemId);
      if (item) {
        await this.prisma.requisitionItem.update({
          where: { id: item.id },
          data: {
            approvedQty: approval.approvedQty,
            itemStatus: approval.approvedQty > 0 ? 'APPROVED' : 'PENDING'
          }
        });
      }
    }
    
    const updatedReq = await this.prisma.requisition.findFirst({ where: { id, tenantId }, include: { items: true } });
    const totalRequested = updatedReq?.items.reduce((acc, item) => acc + item.requestedQty, 0) || 0;
    const totalApproved = updatedReq?.items.reduce((acc, item) => acc + item.approvedQty, 0) || 0;
    
    const status = totalApproved >= totalRequested ? 'APPROVED' : 'PARTLY_APPROVED';
    
    return this.prisma.requisition.update({
      where: { id },
      data: { status, approvedBy: userId },
      include: { items: { include: { material: true } } },
    });
  }

  async issueRequisition(id: string, dto: IssueRequisitionDto, tenantId: string, userId: string) {
    const req = await this.prisma.requisition.findFirst({ where: { id, tenantId }, include: { items: { include: { material: true } } } });
    if (!req) throw new NotFoundException('Requisition not found');

    for (const issue of dto.issues) {
      const item = req.items.find(i => i.id === issue.itemId);
      if (item && issue.issueQty > 0) {
        const maxIssuable = Math.max(0, item.approvedQty - item.issuedQty);
        const finalQty = Math.min(issue.issueQty, maxIssuable);
        
        if (finalQty > 0) {
          // Update item
          const newIssued = item.issuedQty + finalQty;
          const itemStatus = newIssued >= item.approvedQty ? 'ISSUED' : 'PARTLY_ISSUED';
          await this.prisma.requisitionItem.update({
            where: { id: item.id },
            data: { issuedQty: newIssued, itemStatus }
          });

          // Update stock and create movement
          const level = await this.prisma.stockLevel.findFirst({ where: { tenantId, materialId: item.materialId } });
          if (level) {
            await this.prisma.stockLevel.update({
              where: { id: level.id },
              data: { quantityAvailable: { decrement: finalQty } }
            });
          }
          await this.prisma.stockMovement.create({
            data: {
              tenantId,
              materialId: item.materialId,
              type: 'OUT',
              quantity: finalQty,
              referenceType: 'REQUISITION',
              referenceId: id,
              locationId: level?.locationId
            }
          });
        }
      }
    }

    const updatedReq = await this.prisma.requisition.findFirst({ where: { id, tenantId }, include: { items: true } });
    const totalApproved = updatedReq?.items.reduce((acc, item) => acc + item.approvedQty, 0) || 0;
    const totalIssued = updatedReq?.items.reduce((acc, item) => acc + item.issuedQty, 0) || 0;
    
    const status = totalIssued >= totalApproved && totalApproved > 0 ? 'ISSUED' : 'PARTLY_ISSUED';
    
    return this.prisma.requisition.update({
      where: { id },
      data: { status, issuedBy: userId, notes: req.notes ? `${req.notes}\n${dto.notes || ''}` : dto.notes },
      include: { items: { include: { material: true } } },
    });
  }

  // ─── Material Requisitions (Production) ──────────────────────────────────

  async listMaterialRequisitions(tenantId: string, orderId?: string) {
    const where: any = { tenantId };
    if (orderId) where.workOrderId = orderId;
    return this.prisma.materialRequisition.findMany({
      where,
      include: { items: { include: { material: true } } },
      orderBy: { createdAt: 'desc' },
    });
  }

  async createMaterialRequisition(dto: CreateMaterialRequisitionDto, tenantId: string, userId: string) {
    const requisitionNo = await this.sequence.next(tenantId, 'MATERIAL_REQUISITION');
    return this.prisma.materialRequisition.create({
      data: {
        tenantId,
        requisitionNo,
        department: dto.department,
        workOrderId: dto.workOrderId,
        notes: dto.notes,
        requestedBy: userId,
        status: 'DRAFT',
        items: {
          create: dto.items.map(i => ({
            materialId: i.materialId,
            salesOrderId: i.salesOrderId,
            workOrderId: dto.workOrderId || i.workOrderId,
            requestedQty: i.requestedQty,
            unit: i.unit,
            notes: i.notes,
          })),
        },
      },
      include: { items: { include: { material: true } } },
    });
  }

  async submitMaterialRequisition(id: string, tenantId: string) {
    const req = await this.prisma.materialRequisition.findFirst({ where: { id, tenantId } });
    if (!req) throw new NotFoundException('Material Requisition not found');
    return this.prisma.materialRequisition.update({
      where: { id },
      data: { status: 'SUBMITTED' },
    });
  }

  async approveMaterialRequisition(id: string, dto: ApproveRequisitionDto, tenantId: string, userId: string) {
    const req = await this.prisma.materialRequisition.findFirst({ where: { id, tenantId }, include: { items: true } });
    if (!req) throw new NotFoundException('Material Requisition not found');
    
    for (const approval of dto.approvals) {
      const item = req.items.find(i => i.id === approval.itemId);
      if (item) {
        await this.prisma.materialRequisitionItem.update({
          where: { id: item.id },
          data: {
            approvedQty: approval.approvedQty,
            status: approval.approvedQty > 0 ? 'APPROVED' : 'PENDING'
          }
        });
      }
    }
    
    const updatedReq = await this.prisma.materialRequisition.findFirst({ where: { id, tenantId }, include: { items: true } });
    const totalRequested = updatedReq?.items.reduce((acc, item) => acc + item.requestedQty, 0) || 0;
    const totalApproved = updatedReq?.items.reduce((acc, item) => acc + item.approvedQty, 0) || 0;
    
    const status = totalApproved >= totalRequested ? 'APPROVED' : 'PARTLY_APPROVED';
    
    return this.prisma.materialRequisition.update({
      where: { id },
      data: { status, approvedBy: userId },
      include: { items: { include: { material: true } } },
    });
  }

  async issueMaterialRequisition(id: string, dto: IssueRequisitionDto, tenantId: string, userId: string) {
    const req = await this.prisma.materialRequisition.findFirst({ where: { id, tenantId }, include: { items: { include: { material: true } } } });
    if (!req) throw new NotFoundException('Material Requisition not found');

    // Accumulate accounting lines for a single JE at the end of this issue run.
    const jeLines: Array<{ materialId: string; materialName: string; quantity: number; unitCost: number; stockUnit: string | null }> = [];
    let jeTotal = 0;

    for (const issue of dto.issues) {
      const item = req.items.find(i => i.id === issue.itemId);
      if (item && issue.issueQty > 0) {
        const maxIssuable = Math.max(0, item.approvedQty - item.issuedQty);
        const finalQty = Math.min(issue.issueQty, maxIssuable);
        
        if (finalQty > 0) {
          const cost = item.material.currentCost || 0;
          const lineCost = finalQty * cost;

          // Snapshot BOM-estimated cost for later variance reporting.
          // Pick the latest MaterialRequirement qty × Material.currentCost at issue time.
          const mr = await this.prisma.materialRequirement.findFirst({
            where: { tenantId, materialId: item.materialId, configuredItem: { orderId: req.workOrderId ?? undefined } },
            include: { material: true },
          });
          const bomEstimatedLine = mr
            ? (Number(mr.requiredQuantity || 0) * Number(mr.material?.currentCost || 0))
            : undefined;

          const newIssued = item.issuedQty + finalQty;
          const itemStatus = newIssued >= item.approvedQty ? 'ISSUED' : 'PARTLY_ISSUED';
          await this.prisma.materialRequisitionItem.update({
            where: { id: item.id },
            data: {
              issuedQty: newIssued,
              status: itemStatus,
              unitCostAtIssue: cost,
              lineCost: (item.lineCost || 0) + lineCost,
              ...(bomEstimatedLine !== undefined && !item.bomEstimatedCost
                ? { bomEstimatedCost: bomEstimatedLine }
                : {}),
            }
          });

          const level = await this.prisma.stockLevel.findFirst({ where: { tenantId, materialId: item.materialId } });
          if (level) {
            await this.prisma.stockLevel.update({
              where: { id: level.id },
              data: { quantityAvailable: { decrement: finalQty } }
            });
          }
          await this.prisma.stockMovement.create({
            data: {
              tenantId,
              materialId: item.materialId,
              type: 'OUT',
              quantity: finalQty,
              referenceType: 'MATERIAL_REQUISITION',
              referenceId: id,
              locationId: level?.locationId
            }
          });

          jeLines.push({
            materialId: item.materialId,
            materialName: item.material?.name ?? item.materialId,
            quantity: finalQty,
            unitCost: cost,
            stockUnit: item.material?.stockUnit ?? null,
          });
          jeTotal += lineCost;
        }
      }
    }

    const updatedReq = await this.prisma.materialRequisition.findFirst({ where: { id, tenantId }, include: { items: true } });
    const totalApproved = updatedReq?.items.reduce((acc, item) => acc + item.approvedQty, 0) || 0;
    const totalIssued = updatedReq?.items.reduce((acc, item) => acc + item.issuedQty, 0) || 0;
    
    const status = totalIssued >= totalApproved && totalApproved > 0 ? 'ISSUED' : 'PARTLY_ISSUED';

    // Stage 1 — post the single aggregate JE for this issue run.
    // Dr WIP (or COGS when wipMode=DIRECT_COGS) / Cr Inventory.
    if (jeTotal > 0) {
      await this.productionAccounting.postMaterialIssueJe({
        tenantId,
        requisitionId: id,
        requisitionNo: req.requisitionNo,
        workOrderId: req.workOrderId ?? null,
        totalValue: jeTotal,
        lines: jeLines,
      });
    }

    return this.prisma.materialRequisition.update({
      where: { id },
      data: { status, issuedBy: userId, notes: req.notes ? `${req.notes}\n${dto.notes || ''}` : dto.notes },
      include: { items: { include: { material: true } } },
    });
  }

  async getActualCost(orderId: string, tenantId: string) {
    const items = await this.prisma.materialRequisitionItem.findMany({
      where: { requisition: { tenantId, workOrderId: orderId } },
      include: { material: true },
    });

    return items.map(item => ({
      materialId: item.materialId,
      materialName: item.material.name,
      materialCode: item.material.code,
      issuedQty: item.issuedQty,
      unitCost: item.unitCostAtIssue,
      lineCost: item.lineCost,
    }));
  }
  // ─── Thickness Substitution Suggestions ───────────────────────────

  async suggestThicknessSubstitutions(orderId: string, tenantId: string) {
    const availability = await this.checkMaterialAvailability(orderId, tenantId);
    const shortMaterials = availability.shortages.filter((m: any) => m.material?.thickness);

    if (shortMaterials.length === 0) return { suggestions: [] };

    // Get all materials with stock for potential substitution
    const allMaterials = await this.prisma.material.findMany({
      where: { tenantId },
      include: { stockLevels: true },
    });

    const suggestions: any[] = [];

    for (const short of shortMaterials) {
      const alts: any[] = [];
      const shortThickness = short.material?.thickness;
      const baseName = (short.material?.name || '').replace(/\d+\s*mm/i, '').trim().toLowerCase();

      const candidates = allMaterials.filter((m: any) => {
        if (m.id === short.materialId) return false;
        const mName = m.name.replace(/\d+\s*mm/i, '').trim().toLowerCase();
        const available = m.stockLevels?.[0]?.quantityAvailable || 0;
        return available > 0 && m.thickness && mName === baseName;
      });

      // Direct replacement (same thickness)
      for (const c of candidates) {
        if (c.thickness === shortThickness) {
          alts.push({
            type: 'DIRECT',
            materials: [{ id: c.id, name: c.name, code: c.code, thickness: c.thickness, available: c.stockLevels?.[0]?.quantityAvailable || 0 }],
            totalThickness: c.thickness,
            note: `Direct substitute: ${c.name}`,
          });
        }
      }

      // Combined thickness (e.g., 25mm + 5mm = 30mm)
      if (shortThickness) {
        for (let i = 0; i < candidates.length; i++) {
          for (let j = i; j < candidates.length; j++) {
            const t1 = candidates[i].thickness || 0;
            const t2 = candidates[j].thickness || 0;
            if (t1 + t2 === shortThickness) {
              alts.push({
                type: 'COMBINED',
                materials: [
                  { id: candidates[i].id, name: candidates[i].name, code: candidates[i].code, thickness: t1, available: candidates[i].stockLevels?.[0]?.quantityAvailable || 0 },
                  { id: candidates[j].id, name: candidates[j].name, code: candidates[j].code, thickness: t2, available: candidates[j].stockLevels?.[0]?.quantityAvailable || 0 },
                ],
                totalThickness: t1 + t2,
                note: `Press combine: ${t1}mm + ${t2}mm = ${shortThickness}mm`,
              });
            }
          }
        }
      }

      if (alts.length > 0) {
        suggestions.push({
          originalMaterial: short.material?.name || '?',
          originalThickness: shortThickness,
          shortage: short.shortage,
          alternatives: alts,
        });
      }
    }

    return { suggestions };
  }
}
