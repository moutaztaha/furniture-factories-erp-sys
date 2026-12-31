import { Injectable, NotFoundException, BadRequestException } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { AccountingService } from '../accounting/accounting.service';

/**
 * KSA Payroll Engine — Stage 6
 *
 * Handles GOSI, EOSB, salary structure breakdown, loans, and WPS-ready payroll.
 * KSA has NO income tax. GOSI is the main statutory deduction.
 *
 * GOSI Rules:
 *   Saudi: employee 9.75% + employer 11.75% on min(basic + housing, SAR 45,000)
 *   Non-Saudi: employer 2% only (occupational hazards)
 *
 * EOSB Rules:
 *   First 5 years: half month per year = (basic + housing) / 24 per month
 *   After 5 years: full month per year = (basic + housing) / 12 per month
 *
 * Business days: Sun–Thu (KSA weekend = Fri + Sat)
 */
@Injectable()
export class PayrollEngineService {
  constructor(
    private prisma: PrismaService,
    private accountingService: AccountingService,
  ) {}

  // --------------------------------------------------------------------------
  // Generate Payroll Run
  // --------------------------------------------------------------------------

  async generateRun(
    tenantId: string,
    dto: { from: string; to: string; description?: string; employeeIds?: string[] },
  ) {
    const periodFrom = new Date(dto.from);
    const periodTo = new Date(dto.to);

    // Get employees
    const whereClause: any = { tenantId, isActive: true };
    if (dto.employeeIds && dto.employeeIds.length > 0) {
      whereClause.id = { in: dto.employeeIds };
    }

    const employees = await this.prisma.employee.findMany({
      where: whereClause,
      include: {
        salaryStructure: true,
        loans: { where: { status: 'ACTIVE' } },
        deductions: true,
        timeRules: true,
      },
    });

    if (employees.length === 0) {
      throw new BadRequestException('No active employees found for payroll generation');
    }

    const businessDaysInPeriod = this.countBusinessDays(periodFrom, periodTo);
    const payrollItemsData: any[] = [];
    const payrollLinesData: any[] = [];

    for (const emp of employees) {
      const ss = emp.salaryStructure;
      const basic = ss?.basic || emp.baseSalary || 0;
      const housing = ss?.housing || 0;
      const transport = ss?.transport || 0;
      const food = ss?.food || 0;
      const otherAllowances = this.sumOtherAllowances(ss?.otherAllowances);

      // Attendance
      const attendance = await this.prisma.attendance.findMany({
        where: {
          employeeId: emp.id,
          attendanceDate: { gte: periodFrom, lte: periodTo },
        },
      });

      const workedDays = attendance.length;
      const absentDays = Math.max(0, businessDaysInPeriod - workedDays);

      // Overtime
      const dailyHours = emp.timeRules?.dailyHours || 8;
      const overtimeRate = emp.timeRules?.overtimeRate || 1.5;
      let overtimeHours = 0;
      for (const att of attendance) {
        if (att.hours > dailyHours) {
          overtimeHours += att.hours - dailyHours;
        }
      }

      // Earnings
      const hourlyRate = basic / (businessDaysInPeriod * dailyHours || 1);
      const overtimeAmount = overtimeHours * hourlyRate * overtimeRate;
      const totalEarnings = basic + housing + transport + food + otherAllowances + overtimeAmount;

      // GOSI calculation
      const gosiBase = Math.min(basic + housing, 45000);
      let gosiEmployee = 0;
      let gosiEmployer = 0;

      if (emp.isSaudi) {
        gosiEmployee = gosiBase * 0.0975;
        gosiEmployer = gosiBase * 0.1175;
      } else {
        gosiEmployee = 0;
        gosiEmployer = gosiBase * 0.02;
      }

      // EOSB accrual
      let eosbAccrual = 0;
      if (emp.joinDate) {
        const yearsOfService = this.yearsOfService(emp.joinDate);
        if (yearsOfService < 5) {
          eosbAccrual = (basic + housing) / 24;
        } else {
          eosbAccrual = (basic + housing) / 12;
        }
      }

      // Loans
      let loanDeductions = 0;
      const activeLoans = emp.loans || [];
      for (const loan of activeLoans) {
        const deductionAmount = Math.min(loan.monthlyDeduction, loan.outstandingBalance);
        loanDeductions += deductionAmount;
      }

      // Other deductions
      let otherDeductions = 0;
      const empDeductions = (emp.deductions || []).filter(d => {
        const from = new Date(d.appliedFrom);
        const to = d.appliedTo ? new Date(d.appliedTo) : null;
        return from <= periodTo && (!to || to >= periodFrom);
      });
      for (const ded of empDeductions) {
        otherDeductions += ded.amount;
      }

      // Absent deduction (pro-rata)
      const dailyRate = totalEarnings / (businessDaysInPeriod || 1);
      const absentDeduction = absentDays * dailyRate;

      const totalDeductions = gosiEmployee + loanDeductions + otherDeductions + absentDeduction;
      const netAmount = totalEarnings - totalDeductions;
      const employerCost = totalEarnings + gosiEmployer + eosbAccrual;

      // Build payroll lines
      const empLines: any[] = [];
      const addLine = (component: string, type: string, label: string, labelAr: string, amount: number, notes?: string) => {
        if (amount === 0) return;
        empLines.push({ employeeId: emp.id, component, type, label, labelAr, amount: Math.round(amount * 100) / 100, notes });
      };

      addLine('BASIC', 'EARNING', 'Basic Salary', 'الراتب الأساسي', basic);
      addLine('HOUSING', 'EARNING', 'Housing Allowance', 'بدل السكن', housing);
      addLine('TRANSPORT', 'EARNING', 'Transport Allowance', 'بدل النقل', transport);
      addLine('FOOD', 'EARNING', 'Food Allowance', 'بدل الطعام', food);
      if (otherAllowances > 0) addLine('OTHER_ALLOWANCE', 'EARNING', 'Other Allowances', 'بدلات أخرى', otherAllowances);
      if (overtimeAmount > 0) addLine('OVERTIME', 'EARNING', 'Overtime', 'عمل إضافي', overtimeAmount, `${overtimeHours.toFixed(1)}h @ ${overtimeRate}x`);
      if (gosiEmployee > 0) addLine('GOSI_EE', 'DEDUCTION', 'GOSI (Employee)', 'التأمينات الاجتماعية (موظف)', -gosiEmployee);
      if (gosiEmployer > 0) addLine('GOSI_ER', 'EMPLOYER_COST', 'GOSI (Employer)', 'التأمينات الاجتماعية (صاحب العمل)', gosiEmployer);
      if (eosbAccrual > 0) addLine('EOSB', 'EMPLOYER_COST', 'EOSB Accrual', 'مكافأة نهاية الخدمة', eosbAccrual);
      if (loanDeductions > 0) addLine('LOAN', 'DEDUCTION', 'Loan Repayment', 'سداد قرض', -loanDeductions);
      if (otherDeductions > 0) addLine('OTHER_DEDUCTION', 'DEDUCTION', 'Other Deductions', 'خصومات أخرى', -otherDeductions);
      if (absentDeduction > 0) addLine('ABSENT', 'DEDUCTION', 'Absent Deduction', 'خصم غياب', -absentDeduction, `${absentDays} days`);

      payrollLinesData.push(...empLines);

      payrollItemsData.push({
        employeeId: emp.id,
        grossAmount: Math.round(totalEarnings * 100) / 100,
        taxAmount: 0, // KSA has no income tax
        deductionsAmount: Math.round(totalDeductions * 100) / 100,
        netAmount: Math.round(netAmount * 100) / 100,
        earnings: Math.round(totalEarnings * 100) / 100,
        deductions: Math.round(totalDeductions * 100) / 100,
        employerCost: Math.round(employerCost * 100) / 100,
        workedDays,
        absentDays,
        overtimeHours: Math.round(overtimeHours * 100) / 100,
      });
    }

    // Create the run
    const run = await this.prisma.payrollRun.create({
      data: {
        tenantId,
        runDate: new Date(),
        currency: 'SAR',
        description: dto.description || `Payroll ${dto.from} to ${dto.to}`,
        periodFrom,
        periodTo,
        items: { create: payrollItemsData },
        lines: { create: payrollLinesData },
      },
      include: { items: { include: { employee: true } }, lines: true },
    });

    return run;
  }

  // --------------------------------------------------------------------------
  // Post Payroll Run to GL
  // --------------------------------------------------------------------------

  async postRun(tenantId: string, runId: string) {
    const run = await this.prisma.payrollRun.findUnique({
      where: { id: runId },
      include: { items: true, lines: true },
    });
    if (!run || run.tenantId !== tenantId) throw new NotFoundException('Payroll run not found');
    if (run.status === 'POSTED') throw new BadRequestException('Payroll already posted');
    if (run.status === 'PAID') throw new BadRequestException('Payroll already paid');

    // Sum components from lines
    const earningLines = run.lines.filter(l => l.type === 'EARNING');
    const gosiEeLines = run.lines.filter(l => l.component === 'GOSI_EE');
    const gosiErLines = run.lines.filter(l => l.component === 'GOSI_ER');
    const eosbLines = run.lines.filter(l => l.component === 'EOSB');

    const totalEarnings = earningLines.reduce((s, l) => s + l.amount, 0);
    const totalGosiEe = Math.abs(gosiEeLines.reduce((s, l) => s + l.amount, 0));
    const totalGosiEr = gosiErLines.reduce((s, l) => s + l.amount, 0);
    const totalEosb = eosbLines.reduce((s, l) => s + l.amount, 0);
    const totalNet = run.items.reduce((s, i) => s + i.netAmount, 0);

    // Resolve accounts — use code-based lookup or fallback to name-based
    const wagesExpense = await this.findOrCreateAccount(tenantId, '6000', 'Wages & Salaries', 'EXPENSE');
    const gosiExpense = await this.findOrCreateAccount(tenantId, '6010', 'GOSI Employer Expense', 'EXPENSE');
    const eosbExpense = await this.findOrCreateAccount(tenantId, '6020', 'EOSB Expense', 'EXPENSE');
    const wagesPayable = await this.findOrCreateAccount(tenantId, '2100', 'Wages Payable', 'LIABILITY');
    const gosiPayable = await this.findOrCreateAccount(tenantId, '2110', 'GOSI Payable', 'LIABILITY');
    const eosbProvision = await this.findOrCreateAccount(tenantId, '2120', 'EOSB Provision', 'LIABILITY');

    const jeLines: any[] = [];

    // Debits
    if (totalEarnings > 0) jeLines.push({ accountId: wagesExpense.id, debit: totalEarnings, credit: 0, description: 'Wages & Salaries' });
    if (totalGosiEr > 0) jeLines.push({ accountId: gosiExpense.id, debit: totalGosiEr, credit: 0, description: 'GOSI Employer' });
    if (totalEosb > 0) jeLines.push({ accountId: eosbExpense.id, debit: totalEosb, credit: 0, description: 'EOSB Accrual' });

    // Credits
    if (totalNet > 0) jeLines.push({ accountId: wagesPayable.id, debit: 0, credit: totalNet, description: 'Net Wages Payable' });
    if (totalGosiEe + totalGosiEr > 0) jeLines.push({ accountId: gosiPayable.id, debit: 0, credit: totalGosiEe + totalGosiEr, description: 'GOSI Payable' });
    if (totalEosb > 0) jeLines.push({ accountId: eosbProvision.id, debit: 0, credit: totalEosb, description: 'EOSB Provision' });

    const je = await this.accountingService.createJournalEntry(
      tenantId,
      {
        reference: `PAY-${run.id.substring(0, 8)}`,
        description: run.description || 'Payroll Run',
        lines: jeLines,
      },
      'PAYROLL',
      run.id,
    );

    // Update EOSB balances
    for (const item of run.items) {
      const empEosb = run.lines.filter(l => l.employeeId === item.employeeId && l.component === 'EOSB');
      const eosbAmount = empEosb.reduce((s, l) => s + l.amount, 0);
      if (eosbAmount > 0) {
        await this.prisma.employee.update({
          where: { id: item.employeeId },
          data: { eosbBalance: { increment: eosbAmount } },
        });
      }
    }

    // Decrement loan balances
    for (const item of run.items) {
      const loanLines = run.lines.filter(l => l.employeeId === item.employeeId && l.component === 'LOAN');
      if (loanLines.length > 0) {
        const loanDeduction = Math.abs(loanLines.reduce((s, l) => s + l.amount, 0));
        const activeLoans = await this.prisma.employeeLoan.findMany({
          where: { employeeId: item.employeeId, status: 'ACTIVE' },
          orderBy: { startDate: 'asc' },
        });

        let remaining = loanDeduction;
        for (const loan of activeLoans) {
          if (remaining <= 0) break;
          const deduct = Math.min(loan.monthlyDeduction, loan.outstandingBalance, remaining);
          const newBalance = loan.outstandingBalance - deduct;
          await this.prisma.employeeLoan.update({
            where: { id: loan.id },
            data: {
              outstandingBalance: Math.max(0, newBalance),
              status: newBalance <= 0 ? 'PAID' : 'ACTIVE',
            },
          });
          remaining -= deduct;
        }
      }
    }

    return this.prisma.payrollRun.update({
      where: { id: runId },
      data: { status: 'POSTED', postedEntryId: je.id },
      include: { items: { include: { employee: true } }, lines: true },
    });
  }

  // --------------------------------------------------------------------------
  // Pay Payroll Run (Dr Wages Payable / Cr Bank)
  // --------------------------------------------------------------------------

  async payRun(tenantId: string, runId: string, cashAccountId: string) {
    const run = await this.prisma.payrollRun.findUnique({
      where: { id: runId },
      include: { items: true },
    });
    if (!run || run.tenantId !== tenantId) throw new NotFoundException('Payroll run not found');
    if (run.status !== 'POSTED') throw new BadRequestException('Payroll must be posted before payment');

    const totalNet = run.items.reduce((s, i) => s + i.netAmount, 0);

    const wagesPayable = await this.findOrCreateAccount(tenantId, '2100', 'Wages Payable', 'LIABILITY');

    // Resolve cash/bank account
    const cashAccount = await this.prisma.accountingAccount.findFirst({
      where: { tenantId, id: cashAccountId, isActive: true },
    });
    if (!cashAccount) throw new BadRequestException('Cash/Bank account not found');

    await this.accountingService.createJournalEntry(
      tenantId,
      {
        reference: `PAY-DISBURSE-${run.id.substring(0, 8)}`,
        description: `Salary Payment - ${run.description || run.id}`,
        lines: [
          { accountId: wagesPayable.id, debit: totalNet, credit: 0, description: 'Clear Wages Payable' },
          { accountId: cashAccount.id, debit: 0, credit: totalNet, description: 'Bank Payment' },
        ],
      },
      'PAYROLL_PAYMENT',
      run.id,
    );

    return this.prisma.payrollRun.update({
      where: { id: runId },
      data: { status: 'PAID' },
      include: { items: { include: { employee: true } }, lines: true },
    });
  }

  // --------------------------------------------------------------------------
  // Helpers
  // --------------------------------------------------------------------------

  private countBusinessDays(from: Date, to: Date): number {
    let count = 0;
    const current = new Date(from);
    while (current <= to) {
      const day = current.getDay();
      // KSA: Sun=0, Mon=1, Tue=2, Wed=3, Thu=4 are business days
      // Fri=5, Sat=6 are weekends
      if (day !== 5 && day !== 6) {
        count++;
      }
      current.setDate(current.getDate() + 1);
    }
    return count;
  }

  private yearsOfService(joinDate: Date): number {
    const now = new Date();
    const diff = now.getTime() - new Date(joinDate).getTime();
    return diff / (365.25 * 24 * 60 * 60 * 1000);
  }

  private sumOtherAllowances(otherAllowances: any): number {
    if (!otherAllowances) return 0;
    if (typeof otherAllowances === 'object' && !Array.isArray(otherAllowances)) {
      return (Object.values(otherAllowances) as any[]).reduce((sum: number, val: any) => sum + (Number(val) || 0), 0);
    }
    if (Array.isArray(otherAllowances)) {
      return otherAllowances.reduce((sum, item) => sum + (Number(item.amount) || 0), 0);
    }
    return 0;
  }

  private async findOrCreateAccount(tenantId: string, code: string, name: string, type: string) {
    let account = await this.prisma.accountingAccount.findFirst({
      where: { tenantId, code, isActive: true },
    });
    if (!account) {
      // Try by name
      account = await this.prisma.accountingAccount.findFirst({
        where: { tenantId, name, isActive: true },
      });
    }
    if (!account) {
      // Auto-create
      account = await this.prisma.accountingAccount.create({
        data: { tenantId, code, name, type, isActive: true },
      });
    }
    return account;
  }
}
