import { Injectable, BadRequestException } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { SequenceService } from '../common/sequence.service';
import { InventoryService } from './inventory.service';
import { PaymentsService } from '../payments/payments.service';
import { QuickReceiptDto } from './inventory.dto';

@Injectable()
export class QuickReceiptService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly sequence: SequenceService,
    private readonly inventory: InventoryService,
    private readonly payments: PaymentsService,
  ) {}

  async quickReceipt(tenantId: string, dto: QuickReceiptDto, userId: string) {
    // 1. Pick or create supplier
    let supplierId = dto.supplierId;
    if (!supplierId) {
      if (!dto.supplierName) {
        throw new BadRequestException('Supplier name or ID required');
      }
      const existing = await this.prisma.supplier.findFirst({
        where: { tenantId, name: dto.supplierName },
      });
      if (existing) {
        supplierId = existing.id;
      } else {
        const newSupplier = await this.prisma.supplier.create({
          data: { tenantId, name: dto.supplierName },
        });
        supplierId = newSupplier.id;
      }
    }

    // 2. Create PO with status ORDERED
    const orderNumber = await this.sequence.next(tenantId, 'PURCHASE_ORDER');
    const po = await this.prisma.purchaseOrder.create({
      data: {
        tenantId,
        orderNumber,
        supplierId,
        status: 'ORDERED',
        items: {
          create: dto.items.map((item) => ({
            tenantId,
            materialId: item.materialId,
            quantity: item.quantity,
            unitPrice: item.unitPrice,
          })),
        },
      },
      include: { items: true, supplier: true },
    });

    // 3. Immediately receive (triggers stock update + PO-receive JE via existing flow)
    await this.inventory.updatePurchaseOrderStatus(po.id, { status: 'RECEIVED' as any }, tenantId);

    // 4. If CASH or BANK, also record a payment
    let payment = null;
    const totalAmount = dto.items.reduce((s, i) => s + i.quantity * i.unitPrice, 0);

    if (dto.paymentMethod === 'CASH' || dto.paymentMethod === 'BANK') {
      payment = await this.payments.createPayment(
        tenantId,
        {
          direction: 'PAYMENT',
          method: dto.paymentMethod,
          cashAccountId: dto.cashAccountId,
          partyType: 'SUPPLIER',
          partyId: supplierId!,
          partyName: po.supplier?.name || dto.supplierName || 'Supplier',
          amount: totalAmount,
          allocations: [{ docType: 'PURCHASE_ORDER', docId: po.id, amount: totalAmount }],
        },
        userId,
      );

      // Update PO paid amounts
      await this.prisma.purchaseOrder.update({
        where: { id: po.id },
        data: { amountPaid: totalAmount, balanceDue: 0 },
      });
    } else {
      // CREDIT — leave AP open, compute balanceDue
      await this.prisma.purchaseOrder.update({
        where: { id: po.id },
        data: { balanceDue: totalAmount },
      });
    }

    // Re-fetch PO with updated fields
    const updatedPo = await this.prisma.purchaseOrder.findUnique({
      where: { id: po.id },
      include: { items: { include: { material: true } }, supplier: true },
    });

    return { po: updatedPo, payment };
  }
}
