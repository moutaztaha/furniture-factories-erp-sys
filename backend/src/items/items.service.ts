import { Injectable, NotFoundException, ForbiddenException, Logger } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { buildPaginatedResponse } from '../common/dto/pagination.dto';
import { CreateItemDto, UpdateItemDto, ListItemsDto } from './items.dto';
import { convertPdfToImages } from './pdf-converter';
import { SuggestionsService } from '../suggestions/suggestions.service';
import * as path from 'path';

// Roles that bypass department-level item filtering
const BYPASS_ROLES = ['ADMIN', 'PRODUCTION_MANAGER'];

@Injectable()
export class ItemsService {
  private readonly logger = new Logger(ItemsService.name);
  constructor(
    private prisma: PrismaService,
    private suggestionsService: SuggestionsService,
  ) {}

  /**
   * Check if a user's role allows them to bypass department filtering.
   */
  private canBypassDeptFilter(user: any): boolean {
    return BYPASS_ROLES.includes(user.role) || !user.departmentId;
  }

  /**
   * Check if a specific item is visible to a user's department.
   * An item is visible if it has at least one workflow step assigned to the user's department.
   */
  private async isItemVisibleToDept(itemId: string, departmentId: string): Promise<boolean> {
    const count = await this.prisma.itemWorkflowStep.count({
      where: {
        itemId,
        workflowStep: { departmentId },
      },
    });
    return count > 0;
  }

  async create(dto: CreateItemDto, tenantId: string, user?: any) {
    // Verify order exists
    const order = await this.prisma.productionOrder.findFirst({
      where: { id: dto.orderId, tenantId },
      include: { amendments: true },
    });
    if (!order) throw new NotFoundException('Order not found');

    const item = await this.prisma.item.create({
      data: {
        tenantId,
        orderId: dto.orderId,
        productName: dto.productName,
        type: dto.type || 'STANDARD',
        quantity: dto.quantity,
        length: dto.length,
        width: dto.width,
        height: dto.height,
        thickness: dto.thickness,
        color: dto.color,
        material: dto.material || 'WOOD',
        notes: [dto.notes, `[v${(order.amendments || []).length + 2}.0 NEW ITEM]`].filter(Boolean).join(' | '),
      },
      include: { order: { select: { id: true, orderNumber: true } } },
    });

    if (['CONFIRMED', 'IN_PROGRESS'].includes(order.status)) {
      const appliedCount = (order.amendments || []).filter((a: any) => ['APPLIED', 'APPROVED'].includes(a.status)).length;
      const nextVersion = 1 + appliedCount + 1;
      const amdNumber = `${order.orderNumber}-AMD-V${nextVersion}`;
      const userId = user?.sub || user?.id || order.createdById;

      await this.prisma.orderAmendment.create({
        data: {
          tenantId,
          orderId: order.id,
          amendmentNumber: amdNumber,
          requestedById: userId,
          approvedById: userId,
          status: 'APPROVED',
          reason: `Added new item "${dto.productName}"`,
          impactLevel: 'MEDIUM',
          changesJson: [
            {
              newItemId: item.id,
              itemName: dto.productName,
              field: 'newItem',
              oldValue: '—',
              newValue: `Manually added (${dto.quantity || 1}x)`,
              productionStatus: `Added in v${nextVersion}.0`,
            },
          ],
        },
      });

      // Order amendment created above automatically marks the order as amended via order.amendments relation
    }

    // Auto-save product name for autocomplete
    await this.suggestionsService.upsert(tenantId, 'PRODUCT_NAME', dto.productName);

    return item;
  }

  async findAll(dto: ListItemsDto, tenantId: string, user?: any) {
    const { page = 1, limit = 20, sortBy = 'createdAt', sortOrder = 'desc', orderId, material } = dto;
    const skip = (page - 1) * limit;

    const where: any = { tenantId };
    if (orderId) where.orderId = orderId;
    if (material) where.material = material;

    // -- ITEM-LEVEL VISIBILITY: filter by department --
    if (user && !this.canBypassDeptFilter(user)) {
      where.workflowSteps = {
        some: {
          workflowStep: { departmentId: user.departmentId },
        },
      };
    }

    const [items, total] = await Promise.all([
      this.prisma.item.findMany({
        where,
        skip,
        take: limit,
        orderBy: { [sortBy]: sortOrder },
        include: {
          order: { select: { id: true, orderNumber: true, clientName: true } },
          workflowSteps: {
            include: { workflowStep: { include: { department: true } } },
            orderBy: { sequenceOrder: 'asc' },
          },
        },
      }),
      this.prisma.item.count({ where }),
    ]);

    return buildPaginatedResponse(items, total, page, limit);
  }

  async findOne(id: string, tenantId: string, user?: any) {
    const item = await this.prisma.item.findFirst({
      where: { id, tenantId },
      include: {
        order: true,
        workflowSteps: {
          include: {
            workflowStep: { include: { department: true, machine: true } },
            operator: { select: { id: true, name: true } },
          },
          orderBy: { sequenceOrder: 'asc' },
        },
      },
    });
    if (!item) throw new NotFoundException('Item not found');

    // -- ITEM-LEVEL VISIBILITY: check department access --
    if (user && !this.canBypassDeptFilter(user)) {
      const isVisible = await this.isItemVisibleToDept(id, user.departmentId);
      if (!isVisible) {
        throw new ForbiddenException('You do not have access to this item');
      }
    }

    return item;
  }

  /**
   * GET /items/my-work - returns only items assigned to the user's department
   * with full item details and workflow step information.
   */
  async findMyWork(tenantId: string, departmentId: string) {
    if (!departmentId) {
      throw new ForbiddenException('No department assigned to your account');
    }

    const items = await this.prisma.item.findMany({
      where: {
        tenantId,
        workflowSteps: {
          some: {
            workflowStep: { departmentId },
          },
        },
      },
      include: {
        order: {
          select: {
            id: true,
            orderNumber: true,
            clientName: true,
            priority: true,
            dueDate: true,
            status: true,
          },
        },
        workflowSteps: {
          include: {
            workflowStep: { include: { department: true, machine: true } },
            operator: { select: { id: true, name: true } },
            assignedMachine: true,
          },
          orderBy: { sequenceOrder: 'asc' },
        },
        subProcesses: true,
      },
      orderBy: { createdAt: 'desc' },
    });

    return items;
  }

  async update(id: string, dto: UpdateItemDto, user: any) {
    const tenantId = user.tenantId || user.tenant;
    const item = await this.findOne(id, tenantId, user);

    // 1. RBAC check
    // If order is IN_PROGRESS, only ADMIN and PRODUCTION_MANAGER can edit structural properties
    if (item.order?.status === 'IN_PROGRESS' || item.order?.status === 'COMPLETED') {
      const u = await this.prisma.user.findUnique({ where: { id: user.sub || user.id } });
      if (u && !['ADMIN', 'PRODUCTION_MANAGER'].includes(u.role)) {
        throw new ForbiddenException(`Orders that are ${item.order.status} can only be edited by Admins and Managers.`);
      }
    }

    // 2. Detect changed spec fields
    const specFields = ['quantity', 'color', 'length', 'width', 'height', 'thickness', 'productName', 'notes', 'material'];
    const changes: Record<string, { old: any; new: any }> = {};
    for (const field of specFields) {
      if ((dto as any)[field] !== undefined && String((dto as any)[field] ?? '') !== String((item as any)[field] ?? '')) {
        changes[field] = { old: (item as any)[field], new: (dto as any)[field] };
      }
    }

    // 3. Perform the update
    const updatedItem = await this.prisma.item.update({
      where: { id },
      data: { ...dto },
      include: { order: { select: { id: true, orderNumber: true } } },
    });

    // 4. If specs/quantity changed and order is active, auto-create an approved OrderAmendment to bump order version
    if (Object.keys(changes).length > 0 && item.orderId) {
      try {
        const order = await this.prisma.productionOrder.findUnique({
          where: { id: item.orderId },
          include: { amendments: true },
        });
        if (order && ['CONFIRMED', 'IN_PROGRESS'].includes(order.status)) {
          const appliedCount = (order.amendments || []).filter((a: any) => ['APPLIED', 'APPROVED'].includes(a.status)).length;
          const nextVersion = 1 + appliedCount + 1;
          const amdNumber = `${order.orderNumber}-AMD-V${nextVersion}`;

          const changeDetails = Object.entries(changes)
            .map(([f, v]) => `${f}: ${v.old ?? '—'} ➔ ${v.new ?? '—'}`)
            .join(', ');

          await this.prisma.orderAmendment.create({
            data: {
              tenantId,
              orderId: order.id,
              amendmentNumber: amdNumber,
              requestedById: user.sub || user.id,
              approvedById: user.sub || user.id,
              status: 'APPROVED',
              reason: `Item "${item.productName}" updated (${changeDetails})`,
              impactLevel: 'MEDIUM',
              changesJson: [
                {
                  itemId: item.id,
                  itemName: item.productName,
                  changes,
                  productionStatus: 'Updated in order details',
                },
              ],
            },
          });
        }
      } catch (amdErr) {
        this.logger.warn(`Failed to auto-create amendment for item update: ${amdErr}`);
      }
    }

    // 5. Write detailed AuditLog
    await this.prisma.auditLog.create({
      data: {
        tenantId,
        userId: user.sub || user.id,
        action: 'UPDATE' as any,
        entity: 'ITEM',
        entityId: id,
        orderId: item.orderId,
        oldValue: item as any,
        newValue: updatedItem as any,
      },
    });

    return updatedItem;
  }

  async remove(id: string, tenantId: string, user?: any) {
    const item = await this.findOne(id, tenantId);
    if (item.orderId) {
      const order = await this.prisma.productionOrder.findFirst({
        where: { id: item.orderId, tenantId },
        include: { amendments: true },
      });
      if (order && order.status !== 'DRAFT') {
        const appliedCount = (order.amendments || []).filter((a: any) => ['APPLIED', 'APPROVED'].includes(a.status)).length;
        const nextVersion = 1 + appliedCount + 1;
        const amdNumber = `${order.orderNumber}-AMD-V${nextVersion}`;
        const userId = user?.sub || user?.id || order.createdById;

        await this.prisma.orderAmendment.create({
          data: {
            tenantId,
            orderId: order.id,
            amendmentNumber: amdNumber,
            requestedById: userId,
            approvedById: userId,
            status: 'APPROVED',
            reason: `Deleted item "${item.productName}"`,
            impactLevel: 'MEDIUM',
            changesJson: [
              {
                itemId: item.id,
                itemName: item.productName,
                field: 'deletedItem',
                oldValue: item.productName,
                newValue: 'Manually deleted from order',
                productionStatus: `Removed in v${nextVersion}.0`,
              },
            ],
          },
        });

        // Update item notes to mark as cancelled so the card remains visible on the order page with a BIG CANCELLED STAMP
        const updatedNotes = [
          (item.notes || '').replace(/\[DELETED in v\d+\.\d+\]/g, '').trim(),
          `[DELETED in v${nextVersion}.0]`,
        ].filter(Boolean).join(' | ');

        await this.prisma.item.update({
          where: { id },
          data: { notes: updatedNotes },
        });

        return { message: 'Item marked as cancelled on active order' };
      }
    }
    await this.prisma.item.delete({ where: { id } });
    return { message: 'Item deleted' };
  }

  async bulkCreate(items: CreateItemDto[], tenantId: string, user?: any) {
    const results = [];
    for (const dto of items) {
      const item = await this.create(dto, tenantId, user);
      results.push(item);
    }
    return results;
  }

  // ── Item Attachments ──────────────────────────────────────

  async getAttachments(itemId: string) {
    return this.prisma.itemAttachment.findMany({
      where: { itemId },
      orderBy: { createdAt: 'desc' },
      include: {
        uploader: { select: { id: true, name: true } },
      },
    });
  }

  async addAttachment(
    itemId: string,
    fileData: { fileName: string; filePath: string; fileSize: number; mimeType: string },
    uploadedBy: string,
  ) {
    // Auto-convert PDF to images
    if (fileData.mimeType === 'application/pdf') {
      try {
        const absolutePath = path.join(process.cwd(), fileData.filePath);
        const outputDir = path.join(process.cwd(), 'uploads', 'items');
        const pages = await convertPdfToImages(absolutePath, fileData.fileName, outputDir);

        this.logger.log(`Converted PDF "${fileData.fileName}" → ${pages.length} page image(s)`);

        // Create an attachment record for each page image
        const results = [];
        for (const page of pages) {
          const att = await this.prisma.itemAttachment.create({
            data: {
              itemId,
              fileName: page.fileName,
              filePath: page.filePath,
              fileSize: page.fileSize,
              mimeType: page.mimeType,
              uploadedBy,
            },
            include: { uploader: { select: { id: true, name: true } } },
          });
          results.push(att);
        }
        return results;
      } catch (err) {
        this.logger.warn(`PDF conversion failed for "${fileData.fileName}": ${err.message}`);
        this.logger.warn(err.stack);
        // Fallback: save original PDF if conversion fails
      }
    }

    // Non-PDF or fallback: save as-is
    return this.prisma.itemAttachment.create({
      data: {
        itemId,
        fileName: fileData.fileName,
        filePath: fileData.filePath,
        fileSize: fileData.fileSize,
        mimeType: fileData.mimeType,
        uploadedBy,
      },
      include: {
        uploader: { select: { id: true, name: true } },
      },
    });
  }

  async removeAttachment(itemId: string, attachmentId: string) {
    const attachment = await this.prisma.itemAttachment.findFirst({
      where: { id: attachmentId, itemId },
    });
    if (!attachment) throw new NotFoundException('Attachment not found');

    await this.prisma.itemAttachment.delete({ where: { id: attachmentId } });
    return { message: 'Attachment deleted' };
  }

  async getAttachmentPreview(itemId: string, attachmentId: string) {
    const attachment = await this.prisma.itemAttachment.findFirst({
      where: { id: attachmentId, itemId },
    });
    if (!attachment) throw new NotFoundException('Attachment not found');

    const fs = await import('fs');
    const absolutePath = path.join(process.cwd(), attachment.filePath);

    if (!fs.existsSync(absolutePath)) {
      throw new NotFoundException('File not found on disk');
    }

    const fileBuffer = fs.readFileSync(absolutePath);
    const base64 = fileBuffer.toString('base64');
    const dataUrl = `data:${attachment.mimeType};base64,${base64}`;

    return { dataUrl, mimeType: attachment.mimeType, fileName: attachment.fileName };
  }
}
