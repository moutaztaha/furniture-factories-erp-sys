import { Controller, Get, Post, Put, Delete, Param, Query, Body, UseGuards } from '@nestjs/common';
import { JwtAuthGuard } from '../common/guards/jwt-auth.guard';
import { CurrentUser } from '../common/decorators/current-user.decorator';
import { ExpensesService } from './expenses.service';
import { CashAccountService } from './cash-account.service';
import { ExpenseCategoryService } from './expense-category.service';
import {
  CreateExpenseDto,
  RejectExpenseDto,
  CreateCashAccountDto,
  CreateCashTransferDto,
  CreateExpenseCategoryDto,
  UpdateExpenseCategoryDto,
} from './expenses.dto';

@UseGuards(JwtAuthGuard)
@Controller()
export class ExpensesController {
  constructor(
    private readonly expenses: ExpensesService,
    private readonly cashAccounts: CashAccountService,
    private readonly categories: ExpenseCategoryService,
  ) {}

  // ─── Expenses ───────────────────────────────────────────────────────

  @Post('expenses')
  createExpense(@CurrentUser() user: any, @Body() dto: CreateExpenseDto) {
    return this.expenses.create(user.tenantId, dto, user.id);
  }

  @Get('expenses')
  findAllExpenses(@CurrentUser() user: any, @Query('status') status?: string) {
    return this.expenses.findAll(user.tenantId, status);
  }

  @Get('expenses/:id')
  findOneExpense(@CurrentUser() user: any, @Param('id') id: string) {
    return this.expenses.findOne(user.tenantId, id);
  }

  @Post('expenses/:id/approve')
  approveExpense(@CurrentUser() user: any, @Param('id') id: string) {
    return this.expenses.approve(user.tenantId, id, user.id);
  }

  @Post('expenses/:id/reject')
  rejectExpense(@CurrentUser() user: any, @Param('id') id: string, @Body() dto: RejectExpenseDto) {
    return this.expenses.reject(user.tenantId, id, user.id, dto.reason);
  }

  // ─── Cash Accounts ──────────────────────────────────────────────────

  @Get('cash-accounts')
  findAllCashAccounts(@CurrentUser() user: any) {
    return this.cashAccounts.findAll(user.tenantId);
  }

  @Post('cash-accounts')
  createCashAccount(@CurrentUser() user: any, @Body() dto: CreateCashAccountDto) {
    return this.cashAccounts.create(user.tenantId, dto);
  }

  @Post('cash-accounts/transfer')
  createTransfer(@CurrentUser() user: any, @Body() dto: CreateCashTransferDto) {
    return this.cashAccounts.createTransfer(user.tenantId, dto, user.id);
  }

  @Get('cash-accounts/:id/statement')
  getStatement(
    @CurrentUser() user: any,
    @Param('id') id: string,
    @Query('from') from?: string,
    @Query('to') to?: string,
  ) {
    return this.cashAccounts.getStatement(user.tenantId, id, from, to);
  }

  // ─── Expense Categories ─────────────────────────────────────────────

  @Get('expense-categories')
  findAllCategories(@CurrentUser() user: any) {
    return this.categories.findAll(user.tenantId);
  }

  @Post('expense-categories')
  createCategory(@CurrentUser() user: any, @Body() dto: CreateExpenseCategoryDto) {
    return this.categories.create(user.tenantId, dto);
  }

  @Put('expense-categories/:id')
  updateCategory(@CurrentUser() user: any, @Param('id') id: string, @Body() dto: UpdateExpenseCategoryDto) {
    return this.categories.update(user.tenantId, id, dto);
  }

  @Delete('expense-categories/:id')
  deleteCategory(@CurrentUser() user: any, @Param('id') id: string) {
    return this.categories.delete(user.tenantId, id);
  }

  @Post('expense-categories/seed')
  seedCategories(@CurrentUser() user: any) {
    return this.categories.seedDefaults(user.tenantId);
  }
}
