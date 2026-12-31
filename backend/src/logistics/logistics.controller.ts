import { Controller, Get, Post, Put, Delete, Body, Param, Query, UseGuards } from '@nestjs/common';
import { LogisticsService } from './logistics.service';
import { CreateDeliveryNoteDto, UpdateDeliveryNoteStatusDto } from './logistics.dto';
import { JwtAuthGuard } from '../common/guards/jwt-auth.guard';
import { CurrentUser } from '../common/decorators/current-user.decorator';

@UseGuards(JwtAuthGuard)
@Controller('logistics/delivery-notes')
export class LogisticsController {
  constructor(private readonly logisticsService: LogisticsService) {}

  @Get()
  findAll(@CurrentUser() user: any, @Query('status') status?: string) {
    return this.logisticsService.findAll(user.tenantId, status);
  }

  @Get('stats')
  getStats(@CurrentUser() user: any) {
    return this.logisticsService.getStats(user.tenantId);
  }

  @Post()
  create(@CurrentUser() user: any, @Body() dto: CreateDeliveryNoteDto) {
    return this.logisticsService.create(user.tenantId, user.userId, dto);
  }

  @Put(':id/status')
  updateStatus(@CurrentUser() user: any, @Param('id') id: string, @Body() dto: UpdateDeliveryNoteStatusDto) {
    return this.logisticsService.updateStatus(user.tenantId, id, dto);
  }

  @Delete(':id')
  remove(@CurrentUser() user: any, @Param('id') id: string) {
    return this.logisticsService.remove(user.tenantId, id);
  }
}
