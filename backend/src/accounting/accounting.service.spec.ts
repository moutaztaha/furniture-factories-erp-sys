import { BadRequestException, NotFoundException } from '@nestjs/common';
import { AccountingService } from './accounting.service';

function createPrismaStub() {
  return {
    accountingAccount: {
      findMany: jest.fn().mockResolvedValue([]),
      findFirst: jest.fn().mockResolvedValue(null),
      findUnique: jest.fn().mockResolvedValue(null),
      create: jest.fn().mockImplementation(({ data }) => Promise.resolve({ id: 'acc-1', ...data })),
      update: jest.fn().mockImplementation(({ where, data }) => Promise.resolve({ id: where.id, ...data })),
    },
    accountingPeriod: {
      findFirst: jest.fn().mockResolvedValue(null),
    },
    accountingJournalEntry: {
      findMany: jest.fn().mockResolvedValue([]),
      create: jest.fn().mockImplementation(({ data }) => Promise.resolve({ id: 'je-1', ...data })),
    },
  };
}

describe('AccountingService', () => {
  it('rejects duplicate account codes within the same tenant', async () => {
    const prisma = createPrismaStub();
    prisma.accountingAccount.findFirst.mockResolvedValue({ id: 'existing', code: '1000' });
    const service = new AccountingService(prisma as any);

    await expect(
      service.createAccount('t-1', { code: '1000', name: 'Cash', type: 'ASSET' } as any),
    ).rejects.toThrow(BadRequestException);
  });

  it('throws NotFoundException when updating an account from another tenant', async () => {
    const prisma = createPrismaStub();
    prisma.accountingAccount.findUnique.mockResolvedValue({ id: 'acc-1', tenantId: 'other-tenant' });
    const service = new AccountingService(prisma as any);

    await expect(
      service.updateAccount('t-1', 'acc-1', { name: 'Renamed' } as any),
    ).rejects.toThrow(NotFoundException);
  });

  it('rejects unbalanced journal entries', async () => {
    const prisma = createPrismaStub();
    const service = new AccountingService(prisma as any);

    await expect(
      service.createJournalEntry('t-1', {
        reference: 'JE-001',
        description: 'Unbalanced test',
        lines: [
          { accountId: 'a1', debit: 100, credit: 0 },
          { accountId: 'a2', debit: 0, credit: 85 },
        ],
      } as any),
    ).rejects.toThrow(BadRequestException);
    expect(prisma.accountingJournalEntry.create).not.toHaveBeenCalled();
  });

  it('rejects journal entries posted inside a CLOSED fiscal period', async () => {
    const prisma = createPrismaStub();
    prisma.accountingPeriod.findFirst.mockResolvedValue({
      id: 'p-1',
      name: 'Jan 2027',
      status: 'CLOSED',
      startDate: new Date('2027-01-01'),
      endDate: new Date('2027-01-31'),
    });
    const service = new AccountingService(prisma as any);

    await expect(
      service.createJournalEntry('t-1', {
        reference: 'JE-002',
        description: 'Closed period test',
        postingDate: '2027-01-15',
        lines: [
          { accountId: 'a1', debit: 500, credit: 0 },
          { accountId: 'a2', debit: 0, credit: 500 },
        ],
      } as any),
    ).rejects.toThrow(BadRequestException);
  });

  it('creates a balanced journal entry in an open period', async () => {
    const prisma = createPrismaStub();
    const service = new AccountingService(prisma as any);

    const je = await service.createJournalEntry('t-1', {
      reference: 'JE-003',
      description: 'Sale with VAT',
      postingDate: '2027-02-10',
      lines: [
        { accountId: 'ar', debit: 115, credit: 0 },
        { accountId: 'rev', debit: 0, credit: 100 },
        { accountId: 'vat', debit: 0, credit: 15 },
      ],
    } as any);

    expect(prisma.accountingJournalEntry.create).toHaveBeenCalledTimes(1);
    expect(je.id).toBe('je-1');
  });
});
