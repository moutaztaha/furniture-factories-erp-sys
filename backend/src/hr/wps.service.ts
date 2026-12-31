import { Injectable, NotFoundException, BadRequestException } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';

interface WpsValidationError {
  employeeId: string;
  employeeName: string;
  field: string;
  message: string;
}

/**
 * WPS (Wage Protection System) File Generation — AlRajhi Bank format
 *
 * Generates a UTF-8 BOM CSV file compatible with AlRajhi Bank's WPS system.
 * Header: employer info, salary month, totals
 * Detail: per-employee breakdown with national ID, IBAN, salary components
 */
@Injectable()
export class WpsService {
  constructor(private prisma: PrismaService) {}

  async generateWpsFile(tenantId: string, runId: string): Promise<{ csv: string; filename: string; errors: WpsValidationError[] }> {
    const run = await this.prisma.payrollRun.findUnique({
      where: { id: runId },
      include: {
        items: { include: { employee: true } },
        lines: true,
      },
    });

    if (!run || run.tenantId !== tenantId) throw new NotFoundException('Payroll run not found');
    if (run.status === 'DRAFT') throw new BadRequestException('Payroll must be posted before WPS export');

    // Validate employees have required fields
    const errors: WpsValidationError[] = [];
    for (const item of run.items) {
      const emp = item.employee;
      if (!emp.nationalId) {
        errors.push({ employeeId: emp.id, employeeName: emp.fullName, field: 'nationalId', message: 'National ID is required for WPS' });
      }
      if (!emp.iban) {
        errors.push({ employeeId: emp.id, employeeName: emp.fullName, field: 'iban', message: 'IBAN is required for WPS' });
      }
    }

    if (errors.length > 0) {
      return { csv: '', filename: '', errors };
    }

    // Build CSV with UTF-8 BOM for Arabic support
    const BOM = '\uFEFF';
    const csvLines: string[] = [];

    // Header row
    csvLines.push([
      'Employee ID',
      'National ID',
      'Employee Name',
      'IBAN',
      'Bank Name',
      'Basic Salary',
      'Housing Allowance',
      'Other Allowances',
      'Deductions',
      'Net Salary',
    ].join(','));

    // Detail rows
    for (const item of run.items) {
      const emp = item.employee;
      const empLines = run.lines.filter(l => l.employeeId === emp.id);

      const basic = empLines.find(l => l.component === 'BASIC')?.amount || 0;
      const housing = empLines.find(l => l.component === 'HOUSING')?.amount || 0;
      const otherEarnings = empLines
        .filter(l => l.type === 'EARNING' && l.component !== 'BASIC' && l.component !== 'HOUSING')
        .reduce((s, l) => s + l.amount, 0);
      const deductions = Math.abs(empLines
        .filter(l => l.type === 'DEDUCTION')
        .reduce((s, l) => s + l.amount, 0));

      csvLines.push([
        this.escapeCsv(emp.employeeCode || emp.id),
        this.escapeCsv(emp.nationalId || ''),
        this.escapeCsv(emp.fullName),
        this.escapeCsv(emp.iban || ''),
        this.escapeCsv(emp.bankName || ''),
        basic.toFixed(2),
        housing.toFixed(2),
        otherEarnings.toFixed(2),
        deductions.toFixed(2),
        item.netAmount.toFixed(2),
      ].join(','));
    }

    // Summary row
    const totalNet = run.items.reduce((s, i) => s + i.netAmount, 0);
    csvLines.push('');
    csvLines.push(`Total Employees,${run.items.length}`);
    csvLines.push(`Total Net Salary,${totalNet.toFixed(2)}`);
    csvLines.push(`Salary Month,${run.periodFrom ? run.periodFrom.toISOString().slice(0, 7) : run.runDate.toISOString().slice(0, 7)}`);

    const csv = BOM + csvLines.join('\r\n');
    const month = run.periodFrom ? run.periodFrom.toISOString().slice(0, 7) : run.runDate.toISOString().slice(0, 7);
    const filename = `WPS_${month}_${run.id.substring(0, 8)}.csv`;

    return { csv, filename, errors: [] };
  }

  private escapeCsv(value: string): string {
    if (value.includes(',') || value.includes('"') || value.includes('\n')) {
      return `"${value.replace(/"/g, '""')}"`;
    }
    return value;
  }
}
