import { BadRequestException, NotFoundException } from '@nestjs/common';
import { SalesService } from './sales.service';

function createPrismaStub() {
  return {
    customer: {
      findMany: jest.fn().mockResolvedValue([]),
      findUnique: jest.fn().mockResolvedValue(null),
      create: jest.fn().mockImplementation(({ data }) => Promise.resolve({ id: 'c-1', ...data })),
      update: jest.fn().mockImplementation(({ where, data }) => Promise.resolve({ id: where.id, ...data })),
    },
    quotation: {
      findMany: jest.fn().mockResolvedValue([]),
      findUnique: jest.fn().mockResolvedValue(null),
      findFirst: jest.fn().mockResolvedValue(null),
      create: jest.fn().mockImplementation(({ data }) => Promise.resolve({ id: 'q-1', ...data })),
      update: jest.fn().mockImplementation(({ where, data }) => Promise.resolve({ id: where.id, ...data })),
    },
    productionOrder: {
      count: jest.fn().mockResolvedValue(4),
      create: jest.fn().mockImplementation(({ data }) => Promise.resolve({ id: 'ord-1', ...data })),
    },
    preCalculatedOrder: {
      create: jest.fn().mockImplementation(({ data }) => Promise.resolve({ id: 'pco-1', ...data })),
    },
  };
}

describe('SalesService', () => {
  const seqStub = { next: jest.fn().mockResolvedValue('QT-2027-001') };

  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('throws NotFoundException when customer or quotation is missing', async () => {
    const prisma = createPrismaStub();
    const service = new SalesService(prisma as any, seqStub as any);

    await expect(service.getCustomerById('missing')).rejects.toThrow(NotFoundException);
    await expect(service.getQuotationById('missing')).rejects.toThrow(NotFoundException);
  });

  it('soft-deletes customers by setting isActive to false', async () => {
    const prisma = createPrismaStub();
    const service = new SalesService(prisma as any, seqStub as any);

    const res = await service.deleteCustomer('c-1');
    expect(prisma.customer.update).toHaveBeenCalledWith({
      where: { id: 'c-1' },
      data: { isActive: false },
    });
    expect(res.isActive).toBe(false);
  });

  it('computes quotation subtotal, discount, VAT (after discount), total, and margin accurately', async () => {
    const prisma = createPrismaStub();
    const service = new SalesService(prisma as any, seqStub as any);

    const quote = await service.createQuotation('u-1', {
      customerId: 'c-1',
      customerName: 'Acme Interiors',
      discountPct: 10,
      taxRate: 15,
      items: [
        { description: 'Desk', quantity: 2, sellingPrice: 500, unitCost: 300 },
      ],
    });

    // subtotal = 1000, discount = 100, afterDiscount = 900, tax = 135, total = 1035, cost = 600
    expect(quote.subtotal).toBe(1000);
    expect(quote.discountAmount).toBe(100);
    expect(quote.taxAmount).toBe(135);
    expect(quote.totalAmount).toBe(1035);
    expect(quote.totalCost).toBe(600);
    expect(quote.marginPct).toBeCloseTo(((1035 - 600) / 1035) * 100, 2);
  });

  it('rejects converting an already converted quotation', async () => {
    const prisma = createPrismaStub();
    prisma.quotation.findUnique.mockResolvedValue({ id: 'q-1', status: 'CONVERTED', items: [] });
    const service = new SalesService(prisma as any, seqStub as any);

    await expect(service.convertToOrder('q-1', 'u-1')).rejects.toThrow(BadRequestException);
  });

  it('converts a quotation into a PreCalculatedOrder draft and marks quotation CONVERTED', async () => {
    const prisma = createPrismaStub();
    prisma.quotation.findFirst.mockResolvedValue({
      id: 'q-1',
      quoteNumber: 'QT-2027-001',
      customerId: 'c-1',
      customerName: 'Acme Interiors',
      status: 'APPROVED',
      convertedPcoId: null,
      notes: 'Urgent fitout',
      customer: { phone: '0500000000', address: 'Riyadh' },
      items: [],
    });
    seqStub.next.mockResolvedValueOnce('PCO-2027-010');
    const service = new SalesService(prisma as any, seqStub as any);

    const pco = await service.convertQuotationToPco('q-1', 'u-1', 't-1');
    expect(pco.orderNumber).toBe('PCO-2027-010');
    expect(prisma.quotation.update).toHaveBeenCalledWith({
      where: { id: 'q-1' },
      data: { status: 'CONVERTED', convertedPcoId: 'pco-1' },
    });
  });
});
