import { Module } from '@nestjs/common';
import { ExpensesController } from './expenses.controller';
import { ExpensesService } from './expenses.service';
import { CashAccountService } from './cash-account.service';
import { ExpenseCategoryService } from './expense-category.service';
import { PrismaModule } from '../prisma/prisma.module';
import { AccountingModule } from '../accounting/accounting.module';

@Module({
  imports: [PrismaModule, AccountingModule],
  controllers: [ExpensesController],
  providers: [ExpensesService, CashAccountService, ExpenseCategoryService],
  exports: [ExpensesService, CashAccountService, ExpenseCategoryService],
})
export class ExpensesModule {}
