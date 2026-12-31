import { Controller, Get, Post, Body, Query, UseGuards, NotFoundException } from '@nestjs/common';
import { JwtAuthGuard } from '../common/guards/jwt-auth.guard';
import { CurrentUser } from '../common/decorators/current-user.decorator';
import { PrismaService } from '../prisma/prisma.service';

@UseGuards(JwtAuthGuard)
@Controller('hr/my')
export class MyHrController {
  constructor(private readonly prisma: PrismaService) {}

  /**
   * Resolve the Employee record for the current user by matching email.
   */
  private async getMyEmployee(user: any) {
    const employee = await this.prisma.employee.findFirst({
      where: {
        tenantId: user.tenantId,
        email: user.email,
      },
    });
    if (!employee) {
      throw new NotFoundException('No employee record linked to your account. Contact HR to link your email.');
    }
    return employee;
  }

  // ─── My Payslips ─────────────────────────────────────────────────────────

  @Get('payslips')
  async myPayslips(@CurrentUser() user: any) {
    const employee = await this.getMyEmployee(user);
    const items = await this.prisma.payrollItem.findMany({
      where: { employeeId: employee.id },
      orderBy: { createdAt: 'desc' },
    });
    // Also get payroll lines (V2)
    const lines = await this.prisma.payrollLine.findMany({
      where: { employeeId: employee.id },
      include: { run: { select: { id: true, status: true, periodFrom: true, periodTo: true } } },
      orderBy: { createdAt: 'desc' },
    });
    return { payrollItems: items, payrollLines: lines };
  }

  // ─── My Attendance ───────────────────────────────────────────────────────

  @Get('attendance')
  async myAttendance(@CurrentUser() user: any, @Query('month') month?: string) {
    const employee = await this.getMyEmployee(user);
    const where: any = { employeeId: employee.id };
    if (month) {
      const start = new Date(`${month}-01`);
      const end = new Date(start.getFullYear(), start.getMonth() + 1, 0, 23, 59, 59);
      where.attendanceDate = { gte: start, lte: end };
    }
    return this.prisma.attendance.findMany({
      where,
      orderBy: { attendanceDate: 'desc' },
    });
  }

  // ─── My Leaves ───────────────────────────────────────────────────────────

  @Get('leaves')
  async myLeaves(@CurrentUser() user: any) {
    const employee = await this.getMyEmployee(user);
    return this.prisma.leaveRequest.findMany({
      where: { employeeId: employee.id },
      orderBy: { startDate: 'desc' },
    });
  }

  @Post('leaves')
  async submitLeave(
    @CurrentUser() user: any,
    @Body() dto: { leaveType: string; startDate: string; endDate: string; reason?: string },
  ) {
    const employee = await this.getMyEmployee(user);
    return this.prisma.leaveRequest.create({
      data: {
        employeeId: employee.id,
        tenantId: user.tenantId,
        type: dto.leaveType,
        startDate: new Date(dto.startDate),
        endDate: new Date(dto.endDate),
        reason: dto.reason || '',
        status: 'PENDING',
      },
    });
  }

  // ─── My Expenses ─────────────────────────────────────────────────────────

  @Get('expenses')
  async myExpenses(@CurrentUser() user: any) {
    const employee = await this.getMyEmployee(user);
    return this.prisma.expense.findMany({
      where: {
        tenantId: user.tenantId,
        createdById: user.id,
      },
      orderBy: { expenseDate: 'desc' },
    });
  }

  @Post('expenses')
  async submitExpense(
    @CurrentUser() user: any,
    @Body() dto: {
      description: string;
      amount: number;
      categoryId: string;
      expenseDate: string;
      paymentMethod?: string;
      notes?: string;
    },
  ) {
    const employee = await this.getMyEmployee(user);
    // Generate expense number
    const count = await this.prisma.expense.count({ where: { tenantId: user.tenantId } });
    const expenseNumber = `EXP-${String(count + 1).padStart(5, '0')}`;
    const amount = dto.amount;
    const vatRate = 15;
    const vatAmount = Math.round(amount * (vatRate / 100) * 100) / 100;
    const totalAmount = amount + vatAmount;

    return this.prisma.expense.create({
      data: {
        tenantId: user.tenantId,
        expenseNumber,
        description: dto.description,
        amount,
        vatRate,
        vatAmount,
        totalAmount,
        categoryId: dto.categoryId,
        expenseDate: new Date(dto.expenseDate),
        paymentMethod: dto.paymentMethod || 'CASH',
        createdById: user.id,
        status: 'PENDING',
      },
    });
  }
}
