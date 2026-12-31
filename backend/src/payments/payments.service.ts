import { Injectable, BadRequestException, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { SequenceService } from '../common/sequence.service';
import { AccountingService } from '../accounting/accounting.service';
import { GlSettingsService } from '../accounting/gl-settings.service';
import { CreatePaymentDto } from './payments.dto';

@Injectable()
export class PaymentsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly sequence: SequenceService,
    private readonly accounting: AccountingService,
    private readonly glSettings: GlSettingsService,
  ) {}

  async createPayment(tenantId: string, dto: CreatePaymentDto, userId: string) {
    const paymentNumber = await this.sequence.next(tenantId, 'PAYMENT');

    // Resolve accounts based on direction
    const sourceType = dto.direction === 'RECEIPT' ? 'PAYMENT_RECEIPT' : 'PAYMENT_VENDOR';

    let debitAccount: { id: string; code: string } | null;
    let creditAccount: { id: string; code: string } | null;

    if (dto.direction === 'RECEIPT') {
      // Customer receipt: Dr Cash/Bank, Cr AR
      debitAccount = await this.glSettings.tryResolveAccount(tenantId, 'cash');
      creditAccount = await this.glSettings.tryResolveAccount(tenantId, 'ar');
    } else {
      // Supplier payment: Dr AP, Cr Cash/Bank
      debitAccount = await this.glSettings.tryResolveAccount(tenantId, 'ap');
      creditAccount = await this.glSettings.tryResolveAccount(tenantId, 'cash');
    }

    if (!debitAccount || !creditAccount) {
      throw new BadRequestException(
        'Cannot post payment — Cash or AR/AP account missing from Chart of Accounts. Seed the COA first.',
      );
    }

    // Create payment + allocations + JE in a transaction
    const payment = await this.prisma.$transaction(async (tx) => {
      const p = await tx.payment.create({
        data: {
          tenantId,
          paymentNumber,
          direction: dto.direction,
          paymentDate: dto.paymentDate ? new Date(dto.paymentDate) : new Date(),
          method: dto.method,
          cashAccountId: dto.cashAccountId || null,
          bankReference: dto.bankReference || null,
          partyType: dto.partyType,
          partyId: dto.partyId,
          partyName: dto.partyName,
          amount: dto.amount,
          notes: dto.notes || null,
          status: 'POSTED',
          createdById: userId,
          allocations: dto.allocations?.length
            ? {
                create: dto.allocations.map((a) => ({
                  docType: a.docType,
                  docId: a.docId,
                  amount: a.amount,
                })),
              }
            : undefined,
        },
        include: { allocations: true },
      });

      // Post journal entry
      const je = await this.accounting.createJournalEntry(
        tenantId,
        {
          reference: paymentNumber,
          description: `${dto.direction === 'RECEIPT' ? 'Customer receipt' : 'Vendor payment'} — ${dto.partyName}`,
          postingDate: p.paymentDate.toISOString(),
          lines: [
            { accountId: debitAccount!.id, debit: dto.amount, credit: 0, description: `${paymentNumber} debit` },
            { accountId: creditAccount!.id, debit: 0, credit: dto.amount, description: `${paymentNumber} credit` },
          ],
        },
        sourceType,
        p.id,
      );

      // Link JE to payment
      await tx.payment.update({
        where: { id: p.id },
        data: { journalEntryId: je.id },
      });

      // Update invoice/PO paid amounts for allocations
      if (dto.allocations?.length) {
        for (const alloc of dto.allocations) {
          if (alloc.docType === 'SALES_INVOICE') {
            await this.updateInvoicePaidAmount(tx, alloc.docId);
          }
          if (alloc.docType === 'PURCHASE_ORDER') {
            await this.updatePoPaidAmount(tx, alloc.docId);
          }
        }
      }

      return { ...p, journalEntryId: je.id };
    });

    return payment;
  }

  private async updateInvoicePaidAmount(tx: any, invoiceId: string) {
    // Sum all allocations for this invoice
    const result = await tx.paymentAllocation.aggregate({
      where: {
        docType: 'SALES_INVOICE',
        docId: invoiceId,
        payment: { status: 'POSTED' },
      },
      _sum: { amount: true },
    });
    const totalPaid = result._sum.amount || 0;

    const invoice = await tx.salesInvoice.findUnique({ where: { id: invoiceId } });
    if (!invoice) return;

    const balanceDue = Math.max(0, invoice.totalAmount - totalPaid);
    let status = invoice.status;
    if (totalPaid >= invoice.totalAmount) {
      status = 'PAID';
    } else if (totalPaid > 0 && invoice.status === 'POSTED') {
      status = 'PARTIAL';
    }

    await tx.salesInvoice.update({
      where: { id: invoiceId },
      data: { amountPaid: totalPaid, balanceDue, status },
    });
  }

  private async updatePoPaidAmount(tx: any, poId: string) {
    const result = await tx.paymentAllocation.aggregate({
      where: {
        docType: 'PURCHASE_ORDER',
        docId: poId,
        payment: { status: 'POSTED' },
      },
      _sum: { amount: true },
    });
    const totalPaid = result._sum.amount || 0;

    const po = await tx.purchaseOrder.findUnique({
      where: { id: poId },
      include: { items: true },
    });
    if (!po) return;

    const poTotal = po.items.reduce((s: number, i: any) => s + (i.quantity * (i.unitPrice || 0)), 0);
    const balanceDue = Math.max(0, poTotal - totalPaid);

    await tx.purchaseOrder.update({
      where: { id: poId },
      data: { amountPaid: totalPaid, balanceDue },
    });
  }

  async findAll(tenantId: string, direction?: string, partyId?: string) {
    const where: any = { tenantId };
    if (direction) where.direction = direction;
    if (partyId) where.partyId = partyId;

    return this.prisma.payment.findMany({
      where,
      include: { allocations: true },
      orderBy: { createdAt: 'desc' },
    });
  }

  async findOne(tenantId: string, id: string) {
    const payment = await this.prisma.payment.findFirst({
      where: { id, tenantId },
      include: { allocations: true },
    });
    if (!payment) throw new NotFoundException('Payment not found');
    return payment;
  }

  async voidPayment(tenantId: string, id: string) {
    const payment = await this.prisma.payment.findFirst({
      where: { id, tenantId },
      include: { allocations: true },
    });
    if (!payment) throw new NotFoundException('Payment not found');
    if (payment.status === 'VOID') throw new BadRequestException('Payment already voided');

    await this.prisma.$transaction(async (tx) => {
      // Void the payment
      await tx.payment.update({
        where: { id },
        data: { status: 'VOID' },
      });

      // Void the journal entry if exists
      if (payment.journalEntryId) {
        await tx.accountingJournalEntry.update({
          where: { id: payment.journalEntryId },
          data: { status: 'VOID' },
        });
      }

      // Recalculate invoice paid amounts
      for (const alloc of payment.allocations) {
        if (alloc.docType === 'SALES_INVOICE') {
          await this.updateInvoicePaidAmount(tx, alloc.docId);
        }
        if (alloc.docType === 'PURCHASE_ORDER') {
          await this.updatePoPaidAmount(tx, alloc.docId);
        }
      }
    });

    return { success: true, message: 'Payment voided' };
  }

  // ─── AR/AP Aging ────────────────────────────────────────────────────────

  async arAging(tenantId: string, asOf?: string) {
    const cutoff = asOf ? new Date(asOf) : new Date();

    // Get all posted/partial invoices with outstanding balance
    const invoices = await this.prisma.salesInvoice.findMany({
      where: {
        tenantId,
        status: { in: ['POSTED', 'PARTIAL'] },
      },
      select: {
        id: true,
        invoiceNo: true,
        customerId: true,
        customerName: true,
        invoiceDate: true,
        totalAmount: true,
        amountPaid: true,
        balanceDue: true,
      },
    });

    // Group by customer and bucket by age
    const customerMap: Record<string, {
      partyId: string;
      partyName: string;
      current: number;
      days30: number;
      days60: number;
      days90: number;
      daysOver90: number;
      total: number;
    }> = {};

    for (const inv of invoices) {
      const outstanding = inv.totalAmount - (inv.amountPaid || 0);
      if (outstanding <= 0) continue;

      const daysDiff = Math.floor((cutoff.getTime() - new Date(inv.invoiceDate).getTime()) / (1000 * 60 * 60 * 24));
      const key = inv.customerId || inv.customerName || 'Unknown';

      if (!customerMap[key]) {
        customerMap[key] = {
          partyId: inv.customerId || '',
          partyName: inv.customerName || 'Unknown',
          current: 0, days30: 0, days60: 0, days90: 0, daysOver90: 0, total: 0,
        };
      }

      const bucket = customerMap[key];
      if (daysDiff <= 30) bucket.current += outstanding;
      else if (daysDiff <= 60) bucket.days30 += outstanding;
      else if (daysDiff <= 90) bucket.days60 += outstanding;
      else bucket.daysOver90 += outstanding;
      bucket.total += outstanding;
    }

    return {
      asOf: cutoff.toISOString().slice(0, 10),
      rows: Object.values(customerMap).sort((a, b) => b.total - a.total),
      totals: Object.values(customerMap).reduce(
        (acc, r) => ({
          current: acc.current + r.current,
          days30: acc.days30 + r.days30,
          days60: acc.days60 + r.days60,
          days90: acc.days90 + r.days90,
          daysOver90: acc.daysOver90 + r.daysOver90,
          total: acc.total + r.total,
        }),
        { current: 0, days30: 0, days60: 0, days90: 0, daysOver90: 0, total: 0 },
      ),
    };
  }

  async apAging(tenantId: string, asOf?: string) {
    const cutoff = asOf ? new Date(asOf) : new Date();

    // Get all received POs with their supplier and items
    const pos = await this.prisma.purchaseOrder.findMany({
      where: {
        tenantId,
        status: 'RECEIVED',
      },
      include: {
        supplier: { select: { id: true, name: true } },
        items: { select: { quantity: true, unitPrice: true } },
      },
    });

    // For each PO, calculate how much has been paid via PaymentAllocations
    const poIds = pos.map((p) => p.id);
    const allocations = poIds.length
      ? await this.prisma.paymentAllocation.findMany({
          where: {
            docType: 'PURCHASE_ORDER',
            docId: { in: poIds },
            payment: { status: 'POSTED' },
          },
          select: { docId: true, amount: true },
        })
      : [];

    const paidMap: Record<string, number> = {};
    for (const a of allocations) {
      paidMap[a.docId] = (paidMap[a.docId] || 0) + a.amount;
    }

    // Group by supplier and bucket by age
    const supplierMap: Record<string, {
      partyId: string;
      partyName: string;
      current: number;
      days30: number;
      days60: number;
      days90: number;
      daysOver90: number;
      total: number;
    }> = {};

    for (const po of pos) {
      const totalAmount = po.items.reduce((s, i) => s + (i.quantity * (i.unitPrice || 0)), 0);
      const paid = paidMap[po.id] || 0;
      const outstanding = totalAmount - paid;
      if (outstanding <= 0) continue;

      const daysDiff = Math.floor((cutoff.getTime() - new Date(po.createdAt).getTime()) / (1000 * 60 * 60 * 24));
      const key = po.supplierId;

      if (!supplierMap[key]) {
        supplierMap[key] = {
          partyId: po.supplierId,
          partyName: po.supplier?.name || 'Unknown',
          current: 0, days30: 0, days60: 0, days90: 0, daysOver90: 0, total: 0,
        };
      }

      const bucket = supplierMap[key];
      if (daysDiff <= 30) bucket.current += outstanding;
      else if (daysDiff <= 60) bucket.days30 += outstanding;
      else if (daysDiff <= 90) bucket.days60 += outstanding;
      else bucket.daysOver90 += outstanding;
      bucket.total += outstanding;
    }

    return {
      asOf: cutoff.toISOString().slice(0, 10),
      rows: Object.values(supplierMap).sort((a, b) => b.total - a.total),
      totals: Object.values(supplierMap).reduce(
        (acc, r) => ({
          current: acc.current + r.current,
          days30: acc.days30 + r.days30,
          days60: acc.days60 + r.days60,
          days90: acc.days90 + r.days90,
          daysOver90: acc.daysOver90 + r.daysOver90,
          total: acc.total + r.total,
        }),
        { current: 0, days30: 0, days60: 0, days90: 0, daysOver90: 0, total: 0 },
      ),
    };
  }

  // ─── Supplier Statement ─────────────────────────────────────────────────────

  async supplierStatement(tenantId: string, supplierId: string) {
    // Get all POs for this supplier
    const pos = await this.prisma.purchaseOrder.findMany({
      where: { tenantId, supplierId, status: 'RECEIVED' },
      include: { items: true },
      orderBy: { createdAt: 'desc' },
    });

    // Get all payments to this supplier
    const payments = await this.prisma.payment.findMany({
      where: { tenantId, partyType: 'SUPPLIER', partyId: supplierId, status: 'POSTED' },
      orderBy: { paymentDate: 'desc' },
    });

    const totalPurchases = pos.reduce(
      (s, po) => s + po.items.reduce((si, i) => si + (i.quantity * (i.unitPrice || 0)), 0),
      0,
    );
    const totalPayments = payments.reduce((s, p) => s + p.amount, 0);
    const balance = totalPurchases - totalPayments;

    return {
      supplierId,
      totalPurchases,
      totalPayments,
      balance,
      purchaseOrders: pos.map((po) => ({
        id: po.id,
        orderNumber: po.orderNumber,
        date: po.createdAt,
        total: po.items.reduce((s, i) => s + (i.quantity * (i.unitPrice || 0)), 0),
        amountPaid: po.amountPaid,
        balanceDue: po.balanceDue,
      })),
      payments: payments.map((p) => ({
        id: p.id,
        paymentNumber: p.paymentNumber,
        date: p.paymentDate,
        amount: p.amount,
        method: p.method,
      })),
    };
  }
}
