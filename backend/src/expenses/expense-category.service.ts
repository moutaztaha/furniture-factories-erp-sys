import { Injectable, BadRequestException } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { CreateExpenseCategoryDto, UpdateExpenseCategoryDto } from './expenses.dto';

const DEFAULT_CATEGORIES = [
  { name: 'Fuel & Transport', nameAr: 'وقود ونقل', glCode: '6120' },
  { name: 'Office Supplies', nameAr: 'مستلزمات مكتبية', glCode: '6130' },
  { name: 'Maintenance & Repairs', nameAr: 'صيانة وإصلاح', glCode: '6140' },
  { name: 'Cleaning & Consumables', nameAr: 'تنظيف ومستهلكات', glCode: '6150' },
  { name: 'Utilities', nameAr: 'مرافق', glCode: '6110' },
  { name: 'Rent', nameAr: 'إيجار', glCode: '6100' },
  { name: 'Professional Fees', nameAr: 'أتعاب مهنية', glCode: '6160' },
  { name: 'Marketing', nameAr: 'تسويق', glCode: '6170' },
  { name: 'Insurance', nameAr: 'تأمين', glCode: '6180' },
  { name: 'Food & Hospitality', nameAr: 'طعام وضيافة', glCode: '6190' },
  { name: 'Staff Welfare', nameAr: 'رعاية الموظفين', glCode: '6190' },
  { name: 'Gov Fees', nameAr: 'رسوم حكومية', glCode: '6190' },
  { name: 'Other', nameAr: 'أخرى', glCode: '6190' },
];

@Injectable()
export class ExpenseCategoryService {
  constructor(private readonly prisma: PrismaService) {}

  async create(tenantId: string, dto: CreateExpenseCategoryDto) {
    return this.prisma.expenseCategory.create({
      data: {
        tenantId,
        name: dto.name,
        nameAr: dto.nameAr,
        glAccountId: dto.glAccountId,
        vatDefault: dto.vatDefault,
        approvalThreshold: dto.approvalThreshold,
      },
    });
  }

  async findAll(tenantId: string) {
    return this.prisma.expenseCategory.findMany({
      where: { tenantId },
      orderBy: { name: 'asc' },
    });
  }

  async update(tenantId: string, id: string, dto: UpdateExpenseCategoryDto) {
    return this.prisma.expenseCategory.update({
      where: { id },
      data: dto,
    });
  }

  async delete(tenantId: string, id: string) {
    // Check if expenses exist for this category
    const count = await this.prisma.expense.count({
      where: { tenantId, categoryId: id },
    });
    if (count > 0) {
      // Soft delete — set inactive
      return this.prisma.expenseCategory.update({
        where: { id },
        data: { isActive: false },
      });
    }
    return this.prisma.expenseCategory.delete({ where: { id } });
  }

  /** Idempotent seed of 13 default expense categories */
  async seedDefaults(tenantId: string) {
    const results: any[] = [];
    for (const cat of DEFAULT_CATEGORIES) {
      // Resolve GL account by code
      const glAccount = await this.prisma.accountingAccount.findFirst({
        where: { tenantId, code: cat.glCode, isActive: true },
      });
      if (!glAccount) continue; // skip if COA not seeded yet

      const existing = await this.prisma.expenseCategory.findUnique({
        where: { tenantId_name: { tenantId, name: cat.name } },
      });
      if (existing) {
        results.push(existing);
        continue;
      }

      const created = await this.prisma.expenseCategory.create({
        data: {
          tenantId,
          name: cat.name,
          nameAr: cat.nameAr,
          glAccountId: glAccount.id,
        },
      });
      results.push(created);
    }
    return results;
  }
}
