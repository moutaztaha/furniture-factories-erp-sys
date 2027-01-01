import { AccountingService } from '../accounting/accounting.service';
import { FinancialsService } from './financials.service';

describe('FinancialsService VAT', () => {
  function setup(stored: any = null) {
    const prisma: any = {
      accountingAccount: { findFirst: jest.fn(({ where }) => Promise.resolve({ id: where.name })) },
      accountingPeriod: { findFirst: jest.fn().mockResolvedValue(null) },
      accountingJournalEntry: { create: jest.fn(({ data }) => Promise.resolve({ id: 'je', ...data })) },
      salesInvoice: {
        create: jest.fn(({ data }) => Promise.resolve(data)),
        findUnique: jest.fn().mockResolvedValue(stored),
        update: jest.fn(({ data }) => Promise.resolve(data)),
      },
    };
    const gl: any = {
      getOrCreate: jest.fn().mockResolvedValue({ defaultVatRate: 15 }),
      resolveAccount: jest.fn().mockResolvedValue({ id: 'Output VAT' }),
    };
    const sequence: any = { next: jest.fn().mockResolvedValue('INV-1') };
    const service = new FinancialsService(prisma, new AccountingService(prisma), {} as any, sequence, gl);
    return { prisma, service };
  }
  const items = [{ quantity: 2, unitCost: 50, sellingPrice: 100 }];

  it('uses the default VAT rate unless the invoice has its own, also 0%', async () => {
    const { service } = setup();
    expect(await service.createInvoice('t', 'u', { items })).toMatchObject({ taxRate: 15, totalAmount: 230 });
    expect(await service.createInvoice('t', 'u', { items, taxRate: 5 })).toMatchObject({ taxRate: 5, totalAmount: 210 });
    expect(await service.createInvoice('t', 'u', { items, taxRate: 0 })).toMatchObject({ taxRate: 0, totalAmount: 200 });
  });

  const invoice = {
    id: 'i', tenantId: 't', invoiceNo: 'INV-1', status: 'DRAFT', items: [],
    subtotal: 200, discountAmount: 20, taxAmount: 30, totalAmount: 210, totalCost: 100,
  };

  it('posts the VAT to its own account', async () => {
    const { prisma, service } = setup(invoice);
    expect(await service.postInvoice('t', 'i')).toMatchObject({ status: 'POSTED' });
    expect(prisma.accountingJournalEntry.create.mock.calls[0][0].data.lines.create).toMatchObject([
      { accountId: 'Accounts Receivable', debit: 210, credit: 0 },
      { accountId: 'Sales Revenue', debit: 0, credit: 180 },
      { accountId: 'Output VAT', debit: 0, credit: 30 },
    ]);
  });

  it('posts an invoice without VAT as before', async () => {
    const { prisma, service } = setup({ ...invoice, taxAmount: 0, totalAmount: 180 });
    await service.postInvoice('t', 'i');
    expect(prisma.accountingJournalEntry.create.mock.calls[0][0].data.lines.create).toHaveLength(2);
  });
});
