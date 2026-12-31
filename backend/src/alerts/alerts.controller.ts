// ============================================================
// Alerts Controller - CRUD + detection trigger
// ============================================================

import { Controller, Get, Post, Patch, Param, Query, UseGuards } from '@nestjs/common';
import { ApiTags, ApiBearerAuth, ApiOperation, ApiQuery } from '@nestjs/swagger';
import { JwtAuthGuard } from '../common/guards/jwt-auth.guard';
import { CurrentUser } from '../common/decorators/current-user.decorator';
import { AlertsService } from './alerts.service';

@ApiTags('Alerts')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard)
@Controller('alerts')
export class AlertsController {
  constructor(private alertsService: AlertsService) {}

  @Get()
  @ApiOperation({ summary: 'Get alerts (filtered)' })
  @ApiQuery({ name: 'type', required: false })
  @ApiQuery({ name: 'severity', required: false })
  @ApiQuery({ name: 'unreadOnly', required: false })
  async getAlerts(
    @CurrentUser() user: any,
    @Query('type') type?: string,
    @Query('severity') severity?: string,
    @Query('unreadOnly') unreadOnly?: string,
  ) {
    return this.alertsService.getAlerts(user, {
      type,
      severity,
      isRead: unreadOnly === 'true' ? false : undefined,
    });
  }

  @Get('count')
  @ApiOperation({ summary: 'Get unread alert count' })
  async getUnreadCount(@CurrentUser() user: any) {
    const count = await this.alertsService.getUnreadCount(user);
    return { count };
  }

  @Post('detect')
  @ApiOperation({ summary: 'Run alert auto-detection' })
  async runDetection(@CurrentUser('tenantId') tenantId: string) {
    const created = await this.alertsService.runDetection(tenantId);
    return { alertsCreated: created };
  }

  @Patch(':id/read')
  @ApiOperation({ summary: 'Mark alert as read' })
  async markAsRead(@Param('id') id: string) {
    return this.alertsService.markAsRead(id);
  }

  @Post('read-all')
  @ApiOperation({ summary: 'Mark all alerts as read' })
  async markAllAsRead(@CurrentUser() user: any) {
    return this.alertsService.markAllAsRead(user);
  }

  @Patch(':id/resolve')
  @ApiOperation({ summary: 'Resolve an alert' })
  async resolveAlert(@Param('id') id: string) {
    return this.alertsService.resolveAlert(id);
  }
}
