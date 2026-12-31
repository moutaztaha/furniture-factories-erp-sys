import { Controller, Get, Post, Put, Delete, Body, Param, UseGuards } from '@nestjs/common';
import { SalesService } from './sales.service';
import { JwtAuthGuard } from '../common/guards/jwt-auth.guard';
import { CurrentUser } from '../common/decorators/current-user.decorator';

@Controller('sales')
@UseGuards(JwtAuthGuard)
export class SalesController {
  constructor(private readonly salesService: SalesService) {}

  @Get('customers')
  async getCustomers() {
    return this.salesService.getCustomers();
  }

  @Post('customers')
  async createCustomer(@Body() data: any) {
    return this.salesService.createCustomer(data);
  }

  @Put('customers/:id')
  async updateCustomer(@Param('id') id: string, @Body() data: any) {
    return this.salesService.updateCustomer(id, data);
  }

  @Delete('customers/:id')
  async deleteCustomer(@Param('id') id: string) {
    return this.salesService.deleteCustomer(id);
  }

  @Get('quotations')
  async getQuotations() {
    return this.salesService.getQuotations();
  }

  @Get('quotations/:id')
  async getQuotationById(@Param('id') id: string) {
    return this.salesService.getQuotationById(id);
  }

  @Post('quotations')
  async createQuotation(@CurrentUser() user: any, @Body() data: any) {
    return this.salesService.createQuotation(user.id, { ...data, tenantId: user.tenantId });
  }

  @Put('quotations/:id/status')
  async updateQuotationStatus(@Param('id') id: string, @Body('status') status: string) {
    return this.salesService.updateQuotationStatus(id, status);
  }

  @Post('quotations/:id/convert')
  async convertToOrder(@Param('id') id: string, @CurrentUser() user: any) {
    return this.salesService.convertToOrder(id, user.id);
  }

  @Post('quotations/:id/convert-to-pco')
  async convertToPco(@Param('id') id: string, @CurrentUser() user: any) {
    return this.salesService.convertQuotationToPco(id, user.id, user.tenantId);
  }
}
