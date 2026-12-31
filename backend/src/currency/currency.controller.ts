import { Controller, Get, Post, Delete, Body, Param, Query, UseGuards } from '@nestjs/common';
import { JwtAuthGuard } from '../common/guards/jwt-auth.guard';
import { CurrentUser } from '../common/decorators/current-user.decorator';
import { CurrencyService, CreateRateDto } from './currency.service';

@UseGuards(JwtAuthGuard)
@Controller('currency')
export class CurrencyController {
  constructor(private readonly service: CurrencyService) {}

  @Get('rates')
  findRates(@CurrentUser() user: any, @Query('from') from?: string) {
    return this.service.findRates(user.tenantId, from);
  }

  @Post('rates')
  createRate(@CurrentUser() user: any, @Body() dto: CreateRateDto) {
    return this.service.createRate(user.tenantId, dto);
  }

  @Delete('rates/:id')
  deleteRate(@CurrentUser() user: any, @Param('id') id: string) {
    return this.service.deleteRate(user.tenantId, id);
  }

  @Get('convert')
  convert(
    @CurrentUser() user: any,
    @Query('from') from: string,
    @Query('to') to: string,
    @Query('amount') amount: string,
    @Query('date') date?: string,
  ) {
    return this.service.convert(user.tenantId, from, to || 'SAR', parseFloat(amount), date);
  }
}
