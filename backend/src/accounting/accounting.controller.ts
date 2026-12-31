import { Controller, Get, Post, Put, Patch, Body, Param, Query, UseGuards } from '@nestjs/common';
import { AccountingService } from './accounting.service';
import { GlSettingsService } from './gl-settings.service';
import { CoaSeedService } from './coa-seed.service';
import { AccountingReportsService } from './accounting-reports.service';
import { AccountingPeriodsService } from './accounting-periods.service';
import { CreateAccountDto, UpdateAccountDto, CreateJournalEntryDto } from './accounting.dto';
import { JwtAuthGuard } from '../common/guards/jwt-auth.guard';
import { CurrentUser } from '../common/decorators/current-user.decorator';
import { PrismaService } from '../prisma/prisma.service';

@UseGuards(JwtAuthGuard)
@Controller('accounting')
export class AccountingController {
  constructor(
    private readonly accountingService: AccountingService,
    private readonly glSettings: GlSettingsService,
    private readonly coaSeed: CoaSeedService,
    private readonly reports: AccountingReportsService,
    private readonly periods: AccountingPeriodsService,
    private readonly prisma: PrismaService,
  ) {}

  // ─── Accounts ───────────────────────────────────────────────────────────

  @Get('accounts')
  findAllAccounts(@CurrentUser() user: any) {
    return this.accountingService.findAllAccounts(user.tenantId);
  }

  @Post('accounts')
  createAccount(@CurrentUser() user: any, @Body() dto: CreateAccountDto) {
    return this.accountingService.createAccount(user.tenantId, dto);
  }

  @Put('accounts/:id')
  updateAccount(@CurrentUser() user: any, @Param('id') id: string, @Body() dto: UpdateAccountDto) {
    return this.accountingService.updateAccount(user.tenantId, id, dto);
  }

  // ─── Journal entries ────────────────────────────────────────────────────

  @Get('journal-entries')
  findAllJournalEntries(@CurrentUser() user: any) {
    return this.accountingService.findAllJournalEntries(user.tenantId);
  }

  @Post('journal-entries')
  createJournalEntry(@CurrentUser() user: any, @Body() dto: CreateJournalEntryDto) {
    return this.accountingService.createJournalEntry(user.tenantId, dto);
  }

  // ─── GL settings ────────────────────────────────────────────────────────

  @Get('gl-settings')
  getGlSettings(@CurrentUser() user: any) {
    return this.glSettings.getOrCreate(user.tenantId);
  }

  @Patch('gl-settings')
  updateGlSettings(@CurrentUser() user: any, @Body() dto: any) {
    return this.glSettings.update(user.tenantId, dto);
  }

  // ─── Chart of accounts seed ─────────────────────────────────────────────

  @Post('seed-coa')
  seedCoa(@CurrentUser() user: any) {
    return this.coaSeed.seedForTenant(user.tenantId);
  }

  // ─── Reports ────────────────────────────────────────────────────────────

  @Get('reports/trial-balance')
  trialBalance(@CurrentUser() user: any, @Query('from') from: string, @Query('to') to: string) {
    return this.reports.trialBalance(user.tenantId, from, to);
  }

  @Get('reports/profit-loss')
  profitLoss(@CurrentUser() user: any, @Query('from') from: string, @Query('to') to: string) {
    return this.reports.profitAndLoss(user.tenantId, from, to);
  }

  @Get('reports/balance-sheet')
  balanceSheet(@CurrentUser() user: any, @Query('asOf') asOf: string) {
    return this.reports.balanceSheet(user.tenantId, asOf);
  }

  // ─── Fiscal periods ─────────────────────────────────────────────────────

  @Get('periods')
  listPeriods(@CurrentUser() user: any) {
    return this.periods.list(user.tenantId);
  }

  @Post('periods')
  createPeriod(
    @CurrentUser() user: any,
    @Body() dto: { name: string; startDate: string; endDate: string },
  ) {
    return this.periods.create(user.tenantId, dto);
  }

  @Post('periods/:id/close')
  closePeriod(@CurrentUser() user: any, @Param('id') id: string) {
    return this.periods.close(user.tenantId, id);
  }

  @Post('periods/:id/reopen')
  reopenPeriod(@CurrentUser() user: any, @Param('id') id: string) {
    return this.periods.reopen(user.tenantId, id);
  }

  // ─── Month close status ─────────────────────────────────────────────────

  @Get('month-close-status')
  monthCloseStatus(@CurrentUser() user: any, @Query('month') month: string) {
    return this.reports.monthCloseStatus(user.tenantId, month);
  }

  // ─── Dashboard summary ──────────────────────────────────────────────────

  @Get('dashboard-summary')
  dashboardSummary(@CurrentUser() user: any) {
    return this.reports.dashboardSummary(user.tenantId);
  }

  // ─── Cost centres ───────────────────────────────────────────────────────

  @Get('cost-centres')
  findAllCostCentres(@CurrentUser() user: any) {
    return this.prisma.costCentre.findMany({ where: { tenantId: user.tenantId }, orderBy: { code: 'asc' } });
  }

  @Post('cost-centres')
  createCostCentre(@CurrentUser() user: any, @Body() dto: { code: string; name: string; nameAr?: string; parentId?: string }) {
    return this.prisma.costCentre.create({ data: { tenantId: user.tenantId, ...dto } });
  }

  @Put('cost-centres/:id')
  updateCostCentre(@CurrentUser() user: any, @Param('id') id: string, @Body() dto: any) {
    return this.prisma.costCentre.update({ where: { id }, data: dto });
  }

  // ─── VAT Return ────────────────────────────────────────────────────────

  @Get('reports/vat-return')
  vatReturn(@CurrentUser() user: any, @Query('from') from: string, @Query('to') to: string) {
    return this.reports.vatReturn(user.tenantId, from, to);
  }
}
