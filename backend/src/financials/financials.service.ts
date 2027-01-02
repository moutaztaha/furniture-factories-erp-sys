import { Injectable, NotFoundException, BadRequestException } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { CreateSalesInvoiceDto } from './financials.dto';
import { AccountingService } from '../accounting/accounting.service';
import { GlSettingsService } from '../accounting/gl-settings.service';
import { ProductionAccountingService } from '../accounting/production-accounting.service';
import { SequenceService } from '../common/sequence.service';

@Injectable()
export class FinancialsService {
  constructor(
    private prisma: PrismaService,
    private accountingService: AccountingService,
    private productionAccounting: ProductionAccountingService,
    private readonly sequence: SequenceService,
    private readonly glSettings: GlSettingsService,
  ) {}

  async findAllInvoices(tenantId: string) {
    return this.prisma.salesInvoice.findMany({
      where: { tenantId },
      include: {
        order: { select: { orderNumber: true } },
        items: true
      },
      orderBy: { createdAt: 'desc' }
    });
  }

  async getInvoice(tenantId: string, id: string) {
    const inv = await this.prisma.salesInvoice.findUnique({
      where: { id },
      include: { items: true, order: true }
    });
    if (!inv || inv.tenantId !== tenantId) throw new NotFoundException('Invoice not found');
    return inv;
  }

  async createInvoice(tenantId: string, userId: string, dto: CreateSalesInvoiceDto) {
    const invoiceNo = await this.sequence.next(tenantId, 'SALES_INVOICE');

    let subtotal = 0;
    let totalCost = 0;
    
    const sourceItems = dto.items?.length
      ? dto.items
      : await this.buildInvoiceItemsFromOrder(tenantId, dto.orderId);

    const itemsData = sourceItems.map((i: any) => {
      const lineCost = i.quantity * i.unitCost;
      const discount = i.discountPct ? i.sellingPrice * (i.discountPct / 100) : 0;
      const priceAfterDiscount = i.sellingPrice - discount;
      const lineTotal = i.quantity * priceAfterDiscount;

      subtotal += lineTotal;
      totalCost += lineCost;

      return {
        orderItemId: i.orderItemId,
        bomModelId: i.bomModelId,
        description: i.description,
        quantity: i.quantity,
        unitCost: i.unitCost,
        sellingPrice: i.sellingPrice,
        discountPct: i.discountPct || 0,
        lineTotal,
        lineCost
      };
    });

    const taxRate = dto.taxRate ?? (await this.glSettings.getOrCreate(tenantId)).defaultVatRate;
    const taxAmount = subtotal * (taxRate / 100);
    const discountAmount = dto.discountAmount || 0;
    const totalAmount = subtotal + taxAmount - discountAmount;
    const grossProfit = subtotal - totalCost - discountAmount;

    return this.prisma.salesInvoice.create({
      data: {
        tenantId,
        invoiceNo,
        orderId: dto.orderId,
        customerId: dto.customerId,
        customerName: dto.customerName,
        dueDate: dto.dueDate ? new Date(dto.dueDate) : null,
        subtotal,
        taxRate,
        taxAmount,
        discountAmount,
        totalAmount,
        totalCost,
        grossProfit,
        status: 'DRAFT',
        createdBy: userId,
        items: {
          create: itemsData
        }
      },
      include: {
        items: true
      }
    });
  }

  private async buildInvoiceItemsFromOrder(tenantId: string, orderId?: string) {
    if (!orderId) return [];
    const configuredItems = await this.prisma.configuredItem.findMany({
      where: { tenantId, orderId },
      include: { model: true },
      orderBy: { createdAt: 'asc' },
    });
    return configuredItems.map((item) => ({
      bomModelId: item.modelId,
      description: `${item.generatedCode} - ${item.model.name}`,
      quantity: item.quantity,
      unitCost: item.estimatedUnitCost || 0,
      sellingPrice: item.sellingPrice || 0,
      discountPct: 0,
    }));
  }

  async postInvoice(tenantId: string, id: string) {
    const invoice = await this.prisma.salesInvoice.findUnique({ where: { id }, include: { items: true } });
    if (!invoice || invoice.tenantId !== tenantId) throw new NotFoundException('Invoice not found');
    if (invoice.status === 'POSTED') throw new BadRequestException('Invoice is already posted');

    // To post an invoice, we need Accounts setup. 
    // Usually: 
    // Debit AR (or Cash)
    // Credit Revenue
    // Credit Tax Payable
    // Debit COGS
    // Credit Inventory

    const arAccount = await this.prisma.accountingAccount.findFirst({ where: { tenantId, type: 'ASSET', name: 'Accounts Receivable' } });
    const revAccount = await this.prisma.accountingAccount.findFirst({ where: { tenantId, type: 'REVENUE', name: 'Sales Revenue' } });
    const cogsAccount = await this.prisma.accountingAccount.findFirst({ where: { tenantId, type: 'EXPENSE', name: 'Cost of Goods Sold' } });
    const invAccount = await this.prisma.accountingAccount.findFirst({ where: { tenantId, type: 'ASSET', name: 'Inventory' } });

    if (!arAccount || !revAccount || !cogsAccount || !invAccount) {
      throw new BadRequestException('Required accounting accounts missing. Please setup AR, Sales Revenue, COGS, and Inventory accounts.');
    }

    const vatAccount =
      invoice.taxAmount > 0 ? await this.glSettings.resolveAccount(tenantId, 'outputVat') : null;

    // 1. Revenue Entry
    const revJe = await this.accountingService.createJournalEntry(tenantId, {
      reference: `REV-${invoice.invoiceNo}`,
      description: `Revenue for Invoice ${invoice.invoiceNo}`,
      lines: [
        { accountId: arAccount.id, debit: invoice.totalAmount, credit: 0 },
        { accountId: revAccount.id, debit: 0, credit: invoice.subtotal - invoice.discountAmount },
        ...(vatAccount ? [{ accountId: vatAccount.id, debit: 0, credit: invoice.taxAmount }] : []),
      ]
    }, 'SALES_INVOICE', invoice.id);

    // 2. COGS Entry
    const cogsJe = await this.accountingService.createJournalEntry(tenantId, {
      reference: `COGS-${invoice.invoiceNo}`,
      description: `Cost for Invoice ${invoice.invoiceNo}`,
      lines: [
        { accountId: cogsAccount.id, debit: invoice.totalCost, credit: 0 },
        { accountId: invAccount.id, debit: 0, credit: invoice.totalCost },
      ]
    }, 'SALES_INVOICE', invoice.id);

    return this.prisma.salesInvoice.update({
      where: { id },
      data: {
        status: 'POSTED',
        revenueJeId: revJe.id,
        cogsJeId: cogsJe.id,
      }
    });
  }

  /**
   * Fix #9 — Reconcile invoice cost vs actual issued materials.
   * Sums MaterialRequisitionItem.lineCost for the linked order, writes the
   * delta into SalesInvoice.actualMaterialCost / costVariance / variancePct.
   * Can be called before or after posting; does not change the journal entry.
   */
  async reconcileCost(tenantId: string, id: string) {
    const invoice = await this.prisma.salesInvoice.findUnique({
      where: { id },
      include: { order: true },
    });
    if (!invoice || invoice.tenantId !== tenantId) throw new NotFoundException('Invoice not found');
    if (!invoice.orderId) throw new BadRequestException('Invoice has no linked order');

    const items = await this.prisma.materialRequisitionItem.findMany({
      where: { requisition: { tenantId, workOrderId: invoice.orderId } },
    });
    const actualMaterialCost = items.reduce((sum, it) => sum + Number(it.lineCost || 0), 0);
    const estimated = Number(invoice.totalCost || 0);
    const costVariance = actualMaterialCost - estimated;
    const variancePct = estimated > 0 ? (costVariance / estimated) * 100 : 0;

    const updated = await this.prisma.salesInvoice.update({
      where: { id },
      data: {
        actualMaterialCost,
        costVariance,
        variancePct,
      },
    });

    // Stage 1 — post the adjusting variance JE so the ledger reflects the
    // actual material cost, not the estimate. Idempotent via SalesInvoice.varianceJeId.
    await this.productionAccounting.postCostVarianceJe({
      tenantId,
      invoiceId: id,
      invoiceNo: invoice.invoiceNo,
      costVariance,
    });

    return updated;
  }
}
