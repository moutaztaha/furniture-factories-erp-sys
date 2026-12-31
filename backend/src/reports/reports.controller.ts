// ============================================================
// Reports Controller - Filterable production reports
// ============================================================

import { Controller, Get, Post, Delete, Body, Query, Param, UseGuards } from '@nestjs/common';
import { ApiTags, ApiBearerAuth, ApiOperation, ApiQuery } from '@nestjs/swagger';
import { JwtAuthGuard } from '../common/guards/jwt-auth.guard';
import { RolesGuard } from '../common/guards/roles.guard';
import { Roles } from '../common/decorators/roles.decorator';
import { CurrentUser } from '../common/decorators/current-user.decorator';
import { ReportsService } from './reports.service';

@ApiTags('Reports')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles('ADMIN', 'PRODUCTION_MANAGER')
@Controller('reports')
export class ReportsController {
  constructor(private reportsService: ReportsService) {}

  @Get('orders-by-status')
  @ApiOperation({ summary: 'Orders grouped by status' })
  @ApiQuery({ name: 'from', required: false })
  @ApiQuery({ name: 'to', required: false })
  @ApiQuery({ name: 'customer', required: false })
  getOrdersByStatus(
    @CurrentUser('tenantId') tenantId: string,
    @Query('from') from?: string,
    @Query('to') to?: string,
    @Query('customer') customer?: string,
  ) {
    return this.reportsService.getOrdersByStatus(tenantId, from, to, customer);
  }

  @Get('orders-by-customer')
  @ApiOperation({ summary: 'Orders grouped by customer' })
  @ApiQuery({ name: 'from', required: false })
  @ApiQuery({ name: 'to', required: false })
  getOrdersByCustomer(
    @CurrentUser('tenantId') tenantId: string,
    @Query('from') from?: string,
    @Query('to') to?: string,
  ) {
    return this.reportsService.getOrdersByCustomer(tenantId, from, to);
  }

  @Get('work-center-load')
  @ApiOperation({ summary: 'Work center load by department' })
  @ApiQuery({ name: 'departmentId', required: false })
  @ApiQuery({ name: 'from', required: false })
  @ApiQuery({ name: 'to', required: false })
  getWorkCenterLoad(
    @CurrentUser('tenantId') tenantId: string,
    @Query('departmentId') departmentId?: string,
    @Query('from') from?: string,
    @Query('to') to?: string,
  ) {
    return this.reportsService.getWorkCenterLoad(tenantId, departmentId, from, to);
  }

  @Get('machine-load')
  @ApiOperation({ summary: 'Active load assigned per machine' })
  getMachineLoad(@CurrentUser('tenantId') tenantId: string) {
    return this.reportsService.getMachineLoad(tenantId);
  }

  @Get('production-timeline/:orderId')
  @ApiOperation({ summary: 'Production timeline for a specific order' })
  getProductionTimeline(@Param('orderId') orderId: string) {
    return this.reportsService.getProductionTimeline(orderId);
  }

  @Get('quality-issues')
  @ApiOperation({ summary: 'Quality issues report' })
  @ApiQuery({ name: 'from', required: false })
  @ApiQuery({ name: 'to', required: false })
  @ApiQuery({ name: 'departmentId', required: false })
  getQualityIssues(
    @CurrentUser('tenantId') tenantId: string,
    @Query('from') from?: string,
    @Query('to') to?: string,
    @Query('departmentId') departmentId?: string,
  ) {
    return this.reportsService.getQualityIssues(tenantId, from, to, departmentId);
  }

  @Get('process-times')
  @ApiOperation({ summary: 'Item Process Time Analytics' })
  @ApiQuery({ name: 'orderNumber', required: false })
  @ApiQuery({ name: 'productName', required: false })
  @ApiQuery({ name: 'from', required: false })
  @ApiQuery({ name: 'to', required: false })
  @ApiQuery({ name: 'mode', required: false, enum: ['detailed', 'combined'] })
  getItemProcessTimes(
    @CurrentUser('tenantId') tenantId: string,
    @Query('orderNumber') orderNumber?: string,
    @Query('productName') productName?: string,
    @Query('from') from?: string,
    @Query('to') to?: string,
    @Query('mode') mode?: 'detailed' | 'combined',
  ) {
    return this.reportsService.getItemProcessTimes(tenantId, orderNumber, productName, from, to, mode);
  }

  @Get('qc-analytics')
  @ApiOperation({ summary: 'Quality Control Analytics' })
  @ApiQuery({ name: 'startDate', required: false })
  @ApiQuery({ name: 'endDate', required: false })
  @ApiQuery({ name: 'departmentId', required: false })
  getQCAnalytics(
    @CurrentUser('tenantId') tenantId: string,
    @Query('startDate') startDate?: string,
    @Query('endDate') endDate?: string,
    @Query('departmentId') departmentId?: string,
  ) {
    return this.reportsService.getQCAnalytics(tenantId, startDate, endDate, departmentId);
  }

  @Get('production-tracking')
  @ApiOperation({ summary: 'Production Tracking (Orders & Items Progress)' })
  getProductionTracking(@CurrentUser('tenantId') tenantId: string) {
    return this.reportsService.getProductionTracking(tenantId);
  }

  @Get('production-throughput')
  @ApiOperation({ summary: 'Production throughput — orders/day, completion trends' })
  @ApiQuery({ name: 'from', required: false })
  @ApiQuery({ name: 'to', required: false })
  getProductionThroughput(
    @CurrentUser('tenantId') tenantId: string,
    @Query('from') from?: string,
    @Query('to') to?: string,
  ) {
    return this.reportsService.getProductionThroughput(tenantId, from, to);
  }

  @Get('item-demand/items')
  @ApiOperation({ summary: 'Distinct item names for the demand report dropdown' })
  @ApiQuery({ name: 'from', required: false })
  @ApiQuery({ name: 'to', required: false })
  @ApiQuery({ name: 'departmentId', required: false })
  @ApiQuery({ name: 'material', required: false })
  @ApiQuery({ name: 'mode', required: false, description: 'EXACT, RULES, AI, or HYBRID' })
  getItemDemandItems(
    @CurrentUser('tenantId') tenantId: string,
    @Query('from') from?: string,
    @Query('to') to?: string,
    @Query('departmentId') departmentId?: string,
    @Query('material') material?: string,
    @Query('mode') mode?: any,
  ) {
    return this.reportsService.getItemDemandItems(tenantId, from, to, departmentId, material, mode);
  }

  @Get('item-demand/aliases')
  @ApiOperation({ summary: 'Get custom item demand grouping aliases for hybrid mode' })
  getItemDemandAliases(@CurrentUser('tenantId') tenantId: string) {
    return this.reportsService.getItemDemandAliases(tenantId);
  }

  @Post('item-demand/aliases')
  @ApiOperation({ summary: 'Merge/alias a raw item name into a canonical item name' })
  saveItemDemandAlias(
    @CurrentUser('tenantId') tenantId: string,
    @Body() body: { rawName: string; canonicalName: string },
  ) {
    return this.reportsService.saveItemDemandAlias(tenantId, body.rawName, body.canonicalName);
  }

  @Delete('item-demand/aliases')
  @ApiOperation({ summary: 'Remove a custom alias / split a merged item' })
  deleteItemDemandAlias(
    @CurrentUser('tenantId') tenantId: string,
    @Query('rawName') rawName: string,
  ) {
    return this.reportsService.deleteItemDemandAlias(tenantId, rawName);
  }

  @Post('item-demand/aliases/reset')
  @ApiOperation({ summary: 'Reset all custom aliases for item demand' })
  resetItemDemandAliases(@CurrentUser('tenantId') tenantId: string) {
    return this.reportsService.resetItemDemandAliases(tenantId);
  }

  @Get('item-demand')
  @ApiOperation({ summary: 'Item demand report — ordered vs completed qty by item' })
  @ApiQuery({ name: 'from', required: false })
  @ApiQuery({ name: 'to', required: false })
  @ApiQuery({ name: 'items', required: false, description: 'Comma-separated product names' })
  @ApiQuery({ name: 'departmentId', required: false })
  @ApiQuery({ name: 'material', required: false })
  @ApiQuery({ name: 'mode', required: false, description: 'EXACT, RULES, AI, or HYBRID' })
  getItemDemandReport(
    @CurrentUser('tenantId') tenantId: string,
    @Query('from') from?: string,
    @Query('to') to?: string,
    @Query('items') items?: string,
    @Query('departmentId') departmentId?: string,
    @Query('material') material?: string,
    @Query('mode') mode?: any,
  ) {
    return this.reportsService.getItemDemandReport(tenantId, from, to, items, departmentId, material, mode);
  }

  @Post('item-demand')
  @ApiOperation({ summary: 'Item demand report — POST body version for large item selections' })
  getItemDemandReportPost(
    @CurrentUser('tenantId') tenantId: string,
    @Body()
    body: {
      from?: string;
      to?: string;
      items?: string | string[];
      departmentId?: string;
      material?: string;
      mode?: any;
    },
  ) {
    const itemsStr = Array.isArray(body?.items) ? body.items.join(',') : body?.items;
    return this.reportsService.getItemDemandReport(
      tenantId,
      body?.from,
      body?.to,
      itemsStr,
      body?.departmentId,
      body?.material,
      body?.mode,
    );
  }

  @Get('completed-orders')
  @ApiOperation({ summary: 'Completed production orders delivery & delay analysis report' })
  @ApiQuery({ name: 'from', required: false })
  @ApiQuery({ name: 'to', required: false })
  @ApiQuery({ name: 'client', required: false })
  @ApiQuery({ name: 'statusFilter', required: false, enum: ['all', 'on_time', 'delayed'] })
  @ApiQuery({ name: 'dateBasis', required: false, enum: ['completed_date', 'due_date'] })
  getCompletedOrdersReport(
    @CurrentUser('tenantId') tenantId: string,
    @Query('from') from?: string,
    @Query('to') to?: string,
    @Query('client') client?: string,
    @Query('statusFilter') statusFilter?: 'all' | 'on_time' | 'delayed',
    @Query('dateBasis') dateBasis?: 'completed_date' | 'due_date',
  ) {
    return this.reportsService.getCompletedOrdersReport(tenantId, {
      from,
      to,
      client,
      statusFilter,
      dateBasis,
    });
  }
}

