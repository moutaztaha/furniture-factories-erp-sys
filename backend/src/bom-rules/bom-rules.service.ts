import { Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { UpdateBomRulesSettingsDto, CreateBomRuleDto, UpdateBomRuleDto } from './bom-rules.dto';

/**
 * Tenant-scoped BOM rules settings.
 * One row per tenant — auto-created with defaults on first read.
 */
@Injectable()
export class BomRulesService {
  constructor(private readonly prisma: PrismaService) {}

  async getOrCreateSettings(tenantId: string) {
    const existing = await this.prisma.bomRulesSettings.findUnique({
      where: { tenantId },
    });
    if (existing) return existing;
    return this.prisma.bomRulesSettings.create({
      data: {
        tenantId,
        thicknessToleranceMm: 2,
        maxLayers: 2,
        trimAllowanceMm: 10,
      },
    });
  }

  async updateSettings(tenantId: string, dto: UpdateBomRulesSettingsDto) {
    await this.getOrCreateSettings(tenantId);
    return this.prisma.bomRulesSettings.update({
      where: { tenantId },
      data: {
        ...(dto.thicknessToleranceMm !== undefined ? { thicknessToleranceMm: dto.thicknessToleranceMm } : {}),
        ...(dto.maxLayers !== undefined ? { maxLayers: dto.maxLayers } : {}),
        ...(dto.trimAllowanceMm !== undefined ? { trimAllowanceMm: dto.trimAllowanceMm } : {}),
        ...(dto.defaultLaborRateCode !== undefined ? { defaultLaborRateCode: dto.defaultLaborRateCode } : {}),
        ...(dto.autoReserveOnPost !== undefined ? { autoReserveOnPost: dto.autoReserveOnPost } : {}),
        ...(dto.autoInvoiceOnPost !== undefined ? { autoInvoiceOnPost: dto.autoInvoiceOnPost } : {}),
      },
    });
  }

  // ─── BomRule CRUD ────────────────────────────────────────

  listRules(tenantId: string, type?: string) {
    return this.prisma.bomRule.findMany({
      where: { tenantId, ...(type ? { type } : {}), isActive: true },
      orderBy: [{ priority: 'asc' }, { createdAt: 'asc' }],
    });
  }

  createRule(tenantId: string, dto: CreateBomRuleDto) {
    return this.prisma.bomRule.create({
      data: {
        tenantId,
        name: dto.name,
        type: dto.type,
        priority: dto.priority ?? 10,
        conditionKey: dto.conditionKey,
        conditionOperator: dto.conditionOperator,
        conditionValue: dto.conditionValue,
        action: dto.action,
        actionValue: dto.actionValue,
        isActive: dto.isActive ?? true,
      },
    });
  }

  async updateRule(tenantId: string, id: string, dto: UpdateBomRuleDto) {
    const existing = await this.prisma.bomRule.findFirst({ where: { id, tenantId } });
    if (!existing) throw new NotFoundException('BOM rule not found');
    return this.prisma.bomRule.update({
      where: { id },
      data: {
        name: dto.name,
        type: dto.type,
        priority: dto.priority ?? existing.priority,
        conditionKey: dto.conditionKey,
        conditionOperator: dto.conditionOperator,
        conditionValue: dto.conditionValue,
        action: dto.action,
        actionValue: dto.actionValue,
        isActive: dto.isActive ?? existing.isActive,
      },
    });
  }

  async deleteRule(tenantId: string, id: string) {
    const existing = await this.prisma.bomRule.findFirst({ where: { id, tenantId } });
    if (!existing) throw new NotFoundException('BOM rule not found');
    return this.prisma.bomRule.delete({ where: { id } });
  }
}
