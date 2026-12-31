import { Controller, Get, Post, Put, Body, Param, UseGuards } from '@nestjs/common';
import { FinancialsService } from './financials.service';
import { CreateSalesInvoiceDto } from './financials.dto';
import { JwtAuthGuard } from '../common/guards/jwt-auth.guard';
import { CurrentUser } from '../common/decorators/current-user.decorator';

@UseGuards(JwtAuthGuard)
@Controller('financials')
export class FinancialsController {
  constructor(private readonly financialsService: FinancialsService) {}

  @Get('invoices')
  findAllInvoices(@CurrentUser() user: any) {
    return this.financialsService.findAllInvoices(user.tenantId);
  }

  @Get('invoices/:id')
  getInvoice(@CurrentUser() user: any, @Param('id') id: string) {
    return this.financialsService.getInvoice(user.tenantId, id);
  }

  @Post('invoices')
  createInvoice(@CurrentUser() user: any, @Body() dto: CreateSalesInvoiceDto) {
    return this.financialsService.createInvoice(user.tenantId, user.userId, dto);
  }

  @Post('invoices/:id/post')
  postInvoice(@CurrentUser() user: any, @Param('id') id: string) {
    return this.financialsService.postInvoice(user.tenantId, id);
  }

  @Post('invoices/:id/reconcile-cost')
  reconcileCost(@CurrentUser() user: any, @Param('id') id: string) {
    return this.financialsService.reconcileCost(user.tenantId, id);
  }
}
