import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { SuggestionsService } from '../suggestions/suggestions.service';
import { createComparisonKey } from '../import/import-normalization';
import { ManageClientNameDto, ManageItemLibraryDto, UpdateAppSettingsDto } from './settings.dto';
import { AppSettingsPayload, DEFAULT_APP_SETTINGS } from './settings.types';

@Injectable()
export class SettingsService {
  constructor(
    private prisma: PrismaService,
    private suggestionsService: SuggestionsService,
  ) {}

  private normalizeSettings(record: { operations: unknown; notifications: unknown; regional: unknown }): AppSettingsPayload {
    const ops = (record.operations as unknown as AppSettingsPayload['operations']) || DEFAULT_APP_SETTINGS.operations;
    return {
      operations: {
        ...DEFAULT_APP_SETTINGS.operations,
        ...ops,
        acknowledgements: {
          ...DEFAULT_APP_SETTINGS.operations.acknowledgements,
          ...(ops?.acknowledgements || {}),
        },
        excelStatusDropdowns: {
          ...DEFAULT_APP_SETTINGS.operations.excelStatusDropdowns,
          ...(ops?.excelStatusDropdowns || {}),
        },
        delayReasons:
          Array.isArray(ops?.delayReasons) && ops.delayReasons.length > 0
            ? ops.delayReasons
            : DEFAULT_APP_SETTINGS.operations.delayReasons,
      },
      notifications: (record.notifications as unknown as AppSettingsPayload['notifications']) || DEFAULT_APP_SETTINGS.notifications,
      regional: (record.regional as unknown as AppSettingsPayload['regional']) || DEFAULT_APP_SETTINGS.regional,
    };
  }

  private mergeSettings(current: AppSettingsPayload, incoming: UpdateAppSettingsDto): AppSettingsPayload {
    return {
      operations: {
        acknowledgements: {
          ...current.operations.acknowledgements,
          ...(incoming.operations?.acknowledgements || {}),
        },
        excelMapping: incoming.operations?.excelMapping ?? current.operations.excelMapping,
        sheetWastePolicy:
          incoming.operations?.sheetWastePolicy ?? current.operations.sheetWastePolicy,
        edgeBandTrimCmPerSide:
          incoming.operations?.edgeBandTrimCmPerSide ?? current.operations.edgeBandTrimCmPerSide,
        excelStatusDropdowns:
          incoming.operations?.excelStatusDropdowns ?? current.operations.excelStatusDropdowns,
        delayReasons:
          incoming.operations?.delayReasons ?? current.operations.delayReasons ?? DEFAULT_APP_SETTINGS.operations.delayReasons,
      },
      notifications: {
        ...current.notifications,
        ...(incoming.notifications || {}),
      },
      regional: {
        ...current.regional,
        ...(incoming.regional || {}),
      },
    };
  }

  async getForTenant(tenantId: string): Promise<AppSettingsPayload> {
    const record = await this.prisma.appSetting.upsert({
      where: { tenantId },
      update: {},
      create: {
        tenantId,
        operations: DEFAULT_APP_SETTINGS.operations as any,
        notifications: DEFAULT_APP_SETTINGS.notifications as any,
        regional: DEFAULT_APP_SETTINGS.regional as any,
      },
    });

    return this.normalizeSettings(record);
  }

  async updateForTenant(tenantId: string, dto: UpdateAppSettingsDto) {
    const current = await this.getForTenant(tenantId);
    const next = this.mergeSettings(current, dto);

    const updated = await this.prisma.appSetting.upsert({
      where: { tenantId },
      update: {
        operations: next.operations as any,
        notifications: next.notifications as any,
        regional: next.regional as any,
      },
      create: {
        tenantId,
        operations: next.operations as any,
        notifications: next.notifications as any,
        regional: next.regional as any,
      },
    });

    return this.normalizeSettings(updated);
  }

  async getBranding(tenantId: string) {
    const record = await this.prisma.appSetting.upsert({
      where: { tenantId },
      update: {},
      create: {
        tenantId,
        operations: DEFAULT_APP_SETTINGS.operations as any,
        notifications: DEFAULT_APP_SETTINGS.notifications as any,
        regional: DEFAULT_APP_SETTINGS.regional as any,
      },
    });
    return {
      branding: (record.branding as any) || {},
      quoteDefaults: (record.quoteDefaults as any) || {},
    };
  }

  async updateBranding(
    tenantId: string,
    dto: { branding?: Record<string, any>; quoteDefaults?: Record<string, any> },
  ) {
    await this.getForTenant(tenantId); // ensures the row exists
    const updated = await this.prisma.appSetting.update({
      where: { tenantId },
      data: {
        ...(dto.branding !== undefined ? { branding: dto.branding as any } : {}),
        ...(dto.quoteDefaults !== undefined ? { quoteDefaults: dto.quoteDefaults as any } : {}),
      },
    });
    return {
      branding: (updated.branding as any) || {},
      quoteDefaults: (updated.quoteDefaults as any) || {},
    };
  }

  async isPushEnabledForTenant(tenantId: string) {
    const settings = await this.getForTenant(tenantId);
    return settings.notifications.pushEnabled;
  }

  async isChatEnabledForTenant(tenantId: string) {
    const settings = await this.getForTenant(tenantId);
    return settings.notifications.chatEnabled;
  }

  async isAlertBroadcastEnabledForTenant(tenantId: string) {
    const settings = await this.getForTenant(tenantId);
    return settings.notifications.alertBroadcastEnabled;
  }

  async listClientNames(tenantId: string, query?: string, page = 1, limit = 20) {
    let safePage = Math.max(1, Number(page) || 1);
    const safeLimit = Math.min(100, Math.max(1, Number(limit) || 20));
    const where = {
      tenantId,
      type: 'CLIENT_NAME',
      ...(query?.trim()
        ? { value: { contains: query.trim(), mode: 'insensitive' as const } }
        : {}),
    };

    const total = await this.prisma.suggestion.count({ where });
    const totalPages = Math.max(1, Math.ceil(total / safeLimit));
    safePage = Math.min(safePage, totalPages);
    const data = await this.prisma.suggestion.findMany({
      where,
      orderBy: { value: 'asc' },
      skip: (safePage - 1) * safeLimit,
      take: safeLimit,
    });

    return {
      data,
      meta: {
        total,
        page: safePage,
        limit: safeLimit,
        totalPages,
      },
    };
  }

  async createClientName(tenantId: string, dto: ManageClientNameDto) {
    const value = dto.value.trim();
    await this.suggestionsService.upsert(tenantId, 'CLIENT_NAME', value);
    return this.prisma.suggestion.findUnique({
      where: { tenantId_type_value: { tenantId, type: 'CLIENT_NAME', value } },
    });
  }

  async updateClientName(tenantId: string, id: string, dto: ManageClientNameDto) {
    const existing = await this.prisma.suggestion.findFirst({
      where: { id, tenantId, type: 'CLIENT_NAME' },
    });
    if (!existing) throw new NotFoundException('Client name entry not found');

    const value = dto.value.trim();
    if (!value) throw new BadRequestException('Value is required');

    const duplicate = await this.prisma.suggestion.findFirst({
      where: { tenantId, type: 'CLIENT_NAME', value, id: { not: id } },
    });
    if (duplicate) throw new BadRequestException('Client name already exists');

    return this.prisma.suggestion.update({
      where: { id },
      data: { value },
    });
  }

  async deleteClientName(tenantId: string, id: string) {
    const existing = await this.prisma.suggestion.findFirst({
      where: { id, tenantId, type: 'CLIENT_NAME' },
    });
    if (!existing) throw new NotFoundException('Client name entry not found');
    await this.prisma.suggestion.delete({ where: { id } });
    return { success: true };
  }

  async listItemLibrary(tenantId: string, query?: string, page = 1, limit = 20) {
    let safePage = Math.max(1, Number(page) || 1);
    const safeLimit = Math.min(100, Math.max(1, Number(limit) || 20));
    const where = {
      tenantId,
      ...(query?.trim()
        ? {
            OR: [
              { itemCode: { contains: query.trim(), mode: 'insensitive' as const } },
              { normalizedName: { contains: query.trim(), mode: 'insensitive' as const } },
              { normalizedNameAr: { contains: query.trim(), mode: 'insensitive' as const } },
              { productType: { contains: query.trim(), mode: 'insensitive' as const } },
              { category: { contains: query.trim(), mode: 'insensitive' as const } },
            ],
          }
        : {}),
    };

    const total = await this.prisma.itemLibrary.count({ where });
    const totalPages = Math.max(1, Math.ceil(total / safeLimit));
    safePage = Math.min(safePage, totalPages);
    const data = await this.prisma.itemLibrary.findMany({
      where,
      orderBy: [{ updatedAt: 'desc' }],
      skip: (safePage - 1) * safeLimit,
      take: safeLimit,
      include: {
        _count: { select: { items: true, variants: true } },
      },
    });

    return {
      data,
      meta: {
        total,
        page: safePage,
        limit: safeLimit,
        totalPages,
      },
    };
  }

  async createItemLibrary(tenantId: string, dto: ManageItemLibraryDto) {
    const payload = this.normalizeItemLibraryPayload(dto);
    return this.prisma.itemLibrary.create({
      data: {
        tenantId,
        ...payload,
      },
      include: { _count: { select: { items: true, variants: true } } },
    });
  }

  async updateItemLibrary(tenantId: string, id: string, dto: ManageItemLibraryDto) {
    const existing = await this.prisma.itemLibrary.findFirst({
      where: { id, tenantId },
    });
    if (!existing) throw new NotFoundException('Item library entry not found');

    const payload = this.normalizeItemLibraryPayload(dto, id);
    return this.prisma.itemLibrary.update({
      where: { id },
      data: payload,
      include: { _count: { select: { items: true, variants: true } } },
    });
  }

  async deleteItemLibrary(tenantId: string, id: string) {
    const existing = await this.prisma.itemLibrary.findFirst({
      where: { id, tenantId },
      include: { _count: { select: { items: true } } },
    });
    if (!existing) throw new NotFoundException('Item library entry not found');
    if (existing._count.items > 0) {
      throw new BadRequestException('Cannot delete an item library entry that is already linked to imported items');
    }

    await this.prisma.itemLibrary.delete({ where: { id } });
    return { success: true };
  }

  async resetImportData(tenantId: string, confirmText: string) {
    const normalized = (confirmText || '').trim().toUpperCase();
    if (normalized !== 'RESET_IMPORT_DATA') {
      throw new BadRequestException('Invalid confirmation text. Type RESET_IMPORT_DATA to continue.');
    }

    const result = await this.prisma.$transaction(async (tx) => {
      const deletedHandoffs = await tx.quantityHandoff.deleteMany({
        where: { step: { item: { tenantId } } },
      });
      const deletedHistory = await tx.stepStatusHistory.deleteMany({
        where: { step: { item: { tenantId } } },
      });
      const deletedDeps = await tx.stepDependency.deleteMany({
        where: { step: { item: { tenantId } } },
      });
      const deletedItemSteps = await tx.itemWorkflowStep.deleteMany({
        where: { item: { tenantId } },
      });
      const deletedSubProcesses = await tx.itemSubProcess.deleteMany({
        where: { item: { tenantId } },
      });
      const deletedAttachments = await tx.itemAttachment.deleteMany({
        where: { item: { tenantId } },
      });
      const deletedItems = await tx.item.deleteMany({
        where: { tenantId },
      });
      const deletedImportSessions = await tx.importSession.deleteMany({
        where: { tenantId },
      });
      const deletedVariants = await tx.itemLibraryVariant.deleteMany({
        where: { libraryItem: { tenantId } },
      });
      const deletedLibrary = await tx.itemLibrary.deleteMany({
        where: { tenantId },
      });
      const deletedSequence = await tx.itemLibrarySequence.deleteMany({
        where: { tenantId },
      });
      const deletedClientNames = await tx.suggestion.deleteMany({
        where: { tenantId, type: 'CLIENT_NAME' },
      });

      return {
        items: deletedItems.count,
        itemWorkflowSteps: deletedItemSteps.count,
        itemSubProcesses: deletedSubProcesses.count,
        quantityHandoffs: deletedHandoffs.count,
        stepStatusHistory: deletedHistory.count,
        stepDependencies: deletedDeps.count,
        itemAttachments: deletedAttachments.count,
        importSessions: deletedImportSessions.count,
        itemLibraryEntries: deletedLibrary.count,
        itemLibraryVariants: deletedVariants.count,
        itemLibrarySequence: deletedSequence.count,
        clientNames: deletedClientNames.count,
        nextItemCode: 'ITM-000000',
      };
    });

    return {
      success: true,
      ...result,
    };
  }

  private normalizeItemLibraryPayload(dto: ManageItemLibraryDto, currentId?: string) {
    const itemCode = dto.itemCode.trim();
    const normalizedName = dto.normalizedName.trim();
    const normalizedNameAr = dto.normalizedNameAr?.trim() || null;
    const productType = dto.productType.trim();
    const category = dto.category.trim();
    const comparisonKey = createComparisonKey({
      normalized_name: normalizedName,
      product_type: productType,
      category,
      length: undefined,
      width: undefined,
      height: undefined,
      thickness: undefined,
    });

    return {
      itemCode,
      normalizedName,
      normalizedNameAr,
      productType,
      category,
      comparisonKey,
    };
  }
}
