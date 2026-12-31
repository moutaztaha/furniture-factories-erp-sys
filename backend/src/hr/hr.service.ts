import { Injectable, NotFoundException, BadRequestException } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { CreateEmployeeDto, UpdateEmployeeDto, CreateAttendanceDto, CreatePayrollRunDto, UpsertSalaryStructureDto } from './hr.dto';
import { AccountingService } from '../accounting/accounting.service';

@Injectable()
export class HrService {
  constructor(
    private prisma: PrismaService,
    private accountingService: AccountingService
  ) {}

  // --------------------------------------------------------------------------
  // Employees
  // --------------------------------------------------------------------------

  async findAllEmployees(tenantId: string) {
    return this.prisma.employee.findMany({
      where: { tenantId },
      include: { salaryStructure: true },
      orderBy: { fullName: 'asc' }
    });
  }

  async createEmployee(tenantId: string, dto: CreateEmployeeDto) {
    const data: any = { tenantId, ...dto };
    if (dto.joinDate) data.joinDate = new Date(dto.joinDate);
    if (dto.exitDate) data.exitDate = new Date(dto.exitDate);
    return this.prisma.employee.create({ data });
  }

  async updateEmployee(tenantId: string, id: string, dto: UpdateEmployeeDto) {
    const emp = await this.prisma.employee.findUnique({ where: { id } });
    if (!emp || emp.tenantId !== tenantId) throw new NotFoundException('Employee not found');

    const data: any = { ...dto };
    if (dto.joinDate) data.joinDate = new Date(dto.joinDate);
    if (dto.exitDate) data.exitDate = new Date(dto.exitDate);

    return this.prisma.employee.update({
      where: { id },
      data,
    });
  }

  // --------------------------------------------------------------------------
  // Salary Structure
  // --------------------------------------------------------------------------

  async getSalaryStructure(tenantId: string, employeeId: string) {
    const emp = await this.prisma.employee.findUnique({ where: { id: employeeId } });
    if (!emp || emp.tenantId !== tenantId) throw new NotFoundException('Employee not found');

    return this.prisma.salaryStructure.findUnique({
      where: { employeeId },
    });
  }

  async upsertSalaryStructure(tenantId: string, employeeId: string, dto: UpsertSalaryStructureDto) {
    const emp = await this.prisma.employee.findUnique({ where: { id: employeeId } });
    if (!emp || emp.tenantId !== tenantId) throw new NotFoundException('Employee not found');

    const data: any = {
      basic: dto.basic ?? 0,
      housing: dto.housing ?? 0,
      transport: dto.transport ?? 0,
      food: dto.food ?? 0,
      otherAllowances: dto.otherAllowances ?? null,
    };
    if (dto.effectiveFrom) data.effectiveFrom = new Date(dto.effectiveFrom);
    if (dto.effectiveTo) data.effectiveTo = new Date(dto.effectiveTo);

    return this.prisma.salaryStructure.upsert({
      where: { employeeId },
      create: { tenantId, employeeId, ...data },
      update: data,
    });
  }

  // --------------------------------------------------------------------------
  // Attendance
  // --------------------------------------------------------------------------

  async getAttendance(employeeId: string, month: string) {
    // month in YYYY-MM
    const start = new Date(`${month}-01`);
    const end = new Date(start.getFullYear(), start.getMonth() + 1, 0);

    return this.prisma.attendance.findMany({
      where: {
        employeeId,
        attendanceDate: { gte: start, lte: end }
      },
      orderBy: { attendanceDate: 'asc' }
    });
  }

  async logAttendance(tenantId: string, dto: CreateAttendanceDto) {
    const emp = await this.prisma.employee.findUnique({ where: { id: dto.employeeId } });
    if (!emp || emp.tenantId !== tenantId) throw new NotFoundException('Employee not found');

    let hours = dto.hours || 0;
    if (!dto.hours && dto.checkIn && dto.checkOut) {
      const start = new Date(`1970-01-01T${dto.checkIn}:00Z`);
      const end = new Date(`1970-01-01T${dto.checkOut}:00Z`);
      hours = (end.getTime() - start.getTime()) / (1000 * 60 * 60);
    }

    return this.prisma.attendance.create({
      data: {
        employeeId: dto.employeeId,
        attendanceDate: new Date(dto.attendanceDate),
        checkIn: dto.checkIn,
        checkOut: dto.checkOut,
        hours
      }
    });
  }

  // --------------------------------------------------------------------------
  // Payroll
  // --------------------------------------------------------------------------

  async getPayrollRuns(tenantId: string) {
    return this.prisma.payrollRun.findMany({
      where: { tenantId },
      include: { items: { include: { employee: true } } },
      orderBy: { runDate: 'desc' }
    });
  }

  async getPayrollLines(tenantId: string, runId: string) {
    const run = await this.prisma.payrollRun.findUnique({ where: { id: runId } });
    if (!run || run.tenantId !== tenantId) throw new NotFoundException('Payroll run not found');

    return this.prisma.payrollLine.findMany({
      where: { runId },
      include: { employee: { select: { id: true, fullName: true, employeeCode: true } } },
      orderBy: [{ employeeId: 'asc' }, { type: 'asc' }],
    });
  }

  /** @deprecated Use PayrollEngineService.generateRun instead */
  async generatePayrollRun(tenantId: string, dto: CreatePayrollRunDto) {
    const employees = await this.prisma.employee.findMany({ where: { tenantId, isActive: true } });
    
    const itemsData = employees.map(emp => {
      const grossAmount = emp.baseSalary;
      const taxAmount = grossAmount * (emp.taxRate / 100);
      const deductionsAmount = grossAmount * (emp.deductionsRate / 100);
      const netAmount = grossAmount - taxAmount - deductionsAmount;

      return {
        employeeId: emp.id,
        grossAmount,
        taxAmount,
        deductionsAmount,
        netAmount
      };
    });

    return this.prisma.payrollRun.create({
      data: {
        tenantId,
        runDate: new Date(dto.runDate),
        description: dto.description || `Payroll Run - ${dto.runDate}`,
        items: {
          create: itemsData
        }
      },
      include: { items: true }
    });
  }

  /** @deprecated Use PayrollEngineService.postRun instead */
  async postPayrollRun(tenantId: string, id: string) {
    const run = await this.prisma.payrollRun.findUnique({ where: { id }, include: { items: true } });
    if (!run || run.tenantId !== tenantId) throw new NotFoundException('Payroll Run not found');
    if (run.status === 'POSTED') throw new BadRequestException('Payroll already posted');

    const totalGross = run.items.reduce((sum, i) => sum + i.grossAmount, 0);
    const totalTax = run.items.reduce((sum, i) => sum + i.taxAmount, 0);
    const totalNet = run.items.reduce((sum, i) => sum + i.netAmount, 0);

    const wagesExpense = await this.prisma.accountingAccount.findFirst({ where: { tenantId, name: 'Wages Expense', type: 'EXPENSE' } });
    const taxPayable = await this.prisma.accountingAccount.findFirst({ where: { tenantId, name: 'Payroll Taxes Payable', type: 'LIABILITY' } });
    const wagesPayable = await this.prisma.accountingAccount.findFirst({ where: { tenantId, name: 'Wages Payable', type: 'LIABILITY' } });

    if (!wagesExpense || !taxPayable || !wagesPayable) {
      throw new BadRequestException('Accounting accounts missing. Setup Wages Expense, Payroll Taxes Payable, and Wages Payable.');
    }

    const je = await this.accountingService.createJournalEntry(tenantId, {
      reference: `PAY-${run.id.substring(0, 8)}`,
      description: run.description || 'Payroll Run',
      lines: [
        { accountId: wagesExpense.id, debit: totalGross, credit: 0 },
        { accountId: taxPayable.id, debit: 0, credit: totalTax },
        { accountId: wagesPayable.id, debit: 0, credit: totalNet },
      ]
    }, 'PAYROLL', run.id);

    return this.prisma.payrollRun.update({
      where: { id },
      data: { status: 'POSTED', postedEntryId: je.id }
    });
  }
}
