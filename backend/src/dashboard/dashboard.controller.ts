// ============================================================
// Dashboard Controller - KPI stats endpoint
// ============================================================

import { Controller, Get, UseGuards } from '@nestjs/common';
import { ApiTags, ApiBearerAuth, ApiOperation } from '@nestjs/swagger';
import { JwtAuthGuard } from '../common/guards/jwt-auth.guard';
import { CurrentUser } from '../common/decorators/current-user.decorator';
import { DashboardService } from './dashboard.service';

@ApiTags('Dashboard')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard)
@Controller('dashboard')
export class DashboardController {
  constructor(private dashboardService: DashboardService) {}

  @Get('stats')
  @ApiOperation({ summary: 'Get dashboard KPI stats (department-scoped)' })
  async getStats(@CurrentUser() user: any) {
    return this.dashboardService.getStats(user.tenantId, user);
  }

  @Get('risk-overview')
  @ApiOperation({ summary: 'Get risk forecast for active orders (department-scoped)' })
  async getRiskOverview(@CurrentUser() user: any) {
    return this.dashboardService.getRiskOverview(user.tenantId, user);
  }

  @Get('timing-insights')
  @ApiOperation({ summary: 'Get timing intelligence and bottleneck signals (department-scoped)' })
  async getTimingInsights(@CurrentUser() user: any) {
    return this.dashboardService.getTimingInsights(user.tenantId, user);
  }
}
