import { BadRequestException, Injectable, Logger, NotFoundException } from '@nestjs/common';
import { Cron, CronExpression } from '@nestjs/schedule';
import { PrismaService } from '../prisma/prisma.service';

export interface AggregatedRow {
  materialId: string;
  code: string;
  name: string;
  category: string;
  unit: string;
  onHand: number;
  reserved: number;
  onOrder: number;
  requiredFromPcoDrafts: number;
  requiredFromOrders: number;
  totalRequired: number;
  shortage: number;
}

@Injectable()
export class DemandService {
  private readonly logger = new Logger(DemandService.name);

  constructor(private readonly prisma: PrismaService) {}

  async aggregate(tenantId: string, filters: { materialCategory?: string }) {
    const materials = await this.prisma.material.findMany({
      where: { tenantId, ...(filters.materialCategory ? { category: filters.materialCategory } : {}) },
      select: { id: true, code: true, name: true, category: true, unit: true, bomUnit: true },
      orderBy: { name: 'asc' },
    });
    if (!materials.length) return [] as AggregatedRow[];

    const materialIds = materials.map((m) => m.id);

    // on-hand / reserved / on-order
    const stockRows = await this.prisma.stockLevel.groupBy({
      by: ['materialId'],
      where: { tenantId, materialId: { in: materialIds } },
      _sum: { quantityAvailable: true, quantityReserved: true, quantityOnOrder: true },
    });
    const stockMap = new Map(
      stockRows.map((s) => [
        s.materialId,
        {
          onHand: s._sum.quantityAvailable ?? 0,
          reserved: s._sum.quantityReserved ?? 0,
          onOrder: s._sum.quantityOnOrder ?? 0,
        },
      ]),
    );

    // Required from posted orders — sum MaterialRequirement joined via ConfiguredItem.orderId to active orders.
    const activeOrders = await this.prisma.productionOrder.findMany({
      where: { tenantId, status: { in: ['DRAFT', 'CONFIRMED', 'IN_PROGRESS'] as any } },
      select: { id: true },
    });
    const activeOrderIds = activeOrders.map((o) => o.id);
    const configuredItems = activeOrderIds.length
      ? await this.prisma.configuredItem.findMany({
          where: { tenantId, orderId: { in: activeOrderIds } },
          select: { id: true },
        })
      : [];
    const ciIds = configuredItems.map((c) => c.id);
    const reqRows = ciIds.length
      ? await this.prisma.materialRequirement.groupBy({
          by: ['materialId'],
          where: { tenantId, configuredItemId: { in: ciIds }, materialId: { in: materialIds } },
          _sum: { requiredQuantity: true },
        })
      : [];
    const reqOrdersMap = new Map(reqRows.map((r) => [r.materialId, r._sum.requiredQuantity ?? 0]));

    // Required from DRAFT PCOs — read costingJson.materialLines[].required per item's materialId.
    const draftPcoItems = await this.prisma.preCalculatedOrderItem.findMany({
      where: { tenantId, preCalculatedOrder: { status: 'DRAFT' } },
      select: { costingJson: true, quantity: true },
    });
    const reqPcoMap = new Map<string, number>();
    for (const it of draftPcoItems) {
      const lines = (it.costingJson as any)?.materialLines as any[] | undefined;
      if (!Array.isArray(lines)) continue;
      for (const line of lines) {
        if (!line.materialId) continue;
        const q = Number(line.required || 0);
        reqPcoMap.set(line.materialId, (reqPcoMap.get(line.materialId) || 0) + q);
      }
    }

    const results: AggregatedRow[] = materials.map((m) => {
      const stock = stockMap.get(m.id) || { onHand: 0, reserved: 0, onOrder: 0 };
      const reqOrders = reqOrdersMap.get(m.id) || 0;
      const reqPco = reqPcoMap.get(m.id) || 0;
      const totalRequired = reqOrders + reqPco;
      const shortage = Math.max(0, totalRequired - stock.onHand - stock.onOrder);
      return {
        materialId: m.id,
        code: m.code,
        name: m.name,
        category: m.category,
        unit: m.bomUnit || m.unit,
        onHand: stock.onHand,
        reserved: stock.reserved,
        onOrder: stock.onOrder,
        requiredFromPcoDrafts: reqPco,
        requiredFromOrders: reqOrders,
        totalRequired,
        shortage,
      };
    });
    return results.sort((a, b) => b.shortage - a.shortage);
  }

  async generatePurchaseOrder(tenantId: string, supplierId: string, materialIds: string[]) {
    if (!supplierId) throw new BadRequestException('supplierId is required');
    if (!materialIds?.length) throw new BadRequestException('Choose at least one material');
    const supplier = await this.prisma.supplier.findFirst({ where: { id: supplierId, tenantId } });
    if (!supplier) throw new NotFoundException('Supplier not found');

    const aggregated = await this.aggregate(tenantId, {});
    const pickedRows = aggregated.filter((r) => materialIds.includes(r.materialId) && r.shortage > 0);
    if (!pickedRows.length) throw new BadRequestException('No shortage among selected materials');

    return this.prisma.purchaseOrder.create({
      data: {
        tenantId,
        supplierId,
        status: 'DRAFT',
        items: {
          create: pickedRows.map((row) => ({
            tenantId,
            materialId: row.materialId,
            quantity: row.shortage,
            unitPrice: 0,
          })),
        },
      },
      include: { items: true, supplier: true },
    });
  }

  // ─── Automated PO Generation (runs every 6 hours) ─────────────────────────

  @Cron(CronExpression.EVERY_6_HOURS)
  async handleAutoPoGeneration() {
    // Get all tenants that have materials with reorder points set
    const tenants = await this.prisma.stockLevel.findMany({
      select: { tenantId: true },
      distinct: ['tenantId'],
    });

    for (const { tenantId } of tenants) {
      try {
        await this.checkAndGeneratePos(tenantId);
      } catch (err: any) {
        this.logger.error(`Auto-PO failed for tenant ${tenantId}: ${err.message}`);
      }
    }
  }

  /**
   * Check stock levels against reorder points and auto-generate POs for materials
   * that have fallen below their minimum threshold.
   */
  private async checkAndGeneratePos(tenantId: string) {
    // Find materials where available stock is below the reorder point
    // Reorder point is stored as metadata in the material's stockUnit field pattern:
    // We use a convention: if a StockLevel has quantityAvailable < a threshold,
    // and there's no existing DRAFT/ORDERED PO for that material, create one.
    const aggregated = await this.aggregate(tenantId, {});
    const shortages = aggregated.filter(r => r.shortage > 0);
    if (!shortages.length) return;

    // Check which materials already have pending POs
    const pendingPoItems = await this.prisma.purchaseOrderItem.findMany({
      where: {
        tenantId,
        materialId: { in: shortages.map(s => s.materialId) },
        purchaseOrder: { status: { in: ['DRAFT', 'ORDERED'] } },
      },
      select: { materialId: true },
    });
    const alreadyCovered = new Set(pendingPoItems.map(p => p.materialId));

    // Filter to materials that need new POs
    const needsPo = shortages.filter(s => !alreadyCovered.has(s.materialId));
    if (!needsPo.length) return;

    // Find a default supplier (first available)
    const defaultSupplier = await this.prisma.supplier.findFirst({
      where: { tenantId },
      orderBy: { createdAt: 'asc' },
    });
    if (!defaultSupplier) {
      this.logger.warn(`No supplier found for tenant ${tenantId}, skipping auto-PO`);
      return;
    }

    // Create a single PO with all shortage materials
    const po = await this.prisma.purchaseOrder.create({
      data: {
        tenantId,
        supplierId: defaultSupplier.id,
        status: 'DRAFT',
        items: {
          create: needsPo.map(row => ({
            tenantId,
            materialId: row.materialId,
            quantity: row.shortage,
            unitPrice: 0,
          })),
        },
      },
    });

    this.logger.log(`Auto-PO created for tenant ${tenantId}: ${po.id} with ${needsPo.length} items`);
  }
}
