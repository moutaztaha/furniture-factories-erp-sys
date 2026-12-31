import { Injectable, NotFoundException, BadRequestException } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { CreateDeliveryNoteDto, UpdateDeliveryNoteStatusDto } from './logistics.dto';
import { SequenceService } from '../common/sequence.service';

@Injectable()
export class LogisticsService {
  constructor(
    private prisma: PrismaService,
    private readonly sequence: SequenceService,
  ) {}

  async findAll(tenantId: string, status?: string) {
    const where: any = { tenantId };
    if (status) {
      where.status = status;
    }
    return this.prisma.deliveryNote.findMany({
      where,
      include: {
        order: { select: { orderNumber: true } }
      },
      orderBy: { createdAt: 'desc' }
    });
  }

  async getStats(tenantId: string) {
    const notes = await this.prisma.deliveryNote.findMany({ where: { tenantId } });
    const stats = {
      total: notes.length,
      pending: notes.filter(n => n.status === 'PENDING').length,
      packed: notes.filter(n => n.status === 'PACKED').length,
      in_transit: notes.filter(n => n.status === 'IN_TRANSIT').length,
      delivered: notes.filter(n => n.status === 'DELIVERED').length,
    };
    return stats;
  }

  async create(tenantId: string, userId: string, dto: CreateDeliveryNoteDto) {
    const deliveryNumber = await this.sequence.next(tenantId, 'DELIVERY_NOTE');

    return this.prisma.deliveryNote.create({
      data: {
        tenantId,
        deliveryNumber,
        orderId: dto.orderId,
        customerName: dto.customerName || '',
        deliveryDate: dto.deliveryDate ? new Date(dto.deliveryDate) : null,
        driverName: dto.driverName,
        vehicleInfo: dto.vehicleInfo,
        deliveryAddress: dto.deliveryAddress,
        contactPhone: dto.contactPhone,
        totalItems: dto.totalItems || 0,
        notes: dto.notes,
        createdBy: userId,
      }
    });
  }

  async updateStatus(tenantId: string, id: string, dto: UpdateDeliveryNoteStatusDto) {
    const note = await this.prisma.deliveryNote.findUnique({ where: { id } });
    if (!note || note.tenantId !== tenantId) {
      throw new NotFoundException('Delivery note not found');
    }

    const deliveredAt = dto.status === 'DELIVERED' ? new Date() : note.deliveredAt;

    return this.prisma.deliveryNote.update({
      where: { id },
      data: {
        status: dto.status,
        deliveredAt
      }
    });
  }

  async remove(tenantId: string, id: string) {
    const note = await this.prisma.deliveryNote.findUnique({ where: { id } });
    if (!note || note.tenantId !== tenantId) {
      throw new NotFoundException('Delivery note not found');
    }
    await this.prisma.deliveryNote.delete({ where: { id } });
    return { success: true };
  }
}
