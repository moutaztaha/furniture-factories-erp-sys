import { BadRequestException } from '@nestjs/common';
import { PayrollEngineService } from './payroll-engine.service';

function createPrismaStub() {
  return {
    employee: {
      findMany: jest.fn().mockResolvedValue([]),
    },
    attendance: {
      findMany: jest.fn().mockResolvedValue([]),
    },
    payrollRun: {
      create: jest.fn().mockImplementation(({ data }) => Promise.resolve({ id: 'pr-1', ...data })),
    },
    payrollItem: {
      create: jest.fn().mockImplementation(({ data }) => Promise.resolve({ id: 'pi-1', ...data })),
    },
    payrollLine: {
      createMany: jest.fn().mockResolvedValue({ count: 0 }),
    },
  };
}

describe('PayrollEngineService', () => {
  const accountingStub = { createJournalEntry: jest.fn() };

  it('rejects payroll generation when no active employees are found', async () => {
    const prisma = createPrismaStub();
    const service = new PayrollEngineService(prisma as any, accountingStub as any);

    await expect(
      service.generateRun('t-1', { from: '2027-01-01', to: '2027-01-31' }),
    ).rejects.toThrow(BadRequestException);
  });

  it('calculates Saudi GOSI capped at SAR 45,000 and non-Saudi occupational hazard only', async () => {
    const prisma = createPrismaStub();
    const saudiEmp = {
      id: 'e-sa',
      isSaudi: true,
      baseSalary: 40000,
      joinDate: new Date('2020-01-01'),
      salaryStructure: { basic: 40000, housing: 10000, transport: 0, food: 0, otherAllowances: null },
      loans: [],
      deductions: [],
      timeRules: { dailyHours: 8, overtimeRate: 1.5 },
    };
    const expatEmp = {
      id: 'e-ex',
      isSaudi: false,
      baseSalary: 5000,
      joinDate: new Date('2025-01-01'),
      salaryStructure: { basic: 5000, housing: 1000, transport: 500, food: 0, otherAllowances: null },
      loans: [],
      deductions: [],
      timeRules: { dailyHours: 8, overtimeRate: 1.5 },
    };

    prisma.employee.findMany.mockResolvedValue([saudiEmp, expatEmp]);
    prisma.attendance.findMany.mockResolvedValue([]);
    const service = new PayrollEngineService(prisma as any, accountingStub as any);

    await service.generateRun('t-1', { from: '2027-01-01', to: '2027-01-31' });

    expect(prisma.payrollRun.create).toHaveBeenCalledTimes(1);
    const runData = prisma.payrollRun.create.mock.calls[0][0].data;
    const lines = runData.lines.create;

    const saudiGosiEe = lines.find((l: any) => l.employeeId === 'e-sa' && l.component === 'GOSI_EE');
    const saudiGosiEr = lines.find((l: any) => l.employeeId === 'e-sa' && l.component === 'GOSI_ER');
    const expatGosiEe = lines.find((l: any) => l.employeeId === 'e-ex' && l.component === 'GOSI_EE');
    const expatGosiEr = lines.find((l: any) => l.employeeId === 'e-ex' && l.component === 'GOSI_ER');

    // Saudi capped at 45,000 -> -9.75% employee (-4387.50), 11.75% employer (5287.50)
    expect(saudiGosiEe.amount).toBeCloseTo(-4387.5, 2);
    expect(saudiGosiEr.amount).toBeCloseTo(5287.5, 2);

    // Non-Saudi -> no employee GOSI line, 2% employer on 6,000 (120)
    expect(expatGosiEe).toBeUndefined();
    expect(expatGosiEr.amount).toBeCloseTo(120, 2);
  });
});
