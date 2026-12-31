import { Controller, Get, Post, Put, Param, Query, Body, UseGuards } from '@nestjs/common';
import { JwtAuthGuard } from '../common/guards/jwt-auth.guard';
import { CurrentUser } from '../common/decorators/current-user.decorator';
import { ZatcaService } from './zatca.service';

@UseGuards(JwtAuthGuard)
@Controller('zatca')
export class ZatcaController {
  constructor(private readonly zatca: ZatcaService) {}

  // Config
  @Get('config')
  getConfig(@CurrentUser() user: any) {
    return this.zatca.getConfig(user.tenantId);
  }

  @Put('config')
  upsertConfig(@CurrentUser() user: any, @Body() dto: any) {
    return this.zatca.upsertConfig(user.tenantId, dto);
  }

  // Generate ZATCA XML for an invoice
  @Post('generate/:salesInvoiceId')
  generate(
    @CurrentUser() user: any,
    @Param('salesInvoiceId') salesInvoiceId: string,
  ) {
    return this.zatca.generateForInvoice(user.tenantId, salesInvoiceId);
  }

  // Submit to ZATCA (placeholder)
  @Post('submit/:id')
  submit(@CurrentUser() user: any, @Param('id') id: string) {
    return this.zatca.submitToZatca(user.tenantId, id);
  }

  // List ZATCA invoices
  @Get('invoices')
  findAll(@CurrentUser() user: any, @Query('status') status?: string) {
    return this.zatca.findAll(user.tenantId, status);
  }

  // Get single ZATCA invoice
  @Get('invoices/:id')
  findOne(@CurrentUser() user: any, @Param('id') id: string) {
    return this.zatca.findOne(user.tenantId, id);
  }
}
