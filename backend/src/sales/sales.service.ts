import { Injectable, NotFoundException, BadRequestException } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { SequenceService } from '../common/sequence.service';

@Injectable()
export class SalesService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly sequence: SequenceService,
  ) {}

  // --- Customers ---

  async getCustomers() {
    return this.prisma.customer.findMany({
      orderBy: { name: 'asc' }
    });
  }

  async getCustomerById(id: string) {
    const customer = await this.prisma.customer.findUnique({ where: { id } });
    if (!customer) throw new NotFoundException('Customer not found');
    return customer;
  }

  async createCustomer(data: any) {
    return this.prisma.customer.create({ data });
  }

  async updateCustomer(id: string, data: any) {
    return this.prisma.customer.update({
      where: { id },
      data
    });
  }

  async deleteCustomer(id: string) {
    return this.prisma.customer.update({
      where: { id },
      data: { isActive: false }
    });
  }

  // --- Quotations ---

  async getQuotations() {
    return this.prisma.quotation.findMany({
      include: { customer: true, items: true },
      orderBy: { createdAt: 'desc' }
    });
  }

  async getQuotationById(id: string) {
    const quote = await this.prisma.quotation.findUnique({
      where: { id },
      include: { customer: true, items: true }
    });
    if (!quote) throw new NotFoundException('Quotation not found');
    return quote;
  }

  async createQuotation(userId: string, data: any) {
    const quoteNumber = await this.sequence.next(data.tenantId || 'default-tenant', 'QUOTATION');

    // Calculate totals
    let subtotal = 0;
    let totalCost = 0;

    const items = data.items.map((item: any) => {
      const lineTotal = item.quantity * item.sellingPrice;
      const lineCost = item.quantity * item.unitCost;
      subtotal += lineTotal;
      totalCost += lineCost;
      return { ...item, lineTotal, lineCost };
    });

    const discountAmount = subtotal * (data.discountPct / 100);
    const afterDiscount = subtotal - discountAmount;
    const taxAmount = afterDiscount * (data.taxRate / 100);
    const totalAmount = afterDiscount + taxAmount;
    const marginPct = totalAmount > 0 ? ((totalAmount - totalCost) / totalAmount) * 100 : 0;

    return this.prisma.quotation.create({
      data: {
        quoteNumber,
        customerId: data.customerId,
        customerName: data.customerName,
        validUntil: data.validUntil,
        subtotal,
        taxRate: data.taxRate,
        taxAmount,
        discountPct: data.discountPct,
        discountAmount,
        totalAmount,
        totalCost,
        marginPct,
        notes: data.notes,
        items: {
          create: items
        }
      },
      include: { items: true }
    });
  }

  async updateQuotationStatus(id: string, status: string) {
    return this.prisma.quotation.update({
      where: { id },
      data: { status }
    });
  }

  async convertToOrder(id: string, userId: string) {
    const quote = await this.prisma.quotation.findUnique({
      where: { id },
      include: { items: true }
    });

    if (!quote) throw new NotFoundException('Quotation not found');
    if (quote.status === 'CONVERTED') throw new BadRequestException('Quotation is already converted');

    // Generate Order Number
    const count = await this.prisma.productionOrder.count();
    const orderNumber = `ORD-${String(count + 1).padStart(5, '0')}`;

    const order = await this.prisma.productionOrder.create({
      data: {
        orderNumber,
        clientName: quote.customerName,
        quoteNumber: quote.quoteNumber,
        orderDate: new Date(),
        dueDate: new Date(Date.now() + 14 * 24 * 60 * 60 * 1000), // Default 14 days
        status: 'DRAFT',
        priority: 'MEDIUM',
        notes: `Auto-converted from Quotation ${quote.quoteNumber}`,
        createdById: userId,
        items: {
          create: quote.items.map(i => ({
            productName: i.description,
            quantity: i.quantity,
            type: 'STANDARD',
            material: 'WOOD', // Default
            notes: `Unit Cost: ${i.unitCost}, Selling Price: ${i.sellingPrice}`
          }))
        }
      }
    });

    await this.prisma.quotation.update({
      where: { id },
      data: { status: 'CONVERTED', convertedOrderId: order.id }
    });

    return order;
  }

  /**
   * Convert a Quotation into a PreCalculatedOrder draft.
   * The PCO workflow is the modern path (parametric models, BOM rules,
   * cutting optimization, invoicing). The legacy convertToOrder is kept
   * for backward compatibility with old free-text quotes.
   */
  async convertQuotationToPco(id: string, userId: string, tenantId: string) {
    const quote = await this.prisma.quotation.findFirst({
      where: { id, tenantId },
      include: { items: true, customer: true },
    });
    if (!quote) throw new NotFoundException('Quotation not found');
    if (quote.convertedPcoId) {
      throw new BadRequestException('Quotation already has a PCO — open it from the quote page.');
    }
    if (quote.status === 'CONVERTED') {
      throw new BadRequestException('Quotation is already converted');
    }

    const orderNumber = await this.sequence.next(tenantId, 'PCO_DRAFT');

    const pco = await this.prisma.preCalculatedOrder.create({
      data: {
        tenantId,
        orderNumber,
        customerId: quote.customerId,
        clientName: quote.customerName,
        clientMobile: quote.customer?.phone,
        clientAddress: quote.customer?.address,
        quoteNumber: quote.quoteNumber,
        sourceQuotationId: quote.id,
        orderDate: new Date(),
        dueDate: new Date(Date.now() + 14 * 24 * 60 * 60 * 1000),
        priority: 'MEDIUM',
        notes: `Converted from quotation ${quote.quoteNumber}\n${quote.notes || ''}`.trim(),
        createdById: userId,
      },
    });

    await this.prisma.quotation.update({
      where: { id },
      data: { status: 'CONVERTED', convertedPcoId: pco.id },
    });

    return pco;
  }
}
