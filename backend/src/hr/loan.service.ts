import { Injectable, NotFoundException, BadRequestException } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';

export interface CreateLoanDto {
  employeeId: string;
  type?: string;
  totalAmount: number;
  monthlyDeduction: number;
  startDate: string;
  endDate?: string;
  notes?: string;
}

/**
 * Employee Loan Service
 *
 * Manages employee loans that are auto-deducted during payroll runs.
 * Loans are marked PAID when outstanding balance reaches 0.
 */
@Injectable()
export class LoanService {
  constructor(private prisma: PrismaService) {}

  async findAll(tenantId: string, employeeId?: string) {
    const where: any = { tenantId };
    if (employeeId) where.employeeId = employeeId;

    return this.prisma.employeeLoan.findMany({
      where,
      include: { employee: { select: { id: true, fullName: true, employeeCode: true } } },
      orderBy: { createdAt: 'desc' },
    });
  }

  async findOne(tenantId: string, id: string) {
    const loan = await this.prisma.employeeLoan.findUnique({
      where: { id },
      include: { employee: { select: { id: true, fullName: true, employeeCode: true } } },
    });
    if (!loan || loan.tenantId !== tenantId) throw new NotFoundException('Loan not found');
    return loan;
  }

  async create(tenantId: string, dto: CreateLoanDto) {
    // Validate employee
    const emp = await this.prisma.employee.findUnique({ where: { id: dto.employeeId } });
    if (!emp || emp.tenantId !== tenantId) throw new NotFoundException('Employee not found');

    if (dto.totalAmount <= 0) throw new BadRequestException('Total amount must be positive');
    if (dto.monthlyDeduction <= 0) throw new BadRequestException('Monthly deduction must be positive');
    if (dto.monthlyDeduction > dto.totalAmount) throw new BadRequestException('Monthly deduction cannot exceed total amount');

    // Generate loan number
    const count = await this.prisma.employeeLoan.count({ where: { tenantId } });
    const loanNumber = `LN-${String(count + 1).padStart(5, '0')}`;

    return this.prisma.employeeLoan.create({
      data: {
        tenantId,
        employeeId: dto.employeeId,
        loanNumber,
        type: dto.type || 'LOAN',
        totalAmount: dto.totalAmount,
        monthlyDeduction: dto.monthlyDeduction,
        outstandingBalance: dto.totalAmount,
        startDate: new Date(dto.startDate),
        endDate: dto.endDate ? new Date(dto.endDate) : null,
        notes: dto.notes,
      },
      include: { employee: { select: { id: true, fullName: true, employeeCode: true } } },
    });
  }

  async update(tenantId: string, id: string, dto: Partial<CreateLoanDto> & { status?: string }) {
    const loan = await this.prisma.employeeLoan.findUnique({ where: { id } });
    if (!loan || loan.tenantId !== tenantId) throw new NotFoundException('Loan not found');

    const data: any = {};
    if (dto.monthlyDeduction !== undefined) data.monthlyDeduction = dto.monthlyDeduction;
    if (dto.endDate !== undefined) data.endDate = dto.endDate ? new Date(dto.endDate) : null;
    if (dto.notes !== undefined) data.notes = dto.notes;
    if (dto.status !== undefined) data.status = dto.status;

    return this.prisma.employeeLoan.update({
      where: { id },
      data,
      include: { employee: { select: { id: true, fullName: true, employeeCode: true } } },
    });
  }
}
