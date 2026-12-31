import { Controller, Get, Post, Param, Query, Body, UseGuards } from '@nestjs/common';
import { JwtAuthGuard } from '../common/guards/jwt-auth.guard';
import { CurrentUser } from '../common/decorators/current-user.decorator';
import { PaymentsService } from './payments.service';
import { CreatePaymentDto } from './payments.dto';

@UseGuards(JwtAuthGuard)
@Controller('payments')
export class PaymentsController {
  constructor(private readonly payments: PaymentsService) {}

  @Post('receipts')
  createReceipt(@CurrentUser() user: any, @Body() dto: CreatePaymentDto) {
    dto.direction = 'RECEIPT';
    dto.partyType = 'CUSTOMER';
    return this.payments.createPayment(user.tenantId, dto, user.id);
  }

  @Post('vendor')
  createVendorPayment(@CurrentUser() user: any, @Body() dto: CreatePaymentDto) {
    dto.direction = 'PAYMENT';
    dto.partyType = 'SUPPLIER';
    return this.payments.createPayment(user.tenantId, dto, user.id);
  }

  @Get()
  findAll(
    @CurrentUser() user: any,
    @Query('direction') direction?: string,
    @Query('partyId') partyId?: string,
  ) {
    return this.payments.findAll(user.tenantId, direction, partyId);
  }

  @Get('ar-aging')
  arAging(@CurrentUser() user: any, @Query('asOf') asOf?: string) {
    return this.payments.arAging(user.tenantId, asOf);
  }

  @Get('ap-aging')
  apAging(@CurrentUser() user: any, @Query('asOf') asOf?: string) {
    return this.payments.apAging(user.tenantId, asOf);
  }

  @Get('supplier-statement/:supplierId')
  supplierStatement(@CurrentUser() user: any, @Param('supplierId') supplierId: string) {
    return this.payments.supplierStatement(user.tenantId, supplierId);
  }

  @Get(':id')
  findOne(@CurrentUser() user: any, @Param('id') id: string) {
    return this.payments.findOne(user.tenantId, id);
  }

  @Post(':id/void')
  voidPayment(@CurrentUser() user: any, @Param('id') id: string) {
    return this.payments.voidPayment(user.tenantId, id);
  }
}
