import { Controller, Get, Post, Put, Body, Param, UseGuards } from '@nestjs/common';
import { JwtAuthGuard } from '../common/guards/jwt-auth.guard';
import { CurrentUser } from '../common/decorators/current-user.decorator';
import { BudgetsService, CreateBudgetDto, UpdateBudgetDto } from './budgets.service';

@UseGuards(JwtAuthGuard)
@Controller('budgets')
export class BudgetsController {
  constructor(private readonly service: BudgetsService) {}

  @Post()
  create(@CurrentUser() user: any, @Body() dto: CreateBudgetDto) {
    return this.service.create(user.tenantId, dto);
  }

  @Get()
  findAll(@CurrentUser() user: any) {
    return this.service.findAll(user.tenantId);
  }

  @Get(':id')
  findOne(@CurrentUser() user: any, @Param('id') id: string) {
    return this.service.findOne(user.tenantId, id);
  }

  @Put(':id')
  update(@CurrentUser() user: any, @Param('id') id: string, @Body() dto: UpdateBudgetDto) {
    return this.service.update(user.tenantId, id, dto);
  }

  @Post(':id/approve')
  approve(@CurrentUser() user: any, @Param('id') id: string) {
    return this.service.approve(user.tenantId, id);
  }

  @Get(':id/vs-actual')
  vsActual(@CurrentUser() user: any, @Param('id') id: string) {
    return this.service.vsActual(user.tenantId, id);
  }
}
