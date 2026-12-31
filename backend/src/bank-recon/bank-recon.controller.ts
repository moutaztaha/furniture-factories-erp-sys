import { Controller, Get, Post, Param, Query, Body, UseGuards, UseInterceptors, UploadedFile } from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { JwtAuthGuard } from '../common/guards/jwt-auth.guard';
import { CurrentUser } from '../common/decorators/current-user.decorator';
import { BankReconService } from './bank-recon.service';

@UseGuards(JwtAuthGuard)
@Controller('bank-recon')
export class BankReconController {
  constructor(private readonly service: BankReconService) {}

  @Post('import')
  @UseInterceptors(FileInterceptor('file'))
  async importStatement(
    @CurrentUser() user: any,
    @UploadedFile() file: Express.Multer.File,
    @Body('cashAccountId') cashAccountId: string,
  ) {
    if (!file) throw new Error('No file uploaded');
    const content = file.buffer.toString('utf-8');
    return this.service.importStatement(user.tenantId, cashAccountId, file.originalname, content);
  }

  @Get('statements')
  findAll(@CurrentUser() user: any, @Query('cashAccountId') cashAccountId?: string) {
    return this.service.findAll(user.tenantId, cashAccountId);
  }

  @Get('statements/:id')
  findOne(@CurrentUser() user: any, @Param('id') id: string) {
    return this.service.findOne(user.tenantId, id);
  }

  @Get('statements/:id/summary')
  summary(@CurrentUser() user: any, @Param('id') id: string) {
    return this.service.reconciliationSummary(user.tenantId, id);
  }

  @Post('entries/:id/match')
  manualMatch(@CurrentUser() user: any, @Param('id') id: string, @Body() dto: { paymentId?: string; expenseId?: string }) {
    return this.service.manualMatch(user.tenantId, id, dto);
  }

  @Post('entries/:id/unmatch')
  unmatch(@CurrentUser() user: any, @Param('id') id: string) {
    return this.service.unmatch(user.tenantId, id);
  }

  @Post('statements/:id/auto-match')
  async rerunAutoMatch(@CurrentUser() user: any, @Param('id') id: string) {
    const stmt = await this.service.findOne(user.tenantId, id);
    return this.service.autoMatch(user.tenantId, id, stmt.cashAccountId);
  }
}
